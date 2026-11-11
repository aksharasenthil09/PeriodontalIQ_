/**
 * Step-level (bulk) dentist approval. One approval per workflow step approves every eligible tooth;
 * ineligible teeth are never approved silently — they are reported so the dentist can correct them.
 * Pure functions over DemoResults; calculation logic stays in boneLoss.ts.
 */
import { isMeasurementApproved, measureTooth } from "./boneLoss";
import type { DemoResults, LandmarkKind } from "./demoResults";

export type ApprovalStep = "masks" | "landmarks" | "bone" | "measure" | "report";
export type StepStatus = "Pending" | "Approved" | "Needs Review";
export interface StepIssue { toothId: string; reason: string }
export interface StepState { status: StepStatus; issues: StepIssue[]; eligible: string[]; approvedCount: number; total: number }

/** Measurement inputs as they will be once the dentist approves Step 7 (placed axes treated as confirmed). */
export function previewForMeasure(r: DemoResults): DemoResults {
  const axes = Object.fromEntries(Object.entries(r.axes ?? {}).map(([k, a]) => [k, a.source === "none" ? a : { ...a, confirmed: true }]));
  return { ...r, axes };
}

const has = (r: DemoResults, id: string, k: LandmarkKind) => r.landmarks.some((l) => l.toothId === id && l.kind === k);

function toothIssue(r: DemoResults, step: ApprovalStep, id: string): string | null {
  const t = r.teeth.find((x) => x.toothId === id)!;
  if (step === "masks") return t.visible ? null : "mask hidden";
  if (step === "landmarks") {
    const miss = [!has(r, id, "cej") && "CEJ", !has(r, id, "apex") && "root level"].filter(Boolean);
    return miss.length ? `missing ${miss.join(" and ")}` : null;
  }
  if (step === "bone") return has(r, id, "crest") ? null : "missing bone-level point";
  if (step === "measure") {
    if (!t.approved) return "tooth mask not approved";
    if (!r.landmarksApproved[id]) return "landmarks not approved";
    if (!r.crestApproved[id]) return "bone level not approved";
    const a = r.axes?.[id];
    if (!a || a.source === "none") return "tooth axis not placed";
    const m = measureTooth(previewForMeasure(r), id);
    if (!m.ready) return m.blockers.join("; ");
    if (m.mesial?.status !== "ok" && m.distal?.status !== "ok") return "no valid measurement";
    return null;
  }
  return null;
}

function toothApproved(r: DemoResults, step: ApprovalStep, id: string): boolean {
  if (step === "masks") return !!r.teeth.find((t) => t.toothId === id)?.approved;
  if (step === "landmarks") return !!r.landmarksApproved[id];
  if (step === "bone") return !!r.crestApproved[id];
  if (step === "measure") return !!r.axes?.[id]?.confirmed && isMeasurementApproved(r, measureTooth(r, id));
  return false;
}

export function finalSignature(r: DemoResults): string {
  return JSON.stringify(r.teeth.map((t) => [t.toothId, t.approved, !!r.landmarksApproved[t.toothId], !!r.crestApproved[t.toothId], measureTooth(r, t.toothId).signature, r.measurementApproved?.[t.toothId]?.signature ?? null]));
}
export const isFinalApproved = (r: DemoResults) => !!r.finalReportApproval && r.finalReportApproval.signature === finalSignature(r);

export function stepState(r: DemoResults, step: ApprovalStep): StepState {
  const ids = r.teeth.map((t) => t.toothId);
  if (step === "report") {
    const issues: StepIssue[] = [];
    for (const id of ids) {
      const miss = (["masks", "landmarks", "bone", "measure"] as const).filter((s) => !toothApproved(r, s, id));
      if (miss.length) issues.push({ toothId: id, reason: `${miss.map((s) => STEP_NAME[s]).join(", ")} not approved` });
    }
    const ok = isFinalApproved(r);
    const stale = !!r.finalReportApproval && !ok;
    return { status: ok ? "Approved" : issues.length || stale ? "Needs Review" : "Pending", issues: stale ? [{ toothId: "Report", reason: "approval cancelled by later edits" }, ...issues] : issues, eligible: issues.length ? [] : ids, approvedCount: ok ? ids.length : 0, total: ids.length };
  }
  const issues: StepIssue[] = [];
  const eligible: string[] = [];
  let approvedCount = 0;
  for (const id of ids) {
    if (toothApproved(r, step, id)) { approvedCount++; continue; }
    const why = toothIssue(r, step, id);
    if (why) issues.push({ toothId: id, reason: why }); else eligible.push(id);
  }
  if (step === "measure") {
    for (const id of ids) if (r.measurementApproved?.[id] && !toothApproved(r, step, id) && !issues.some((i) => i.toothId === id))
      issues.push({ toothId: id, reason: "earlier approval cancelled by edits — re-approve" });
  }
  const status: StepStatus = approvedCount === ids.length ? "Approved" : issues.length || approvedCount > 0 ? "Needs Review" : "Pending";
  return { status, issues, eligible, approvedCount, total: ids.length };
}

/** Approves every eligible, not-yet-approved tooth for the step. Ineligible teeth are left untouched. */
export function approveStep(r: DemoResults, step: ApprovalStep): DemoResults {
  const { eligible } = stepState(r, step);
  const now = new Date().toISOString();
  if (step === "masks") return { ...r, teeth: r.teeth.map((t) => (eligible.includes(t.toothId) ? { ...t, approved: true } : t)) };
  if (step === "landmarks") return { ...r, landmarksApproved: { ...r.landmarksApproved, ...Object.fromEntries(eligible.map((id) => [id, true])) } };
  if (step === "bone") return { ...r, crestApproved: { ...r.crestApproved, ...Object.fromEntries(eligible.map((id) => [id, true])) } };
  if (step === "measure") {
    const axes = { ...(r.axes ?? {}) };
    for (const id of eligible) axes[id] = { ...axes[id], confirmed: true };
    const next = { ...r, axes };
    const ma = { ...(r.measurementApproved ?? {}) };
    for (const id of eligible) ma[id] = { signature: measureTooth(next, id).signature, approvedAt: now };
    return { ...next, measurementApproved: ma };
  }
  if (!eligible.length) return r;
  return { ...r, finalReportApproval: { signature: finalSignature(r), approvedAt: now } };
}

/** Clears the step's approvals (dentist reopens it). Downstream steps become unapproved via their own checks. */
export function reopenStep(r: DemoResults, step: ApprovalStep): DemoResults {
  if (step === "masks") return { ...r, teeth: r.teeth.map((t) => ({ ...t, approved: false })) };
  if (step === "landmarks") return { ...r, landmarksApproved: {} };
  if (step === "bone") return { ...r, crestApproved: {} };
  if (step === "measure") return { ...r, measurementApproved: {}, axes: Object.fromEntries(Object.entries(r.axes ?? {}).map(([k, a]) => [k, { ...a, confirmed: false }])) };
  return { ...r, finalReportApproval: undefined };
}

export const STEP_NAME: Record<ApprovalStep, string> = { masks: "tooth mask", landmarks: "landmarks", bone: "bone level", measure: "measurement", report: "final report" };
export const STEP_BUTTON: Record<ApprovalStep, string> = {
  masks: "Approve All Tooth Masks", landmarks: "Approve All Landmarks", bone: "Approve All Bone-Level Points",
  measure: "Approve All Measurements", report: "Approve Final Report",
};
