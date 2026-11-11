/**
 * Builds the report data from the currently selected demo session only.
 * Reports only what the app actually records — no invented history or timestamps.
 */
import { buildDemoResults, getDemoCase, type DemoResults, type LandmarkKind } from "./demoResults";
import { isFinalApproved } from "./stepApproval";
import { isMeasurementApproved, measureTooth, type SideResult, type ToothMeasurement } from "./boneLoss";

export const REPORT_DISCLAIMER =
  "PeriodontalIQ is an experimental research prototype. Its AI-generated landmarks and quantitative measurements have not been clinically validated. Results require qualified dental professional review and must not be used independently for diagnosis or treatment planning.";

export const METHODOLOGY =
  "Bone-loss percentages are calculated using a tooth-axis-adjusted geometric ratio between CEJ-to-bone-level and CEJ-to-root-level distances. Landmark positions are proposed by an AI model or entered by a reviewer, and may be manually corrected. The measurements are experimental and require professional review.";

export interface SideCell { text: string; root: string; note?: string }
export interface ToothRow {
  toothId: string;
  mesial: SideCell;
  distal: SideCell;
  segmentation: string;
  landmarksAxis: string;
  measurement: string;
  warnings: string[];
  fullyApproved: boolean;
  history: { ai: number; moved: number; manual: number; deleted: number; byKind: string };
  measurementApprovedAt?: string;
}

export interface ReportSummary {
  caseKey: string;
  caseLabel: string;
  landmarkSource: string;
  rows: ToothRow[];
  approved: boolean;
  /** Every tooth has all step approvals (final report approval still required for "approved"). */
  stepsComplete: boolean;
  measurements: ToothMeasurement[];
}

const KIND: Record<LandmarkKind, string> = { cej: "CEJ", apex: "Root", crest: "Bone" };

function sideCell(m: ToothMeasurement, s: SideResult | undefined, approved: boolean, manualIncomplete: boolean): SideCell {
  if (!m.ready || !s) {
    return { text: manualIncomplete ? "Measurement unavailable — Manual annotation incomplete" : "Unavailable", root: "—", note: m.blockers.join("; ") };
  }
  if (s.status !== "ok" || s.percent === null || !s.selected) {
    const why = [...(s.missing.length ? [`missing ${s.missing.join(", ")}`] : []), ...s.warnings, ...s.candidates.flatMap((c) => c.issues)];
    return { text: manualIncomplete && s.missing.length ? "Measurement unavailable — Manual annotation incomplete" : "Unavailable", root: "—", note: why.join("; ") || "No valid calculation" };
  }
  return {
    text: `${s.percent.toFixed(2)}% (${approved ? "Dentist Approved" : "Calculated — Pending Dentist Approval"})`,
    root: s.selected.label,
    note: s.warnings.length ? s.warnings.join("; ") : undefined,
  };
}

export function buildReportSummary(r: DemoResults): ReportSummary {
  const def = getDemoCase(r.caseKey);
  const original = buildDemoResults(r.caseKey); // the unedited AI package, for counting deletions
  const measurements: ToothMeasurement[] = [];
  const rows = r.teeth.map((t) => {
    const m = measureTooth(r, t.toothId);
    measurements.push(m);
    const approved = isMeasurementApproved(r, m);
    const axis = r.axes?.[t.toothId];
    const lmOk = !!r.landmarksApproved[t.toothId] && !!r.crestApproved[t.toothId] && !!axis?.confirmed;
    const manualIncomplete = (r.associationUnavailable ?? []).includes(t.toothId);
    const lms = r.landmarks.filter((l) => l.toothId === t.toothId);
    const origAi = original.landmarks.filter((l) => l.toothId === t.toothId);
    const remainingAi = lms.filter((l) => l.origin !== "manual").length;
    const kinds = (["cej", "crest", "apex"] as LandmarkKind[]).map((k) => {
      const ks = lms.filter((l) => l.kind === k);
      return `${KIND[k]}: ${ks.filter((l) => l.origin === "ai").length} AI / ${ks.filter((l) => l.origin === "ai_edited").length} moved / ${ks.filter((l) => l.origin === "manual").length} manual`;
    }).join("; ");
    const warnings = [...m.warnings];
    if (manualIncomplete) warnings.push("No verified AI landmark association — manual annotation required.");
    if (axis?.unsuitableReason) warnings.push(`Axis: ${axis.unsuitableReason}`);
    if (axis && axis.source !== "none") warnings.push(`Axis source: ${axis.source === "pca" ? "PCA estimate (unedited)" : axis.source === "pca_edited" ? "PCA estimate, adjusted by reviewer" : "placed manually"}`);
    const stale = !!r.measurementApproved?.[t.toothId] && !approved;
    if (stale) warnings.push("Earlier measurement approval invalidated by later edits.");
    return {
      toothId: t.toothId,
      mesial: sideCell(m, m.mesial, approved, manualIncomplete),
      distal: sideCell(m, m.distal, approved, manualIncomplete),
      segmentation: t.approved ? "Approved" : "Not approved",
      landmarksAxis: lmOk ? "Landmarks approved, axis confirmed" : [
        r.landmarksApproved[t.toothId] ? "CEJ + root approved" : "CEJ + root pending",
        r.crestApproved[t.toothId] ? "bone level approved" : "bone level pending",
        axis?.confirmed ? "axis confirmed" : "axis pending",
      ].join(", "),
      measurement: approved ? "Dentist Approved" : m.ready ? "Pending Dentist Approval" : "Unavailable",
      warnings,
      fullyApproved: t.approved && lmOk && approved,
      history: { ai: lms.filter((l) => l.origin === "ai").length, moved: lms.filter((l) => l.origin === "ai_edited").length, manual: lms.filter((l) => l.origin === "manual").length, deleted: Math.max(0, origAi.length - remainingAi), byKind: kinds },
      measurementApprovedAt: approved ? r.measurementApproved?.[t.toothId]?.approvedAt : undefined,
    } satisfies ToothRow;
  });
  return {
    caseKey: r.caseKey,
    caseLabel: def.label,
    landmarkSource: r.landmarkModel === "model3" ? "Model 3 (pretrained keypoint model), matched to Model 1 teeth" : "Model 2 experimental CEJ/root candidates; bone level entered manually",
    rows,
    stepsComplete: rows.length > 0 && rows.every((x) => x.fullyApproved),
    approved: rows.length > 0 && rows.every((x) => x.fullyApproved) && isFinalApproved(r),
    measurements,
  };
}
