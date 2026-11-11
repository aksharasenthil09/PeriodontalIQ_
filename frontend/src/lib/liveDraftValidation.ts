import { hasUnsupportedEdits, type EditorState, type EditorSnapshot, type LiveLandmark } from "./liveLandmarkEditor";

type RecordValue = Record<string, unknown>;
export interface DraftContext {
  caseId: string;
  imageWidth: number;
  imageHeight: number;
  teeth: Array<{ toothId: string }>;
  landmarks: LiveLandmark[];
}
function record(value: unknown, label: string): RecordValue {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error(`${label} is malformed. Current edits were preserved.`);
  return value as RecordValue;
}

// Only canonical integer IDs and their single T prefix are equivalent. Other
// nonempty identifiers are exact-match only; no trimming or numeric coercion.
function toothKey(value: unknown): string {
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || value < 0) throw new Error("Invalid numeric tooth ID.");
    return `numeric:${value}`;
  }
  if (typeof value !== "string" || !value || /\s/.test(value)) throw new Error("Invalid tooth ID.");
  const match = /^(?:T)?(0|[1-9]\d*)$/.exec(value);
  if (match) {
    if (!Number.isSafeInteger(Number(match[1]))) throw new Error("Unsafe numeric tooth ID.");
    return `numeric:${match[1]}`;
  }
  if (/^(?:T)?[+\-.\d]/.test(value)) throw new Error(`Unsupported tooth ID ${value}; use canonical IDs without leading zeros.`);
  return `exact:${value}`;
}

export function matchToothIds(backendIds: unknown[], frontendIds: string[]): string[] {
  const frontend = new Map<string, string>();
  for (const id of frontendIds) {
    const key = toothKey(id);
    if (frontend.has(key)) throw new Error(`Ambiguous detected tooth IDs: ${id}. Resolve the collision before saving/loading.`);
    frontend.set(key, id);
  }
  const seen = new Set<string>();
  return backendIds.map(id => {
    const key = toothKey(id);
    if (seen.has(key)) throw new Error(`Ambiguous backend tooth IDs: ${String(id)}. Resolve the collision before saving/loading.`);
    seen.add(key);
    const matched = frontend.get(key);
    if (matched === undefined) throw new Error(`Tooth ${String(id)} does not map to a detected tooth. Check the original review.`);
    return matched;
  });
}

function validateContext(context: DraftContext) {
  if (!Number.isFinite(context.imageWidth) || context.imageWidth <= 0 || !Number.isFinite(context.imageHeight) || context.imageHeight <= 0) throw new Error("Working-image bounds are unavailable.");
  matchToothIds([], context.teeth.map(t => t.toothId));
  const points = new Map<string, LiveLandmark>();
  for (const point of context.landmarks) {
    if (typeof point.id !== "string" || !point.id || points.has(point.id) || !context.teeth.some(t => t.toothId === point.toothId) || !["cej", "apex", "crest"].includes(point.kind)) throw new Error("Current AI landmark identities are invalid or ambiguous.");
    points.set(point.id, point);
  }
  return points;
}

const correctionFields = new Set(["id", "toothId", "kind", "x", "y", "imageSide", "review_state", "coordinate_system"]);
function validateCorrection(value: unknown, owner: string, points: Map<string, LiveLandmark>, context: DraftContext): LiveLandmark {
  const c = record(value, "Landmark correction");
  if (Object.keys(c).some(key => !correctionFields.has(key))) throw new Error("Unsupported correction fields. No edits were discarded; check the draft format.");
  if (typeof c.id !== "string" || !c.id) throw new Error("Correction landmark ID is missing.");
  const original = points.get(c.id);
  if (!original) throw new Error(`Unknown AI landmark ${c.id}. Nothing was applied or saved.`);
  if (c.toothId !== owner || original.toothId !== owner || c.kind !== original.kind || c.imageSide !== original.imageSide) throw new Error(`Landmark ${c.id} has inconsistent tooth, kind, or image-side ownership. Restore its original identity.`);
  if (typeof c.x !== "number" || typeof c.y !== "number" || !Number.isFinite(c.x) || !Number.isFinite(c.y) || c.x < 0 || c.y < 0 || c.x > context.imageWidth || c.y > context.imageHeight) throw new Error(`Landmark ${c.id} is outside the working image or has invalid coordinates.`);
  if (("coordinate_system" in c && c.coordinate_system !== "working_image_pixels") || ("review_state" in c && c.review_state !== "UNREVIEWED")) throw new Error(`Unsupported coordinate system or review state for ${c.id}.`);
  return { id: c.id, toothId: owner, kind: original.kind, x: c.x, y: c.y, ...(original.imageSide === undefined ? {} : { imageSide: original.imageSide }) };
}

function reviewRecords(value: unknown, context: DraftContext) {
  const review = record(value, "Review/draft");
  if (review.case_id !== context.caseId) throw new Error("Review/draft belongs to a different case. Current edits were preserved.");
  if (review.coordinate_system !== "working_image_pixels" || !Array.isArray(review.teeth)) throw new Error("Unsupported review/draft coordinates or tooth records.");
  const teeth = review.teeth.map(value => record(value, "Tooth record"));
  const owners = matchToothIds(teeth.map(t => t.tooth_id), context.teeth.map(t => t.toothId));
  return { review, teeth, owners };
}

export function buildMovementDraft(original: unknown, state: EditorState, context: DraftContext) {
  if (hasUnsupportedEdits(state)) throw new Error("Added, deleted, or reassigned landmarks cannot be saved by this backend.");
  const points = validateContext(context);
  const { review, teeth, owners } = reviewRecords(original, context);
  const grouped = owners.map(() => [] as RecordValue[]);
  const seen = new Set<string>();
  for (const [key, value] of Object.entries(state.corrections)) {
    const item = record(value, "Movement correction");
    if (typeof item.id !== "string" || key !== item.id || seen.has(item.id)) throw new Error("Duplicate or conflicting correction identities. Nothing was saved.");
    seen.add(item.id);
    const index = typeof item.toothId === "string" ? owners.indexOf(item.toothId) : -1;
    if (index < 0) throw new Error(`Correction ${item.id} has no original backend tooth. Nothing was saved.`);
    const c = validateCorrection(value, owners[index], points, context);
    grouped[index].push({ ...c, review_state: "UNREVIEWED", coordinate_system: "working_image_pixels" });
  }
  return { ...review, teeth: teeth.map((tooth, index) => ({ ...tooth, editor_landmark_corrections: grouped[index] })) };
}

export function validateSavedDraft(value: unknown, context: DraftContext, requestedId?: string): Record<string, LiveLandmark> {
  const points = validateContext(context);
  const { review, teeth, owners } = reviewRecords(value, context);
  if (requestedId !== undefined && review.draft_id !== requestedId) throw new Error("Returned draft ID does not match the requested draft. Current edits were preserved.");
  const loaded: Record<string, LiveLandmark> = Object.create(null);
  for (let index = 0; index < teeth.length; index++) {
    const tooth = teeth[index];
    if (!("editor_landmark_corrections" in tooth)) continue; // An unchanged tooth has no corrections.
    if (!Array.isArray(tooth.editor_landmark_corrections)) throw new Error("Malformed correction list. Current edits were preserved.");
    for (const value of tooth.editor_landmark_corrections) {
      const c = validateCorrection(value, owners[index], points, context);
      if (Object.prototype.hasOwnProperty.call(loaded, c.id)) throw new Error(`Duplicate correction ${c.id}. Current edits were preserved.`);
      loaded[c.id] = c;
    }
  }
  return loaded;
}

export function verifyAcceptedCorrections(expected: Record<string, LiveLandmark>, accepted: Record<string, LiveLandmark>) {
  if (Object.keys(expected).length !== Object.keys(accepted).length || Object.entries(expected).some(([id, c]) => {
    const saved = accepted[id];
    return !saved || saved.id !== c.id || saved.toothId !== c.toothId || saved.kind !== c.kind || saved.imageSide !== c.imageSide || saved.x !== c.x || saved.y !== c.y;
  })) throw new Error("The saved draft did not accept every intended correction exactly. Edits and Undo were preserved; check the backend response before retrying.");
}

export class DraftRevisionGuard {
  private revision = 0;
  private request = 0;
  changed() { this.revision++; }
  begin(caseId: string) { return { revision: this.revision, request: ++this.request, caseId }; }
  current(token: ReturnType<DraftRevisionGuard["begin"]>, caseId: string) {
    return token.revision === this.revision && token.request === this.request && token.caseId === caseId;
  }
}

// Version 2 stores the complete editable state in the first tooth record.
// This is a research draft, not an anatomical approval or measurement.
export function editorSnapshot(state: EditorState): EditorSnapshot {
  const deleted = new Set(state.deleted);
  // The visual editor carries read-only AI display metadata (model, score,
  // origin). Never send those fields as editable landmark corrections.
  // Preserve only the fields accepted by the version-2 draft contract.
  const draftPoint = (point: LiveLandmark): LiveLandmark => ({
    id: point.id,
    toothId: point.toothId,
    kind: point.kind,
    x: point.x,
    y: point.y,
    ...(point.imageSide === undefined ? {} : { imageSide: point.imageSide }),
  });
  return {
    corrections: Object.fromEntries(Object.entries(state.corrections)
      .filter(([id]) => !deleted.has(id))
      .map(([id, point]) => [id, draftPoint(point)])),
    added: Object.fromEntries(Object.entries(state.added)
      .map(([id, point]) => [id, draftPoint(point)])),
    deleted: state.deleted,
    associations: Object.fromEntries(Object.entries(state.associations)
      .filter(([id]) => !deleted.has(id))),
    provisionalRoots: state.provisionalRoots,
  };
}

function checkSnapshot(raw: unknown, context: DraftContext): EditorSnapshot {
  const obj = record(raw, "Version 2 editor review");
  if (obj.version !== 2 || Object.keys(obj).sort().join(",") !==
      ["version", "corrections", "added", "deleted", "associations", "provisionalRoots"].sort().join(","))
    throw new Error("Unsupported editor draft version or fields.");
  const points = validateContext(context);
  const corrections = record(obj.corrections, "Corrections");
  const added = record(obj.added, "Added landmarks");
  const associations = record(obj.associations, "Associations");
  if (!Array.isArray(obj.deleted) || !Array.isArray(obj.provisionalRoots)) throw new Error("Invalid deleted landmarks or provisional roots.");
  const deleted = obj.deleted as unknown[];
  if (deleted.some(id => typeof id !== "string" || !points.has(id)) || new Set(deleted).size !== deleted.length) throw new Error("Invalid deleted landmark identity.");
  if (Object.keys(corrections).some(id => deleted.includes(id))) throw new Error("A deleted landmark also has a correction.");
  const cleanCorrections: EditorSnapshot["corrections"] = {};
  for (const [id, value] of Object.entries(corrections)) {
    const original = points.get(id);
    if (!original) throw new Error("Correction references an unknown AI landmark.");
    const correction = validateCorrection(value, original.toothId, points, context);
    if (id !== correction.id) throw new Error("Correction ID mismatch.");
    cleanCorrections[id] = correction;
  }
  const cleanAdded: EditorSnapshot["added"] = {};
  for (const [id, value] of Object.entries(added)) {
    const item = record(value, "Added landmark");
    if (!id.startsWith("editor_") || points.has(id) || item.id !== id ||
      typeof item.toothId !== "string" || !context.teeth.some(t => t.toothId === item.toothId) ||
      !["cej", "apex", "crest"].includes(String(item.kind)) ||
      typeof item.x !== "number" || typeof item.y !== "number" ||
      !Number.isFinite(item.x) || !Number.isFinite(item.y) ||
      item.x < 0 || item.y < 0 || item.x > context.imageWidth || item.y > context.imageHeight ||
      (item.imageSide !== undefined && item.imageSide !== "image_left" && item.imageSide !== "image_right"))
      throw new Error("Invalid dentist-added landmark.");
    cleanAdded[id] = item as unknown as LiveLandmark;
  }
  const active = new Set([...points.keys(), ...Object.keys(cleanAdded)].filter(id => !deleted.includes(id)));
  const cleanAssociations: EditorSnapshot["associations"] = {};
  const roots = obj.provisionalRoots.map(v => record(v, "Provisional root"));
  const knownRoots = new Set(roots.map(r => `${String(r.toothId)}:${String(r.rootId)}`));
  for (const root of roots) {
    if (!context.teeth.some(t => t.toothId === root.toothId) ||
      (typeof root.rootId !== "string" && typeof root.rootId !== "number") ||
      root.provisional !== true || typeof root.label !== "string") throw new Error("Invalid provisional root.");
  }
  for (const [id, value] of Object.entries(associations)) {
    const a = record(value, "Landmark association");
    if (!active.has(id) || a.landmarkId !== id ||
      !context.teeth.some(t => t.toothId === a.toothId) ||
      ![null, "image_left", "image_right"].includes(a.imageSide as string | null) ||
      !["unreviewed", "association_confirmed"].includes(String(a.confirmationStatus)) ||
      a.origin !== (id in cleanAdded ? "dentist_added" : "ai_prediction") ||
      (a.rootId !== null && typeof a.rootId !== "string" && typeof a.rootId !== "number"))
      throw new Error("Invalid landmark association.");
    // The backend checks root IDs against the authoritative original review.
    cleanAssociations[id] = a as unknown as EditorSnapshot["associations"][string];
  }
  void knownRoots;
  return { corrections: cleanCorrections, added: cleanAdded,
    deleted: deleted as string[], associations: cleanAssociations,
    provisionalRoots: roots as unknown as EditorSnapshot["provisionalRoots"] };
}

export function buildEditorDraft(original: unknown, state: EditorState, context: DraftContext) {
  const { review, teeth } = reviewRecords(original, context);
  if (!teeth.length) throw new Error("No tooth record available for editor draft.");
  const snapshot = checkSnapshot({ version: 2, ...editorSnapshot(state) }, context);
  // Preserve original tooth records; only the editor's separate review field changes.
  return { ...review, teeth: teeth.map((tooth, index) => index === 0
    ? { ...tooth, editor_review_v2: { version: 2, ...snapshot } } : tooth) };
}

export function loadEditorDraft(value: unknown, context: DraftContext, requestedId?: string): EditorSnapshot {
  const { review, teeth } = reviewRecords(value, context);
  if (requestedId !== undefined && review.draft_id !== requestedId) throw new Error("Draft ID mismatch.");
  const entries = teeth.filter(tooth => Object.prototype.hasOwnProperty.call(tooth, "editor_review_v2"));
  if (entries.length > 1 || (entries.length === 1 && teeth[0] !== entries[0])) throw new Error("Duplicate or misplaced editor review.");
  if (entries.length) return checkSnapshot(entries[0].editor_review_v2, context);
  // Backwards compatibility for already saved movement-only drafts.
  return { corrections: validateSavedDraft(value, context, requestedId), added: {},
    deleted: [], associations: {}, provisionalRoots: [] };
}

export function verifyEditorDraft(expected: EditorSnapshot, actual: EditorSnapshot) {
  const normalize = (state: EditorSnapshot) => ({
    corrections: Object.entries(state.corrections).sort(([a], [b]) => a.localeCompare(b)),
    added: Object.entries(state.added).sort(([a], [b]) => a.localeCompare(b)),
    deleted: [...state.deleted].sort(),
    associations: Object.entries(state.associations).sort(([a], [b]) => a.localeCompare(b)),
    provisionalRoots: state.provisionalRoots,
  });
  if (JSON.stringify(normalize(expected)) !== JSON.stringify(normalize(actual)))
    throw new Error("Draft readback differs from intended edits. Current edits were preserved.");
}
