/**
 * Static demo packages (DenPAR research samples). Files are precomputed offline
 * Model 1 / Model 2 / Model 3 outputs bundled with the app. Nothing here runs a model.
 * Coordinates are original-image pixels of each case's own X-ray.
 */
import case1Model1 from "./demo/model1_predictions.json";
import case1Model2 from "./demo/model2_landmark_candidates.json";
import case18 from "./demo/case_18/predictions.json";
import case51 from "./demo/case_51/predictions.json";
import case150 from "./demo/case_150/predictions.json";
import m3case18 from "./demo/case_18/model3_predictions.json";
import m3case51 from "./demo/case_51/model3_predictions.json";
import m3case150 from "./demo/case_150/model3_predictions.json";

import type { MeasurementApproval, ToothAxis } from "./boneLoss";
import xray1 from "@/assets/demo/demo_xray.jpg";
import c1t1 from "@/assets/demo/T1_overlay.png";
import c1t2 from "@/assets/demo/T2_overlay.png";
import c1t3 from "@/assets/demo/T3_overlay.png";
import xray18 from "@/assets/demo/case_18/18.jpg";
import c18t1 from "@/assets/demo/case_18/T1_overlay.png";
import c18t2 from "@/assets/demo/case_18/T2_overlay.png";
import c18t3 from "@/assets/demo/case_18/T3_overlay.png";
import xray51 from "@/assets/demo/case_51/51.jpg";
import c51t1 from "@/assets/demo/case_51/T1_overlay.png";
import c51t2 from "@/assets/demo/case_51/T2_overlay.png";
import c51t3 from "@/assets/demo/case_51/T3_overlay.png";
import xray150 from "@/assets/demo/case_150/150.jpg";
import c150t1 from "@/assets/demo/case_150/T1_overlay.png";
import c150t2 from "@/assets/demo/case_150/T2_overlay.png";
import c150t3 from "@/assets/demo/case_150/T3_overlay.png";

export type DemoCaseKey = "denpar18" | "denpar51" | "denpar150" | "denpar1";
/** model2 = experimental CEJ/apex candidates (DenPAR 1); model3 = pretrained keypoint model. */
export type LandmarkModel = "model2" | "model3";

interface Point { x: number; y: number; score: number }
interface SourceTooth {
  tooth_id: string;
  confidence: number;
  bbox: number[];
  cej_candidates: Point[];
  apex_candidates: Point[];
}

/** Raw Model 3 keypoint exactly as in model3_predictions.json (all 11 kept). */
export interface Model3Keypoint {
  index: number; name: string; x: number; y: number; confidence: number; valid: boolean;
}
export interface Model3Detection {
  detection_id: string;
  class: string;
  class_confidence: number;
  bbox: number[];
  landmarks: Model3Keypoint[];
  matched_model1_tooth: string | null;
  matching_iou: number;
}

interface DemoCaseDef {
  key: DemoCaseKey;
  label: string;
  width: number;
  height: number;
  imageUrl: string;
  overlays: Record<string, string>;
  teeth: SourceTooth[];
  /** Teeth shown in the workflow, in the order given by the package. */
  selectedTeeth: string[];
  landmarkModel: LandmarkModel;
  model3Detections?: Model3Detection[];
}

/** DenPAR 1 ships as two separate files; merge them into the common shape. */
const case1Teeth: SourceTooth[] = case1Model1.teeth.map((t) => {
  const lm = case1Model2.teeth.find((m) => m.tooth_id === t.tooth_id);
  return { ...t, cej_candidates: lm?.cej_candidates ?? [], apex_candidates: lm?.apex_candidates ?? [] };
});

export const DEMO_CASES: DemoCaseDef[] = [
  { key: "denpar1", label: "DenPAR 1 — Existing backup demonstration", width: case1Model1.image_width, height: case1Model1.image_height,
    imageUrl: xray1, overlays: { T1: c1t1, T2: c1t2, T3: c1t3 }, teeth: case1Teeth, selectedTeeth: ["T3", "T2", "T1"], landmarkModel: "model2" },
  { key: "denpar18", label: "DenPAR 18 — Anterior teeth", width: case18.image_width, height: case18.image_height,
    imageUrl: xray18, overlays: { T1: c18t1, T2: c18t2, T3: c18t3 }, teeth: case18.teeth, selectedTeeth: case18.selected_demo_teeth,
    landmarkModel: "model3", model3Detections: m3case18.detections },
  { key: "denpar51", label: "DenPAR 51 — Three-tooth demonstration", width: case51.image_width, height: case51.image_height,
    imageUrl: xray51, overlays: { T1: c51t1, T2: c51t2, T3: c51t3 }, teeth: case51.teeth, selectedTeeth: case51.selected_demo_teeth,
    landmarkModel: "model3", model3Detections: m3case51.detections },
  { key: "denpar150", label: "DenPAR 150 — Posterior molars", width: case150.image_width, height: case150.image_height,
    imageUrl: xray150, overlays: { T1: c150t1, T2: c150t2, T3: c150t3 }, teeth: case150.teeth, selectedTeeth: case150.selected_demo_teeth,
    landmarkModel: "model3", model3Detections: m3case150.detections },
];

export const DEFAULT_DEMO_CASE: DemoCaseKey = "denpar18";

export function getDemoCase(key: DemoCaseKey): DemoCaseDef {
  return DEMO_CASES.find((c) => c.key === key) ?? DEMO_CASES[0];
}

export function isDemoCaseKey(v: unknown): v is DemoCaseKey {
  return DEMO_CASES.some((c) => c.key === v);
}

/** cej = CEJ; apex = root apex / root level; crest = alveolar bone level. */
export type LandmarkKind = "cej" | "apex" | "crest";
export type LandmarkSite = "mesial" | "distal" | "central";
/** ai = unmodified AI candidate; ai_edited = moved by dentist; manual = placed by dentist. */
export type LandmarkOrigin = "ai" | "ai_edited" | "manual";

export interface Landmark {
  id: string;
  toothId: string;
  kind: LandmarkKind;
  x: number;
  y: number;
  origin: LandmarkOrigin;
  /** AI score/confidence, only for AI-origin points. Not a measure of clinical accuracy. */
  score?: number;
  /** Which model produced the AI point. */
  model?: LandmarkModel;
  site?: LandmarkSite;
  /** Original Model 3 keypoint index and detection. */
  keypointIndex?: number;
  keypointName?: string;
  detectionId?: string;
}

export interface DemoTooth {
  toothId: string;
  confidence: number;
  bbox: [number, number, number, number];
  overlayUrl: string;
  visible: boolean;
  approved: boolean;
}

export interface DemoResults {
  caseKey: DemoCaseKey;
  loadedAt: string;
  imageUrl: string;
  imageWidth: number;
  imageHeight: number;
  landmarkModel: LandmarkModel;
  teeth: DemoTooth[];
  landmarks: Landmark[];
  /** Selected teeth with no verified Model 3 association (manual review required). */
  associationUnavailable: string[];
  /** All raw Model 3 detections incl. all 11 keypoints and unmatched detections (never displayed as clinical landmarks). */
  model3Raw?: Model3Detection[];
  /** Dentist approval of CEJ + root per tooth. Never set automatically. */
  landmarksApproved: Record<string, boolean>;
  /** Dentist approval of bone level per tooth. Never set automatically. */
  crestApproved: Record<string, boolean>;
  /** Tooth axis per tooth (PCA estimate + dentist edits). Never auto-confirmed. */
  axes?: Record<string, ToothAxis>;
  /** Dentist approval of the bone-loss measurement, bound to the exact inputs it was approved on. */
  measurementApproved?: Record<string, MeasurementApproval>;
  /** Reviewer-entered report fields (no patient-identifying data). */
  reportReviewer?: string;
  reportComment?: string;
  /** Dentist approval of the final report, bound to the approval state it was given on. */
  finalReportApproval?: { signature: string; approvedAt: string };
}

let counter = 0;
export function newLandmarkId(): string {
  counter += 1;
  return `lm_${Date.now().toString(36)}_${counter}`;
}

function parseKeypointName(name: string): { kind: LandmarkKind; site: LandmarkSite } | null {
  const m = /^(CEJ|BoneLevel|RootLevel)_(mesial|distal|central)$/.exec(name);
  if (!m) return null; // unidentified keypoints (Keypoint_7 …) are never clinical landmarks
  const kind: LandmarkKind = m[1] === "CEJ" ? "cej" : m[1] === "BoneLevel" ? "crest" : "apex";
  return { kind, site: m[2] as LandmarkSite };
}

export function buildDemoResults(key: DemoCaseKey = DEFAULT_DEMO_CASE): DemoResults {
  const def = getDemoCase(key);
  const source = def.selectedTeeth
    .map((id) => def.teeth.find((t) => t.tooth_id === id))
    .filter((t): t is SourceTooth => !!t);
  const teeth: DemoTooth[] = source.map((t) => ({
    toothId: t.tooth_id,
    confidence: t.confidence,
    bbox: t.bbox as [number, number, number, number],
    overlayUrl: def.overlays[t.tooth_id],
    visible: true,
    approved: false,
  }));

  const landmarks: Landmark[] = [];
  const associationUnavailable: string[] = [];
  if (def.landmarkModel === "model2") {
    for (const t of source) {
      for (const p of t.cej_candidates)
        landmarks.push({ id: newLandmarkId(), toothId: t.tooth_id, kind: "cej", x: p.x, y: p.y, origin: "ai", score: p.score, model: "model2" });
      for (const p of t.apex_candidates)
        landmarks.push({ id: newLandmarkId(), toothId: t.tooth_id, kind: "apex", x: p.x, y: p.y, origin: "ai", score: p.score, model: "model2" });
    }
  } else {
    for (const t of source) {
      // Only detections explicitly matched to this Model 1 tooth; unmatched ones are never assigned.
      const dets = (def.model3Detections ?? []).filter((d) => d.matched_model1_tooth === t.tooth_id);
      if (!dets.length) associationUnavailable.push(t.tooth_id);
      for (const d of dets)
        for (const k of d.landmarks) {
          const parsed = k.valid ? parseKeypointName(k.name) : null;
          if (!parsed) continue;
          landmarks.push({
            id: newLandmarkId(), toothId: t.tooth_id, kind: parsed.kind, site: parsed.site,
            x: k.x, y: k.y, origin: "ai", score: k.confidence, model: "model3",
            keypointIndex: k.index, keypointName: k.name, detectionId: d.detection_id,
          });
        }
    }
  }

  const flags = Object.fromEntries(teeth.map((t) => [t.toothId, false]));
  return {
    caseKey: key,
    loadedAt: new Date().toISOString(),
    imageUrl: def.imageUrl,
    imageWidth: def.width,
    imageHeight: def.height,
    landmarkModel: def.landmarkModel,
    teeth,
    landmarks,
    associationUnavailable,
    model3Raw: def.model3Detections,
    landmarksApproved: { ...flags },
    crestApproved: { ...flags },
    axes: {},
    measurementApproved: {},
  };
}

/** A stored session is reusable only if it was built from the case's current landmark source. */
export function isSessionCurrent(r: Partial<DemoResults>, key: DemoCaseKey): boolean {
  return r.landmarkModel === getDemoCase(key).landmarkModel || (!r.landmarkModel && key === "denpar1");
}

/** Re-attach bundled assets after restoring from local storage (URLs change between builds). */
export function rehydrateDemoResults(r: DemoResults): DemoResults {
  const def = getDemoCase(r.caseKey);
  return {
    ...r,
    imageUrl: def.imageUrl,
    imageWidth: def.width,
    imageHeight: def.height,
    landmarkModel: def.landmarkModel,
    associationUnavailable: r.associationUnavailable ?? [],
    axes: r.axes ?? {},
    measurementApproved: r.measurementApproved ?? {},
    model3Raw: def.model3Detections,
    teeth: r.teeth.map((t) => ({ ...t, overlayUrl: def.overlays[t.toothId] })),
  };
}

/** Requirements for a measurement on one tooth: ≥1 CEJ, root and bone level, all approved. */
export function measurementReadiness(r: DemoResults, toothId: string) {
  const has = (k: LandmarkKind) => r.landmarks.some((l) => l.toothId === toothId && l.kind === k);
  const tooth = r.teeth.find((t) => t.toothId === toothId);
  return {
    toothApproved: !!tooth?.approved,
    cej: has("cej"),
    apex: has("apex"),
    crest: has("crest"),
    landmarksApproved: !!r.landmarksApproved[toothId],
    crestApproved: !!r.crestApproved[toothId],
  };
}
