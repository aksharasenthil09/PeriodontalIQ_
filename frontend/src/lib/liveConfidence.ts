import type { WorkingImageIdentity } from "./liveImageQuality";
export type ModelScore = { label: string; value: string; scoreType: string };
export function model1Confidence(value: unknown): ModelScore | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1 ? { label: "Model 1 detection confidence", value: `${(value * 100).toFixed(1)}%`, scoreType: "Detection confidence" } : null;
}
// Proposed only; never adapt candidate arrays by order, coordinates, or guessed IDs.
export interface ProposedLandmarkScores extends WorkingImageIdentity {
  contractVersion: "proposed_landmark_scores_v1";
  scores: Array<{ landmarkId: string; toothId: string; candidateId: string; model: "model2" | "model3"; scoreType: "peak_score" | "raw_peak_logit"; value: number }>;
}
export function landmarkModelScore(response: ProposedLandmarkScores | null, identity: WorkingImageIdentity | null, point: { id: string; toothId: string; kind: string }, dentistAdded: boolean): ModelScore | null {
  if (dentistAdded || !response || !identity || response.contractVersion !== "proposed_landmark_scores_v1" || response.caseId !== identity.caseId || response.workingImageId !== identity.workingImageId || response.revision !== identity.revision || !Array.isArray(response.scores)) return null;
  const matches = response.scores.filter(score => score.landmarkId === point.id);
  const score = matches.length === 1 ? matches[0] : undefined;
  if (!score || score.toothId !== point.toothId || typeof score.candidateId !== "string" || !score.candidateId || !Number.isFinite(score.value)) return null;
  if (score.model === "model2" && score.scoreType === "peak_score" && (point.kind === "cej" || point.kind === "apex")) return { label: "Model 2 heatmap peak score — uncalibrated", value: String(score.value), scoreType: "peak_score" };
  if (score.model === "model3" && score.scoreType === "raw_peak_logit" && point.kind === "crest") return { label: "Model 3 raw peak logit — not a probability", value: String(score.value), scoreType: "raw_peak_logit" };
  return null;
}