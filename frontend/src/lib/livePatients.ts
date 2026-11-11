/**
 * PROPOSED patient-record contracts (contract_version "proposed_patients_v1").
 * No endpoint exists yet: nothing here fetches, stores or persists data.
 * Patient IDs are pseudonymous and always distinct from Case IDs.
 */

export const PATIENT_CONTRACT_VERSION = "proposed_patients_v1";

export type ImageSide = "image_left" | "image_right";
export type ReviewStatusLabel = "not_reviewed" | "in_review" | "approved" | "unknown";

export interface PatientCase {
  case_id: string;
  patient_id: string;
  visit_id: string;
  radiograph_available: boolean;
  review_status: ReviewStatusLabel;
  report_ids: string[];
}

export interface Visit {
  visit_id: string;
  patient_id: string;
  visit_date: string | null; // YYYY-MM-DD or explicitly not recorded
  cases: PatientCase[];
}

export interface Patient {
  patient_id: string;
  created_at: string;
  permanent: boolean;
}

export interface PatientSearchResult {
  patient_id: string;
  visit_count: number;
  case_count: number;
  latest_visit_date: string | null;
}

export interface PatientCaseHistory {
  contract_version: typeof PATIENT_CONTRACT_VERSION;
  patient: Patient;
  visits: Visit[];
}

export interface LongitudinalMeasurementPoint {
  patient_id: string;
  visit_id: string;
  visit_date: string;
  case_id: string;
  report_id: string;
  report_version: number;
  report_status: "validated" | "draft" | "superseded" | "deleted";
  tooth_id: string;
  root_id: string | null;
  image_side: ImageSide;
  method: string;
  units: string;
  review_revision: string;
  review_revision_verified: boolean;
  anatomical_correspondence_verified: boolean;
  value: number;
}

export interface LongitudinalComparison {
  contract_version: typeof PATIENT_CONTRACT_VERSION;
  patient_id: string;
  points: LongitudinalMeasurementPoint[];
}

const IDENTIFYING_KEYS = /^(name|first_?name|last_?name|full_?name|dob|date_?of_?birth|birth_?date|phone|mobile|email|address|ssn|aadhaar|national_?id)$/i;

/** Returns the identifying keys found anywhere in a payload (must be empty before use). */
export function identifyingFields(value: unknown, path = ""): string[] {
  if (!value || typeof value !== "object") return [];
  return Object.entries(value as Record<string, unknown>).flatMap(([k, v]) => {
    const p = path ? `${path}.${k}` : k;
    return [...(IDENTIFYING_KEYS.test(k) ? [p] : []), ...identifyingFields(v, p)];
  });
}

/** Session-only placeholder shown until the backend assigns the real Patient ID. Never persisted. */
export function provisionalPatientId(random: () => number = Math.random): string {
  const s = Math.floor(random() * 0xffffff).toString(16).toUpperCase().padStart(6, "0");
  return `PROVISIONAL-${s}`;
}

export function isProvisionalPatientId(id: string): boolean {
  return /^PROVISIONAL-/.test(id);
}

/** Pseudonymous ID format accepted for search: letters, digits, dash, underscore. Not a Case ID. */
export function patientIdIssue(id: string): string | null {
  const t = id.trim();
  if (!t) return "Enter a Patient ID.";
  if (!/^[A-Za-z0-9_-]{3,64}$/.test(t)) return "Patient IDs use only letters, numbers, dashes or underscores.";
  if (isProvisionalPatientId(t)) return "Provisional IDs are not registered patients.";
  if (/^(PIQ-\d+|api_)/i.test(t)) return "This looks like a Case ID, not a Patient ID.";
  return null;
}

export function todayIso(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

export function visitDateIssue(date: string, now = new Date()): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Enter a valid visit date.";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime()) || todayIso(d) !== date) return "Enter a valid visit date.";
  if (date > todayIso(now)) return "Visit date cannot be in the future.";
  return null;
}

/** Case-insensitive prefix filter over backend search results; malformed entries are dropped. */
export function filterPatients(results: PatientSearchResult[], query: string): PatientSearchResult[] {
  const q = query.trim().toLowerCase();
  return results.filter((r) => typeof r?.patient_id === "string" && r.patient_id && r.patient_id.toLowerCase().startsWith(q));
}

/**
 * Validates a backend history for exactly one patient. Returns null when anything
 * belongs to another patient, is duplicated, carries identifying fields, or is malformed.
 * Result is deeply frozen and visits are sorted chronologically (input untouched).
 */
export function validatePatientHistory(raw: unknown, patientId: string): PatientCaseHistory | null {
  if (!raw || typeof raw !== "object" || identifyingFields(raw).length) return null;
  const h = raw as PatientCaseHistory;
  if (h.contract_version !== PATIENT_CONTRACT_VERSION || h.patient?.patient_id !== patientId || typeof h.patient.permanent !== "boolean" || typeof h.patient.created_at !== "string" || !Array.isArray(h.visits)) return null;
  const visitIds = new Set<string>(); const caseIds = new Set<string>();
  for (const v of h.visits) {
    if (!v || v.patient_id !== patientId || typeof v.visit_id !== "string" || !v.visit_id.trim() || visitIds.has(v.visit_id) || (v.visit_date !== null && (typeof v.visit_date !== "string" || visitDateIssue(v.visit_date, new Date(8.64e15)))) || !Array.isArray(v.cases)) return null;
    visitIds.add(v.visit_id);
    for (const c of v.cases) {
      if (typeof c?.case_id !== "string" || !c.case_id.trim() || c.case_id === patientId || c.patient_id !== patientId || c.visit_id !== v.visit_id || caseIds.has(c.case_id) || typeof c.radiograph_available !== "boolean" || !["not_reviewed", "in_review", "approved", "unknown"].includes(c.review_status) || !Array.isArray(c.report_ids) || c.report_ids.some((id) => typeof id !== "string" || !id.trim()) || new Set(c.report_ids).size !== c.report_ids.length) return null;
      caseIds.add(c.case_id);
    }
  }
  const visits = [...h.visits].sort((a, b) => (a.visit_date ?? "9999").localeCompare(b.visit_date ?? "9999") || a.visit_id.localeCompare(b.visit_id))
    .map((v) => Object.freeze({ ...v, cases: Object.freeze(v.cases.map((c) => Object.freeze({ ...c, report_ids: Object.freeze([...c.report_ids]) }))) }));
  return Object.freeze({ contract_version: h.contract_version, patient: Object.freeze({ ...h.patient }), visits: Object.freeze(visits) }) as unknown as PatientCaseHistory;
}

/** Adds a new visit without touching earlier ones; rejects overwrites and cross-patient visits. */
export function appendVisit(history: PatientCaseHistory, visit: Visit): PatientCaseHistory | null {
  const p = history.patient.patient_id;
  if (visit.patient_id !== p || history.visits.some((v) => v.visit_id === visit.visit_id)) return null;
  const existing = new Set(history.visits.flatMap((v) => v.cases.map((c) => c.case_id)));
  if (visit.cases.some((c) => existing.has(c.case_id))) return null;
  return validatePatientHistory({ ...history, visits: [...history.visits, visit] }, p);
}

export interface TrendSelection {
  toothId: string;
  rootId: string | null;
  imageSide: ImageSide;
  baselineVisitId: string;
  followUpVisitIds: string[];
}

export interface TrendResult {
  eligible: boolean;
  issues: string[];
  baseline: LongitudinalMeasurementPoint | null;
  changes: Array<{ point: LongitudinalMeasurementPoint; change: number }>;
}

function pointIssue(p: LongitudinalMeasurementPoint, patientId: string): string | null {
  if (p.patient_id !== patientId) return `Case ${p.case_id} belongs to another patient.`;
  if (p.report_status !== "validated") return `Report ${p.report_id} v${p.report_version} is ${p.report_status}.`;
  if (!Number.isFinite(p.value)) return `Report ${p.report_id} v${p.report_version} has no valid value.`;
  if (!p.review_revision || !p.review_revision_verified) return `Review revision for ${p.case_id} is not verified.`;
  if (!p.anatomical_correspondence_verified) return `Anatomical correspondence for ${p.case_id} is not verified.`;
  return null;
}

/** Only simple differences between validated, compatible backend values. No clinical interpretation. */
export function trendComparison(data: LongitudinalComparison | null, sel: TrendSelection): TrendResult {
  const fail = (issues: string[]): TrendResult => ({ eligible: false, issues, baseline: null, changes: [] });
  if (!data || data.contract_version !== PATIENT_CONTRACT_VERSION) return fail(["No validated backend measurements are available."]);
  if (!sel.followUpVisitIds.length) return fail(["Select at least one follow-up visit."]);
  if (sel.followUpVisitIds.includes(sel.baselineVisitId)) return fail(["Baseline and follow-up visits must differ."]);
  const pick = (visitId: string) => data.points.filter((p) => p.visit_id === visitId && p.tooth_id === sel.toothId && p.root_id === sel.rootId && p.image_side === sel.imageSide);
  const issues: string[] = [];
  const one = (visitId: string) => {
    const m = pick(visitId);
    if (m.length !== 1) { issues.push(m.length ? `Visit ${visitId} has more than one matching report version.` : `Visit ${visitId} has no matching measurement.`); return null; }
    const i = pointIssue(m[0], data.patient_id); if (i) { issues.push(i); return null; }
    return m[0];
  };
  const baseline = one(sel.baselineVisitId);
  const follow = sel.followUpVisitIds.map(one);
  if (issues.length || !baseline) return fail(issues);
  for (const f of follow as LongitudinalMeasurementPoint[]) {
    if (f.method !== baseline.method) issues.push(`Measurement method differs in ${f.case_id}.`);
    if (f.units !== baseline.units) issues.push(`Units differ in ${f.case_id}.`);
    if (f.case_id === baseline.case_id) issues.push(`Case ${f.case_id} cannot be compared with itself.`);
    if (f.visit_date <= baseline.visit_date) issues.push(`Follow-up ${f.visit_id} is not after the baseline visit.`);
  }
  if (issues.length) return fail(issues);
  const sorted = (follow as LongitudinalMeasurementPoint[]).sort((a, b) => a.visit_date.localeCompare(b.visit_date));
  return { eligible: true, issues: [], baseline, changes: sorted.map((point) => ({ point, change: point.value - baseline.value })) };
}

export type PatientMode = "new" | "existing";

/**
 * New Case submission gate. Existing-patient analysis is blocked until backend lookup
 * exists, so an unverified Patient ID can never be linked. Radiograph date is required.
 * Nothing here adds fields to the inference request.
 */
export function newCaseSubmissionIssue(input: { mode: PatientMode; patientId: string; radiographDate: string; patientLookupAvailable?: boolean }, now = new Date()): string | null {
  const d = visitDateIssue(input.radiographDate, now);
  if (d) return d === "Enter a valid visit date." ? "Enter the radiograph date." : "Radiograph date cannot be in the future.";
  if (input.mode === "existing") {
    const p = patientIdIssue(input.patientId);
    if (p) return p;
    if (!input.patientLookupAvailable) return "Patient lookup pending local backend integration. Analysis for an existing patient is disabled.";
  }
  return null;
}
