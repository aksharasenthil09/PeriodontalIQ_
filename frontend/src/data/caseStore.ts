/**
 * Centralized case repository for the PeriodontalIQ prototype.
 *
 * This module is the single source of truth for case data. UI components read
 * and write cases only through the functions exported here, so the in-memory
 * implementation can later be swapped for real backend API calls without
 * touching the components.
 *
 * Cases persist in this browser's localStorage only; no sample cases are seeded. No AI analysis is performed anywhere in this file.
 */

import {
  type CaseStatus,
  type RadiographType,
} from "./mockCases";
import {
  buildDemoResults,
  DEMO_CASES,
  isDemoCaseKey,
  rehydrateDemoResults,
  isSessionCurrent,
  type DemoCaseKey,
  type DemoResults,
} from "./demoResults";

/**
 * A case record. The Case ID is the persistent anchor for the whole workflow.
 *
 * Future pipeline stages (tooth masks, tooth crops, CEJ/apex landmarks, bone
 * levels, measurements, final approval, report) will be added as additional
 * optional sub-objects on this record. They are intentionally not implemented
 * yet — no model output exists.
 */
/** Orientation the dentist selected in the viewer, in degrees. */
export type ReviewOrientation = 0 | 90 | 180 | 270;

/**
 * Manual, dentist-controlled quality confirmations. These are NOT AI findings —
 * no image-quality model exists. Every flag is set by the reviewing dentist.
 */
export interface QualityChecks {
  imageVisible: boolean;
  teethVisible: boolean;
  rootsVisible: boolean;
  orientationAcceptable: boolean;
  suitableForSegmentation: boolean;
}

/** Stage B1 review record stored on the case. */
export interface ImageReview {
  orientation: ReviewOrientation;
  qualityChecks: QualityChecks;
  approved: boolean;
  reviewedAt: string | null;
}

export const EMPTY_QUALITY_CHECKS: QualityChecks = {
  imageVisible: false,
  teethVisible: false,
  rootsVisible: false,
  orientationAcceptable: false,
  suitableForSegmentation: false,
};

export function createEmptyImageReview(): ImageReview {
  return {
    orientation: 0,
    qualityChecks: { ...EMPTY_QUALITY_CHECKS },
    approved: false,
    reviewedAt: null,
  };
}

/**
 * Precomputed tooth segmentation result (Model 1 output), to be loaded later
 * from an offline run. Nothing in the app generates this data.
 */
export interface ToothSegmentationResult {
  source: string;
  imageWidth: number;
  imageHeight: number;
  teeth: Array<{
    id: string;
    /** Polygon points in original image pixel coordinates. */
    polygon: Array<[number, number]>;
    label?: string;
  }>;
}

/** Tooth Detection stage record. */
export interface ToothDetection {
  mode: "demo" | null;
  startedAt: string | null;
  /** Stays null until real precomputed results are loaded. */
  segmentation: ToothSegmentationResult | null;
}

export function createEmptyToothDetection(): ToothDetection {
  return { mode: null, startedAt: null, segmentation: null };
}

export interface CaseRecord {
  id: string;
  caseId: string;
  patientReference: string;
  radiographType: RadiographType;
  notes: string;
  radiographFile: File | null;
  /** Object URL for the in-memory radiograph file, when available. */
  radiographUrl: string | null;
  status: CaseStatus;
  createdAt: string;
  updatedAt: string;
  /** Dentist image quality & orientation review (Phase B1). */
  imageReview: ImageReview;
  /** Tooth Detection stage (Demo Mode only for now). */
  toothDetection: ToothDetection;
  /** Active demo package results (Demo Mode only). Mirrors demoSessions[activeDemoCase]. */
  demoResults?: DemoResults;
  /** Selected demonstration X-ray. */
  activeDemoCase?: DemoCaseKey;
  /** Independent edits/approvals per demonstration X-ray. Never shared. */
  demoSessions?: Partial<Record<DemoCaseKey, DemoResults>>;
  /** Which X-ray the analysis area shows: the user's own upload or a bundled demo. Kept strictly apart. */
  analysisMode?: AnalysisMode;
  /** Opened from "Explore Demo Cases": no uploaded X-ray; only bundled demo X-rays are reviewed. */
  demoOnly?: boolean;
  /** Pseudonymous Patient ID, only when supplied by a verified source. Never inferred. */
  patientId?: string | null;
  patientIdVerified?: boolean;
  /** Radiograph acquisition date (YYYY-MM-DD) when recorded. Never the creation date. */
  radiographDate?: string | null;
}

export type AnalysisMode = "upload" | "demo";

/** Older saved cases with demo work open in demo mode; everything else starts on the uploaded X-ray. */
export function getAnalysisMode(c: CaseRecord): AnalysisMode {
  return c.analysisMode ?? (c.demoResults ? "demo" : "upload");
}

export interface NewCaseInput {
  patientReference: string;
  radiographType: RadiographType;
  notes: string;
  radiographFile: File | null;
}


export interface CaseSummary {
  totalCases: number;
  pendingReview: number;
  completed: number;
  casesThisMonth: number;
}

const CASE_ID_PREFIX = "PIQ-";
const CASE_ID_PAD = 6;

function parseCaseNumber(caseId: string): number {
  const match = caseId.match(/PIQ-(\d+)/);
  return match ? parseInt(match[1], 10) : 0;
}

function formatCaseId(sequence: number): string {
  return `${CASE_ID_PREFIX}${sequence.toString().padStart(CASE_ID_PAD, "0")}`;
}

/* ---------- Local persistence (browser localStorage only; nothing leaves the device) ---------- */
const STORAGE_KEY = "periodontaliq.cases.v1";

const CORRUPT_BACKUP_KEY = `${STORAGE_KEY}.unreadable-backup`;

/** Rebuilds one stored case; a stale demo session never discards the case itself. */
function rehydrateCase(c: CaseRecord): CaseRecord {
  const sessions: Partial<Record<DemoCaseKey, DemoResults>> = {};
  for (const [k, v] of Object.entries(c.demoSessions ?? {})) {
    if (!isDemoCaseKey(k) || !v) continue;
    // Sessions built from an older landmark source are rebuilt fresh (never mixed).
    try { sessions[k] = isSessionCurrent(v, k) ? rehydrateDemoResults({ ...v, caseKey: k }) : buildDemoResults(k); }
    catch { sessions[k] = buildDemoResults(k); }
  }
  const active = isDemoCaseKey(c.activeDemoCase) ? c.activeDemoCase : undefined;
  return {
    ...c,
    radiographFile: null,
    // Demo cases re-derive their bundled X-ray URL from the registry (build hashes change).
    radiographUrl: c.radiographUrl?.startsWith("data:")
      ? c.radiographUrl
      : c.demoOnly && active
        ? (DEMO_CASES.find((d) => d.key === active)?.imageUrl ?? null)
        : null,
    demoSessions: sessions,
    activeDemoCase: active,
    demoResults: active ? sessions[active] : undefined,
  };
}

/**
 * Loads the stored case list. Missing storage (first visit) and an intentionally
 * empty list both start empty; sample cases are never added. Unreadable storage is
 * copied to a backup key before starting empty, so it is never silently lost.
 */
export function loadPersisted(): CaseRecord[] {
  if (typeof localStorage === "undefined") return [];
  let raw: string | null = null;
  try { raw = localStorage.getItem(STORAGE_KEY); } catch { return []; }
  if (raw === null) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) throw new Error("not a list");
    return parsed.filter((c): c is CaseRecord => !!c && typeof c === "object" && typeof (c as CaseRecord).caseId === "string").map(rehydrateCase);
  } catch {
    try { if (localStorage.getItem(CORRUPT_BACKUP_KEY) === null) localStorage.setItem(CORRUPT_BACKUP_KEY, raw); } catch { /* ignore */ }
    return [];
  }
}

function persist() {
  const serialise = (withImages: boolean) =>
    JSON.stringify(
      cases.map(({ radiographFile: _f, demoResults: _d, ...rest }) => ({
        ...rest,
        radiographUrl: withImages && rest.radiographUrl?.startsWith("data:") ? rest.radiographUrl : null,
      })),
    );
  try {
    localStorage.setItem(STORAGE_KEY, serialise(true));
  } catch {
    // Storage full (large uploaded X-rays): keep case data and edits, drop the uploaded image copy.
    try { localStorage.setItem(STORAGE_KEY, serialise(false)); } catch { /* ignore */ }
  }
}

const cases: CaseRecord[] = loadPersisted();

/** Monotonic counter — guarantees unique Case IDs within a session. */
let sequence = cases.reduce(
  (max, c) => Math.max(max, parseCaseNumber(c.caseId)),
  0,
);

const listeners = new Set<() => void>();

function notify() {
  persist();
  listeners.forEach((listener) => listener());
}

/** Subscribe to store changes. Returns an unsubscribe function. */
export function subscribeToCases(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Reserve the next unique Case ID without creating the case. */
export function peekNextCaseId(): string {
  return formatCaseId(sequence + 1);
}

/** All cases, newest first. */
export function listCases(): CaseRecord[] {
  return [...cases].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
  );
}

/** Retrieve a single case by its Case ID. */
export function getCaseById(caseId: string): CaseRecord | undefined {
  return cases.find((c) => c.caseId === caseId);
}

/**
 * Create a case. Returns the stored record, including its unique Case ID.
 * Status is a workflow state only — it does not represent any AI result.
 */
export function createCase(input: NewCaseInput): CaseRecord {
  sequence += 1;
  const caseId = formatCaseId(sequence);
  const now = new Date().toISOString();

  const record: CaseRecord = {
    id: `case_${caseId}`,
    caseId,
    patientReference: input.patientReference,
    radiographType: input.radiographType,
    notes: input.notes,
    radiographFile: input.radiographFile,
    radiographUrl: input.radiographFile
      ? URL.createObjectURL(input.radiographFile)
      : null,
    status: "Awaiting AI Analysis",
    createdAt: now,
    updatedAt: now,
    imageReview: createEmptyImageReview(),
    toothDetection: createEmptyToothDetection(),
  };

  cases.push(record);
  notify();

  // Keep a local copy of the X-ray so the case survives a refresh.
  if (input.radiographFile && typeof FileReader !== "undefined") {
    const reader = new FileReader();
    reader.onload = () => {
      const i = cases.findIndex((c) => c.caseId === caseId);
      if (i === -1 || typeof reader.result !== "string") return;
      cases[i] = { ...cases[i], radiographUrl: reader.result };
      notify();
    };
    reader.readAsDataURL(input.radiographFile);
  }
  return record;
}

/**
 * Persist the dentist's image quality & orientation review on the case.
 * Purely a record of manual review — no analysis is performed here.
 */
export function saveImageReview(
  caseId: string,
  review: Omit<ImageReview, "reviewedAt"> & { reviewedAt?: string | null },
): CaseRecord | undefined {
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1) return undefined;

  const updated: CaseRecord = {
    ...cases[index],
    imageReview: {
      orientation: review.orientation,
      qualityChecks: { ...review.qualityChecks },
      approved: review.approved,
      reviewedAt: review.approved
        ? (review.reviewedAt ?? new Date().toISOString())
        : (review.reviewedAt ?? null),
    },
    updatedAt: new Date().toISOString(),
  };

  cases[index] = updated;
  notify();
  return updated;
}


/**
 * Demo Mode: advance to Tooth Detection without calling any AI backend.
 * Requires image review approval. No predictions are produced.
 */
export function startDemoToothDetection(caseId: string): CaseRecord | undefined {
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1 || !cases[index].imageReview.approved) return undefined;
  const now = new Date().toISOString();
  cases[index] = {
    ...cases[index],
    toothDetection: { mode: "demo", startedAt: now, segmentation: null },
    updatedAt: now,
  };
  notify();
  return cases[index];
}

/**
 * Attach precomputed segmentation results to a case (for later use).
 */
export function loadToothSegmentation(
  caseId: string,
  segmentation: ToothSegmentationResult,
): CaseRecord | undefined {
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1) return undefined;
  cases[index] = {
    ...cases[index],
    toothDetection: { ...cases[index].toothDetection, segmentation },
    updatedAt: new Date().toISOString(),
  };
  notify();
  return cases[index];
}

/** Derive dashboard counts from the stored cases. */
export function getCaseSummary(): CaseSummary {
  const now = new Date();
  const pendingStatuses: CaseStatus[] = [
    "Awaiting Upload",
    "Awaiting AI Analysis",
    "AI Review",
    "Dentist Review",
  ];

  return {
    totalCases: cases.length,
    pendingReview: cases.filter((c) => pendingStatuses.includes(c.status))
      .length,
    completed: cases.filter((c) => c.status === "Completed").length,
    casesThisMonth: cases.filter((c) => {
      const created = new Date(c.createdAt);
      return (
        created.getFullYear() === now.getFullYear() &&
        created.getMonth() === now.getMonth()
      );
    }).length,
  };
}

/**
 * Demo Mode: select a demonstration X-ray and attach its bundled static package.
 * Each demo X-ray keeps its own session; switching never copies edits across.
 */
export function loadDemoResults(caseId: string, key?: DemoCaseKey): CaseRecord | undefined {
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1 || cases[index].toothDetection.mode !== "demo") return undefined;
  const current = cases[index];
  const target = key ?? current.activeDemoCase ?? "denpar18";
  const sessions = { ...(current.demoSessions ?? {}) };
  if (!sessions[target]) sessions[target] = buildDemoResults(target);
  cases[index] = {
    ...current,
    demoSessions: sessions,
    activeDemoCase: target,
    demoResults: sessions[target],
    analysisMode: "demo",
    updatedAt: new Date().toISOString(),
  };
  notify();
  return cases[index];
}

export function setAnalysisMode(caseId: string, mode: AnalysisMode): void {
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1) return;
  cases[index] = { ...cases[index], analysisMode: mode, updatedAt: new Date().toISOString() };
  notify();
}

/** Apply a dentist edit to the active demo X-ray only (immutable). */
export function updateDemoResults(
  caseId: string,
  update: (r: DemoResults) => DemoResults,
): void {
  const index = cases.findIndex((c) => c.caseId === caseId);
  const c = index === -1 ? undefined : cases[index];
  if (!c?.demoResults || !c.activeDemoCase) return;
  const next = update(c.demoResults);
  cases[index] = {
    ...c,
    demoResults: next,
    demoSessions: { ...(c.demoSessions ?? {}), [c.activeDemoCase]: next },
    updatedAt: new Date().toISOString(),
  };
  notify();
}

/**
 * Open a bundled demo directly from New Case or the Demo Cases page. Reuses the
 * most recently updated case that already holds saved work for this demo X-ray,
 * otherwise the single demo-only case (created once). Never copies sessions
 * between cases and never approves anything. The case shows the full normal
 * workflow (image review, all steps) with the bundled X-ray as its radiograph.
 */
export function openDemoCase(key: DemoCaseKey): string {
  const imageUrl = DEMO_CASES.find((d) => d.key === key)?.imageUrl ?? null;
  const byRecent = [...cases].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  let target = byRecent.find((c) => c.demoSessions?.[key]) ?? byRecent.find((c) => c.demoOnly);
  if (!target) {
    sequence += 1;
    const caseId = formatCaseId(sequence);
    const now = new Date().toISOString();
    target = {
      id: `case_${caseId}`, caseId, patientReference: "", radiographType: "Periapical (IOPA)",
      notes: "Demo case workspace (bundled DenPAR X-rays).", radiographFile: null, radiographUrl: imageUrl,
      status: "Awaiting AI Analysis", createdAt: now, updatedAt: now,
      imageReview: createEmptyImageReview(), toothDetection: { mode: "demo", startedAt: now, segmentation: null },
      demoOnly: true,
    };
    cases.push(target);
  }
  const i = cases.findIndex((c) => c.caseId === target!.caseId);
  if (cases[i].toothDetection.mode !== "demo") {
    cases[i] = { ...cases[i], toothDetection: { ...cases[i].toothDetection, mode: "demo", startedAt: cases[i].toothDetection.startedAt ?? new Date().toISOString() } };
  }
  loadDemoResults(cases[i].caseId, key); // restores the saved session or builds a fresh one; notifies
  // Point the case's radiograph at the selected demo's bundled X-ray so the
  // image-review step and viewer show the correct image.
  const j = cases.findIndex((c) => c.caseId === target!.caseId);
  if (j !== -1 && cases[j].demoOnly && cases[j].radiographUrl !== imageUrl) {
    cases[j] = { ...cases[j], radiographUrl: imageUrl };
    notify();
  }
  return cases[j].caseId;
}

/**
 * Delete one browser-stored case by its exact Case ID. Returns false (and changes
 * nothing) for unknown or malformed IDs. Demo assets and other cases are untouched.
 */
export function deleteCase(caseId: string): boolean {
  if (typeof caseId !== "string" || !caseId) return false;
  const index = cases.findIndex((c) => c.caseId === caseId);
  if (index === -1) return false;
  const [removed] = cases.splice(index, 1);
  if (removed.radiographUrl?.startsWith("blob:")) URL.revokeObjectURL(removed.radiographUrl);
  notify();
  return true;
}
