import { editedLandmarks, type EditorState, type LiveLandmark } from "./liveLandmarkEditor";
export type OverlayComparisonMode = "original" | "current" | "both";
export function comparisonLandmarks(original: LiveLandmark[], editor: EditorState, mode: OverlayComparisonMode, toothId: string | null) {
  const current = editedLandmarks(original, editor);
  return {
    original: mode === "current" ? [] : original.filter(point => !toothId || point.toothId === toothId).map(point => ({ ...point, removed: editor.deleted.includes(point.id) })),
    current: mode === "original" ? [] : current.filter(point => !toothId || point.toothId === toothId),
  };
}
export type VerifiedLiveProvenance = { caseId: string; sourceReviewDraftId: string; measurementRevision: string; reviewRevision: string; modelProvenance: Array<{ modelId: string; checkpointId: string }>; validationStatus: "validated"; associationVerified: true; reportVersion?: number };
export function liveProvenance(value: VerifiedLiveProvenance | null, caseId: string): VerifiedLiveProvenance | null {
  if (!value || value.caseId !== caseId || !value.sourceReviewDraftId || !value.measurementRevision || !value.reviewRevision || value.associationVerified !== true || value.validationStatus !== "validated" || !Array.isArray(value.modelProvenance) || !value.modelProvenance.length || value.modelProvenance.some(model => !model.modelId || !model.checkpointId) || (value.reportVersion !== undefined && (!Number.isSafeInteger(value.reportVersion) || value.reportVersion < 1))) return null;
  return value;
}