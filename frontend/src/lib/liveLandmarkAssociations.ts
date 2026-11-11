import type { LiveLandmark } from "./liveLandmarkEditor";

export type StableId = string | number;
export type ImageSide = "image_left" | "image_right" | null;
export interface LandmarkAssociation {
  landmarkId: string;
  toothId: string;
  rootId: StableId | null;
  imageSide: ImageSide;
  origin: "ai_prediction" | "dentist_added";
  confirmationStatus: "unreviewed" | "association_confirmed";
}
export interface ReviewRoot {
  toothId: string;
  rootId: StableId;
  label: string;
  provisional: boolean;
  confirmed?: boolean;
}
// Future payload only. Nothing sends or persists associations in this step.
export interface LandmarkAssociationPayload {
  coordinate_system: "working_image_pixels";
  associations: LandmarkAssociation[];
  provisionalRoots: ReviewRoot[];
}
export interface AssociationWarning { landmarkId: string; code: string; message: string }
export function canConfirmAssociation(warnings: AssociationWarning[]): boolean {
  return warnings.length === 0;
}
export type ReviewSideSelections = Record<string, Partial<Record<"image_left" | "image_right", StableId | null>>>;

export function sideSelectionsFromReview(review: unknown, toothIds: string[]): ReviewSideSelections {
  const selections: ReviewSideSelections = {};
  if (!review || typeof review !== "object" || !("teeth" in review) || !Array.isArray(review.teeth)) return selections;
  for (const tooth of review.teeth) {
    if (!tooth || typeof tooth !== "object" || !tooth.sides || typeof tooth.sides !== "object") continue;
    const toothId = toothIds.find(id => id === String(tooth.tooth_id)) ?? toothIds.find(id => id === `T${tooth.tooth_id}`);
    if (!toothId) continue;
    const sides: ReviewSideSelections[string] = {};
    for (const side of ["image_left", "image_right"] as const) {
      const record = tooth.sides[side];
      if (!record || typeof record !== "object") continue;
      const id = record.selected_root_id;
      if (id === null || (typeof id === "string" && id !== "") || (typeof id === "number" && Number.isFinite(id))) sides[side] = id;
    }
    selections[toothId] = sides;
  }
  return selections;
}

export function associationFor(point: LiveLandmark, added: boolean, selections: ReviewSideSelections = {}): LandmarkAssociation {
  const imageSide = point.imageSide === "image_left" || point.imageSide === "image_right" ? point.imageSide : null;
  return { landmarkId: point.id, toothId: point.toothId, rootId: !added && imageSide ? selections[point.toothId]?.[imageSide] ?? null : null,
    imageSide,
    origin: added ? "dentist_added" : "ai_prediction", confirmationStatus: "unreviewed" };
}

// Only explicit identifiers in a supported teeth[].roots[] structure are read.
// Unknown structures remain unavailable rather than inventing root identities.
export function rootsFromReview(review: unknown, toothIds: string[]): ReviewRoot[] {
  if (!review || typeof review !== "object" || !("teeth" in review) || !Array.isArray(review.teeth)) return [];
  const roots: ReviewRoot[] = [];
  for (const tooth of review.teeth) {
    if (!tooth || typeof tooth !== "object" || !Array.isArray(tooth.roots)) continue;
    const toothId = toothIds.find(id => id === String(tooth.tooth_id)) ?? toothIds.find(id => id === `T${tooth.tooth_id}`);
    if (!toothId) continue;
    for (const root of tooth.roots) {
      if (!root || typeof root !== "object") continue;
      const rootId = root.root_id;
      if (typeof rootId !== "string" && typeof rootId !== "number") continue;
      if (typeof rootId === "number" && !Number.isFinite(rootId)) continue;
      if (rootId === "") continue;
      if (roots.some(r => r.toothId === toothId && r.rootId === rootId)) continue;
      roots.push({ toothId, rootId, label: typeof root.label === "string" ? root.label : String(rootId), provisional: false });
    }
  }
  return roots;
}

export function validateAssociations(points: LiveLandmark[], associations: Record<string, LandmarkAssociation>, toothIds: string[], roots: ReviewRoot[], deleted: string[]): AssociationWarning[] {
  const warnings: AssociationWarning[] = [];
  const active = points.map(point => associations[point.id] ?? associationFor(point, point.id.startsWith("editor_")));
  for (const association of active) {
    const warn = (code: string, message: string) => warnings.push({ landmarkId: association.landmarkId, code, message });
    if (!association.toothId) warn("missing_tooth", "Assign a detected tooth.");
    else if (!toothIds.includes(association.toothId)) warn("invalid_tooth", "Choose a valid detected tooth.");
    if (association.rootId !== null && !roots.some(root => root.toothId === association.toothId && root.rootId === association.rootId)) warn("invalid_root", "Choose a root belonging to the assigned tooth, or Unassigned.");
    const point = points.find(p => p.id === association.landmarkId);
    if (point?.kind !== "apex" && association.imageSide === null) warn("missing_side", "Assign an image side before side-specific measurement review.");
    if (association.rootId === null) warn("missing_root", "Root is unassigned; review root association before root-specific measurement.");
    if (roots.some(root => root.toothId === association.toothId && root.rootId === association.rootId && root.provisional && !root.confirmed)) warn("provisional_root", "Provisional root: confirm the user-defined root before confirming its landmarks.");
    if (active.some(other => other.landmarkId !== association.landmarkId && other.toothId === association.toothId && other.rootId === association.rootId && other.imageSide === association.imageSide && points.find(p => p.id === other.landmarkId)?.kind === point?.kind)) warn("duplicate", "Another landmark has the same type, tooth, root, and image side; review both points.");
  }
  for (const id of deleted) {
    if (associations[id]) warnings.push({ landmarkId: id, code: "deleted_reference", message: "A deleted landmark still has an active association; undo deletion to review it." });
  }
  return warnings;
}