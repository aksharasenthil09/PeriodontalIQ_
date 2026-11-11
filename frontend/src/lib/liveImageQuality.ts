export type QualityAssessmentStatus = "Not Assessed" | "Assessment Available" | "Requires Dentist Review" | "Assessment Unavailable";
export type WorkingImageIdentity = { caseId: string; workingImageId: string; revision: string };
// Proposed only: no existing endpoint is assumed to implement this contract.
export interface ProposedImageQualityResponse extends WorkingImageIdentity {
  contractVersion: "proposed_quality_v1";
  availability: "available" | "not_assessed" | "unavailable";
  findings: Array<{ code: string; description: string; requiresDentistReview: boolean }>;
  provenance: { source: string; assessmentId: string; assessedAt: string; validated: boolean };
  validationWarnings: string[];
}
export type QualityAssessment = { status: QualityAssessmentStatus; findings: string[]; warnings: string[] };
export function validateImageQuality(response: ProposedImageQualityResponse | null, identity: WorkingImageIdentity | null): QualityAssessment {
  const unavailable: QualityAssessment = { status: "Assessment Unavailable", findings: [], warnings: [] };
  if (!response) return unavailable;
  if (!identity || response.contractVersion !== "proposed_quality_v1" || response.caseId !== identity.caseId || response.workingImageId !== identity.workingImageId || response.revision !== identity.revision || !response.provenance?.validated || !response.provenance.source || !response.provenance.assessmentId || !Number.isFinite(Date.parse(response.provenance.assessedAt)) || !Array.isArray(response.findings) || !Array.isArray(response.validationWarnings) || response.validationWarnings.some(warning => typeof warning !== "string") || response.findings.some(finding => !finding || typeof finding.code !== "string" || !finding.code || typeof finding.description !== "string" || !finding.description || typeof finding.requiresDentistReview !== "boolean")) return { ...unavailable, warnings: ["Quality assessment identity or provenance is not validated."] };
  if (response.availability === "unavailable") return { ...unavailable, warnings: response.validationWarnings };
  if (response.availability === "not_assessed") return { status: "Not Assessed", findings: [], warnings: response.validationWarnings };
  if (response.availability !== "available") return unavailable;
  return { status: response.findings.some(finding => finding.requiresDentistReview) || response.validationWarnings.length ? "Requires Dentist Review" : "Assessment Available", findings: response.findings.map(finding => finding.description), warnings: response.validationWarnings };
}
export type TechnicalImageMetadata = { dimensions: string; format: string; rotation: string; warnings: string[] };
export function technicalImageMetadata(input: { width?: number; height?: number; verifiedFormat?: string; verifiedRotation?: number }): TechnicalImageMetadata {
  const validDimensions = Number.isSafeInteger(input.width) && Number.isSafeInteger(input.height) && (input.width ?? 0) > 0 && (input.height ?? 0) > 0;
  return { dimensions: validDimensions ? `${input.width} × ${input.height} px` : "Unavailable", format: input.verifiedFormat === "image/png" ? "PNG" : input.verifiedFormat === "image/jpeg" ? "JPEG" : "Unavailable", rotation: Number.isFinite(input.verifiedRotation) ? `${input.verifiedRotation}°${input.verifiedRotation === 0 ? " · Not rotated" : " · Rotated before inference"}` : "Not verified", warnings: validDimensions ? [] : ["Valid working-image dimensions unavailable."] };
}
export type QualityDecision = "Not Reviewed" | "Accepted for Research Review" | "Image Quality Concern";
export type SessionQualityReview = { imageKey: string; decision: QualityDecision; dirty: boolean; reconsider: boolean };
export const emptyQualityReview = (imageKey: string): SessionQualityReview => ({ imageKey, decision: "Not Reviewed", dirty: false, reconsider: false });
export function qualityDecision(state: SessionQualityReview, action: "accept" | "flag" | "clear"): SessionQualityReview {
  const decision: QualityDecision = action === "accept" ? "Accepted for Research Review" : action === "flag" ? "Image Quality Concern" : "Not Reviewed";
  return decision === state.decision ? state : { ...state, decision, dirty: true, reconsider: true };
}
export function invalidateQualityImage(state: SessionQualityReview, imageKey: string): SessionQualityReview {
  return { ...emptyQualityReview(imageKey), dirty: state.dirty || state.decision !== "Not Reviewed", reconsider: state.reconsider || state.decision !== "Not Reviewed" };
}