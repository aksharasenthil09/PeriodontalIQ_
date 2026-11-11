/**
 * Patient bone-loss results (proposed contract, not yet confirmed by the Python service).
 * Pure presentation helpers over backend-supplied, already-calculated values only:
 * no fetching, no storage, no geometry, no clinical interpretation.
 */
import { PATIENT_CONTRACT_VERSION } from "./livePatients";

export const NOT_CONNECTED_MESSAGE = "Bone-loss results will be available after local backend integration.";
export const NO_REVIEWED_MESSAGE = "No dentist-reviewed bone-loss measurements are available for this patient.";
export const BONE_LOSS_UNITS = "percent";
export const ALL_TEETH = "all";

export type RadiographReviewStatus = "validated" | "pending_review" | "draft" | "superseded";
export type ToothReviewStatus = "approved" | "pending" | "unavailable";
export type AnatomicalSite = "mesial" | "distal";

export interface ToothBoneLoss {
  /** Backend tooth ID (e.g. local model "T1"); never treated as an FDI number. */
  tooth_id: string;
  /** Dentist-verified anatomical tooth number, if any. */
  anatomical_tooth_number: string | null;
  anatomical_number_verified: boolean;
  root_id: string | null;
  image_left_percent: number | null;
  image_right_percent: number | null;
  /** Explicit dentist-verified anatomical site for each image side; never inferred. */
  image_left_site: AnatomicalSite | null;
  image_right_site: AnatomicalSite | null;
  review_status: ToothReviewStatus;
  unavailable_reason: string | null;
}

export interface RadiographBoneLoss {
  patient_id: string;
  case_id: string;
  visit_id: string;
  radiograph_date: string;
  review_status: RadiographReviewStatus;
  report_id: string | null;
  report_version: number | null;
  review_revision: string | null;
  review_revision_verified: boolean;
  method: string | null;
  units: string | null;
  teeth: ToothBoneLoss[];
}

export interface PatientBoneLossResults {
  contract_version: typeof PATIENT_CONTRACT_VERSION;
  patient_id: string;
  radiographs: RadiographBoneLoss[];
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
export function validDate(d: unknown): d is string {
  if (typeof d !== "string" || !ISO_DATE.test(d)) return false;
  const t = new Date(`${d}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().slice(0, 10) === d;
}

/** Response accepted only when it is this contract and this patient. */
export function acceptResults(data: PatientBoneLossResults | null, patientId: string): PatientBoneLossResults | null {
  if (!data || data.contract_version !== PATIENT_CONTRACT_VERSION || data.patient_id !== patientId || !Array.isArray(data.radiographs)) return null;
  return data;
}

/** Newest first; invalid dates sort last. Original objects are never modified. */
export function sortRadiographs(list: RadiographBoneLoss[]): RadiographBoneLoss[] {
  return [...list].sort((a, b) => {
    const av = validDate(a.radiograph_date), bv = validDate(b.radiograph_date);
    if (av !== bv) return av ? -1 : 1;
    return b.radiograph_date.localeCompare(a.radiograph_date) || a.case_id.localeCompare(b.case_id);
  });
}

export const verifiedNumber = (t: ToothBoneLoss) => (t.anatomical_number_verified && t.anatomical_tooth_number ? t.anatomical_tooth_number : null);
/** Verified number when available, otherwise the backend ID labelled as unverified. */
export const toothLabel = (t: ToothBoneLoss) => verifiedNumber(t) ?? `${t.tooth_id} (unverified number)`;

/** Shown only when the tooth is approved, the radiograph is validated and the value is finite. */
export function displayPercent(r: RadiographBoneLoss, t: ToothBoneLoss, side: "left" | "right"): string {
  const v = side === "left" ? t.image_left_percent : t.image_right_percent;
  if (r.review_status !== "validated" || t.review_status !== "approved" || typeof v !== "number" || !Number.isFinite(v)) return "Not available";
  return `${v.toFixed(2)}%`;
}

export function toothStatusLabel(r: RadiographBoneLoss, t: ToothBoneLoss): string {
  if (t.review_status === "unavailable") return t.unavailable_reason ? `Unavailable — ${t.unavailable_reason}` : "Unavailable";
  if (t.review_status === "pending" || r.review_status !== "validated") return "Pending dentist review";
  return "Approved";
}

export const radiographStatusLabel: Record<RadiographReviewStatus, string> = {
  validated: "Dentist-reviewed", pending_review: "Pending review", draft: "Draft", superseded: "Superseded version",
};

export function filterOptions(list: RadiographBoneLoss[]): string[] {
  const s = new Set<string>();
  list.forEach((r) => r.teeth.forEach((t) => { const n = verifiedNumber(t); if (n) s.add(n); }));
  return [...s].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
}

/** Specific filter matches verified anatomical numbers only, never local detection IDs. */
export const filterTeeth = (r: RadiographBoneLoss, filter: string) =>
  filter === ALL_TEETH ? r.teeth : r.teeth.filter((t) => verifiedNumber(t) === filter);

export const percentagePointChange = (baseline: number, latest: number) => latest - baseline;
export const formatPp = (v: number) => `${v > 0 ? "+" : v < 0 ? "−" : "±"}${Math.abs(v).toFixed(2)} pp`;

interface Obs { date: string; caseId: string; method: string; value: number }
export interface ComparisonRow { toothNumber: string; rootId: string | null; site: AnatomicalSite; baseline: Obs; latest: Obs; change: number }
export interface ComparisonResult { rows: ComparisonRow[]; notes: string[] }

function radiographIssue(r: RadiographBoneLoss, patientId: string): string | null {
  if (r.patient_id !== patientId) return `Case ${r.case_id} belongs to a different patient.`;
  if (!validDate(r.radiograph_date)) return `Case ${r.case_id} has no valid radiograph date.`;
  if (r.review_status !== "validated") return `Case ${r.case_id} is not dentist-reviewed.`;
  if (!r.report_id || !Number.isInteger(r.report_version) || (r.report_version ?? 0) < 1 || !r.review_revision || !r.review_revision_verified) return `Case ${r.case_id} has no identifiable review/report version.`;
  if (r.units !== BONE_LOSS_UNITS || !r.method) return `Case ${r.case_id} has an incompatible measurement method or units.`;
  return null;
}

/** Baseline = earliest, latest = newest eligible observation of the same verified tooth, root and anatomical site. */
export function compareResults(data: PatientBoneLossResults | null, patientId: string, filter = ALL_TEETH): ComparisonResult {
  const ok = acceptResults(data, patientId);
  if (!ok) return { rows: [], notes: [] };
  const notes = new Set<string>();
  const groups = new Map<string, { toothNumber: string; rootId: string | null; site: AnatomicalSite; obs: Obs[] }>();
  const perCase = new Map<string, number>();
  for (const r of ok.radiographs) {
    const issue = radiographIssue(r, patientId);
    if (issue) { notes.add(issue); continue; }
    for (const t of r.teeth) {
      const n = verifiedNumber(t);
      if (!n) { notes.add(`Tooth ${t.tooth_id} in case ${r.case_id} has no verified anatomical number.`); continue; }
      if (filter !== ALL_TEETH && n !== filter) continue;
      if (t.review_status !== "approved") continue;
      for (const [site, v] of [[t.image_left_site, t.image_left_percent], [t.image_right_site, t.image_right_percent]] as const) {
        if (typeof v !== "number" || !Number.isFinite(v)) continue;
        if (!site) { notes.add(`Tooth ${n} in case ${r.case_id} has no verified mesial/distal site; image-left/right is not assumed.`); continue; }
        const key = `${n}|${t.root_id ?? ""}|${site}`;
        perCase.set(`${r.case_id}|${key}`, (perCase.get(`${r.case_id}|${key}`) ?? 0) + 1);
        const g = groups.get(key) ?? { toothNumber: n, rootId: t.root_id, site, obs: [] };
        g.obs.push({ date: r.radiograph_date, caseId: r.case_id, method: r.method!, value: v });
        groups.set(key, g);
      }
    }
  }
  const rows: ComparisonRow[] = [];
  for (const [key, g] of groups) {
    const obs = g.obs.filter((o) => {
      const dup = (perCase.get(`${o.caseId}|${key}`) ?? 0) > 1;
      if (dup) notes.add(`Case ${o.caseId} has more than one measurement for tooth ${g.toothNumber}; none are used.`);
      return !dup;
    }).sort((a, b) => a.date.localeCompare(b.date));
    if (obs.length < 2) continue;
    const baseline = obs[0], latest = obs[obs.length - 1];
    if (baseline.date === latest.date) continue;
    if (baseline.method !== latest.method) { notes.add(`Tooth ${g.toothNumber}: measurement methods differ between visits.`); continue; }
    rows.push({ toothNumber: g.toothNumber, rootId: g.rootId, site: g.site, baseline, latest, change: percentagePointChange(baseline.value, latest.value) });
  }
  rows.sort((a, b) => a.toothNumber.localeCompare(b.toothNumber, undefined, { numeric: true }) || (a.rootId ?? "").localeCompare(b.rootId ?? "") || a.site.localeCompare(b.site));
  return { rows, notes: [...notes] };
}

export function hasReviewedMeasurements(data: PatientBoneLossResults | null): boolean {
  return !!data?.radiographs.some((r) => r.review_status === "validated" && r.teeth.some((t) => t.review_status === "approved" && [t.image_left_percent, t.image_right_percent].some((v) => typeof v === "number" && Number.isFinite(v))));
}
