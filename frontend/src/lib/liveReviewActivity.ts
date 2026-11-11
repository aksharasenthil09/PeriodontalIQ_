import { associationFor, type ReviewSideSelections } from "./liveLandmarkAssociations";
import { editedLandmarks, type EditorAction, type EditorState, type LiveLandmark } from "./liveLandmarkEditor";
import { sessionReviewLabel, type SessionReview } from "./liveDentistReview";

export type ActivityType = "Landmark added" | "Landmark moved" | "Landmark deleted" | "Undo performed" | "Tooth association changed" | "Root association changed" | "Image-side association changed" | "Association confirmed or revoked" | "Provisional root added" | "Tooth-mask review decision" | "Landmark-review decision" | "Measurement-review decision" | "Image-quality review decision" | "Approval invalidated by subsequent editing";
export type ActivityValue = string | number | boolean | null | { [key: string]: ActivityValue } | ActivityValue[];
export type ActivityInput = { type: ActivityType; toothId?: string; previousToothId?: string; landmarkId?: string; previous?: ActivityValue; next?: ActivityValue; affectedActionSequence?: number };
export type SessionActivityEvent = ActivityInput & { caseId: string; sequence: number; timestamp: string };
export type SessionActivity = { events: SessionActivityEvent[]; undoReferences: Array<number | undefined> };
export const emptyActivity = (): SessionActivity => ({ events: [], undoReferences: [] });
export function appendActivity(state: SessionActivity, caseId: string, inputs: ActivityInput[], timestamp: string): SessionActivity {
  if (!inputs.length || !Number.isFinite(Date.parse(timestamp))) return state;
  const events = inputs.map((input, index) => structuredClone({ ...input, caseId, sequence: state.events.length + index + 1, timestamp }));
  return { ...state, events: [...state.events, ...events] };
}
const coordinateValue = (point?: LiveLandmark): ActivityValue => point ? { x: point.x, y: point.y, kind: point.kind, toothId: point.toothId } : null;
export function recordEditorActivity(state: SessionActivity, caseId: string, action: EditorAction, original: LiveLandmark[], before: EditorState, after: EditorState, selections: ReviewSideSelections, timestamp: string): SessionActivity {
  if (action.type === "saved" || action.type === "reset") return { ...state, undoReferences: [] };
  if (before === after) return state;
  const oldPoints = editedLandmarks(original, before), newPoints = editedLandmarks(original, after);
  const inputs: ActivityInput[] = [];
  if (action.type === "undo") {
    const ids = [...new Set([...oldPoints, ...newPoints].map(point => point.id))];
    for (const id of ids) {
      const old = oldPoints.find(point => point.id === id), next = newPoints.find(point => point.id === id);
      const previousAssociation = old ? before.associations[id] ?? associationFor(old, !!before.added[id], selections) : null;
      const nextAssociation = next ? after.associations[id] ?? associationFor(next, !!after.added[id], selections) : null;
      if (JSON.stringify(old) !== JSON.stringify(next) || JSON.stringify(previousAssociation) !== JSON.stringify(nextAssociation)) inputs.push({ type: "Undo performed", landmarkId: id, toothId: next?.toothId ?? old?.toothId, previousToothId: old?.toothId, previous: { coordinates: coordinateValue(old), association: previousAssociation ? { toothId: previousAssociation.toothId, rootId: previousAssociation.rootId, imageSide: previousAssociation.imageSide, status: previousAssociation.confirmationStatus } : null }, next: { coordinates: coordinateValue(next), association: nextAssociation ? { toothId: nextAssociation.toothId, rootId: nextAssociation.rootId, imageSide: nextAssociation.imageSide, status: nextAssociation.confirmationStatus } : null }, affectedActionSequence: state.undoReferences[state.undoReferences.length - 1] });
    }
    if (!inputs.length) inputs.push({ type: "Undo performed", affectedActionSequence: state.undoReferences[state.undoReferences.length - 1], previous: before.provisionalRoots.map(root => root.rootId), next: after.provisionalRoots.map(root => root.rootId) });
  } else if (action.type === "add" || action.type === "move" || action.type === "delete") {
    const id = action.type === "delete" ? action.id : action.landmark.id;
    const old = oldPoints.find(point => point.id === id), next = newPoints.find(point => point.id === id);
    inputs.push({ type: action.type === "add" ? "Landmark added" : action.type === "delete" ? "Landmark deleted" : "Landmark moved", landmarkId: id, toothId: next?.toothId ?? old?.toothId, previous: coordinateValue(old), next: coordinateValue(next) });
  } else if (action.type === "associate" || action.type === "confirmAssociation") {
    const id = action.association.landmarkId;
    const point = oldPoints.find(point => point.id === id);
    const old = point ? before.associations[id] ?? associationFor(point, !!before.added[id], selections) : undefined;
    const next = after.associations[id];
    if (next) for (const [field, type] of [["toothId", "Tooth association changed"], ["rootId", "Root association changed"], ["imageSide", "Image-side association changed"], ["confirmationStatus", "Association confirmed or revoked"]] as const) {
      if (old?.[field] !== next[field]) inputs.push({ type, landmarkId: id, toothId: next.toothId, previousToothId: old?.toothId, previous: old?.[field] ?? null, next: next[field] });
    }
  } else if (action.type === "provisionalRoot") inputs.push({ type: "Provisional root added", toothId: action.root.toothId, previous: null, next: action.root.rootId });
  const next = appendActivity(state, caseId, inputs, timestamp);
  if (action.type === "undo") return { ...next, undoReferences: state.undoReferences.slice(0, -1) };
  if (after.history.length > before.history.length) return { ...next, undoReferences: [...state.undoReferences, inputs.length ? state.events.length + 1 : undefined] };
  return next;
}
export function reviewActivity(before: SessionReview, after: SessionReview, invalidation = false): ActivityInput[] {
  const events: ActivityInput[] = [];
  for (const toothId of new Set([...Object.keys(before.teeth), ...Object.keys(after.teeth)])) for (const stage of ["mask", "landmarks", "measurement"] as const) {
    const previous = before.teeth[toothId]?.[stage] ?? "Not Reviewed", next = after.teeth[toothId]?.[stage] ?? "Not Reviewed";
    if (previous !== next) events.push({ type: invalidation && previous === "Approved" ? "Approval invalidated by subsequent editing" : stage === "mask" ? "Tooth-mask review decision" : stage === "landmarks" ? "Landmark-review decision" : "Measurement-review decision", toothId, previous: { stage, status: sessionReviewLabel(previous) }, next: { stage, status: sessionReviewLabel(next) } });
  }
  return events;
}
export function filterActivity(events: SessionActivityEvent[], toothId: string | null) {
  return toothId ? events.filter(event => event.toothId === toothId || event.previousToothId === toothId) : events;
}
// Proposed persistence shape only. No permanent identifiers are generated in the browser.
export interface ProposedBackendAuditEvent {
  auditEventId: string; caseId: string; reviewDraftId: string | null; reportVersion: number | null;
  eventType: ActivityType; timestamp: string; actorRole: "dentist"; toothId: string | null; landmarkId: string | null;
  previous: ActivityValue; next: ActivityValue; reviewRevision: string;
  sourceModel?: { modelId: string; checkpointId: string };
  integrityMetadata?: { scheme: string; reference: string };
}