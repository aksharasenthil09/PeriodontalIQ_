/**
 * Tooth-axis-adjusted bone-loss calculation (research-inspired, experimental).
 * Pure geometry only: no model runs here, nothing is clamped, missing data is never replaced by zero.
 *
 *   Bone loss (%) = 100 × ((B − C) · u) / ((R − C) · u)
 * where C = CEJ, B = bone level, R = root-level candidate, u = unit tooth axis pointing rootward.
 * Each root candidate is evaluated independently; the highest valid percentage per side is selected.
 */
import type { DemoResults, Landmark, LandmarkSite } from "./demoResults";

export interface Pt { x: number; y: number }

/** Tooth axis in original image pixels. angleDeg: direction of u (crown → root), 0° = +x, 90° = +y (down). */
export interface ToothAxis {
  cx: number;
  cy: number;
  angleDeg: number;
  /** pca = unmodified estimate; pca_edited = moved/rotated by dentist; manual = placed by dentist; none = no axis yet. */
  source: "pca" | "pca_edited" | "manual" | "none";
  confirmed: boolean;
  /** Why PCA could not be used (manual placement required). */
  unsuitableReason?: string;
  /** Original PCA estimate, kept separately from dentist edits. */
  pca?: { cx: number; cy: number; angleDeg: number; elongation: number; pixels: number };
}

export interface MeasurementApproval { signature: string; approvedAt: string }

export const MIN_ROOT_PX = 1;

export function axisUnit(a: Pick<ToothAxis, "angleDeg">): Pt {
  const t = (a.angleDeg * Math.PI) / 180;
  return { x: Math.cos(t), y: Math.sin(t) };
}

const finite = (p?: Pt | null): p is Pt => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);
const dot = (a: Pt, b: Pt) => a.x * b.x + a.y * b.y;
const sub = (a: Pt, b: Pt): Pt => ({ x: a.x - b.x, y: a.y - b.y });

export interface CandidateResult {
  label: string;
  landmarkId?: string;
  root: Pt;
  numerator: number;
  denominator: number;
  percent: number | null;
  valid: boolean;
  issues: string[];
}

export interface SideResult {
  side: "mesial" | "distal";
  status: "ok" | "unavailable";
  percent: number | null;
  selected?: CandidateResult;
  candidates: CandidateResult[];
  cej?: Pt;
  bone?: Pt;
  warnings: string[];
  missing: string[];
}

/** Core calculation for one side. Exported for synthetic testing. */
export function computeSide(
  side: "mesial" | "distal",
  cej: Pt | null | undefined,
  bone: Pt | null | undefined,
  roots: Array<{ label: string; p: Pt; landmarkId?: string }>,
  u: Pt,
): SideResult {
  const missing: string[] = [];
  const warnings: string[] = [];
  if (!cej) missing.push(`${side} CEJ`);
  if (!bone) missing.push(`${side} bone level`);
  if (!roots.length) missing.push("root-level point");
  if (missing.length) return { side, status: "unavailable", percent: null, candidates: [], warnings, missing };
  if (!finite(cej) || !finite(bone) || !finite(u)) {
    return { side, status: "unavailable", percent: null, candidates: [], warnings: ["Invalid (non-finite) coordinates."], missing };
  }
  const num = dot(sub(bone, cej), u);
  const candidates: CandidateResult[] = roots.map((r) => {
    const issues: string[] = [];
    if (!finite(r.p)) return { label: r.label, landmarkId: r.landmarkId, root: r.p, numerator: num, denominator: NaN, percent: null, valid: false, issues: ["Invalid root-level coordinates."] };
    const den = dot(sub(r.p, cej), u);
    if (Math.abs(den) < MIN_ROOT_PX) issues.push("Projected root length is zero or near zero — invalid.");
    else if (den < 0) issues.push("Root level is not rootward of the CEJ along the axis — check axis direction.");
    if (num < 0) issues.push("Bone level is not rootward of the CEJ along the axis.");
    const valid = issues.length === 0;
    const percent = valid ? (100 * num) / den : null;
    if (valid && percent !== null) {
      if (num > den) issues.push("Bone level extends beyond the root level.");
      if (percent > 100) issues.push("Percentage exceeds 100% (not clamped).");
    }
    return { label: r.label, landmarkId: r.landmarkId, root: r.p, numerator: num, denominator: den, percent, valid, issues };
  });
  const valid = candidates.filter((c) => c.valid);
  if (!valid.length) {
    return { side, status: "unavailable", percent: null, candidates, cej, bone, warnings: ["No valid root-level candidate."], missing };
  }
  const selected = valid.reduce((a, b) => ((b.percent as number) > (a.percent as number) ? b : a));
  warnings.push(...selected.issues);
  return { side, status: "ok", percent: selected.percent, selected, candidates, cej, bone, warnings, missing };
}

/** Root-level candidates: Model 3 keypoints 5 and 6, plus dentist-placed root points. Keypoint 2 is excluded. */
export function isRootCandidate(l: Landmark): boolean {
  if (l.kind !== "apex") return false;
  if (l.keypointIndex === undefined) return true; // manual or Model 2 candidate
  return l.keypointIndex === 5 || l.keypointIndex === 6;
}

export function rootLabel(l: Landmark): string {
  if (l.keypointIndex !== undefined) return `Keypoint ${l.keypointIndex} (${l.keypointName})`;
  return l.origin === "manual" ? `Manual root point (${Math.round(l.x)}, ${Math.round(l.y)})` : `AI root candidate (${Math.round(l.x)}, ${Math.round(l.y)})`;
}

export interface ToothMeasurement {
  toothId: string;
  ready: boolean;
  blockers: string[];
  mesial?: SideResult;
  distal?: SideResult;
  warnings: string[];
  signature: string;
}

function pick(lms: Landmark[], kind: "cej" | "crest", site: LandmarkSite, warnings: string[]): Pt | null {
  const pts = lms.filter((l) => l.kind === kind && l.site === site);
  if (pts.length > 1) { warnings.push(`More than one ${site} ${kind === "cej" ? "CEJ" : "bone level"} point — remove extras.`); return null; }
  return pts[0] ?? null;
}

export function measurementSignature(r: DemoResults, toothId: string): string {
  const lms = r.landmarks.filter((l) => l.toothId === toothId).map((l) => [l.id, l.kind, l.site, l.x, l.y]);
  const a = r.axes?.[toothId];
  return JSON.stringify([lms, a ? [a.cx, a.cy, a.angleDeg, a.confirmed] : null]);
}

export function measureTooth(r: DemoResults, toothId: string): ToothMeasurement {
  const tooth = r.teeth.find((t) => t.toothId === toothId);
  const axis = r.axes?.[toothId];
  const blockers: string[] = [];
  if (!tooth?.approved) blockers.push("Tooth segmentation not approved");
  if (!r.landmarksApproved[toothId]) blockers.push("CEJ + root not approved");
  if (!r.crestApproved[toothId]) blockers.push("Bone level not approved");
  if (!axis || axis.source === "none") blockers.push("Tooth axis not placed");
  else if (!axis.confirmed) blockers.push("Tooth axis not confirmed");
  const signature = measurementSignature(r, toothId);
  const warnings: string[] = [];
  const lms = r.landmarks.filter((l) => l.toothId === toothId);
  const unsided = lms.filter((l) => (l.kind === "cej" || l.kind === "crest") && l.site !== "mesial" && l.site !== "distal");
  if (unsided.length) warnings.push(`${unsided.length} CEJ/bone point(s) have no mesial/distal side and are not used.`);
  if (blockers.length || !axis) return { toothId, ready: false, blockers, warnings, signature };
  const u = axisUnit(axis);
  const roots = lms.filter(isRootCandidate).map((l) => ({ label: rootLabel(l), p: { x: l.x, y: l.y }, landmarkId: l.id }));
  const side = (s: "mesial" | "distal") => computeSide(s, pick(lms, "cej", s, warnings), pick(lms, "crest", s, warnings), roots, u);
  return { toothId, ready: true, blockers, mesial: side("mesial"), distal: side("distal"), warnings, signature };
}

export function isMeasurementApproved(r: DemoResults, m: ToothMeasurement): boolean {
  const a = r.measurementApproved?.[m.toothId];
  return !!a && m.ready && a.signature === m.signature;
}

/** Project a point onto the axis line through the CEJ: C + ((P − C)·u) u. */
export function projectFrom(c: Pt, p: Pt, u: Pt): Pt {
  const t = dot(sub(p, c), u);
  return { x: c.x + t * u.x, y: c.y + t * u.y };
}
