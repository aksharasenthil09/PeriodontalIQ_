import { validatePythonMeasurements, type MeasurementContext, type PythonMeasurement, type MeasurementSide } from "./liveMeasurements";

/** Proposed only: these fields do not describe an existing endpoint. */
export interface PythonReport {
  case_id: string;
  report_id: string;
  version: number;
  created_at: string;
  review_draft_id: string;
  review_version: string;
  measurement_fingerprint: string;
  report_fingerprint: string;
  approval: { status: "approved" | "pending" | "revoked"; reviewer_id: string | null; approved_at: string | null; permanent: boolean };
  status: "saved" | "withdrawn";
  validation_status: "validated" | "invalid";
  source_image: { reference: string; fingerprint: string };
  annotated_image: { reference: string } | null;
  measurement_method: string;
  measurements: PythonMeasurement[];
  landmark_summary: { tooth_id: string; corrections: number; review_status: string }[];
  validation_warnings: string[];
  models: { name: string; checkpoint: string }[];
  audit_events: { event_id: string; action: string; timestamp: string }[];
  pdf: { available: boolean; reference: string | null };
}
export interface PythonReportHistory { contract_version: "proposed_reports_v1"; case_id: string; reports: PythonReport[] }
/** Confirmed backend manifest/snapshots must be supplied by the future adapter.
 * Never compare historical anatomy against the current editor's unsaved state. */
export interface ReportValidationContext {
  caseId: string;
  manifests: Record<string, { version: number; reportFingerprint: string; measurementFingerprint: string; snapshot: MeasurementContext }>;
}
export interface ReportHistory { reports: readonly PythonReport[]; warnings: string[] }
const object = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const text = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const timestamp = (v: unknown): v is string => text(v) && /^\d{4}-\d{2}-\d{2}T/.test(v) && Number.isFinite(Date.parse(v));
const strings = (v: unknown): v is string[] => Array.isArray(v) && v.every(item => typeof item === "string");
export function validateReportHistory(payload: unknown, context: ReportValidationContext): ReportHistory {
  const output: { reports: PythonReport[]; warnings: string[] } = { reports: [], warnings: [] };
  if (payload === null || payload === undefined) return output;
  if (!object(payload) || payload.contract_version !== "proposed_reports_v1" || payload.case_id !== context.caseId || !Array.isArray(payload.reports)) return { reports: [], warnings: ["Report history contract or Case ID is invalid."] };
  for (const value of payload.reports) {
    if (!object(value)) { output.warnings.push("Invalid report record."); continue; }
    const issues: string[] = [];
    const id = text(value.report_id) ? value.report_id : "Unknown report";
    const manifest = context.manifests[id];
    if (value.case_id !== context.caseId) issues.push("Case ID mismatch.");
    if (!text(value.report_id) || !Number.isSafeInteger(value.version) || Number(value.version) < 1) issues.push("Backend-assigned report ID or version missing.");
    if (payload.reports.filter(item => object(item) && (item.report_id === value.report_id || item.version === value.version)).length > 1) issues.push("Duplicate report ID or version.");
    if (!manifest || manifest.version !== value.version || !text(value.report_fingerprint) || value.report_fingerprint !== manifest.reportFingerprint || !text(value.measurement_fingerprint) || value.measurement_fingerprint !== manifest.measurementFingerprint) issues.push("Backend report manifest is missing, stale, or mismatched.");
    if (!timestamp(value.created_at) || !text(value.review_draft_id) || !text(value.review_version)) issues.push("Creation timestamp or saved review reference missing.");
    if (!object(value.source_image) || !text(value.source_image.reference) || !text(value.source_image.fingerprint)) issues.push("Source-image reference missing.");
    if (value.annotated_image !== null && (!object(value.annotated_image) || !text(value.annotated_image.reference))) issues.push("Annotated-image reference invalid.");
    if (!object(value.approval) || !["approved", "pending", "revoked"].includes(String(value.approval.status)) || typeof value.approval.permanent !== "boolean") issues.push("Approval provenance missing.");
    else if (value.approval.status === "approved" && (!value.approval.permanent || !text(value.approval.reviewer_id) || !timestamp(value.approval.approved_at))) issues.push("Permanent approval provenance missing.");
    if (value.validation_status !== "validated" || !strings(value.validation_warnings)) issues.push("Report validation unavailable.");
    if (value.status !== "saved" && value.status !== "withdrawn") issues.push("Unsupported report status.");
    if (!text(value.measurement_method) || !Array.isArray(value.measurements)) issues.push("Measurement method or records missing.");
    if (manifest) {
      const snapshot = manifest.snapshot;
      if (snapshot.caseId !== context.caseId || snapshot.currentReview?.draftId !== value.review_draft_id || snapshot.currentReview?.version !== value.review_version) issues.push("Saved review snapshot mismatch.");
      const measurements = validatePythonMeasurements({ contract_version: "proposed_v1", case_id: value.case_id, measurements: value.measurements }, snapshot);
      issues.push(...measurements.warnings.map(warning => warning.message));
    }
    if (!Array.isArray(value.landmark_summary) || !value.landmark_summary.every(item => object(item) && text(item.tooth_id) && Number.isSafeInteger(item.corrections) && Number(item.corrections) >= 0 && text(item.review_status) && manifest?.snapshot.toothIds.includes(item.tooth_id))) issues.push("Landmark summary invalid.");
    if (!Array.isArray(value.models) || !value.models.every(item => object(item) && text(item.name) && text(item.checkpoint))) issues.push("Model provenance invalid.");
    if (!Array.isArray(value.audit_events) || !value.audit_events.every(item => object(item) && text(item.event_id) && text(item.action) && timestamp(item.timestamp))) issues.push("Audit events invalid.");
    if (!object(value.pdf) || typeof value.pdf.available !== "boolean" || !(value.pdf.reference === null || text(value.pdf.reference)) || (value.pdf.available && !text(value.pdf.reference))) issues.push("PDF availability or reference invalid.");
    if (issues.length) output.warnings.push(...issues.map(issue => `${id}: ${issue}`));
    else output.reports.push(freezeReport(value as unknown as PythonReport));
  }
  output.reports.sort((a, b) => b.version - a.version);
  return { reports: Object.freeze(output.reports), warnings: output.warnings };
}

function freezeReport(report: PythonReport): PythonReport {
  const copy = structuredClone(report);
  const freeze = (value: unknown) => { if (value && typeof value === "object") { Object.values(value).forEach(freeze); Object.freeze(value); } };
  freeze(copy);
  return copy;
}
/** No assignment of IDs/versions, and no overwrite of existing saved snapshots. */
export function appendReportHistory(existing: readonly PythonReport[], incoming: readonly PythonReport[]): ReportHistory {
  const reports = existing.map(freezeReport);
  const warnings: string[] = [];
  for (const report of incoming) {
    const prior = reports.find(item => item.report_id === report.report_id || item.version === report.version);
    if (prior) { if (JSON.stringify(prior) !== JSON.stringify(report)) warnings.push(`Immutable report ${prior.report_id} cannot be overwritten.`); continue; }
    if (reports.length && reports[0].case_id !== report.case_id) { warnings.push("Cannot merge reports from another case."); continue; }
    reports.push(freezeReport(report));
  }
  return { reports: Object.freeze(reports.sort((a, b) => b.version - a.version)), warnings };
}
export function comparisonIssues(a?: PythonReport, b?: PythonReport): string[] {
  if (!a || !b) return ["Two saved backend report versions are required."];
  const issues: string[] = [];
  if (a.report_id === b.report_id || a.version === b.version) issues.push("Choose two different report versions.");
  if (a.case_id !== b.case_id) issues.push("Reports belong to different cases.");
  if (a.validation_status !== "validated" || b.validation_status !== "validated") issues.push("Both reports must be validated.");
  return issues;
}
export function measurementDifference(a: PythonReport, b: PythonReport, toothId: string, side: MeasurementSide): { difference: number | null; reason: string | null } {
  const blocked = comparisonIssues(a, b);
  const left = a.measurements.find(m => m.tooth_id === toothId && m.image_side === side);
  const right = b.measurements.find(m => m.tooth_id === toothId && m.image_side === side);
  if (blocked.length || !left || !right) return { difference: null, reason: blocked[0] ?? "Both validated measurements are required." };
  if (a.source_image.fingerprint !== b.source_image.fingerprint || a.measurement_method !== b.measurement_method || left.root_id !== right.root_id || left.distance_unit !== right.distance_unit || left.coordinate_system !== right.coordinate_system) return { difference: null, reason: "Measurements are not compatible (source image, method, root, units, or coordinates differ)." };
  if ([left, right].some((m, index) => {
    const report = index === 0 ? a : b;
    return m.calculation_status !== "validated" || m.validation_warnings.length || !Number.isFinite(m.bone_loss_percentage) || m.bone_loss_percentage < 0 || m.bone_loss_percentage > 100 || m.source_review.draft_id !== report.review_draft_id || m.source_review.version !== report.review_version || !m.measurement_revision;
  })) return { difference: null, reason: "Measurement validation is incomplete or stale." };
  return { difference: right.bone_loss_percentage - left.bone_loss_percentage, reason: null };
}
export interface ReportCreationContext {
  toothIds: string[];
  backendApprovals: Record<string, { mask: boolean; landmarks: boolean; measurements: boolean }>;
  validatedToothIds: string[];
  blockingWarnings: string[];
  unsavedChanges: boolean;
  sessionOnly: boolean;
  permanentApprovalSupported: boolean;
  reportCreationSupported: boolean;
}
export function reportCreationIssues(context: ReportCreationContext): string[] {
  const issues = [...context.blockingWarnings];
  if (!context.toothIds.length) issues.push("Detected teeth and required reviews are unavailable.");
  for (const id of context.toothIds) {
    for (const stage of ["mask", "landmarks", "measurements"] as const) if (!context.backendApprovals[id]?.[stage]) issues.push(`Tooth ${id}: permanent ${stage} approval required.`);
    if (!context.validatedToothIds.includes(id)) issues.push(`Tooth ${id}: validated measurements required.`);
  }
  if (context.unsavedChanges) issues.push("Unsaved changes must be resolved; they are not a saved report.");
  if (context.sessionOnly) issues.push("Session-only review flags cannot authorize a report.");
  if (!context.permanentApprovalSupported) issues.push("Permanent backend approval is not supported.");
  if (!context.reportCreationSupported) issues.push("Backend report creation is not supported.");
  return [...new Set(issues)];
}
export function pdfDownloadEligible(report: PythonReport | undefined, resolvedUrl: string | undefined): boolean {
  // A future same-origin asset resolver must confirm the actual backend PDF first.
  if (!report || !report.pdf.available || !report.pdf.reference || !resolvedUrl || report.validation_status !== "validated") return false;
  return resolvedUrl.startsWith("/") && !resolvedUrl.startsWith("//") && !resolvedUrl.includes("\\");
}