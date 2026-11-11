import { editedLandmarks, type EditorState, type LiveLandmark } from "./liveLandmarkEditor";
import { associationFor, validateAssociations, type ReviewSideSelections, type ReviewRoot } from "./liveLandmarkAssociations";

export type ReviewStatus = "Not Reviewed" | "Needs Correction" | "Ready for Approval" | "Approved";
export type ReviewStage = "mask" | "landmarks" | "measurement";
export type ToothReview = Record<ReviewStage, ReviewStatus>;
export type SessionReview = { teeth: Record<string, ToothReview>; dirty: boolean; completed: boolean };
export type ReviewRequirements = {
  landmarkIssues: string[];
  // Internal capability gate only: no backend schema or approval endpoint is assumed.
  validatedMeasurement: boolean;
  backendPersistence: boolean;
};
export type ReviewAction =
  | { type: "approve" | "correct" | "revoke" | "clearCorrection"; toothId: string; stage: ReviewStage }
  | { type: "invalidate"; toothIds: string[]; source: ReviewStage }
  | { type: "complete"; toothIds: string[] };

export const emptyToothReview = (): ToothReview => ({ mask: "Not Reviewed", landmarks: "Not Reviewed", measurement: "Not Reviewed" });
export const emptySessionReview = (): SessionReview => ({ teeth: {}, dirty: false, completed: false });

// Internal Approved values remain compatible with existing session transitions;
// no session value is evidence of a persisted clinical approval.
export function sessionReviewLabel(status: ReviewStatus): string {
  return status === "Approved" ? "Reviewed in Current Session" : status === "Ready for Approval" ? "Not Reviewed" : status;
}

export function sessionLandmarkIssues(toothId: string, original: LiveLandmark[], editor: EditorState, toothIds: string[], roots: ReviewRoot[], selections: ReviewSideSelections, width: number, height: number): string[] {
  const points = editedLandmarks(original, editor);
  const toothPoints = points.filter(point => point.toothId === toothId);
  const issues = validateAssociations(points, editor.associations, toothIds, roots, editor.deleted)
    .filter(warning => toothPoints.some(p => p.id === warning.landmarkId) || original.some(p => p.id === warning.landmarkId && p.toothId === toothId)).map(warning => `${warning.landmarkId}: ${warning.message}`);
  for (const kind of ["cej", "apex", "crest"] as const) if (!toothPoints.some(p => p.kind === kind)) issues.push(`No active ${kind === "crest" ? "bone-level" : kind.toUpperCase()} landmark available.`);
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0 || toothPoints.some(p => !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.x < 0 || p.y < 0 || p.x > width || p.y > height)) issues.push("Landmark coordinates are invalid or outside the image.");
  if (toothPoints.some(p => editor.associations[p.id]?.confirmationStatus !== "association_confirmed")) issues.push("Confirm all active landmark associations.");
  const allIds = points.map(p => p.id);
  if (toothPoints.some(p => allIds.filter(id => id === p.id).length !== 1)) issues.push("Duplicate landmark identity; resolve the conflicting points.");
  for (const [id, point] of Object.entries(editor.corrections)) {
    const baseline = original.find(p => p.id === id);
    if (point.toothId !== toothId && baseline?.toothId !== toothId) continue;
    if (!baseline || id !== point.id || baseline.kind !== point.kind || baseline.toothId !== point.toothId || baseline.imageSide !== point.imageSide) issues.push("Movement correction has an inconsistent original landmark identity.");
  }
  for (const [id, point] of Object.entries(editor.added)) if (point.toothId === toothId && (id !== point.id || original.some(p => p.id === id) || !id.startsWith("editor_") || !["cej", "apex", "crest"].includes(point.kind))) issues.push("Added landmark identity is inconsistent.");
  for (const [id, association] of Object.entries(editor.associations)) if ((association.toothId === toothId || original.some(p => p.id === id && p.toothId === toothId)) && (id !== association.landmarkId || !points.some(p => p.id === id))) issues.push("Association references an inactive or inconsistent landmark.");
  return [...new Set(issues)];
}

export function approvalIssues(state: SessionReview, toothId: string, stage: ReviewStage, requirements: ReviewRequirements): string[] {
  const tooth = state.teeth[toothId] ?? emptyToothReview();
  if (stage === "mask") return tooth.mask === "Needs Correction" ? ["Mask correction is unresolved; polygon editing is not supported."] : [];
  const issues = tooth.mask !== "Approved" ? ["Review and accept the tooth mask in the current session first."] : [];
  if (stage === "landmarks") return [...issues, ...requirements.landmarkIssues, ...(tooth.landmarks === "Needs Correction" ? ["Landmark correction is unresolved."] : [])];
  if (tooth.landmarks !== "Approved") issues.push("Review landmarks in the current session first.");
  if (requirements.landmarkIssues.length) issues.push(...requirements.landmarkIssues);
  if (!requirements.validatedMeasurement) issues.push("Awaiting validated Python measurement");
  if (!requirements.backendPersistence) issues.push("Validated backend approval persistence is not supported.");
  if (tooth.measurement === "Needs Correction") issues.push("Measurement correction is unresolved.");
  return issues;
}

export function stageStatus(state: SessionReview, toothId: string, stage: ReviewStage, requirements: ReviewRequirements): ReviewStatus {
  const status = (state.teeth[toothId] ?? emptyToothReview())[stage];
  if (status === "Needs Correction") return status;
  if (status === "Approved" && !approvalIssues(state, toothId, stage, requirements).length) return "Approved";
  return approvalIssues(state, toothId, stage, requirements).length ? "Not Reviewed" : "Ready for Approval";
}

export function completionIssues(state: SessionReview, toothIds: string[], requirements: Record<string, ReviewRequirements>, backendPersistence: boolean): string[] {
  const issues: string[] = [];
  if (!toothIds.length) issues.push("No detected teeth are available for review.");
  for (const id of toothIds) {
    const required = requirements[id] ?? { landmarkIssues: ["Landmark validation unavailable."], validatedMeasurement: false, backendPersistence: false };
    for (const stage of ["mask", "landmarks", "measurement"] as const) {
      if (stageStatus(state, id, stage, required) !== "Approved") issues.push(`Tooth ${id}: ${stage === "mask" ? "tooth mask" : stage === "landmarks" ? "landmark" : "measurement"} approval outstanding.`);
    }
    issues.push(...required.landmarkIssues.map(issue => `Tooth ${id}: ${issue}`));
  }
  if (!backendPersistence) issues.push("Validated backend approval persistence is not supported. Session review cannot complete a clinical case.");
  return [...new Set(issues)];
}

export function transitionReview(state: SessionReview, action: ReviewAction, requirements: Record<string, ReviewRequirements> = {}, backendPersistence = false): SessionReview {
  if (action.type === "complete") return completionIssues(state, action.toothIds, requirements, backendPersistence).length ? state : { ...state, completed: true, dirty: true };
  const teeth = { ...state.teeth };
  const resetDownstream = (tooth: ToothReview, source: ReviewStage) => {
    if (source === "mask") tooth.landmarks = "Not Reviewed";
    if (source !== "measurement") tooth.measurement = "Not Reviewed";
  };
  if (action.type === "invalidate") {
    if (!action.toothIds.length) return state;
    for (const id of action.toothIds) {
      const tooth = { ...(teeth[id] ?? emptyToothReview()) };
      // An edit must not silently resolve a previously flagged correction.
      if (tooth[action.source] !== "Needs Correction") tooth[action.source] = "Not Reviewed";
      resetDownstream(tooth, action.source);
      teeth[id] = tooth;
    }
  } else {
    const tooth = { ...(teeth[action.toothId] ?? emptyToothReview()) };
    const required = requirements[action.toothId] ?? { landmarkIssues: ["Landmark validation unavailable."], validatedMeasurement: false, backendPersistence: false };
    if (action.type === "clearCorrection" && tooth[action.stage] !== "Needs Correction") return state;
    if (action.type === "approve" && approvalIssues(state, action.toothId, action.stage, required).length) return state;
    tooth[action.stage] = action.type === "approve" ? "Approved" : action.type === "correct" ? "Needs Correction" : "Not Reviewed";
    if (action.type !== "approve") resetDownstream(tooth, action.stage);
    teeth[action.toothId] = tooth;
  }
  return { teeth, dirty: true, completed: false };
}

// Include old and new ownership, deleted points, explicit associations and provisional roots.
// Undo is an edit too: an old approval never comes back automatically.
export function toothEditSignature(toothId: string, original: LiveLandmark[], editor: EditorState, selections: ReviewSideSelections): string {
  const points = editedLandmarks(original, editor).filter(point => point.toothId === toothId);
  return JSON.stringify({
    points: points.map(point => ({ ...point, association: editor.associations[point.id] ?? associationFor(point, !!editor.added[point.id], selections) })),
    deleted: original.filter(point => point.toothId === toothId && editor.deleted.includes(point.id)).map(point => point.id),
    roots: editor.provisionalRoots.filter(root => root.toothId === toothId),
  });
}

export function changedReviewTeeth(toothIds: string[], original: LiveLandmark[], before: EditorState, after: EditorState, selections: ReviewSideSelections): string[] {
  return toothIds.filter(id => toothEditSignature(id, original, before, selections) !== toothEditSignature(id, original, after, selections));
}

export function shouldBlockDraftReload(editorUnsupported: boolean, movementDirty: boolean, reviewDirty: boolean): boolean {
  return editorUnsupported || movementDirty || reviewDirty;
}