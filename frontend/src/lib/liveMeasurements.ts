import type { LiveLandmark } from "./liveLandmarkEditor";
import type { LandmarkAssociation, ReviewRoot, StableId } from "./liveLandmarkAssociations";

export type MeasurementSide = "image_left" | "image_right";
export type MeasurementPointKind = "cej" | "crest" | "apex";

/** Proposed contract only; no current FastAPI response or endpoint is assumed. */
export interface PythonMeasurementPoint {
  landmark_id: string;
  kind: MeasurementPointKind;
  tooth_id: string;
  root_id: StableId;
  image_side: MeasurementSide;
  x: number;
  y: number;
}
export interface PythonMeasurement {
  tooth_id: string;
  root_id: StableId | null;
  image_side: MeasurementSide;
  coordinate_system: "working_image_pixels";
  geometry: { cej: PythonMeasurementPoint; bone_level: PythonMeasurementPoint; root_apex: PythonMeasurementPoint };
  cej_to_bone_level_distance: number;
  cej_to_root_apex_distance: number;
  distance_unit: "px" | "mm";
  bone_loss_percentage: number;
  calculation_status: "validated" | "pending" | "unavailable" | "invalid";
  validation_warnings: string[];
  source_review: { draft_id: string | null; version: string; anatomy_fingerprint: string };
  measurement_revision: string;
  backend_approval_status?: "not_reviewed" | "needs_correction" | "approved" | "revoked";
}
export interface PythonMeasurementResponse {
  contract_version: "proposed_v1";
  case_id: string;
  measurements: PythonMeasurement[];
}
export interface MeasurementContext {
  caseId: string;
  toothIds: string[];
  imageWidth: number;
  imageHeight: number;
  roots: ReviewRoot[];
  landmarks: LiveLandmark[];
  associations: Record<string, LandmarkAssociation>;
  // Must be supplied by a confirmed Python review contract, never invented by React.
  currentReview: { draftId: string | null; version: string; anatomyFingerprints: Record<string, string> } | null;
  expectedMeasurementRevisions: Record<string, Partial<Record<MeasurementSide, string>>>;
  editedToothIds: string[];
}
export interface MeasurementWarning { toothId?: string; imageSide?: MeasurementSide; message: string }
export interface ValidatedMeasurementSet { measurements: PythonMeasurement[]; warnings: MeasurementWarning[] }
const record = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): value is string => typeof value === "string" && value.trim().length > 0;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const side = (value: unknown): value is MeasurementSide => value === "image_left" || value === "image_right";
const stableId = (value: unknown): value is StableId => text(value) || finite(value);

function checkedPoint(value: unknown, kind: MeasurementPointKind, measurement: Record<string, unknown>, context: MeasurementContext): PythonMeasurementPoint | null {
  if (!record(value) || value.kind !== kind || !text(value.landmark_id) || !finite(value.x) || !finite(value.y)) return null;
  if (!finite(context.imageWidth) || !finite(context.imageHeight) || context.imageWidth <= 0 || context.imageHeight <= 0) return null;
  if (value.x < 0 || value.x > context.imageWidth || value.y < 0 || value.y > context.imageHeight) return null;
  if (value.tooth_id !== measurement.tooth_id || value.root_id !== measurement.root_id || value.image_side !== measurement.image_side) return null;
  if (!text(value.tooth_id) || !stableId(value.root_id) || !side(value.image_side)) return null;
  const point = context.landmarks.find(point => point.id === value.landmark_id);
  const association = context.associations[value.landmark_id];
  if (!point || point.kind !== kind || point.toothId !== value.tooth_id || point.x !== value.x || point.y !== value.y) return null;
  if (!association || association.landmarkId !== value.landmark_id || association.toothId !== value.tooth_id || association.rootId !== value.root_id || association.imageSide !== value.image_side) return null;
  return { landmark_id: value.landmark_id, kind, tooth_id: value.tooth_id, root_id: value.root_id, image_side: value.image_side, x: value.x, y: value.y };
}

/** Validates supplied values and identity only. Never computes distances or percentages. */
export function validatePythonMeasurements(payload: unknown, context: MeasurementContext): ValidatedMeasurementSet {
  const output: ValidatedMeasurementSet = { measurements: [], warnings: [] };
  if (payload === null || payload === undefined) return output;
  if (!record(payload) || payload.contract_version !== "proposed_v1" || payload.case_id !== context.caseId || !Array.isArray(payload.measurements)) {
    output.warnings.push({ message: "Measurement response has an unsupported contract, invalid structure, or a different case ID." });
    return output;
  }
  const candidates = payload.measurements;
  for (const item of candidates) {
    if (!record(item)) { output.warnings.push({ message: "Invalid measurement record." }); continue; }
    const toothId = text(item.tooth_id) ? item.tooth_id : undefined;
    const imageSide = side(item.image_side) ? item.image_side : undefined;
    const issues: string[] = [];
    if (!toothId || !context.toothIds.includes(toothId)) issues.push("Unknown tooth ID.");
    if (!imageSide) issues.push("Unsupported image-side identifier.");
    if (item.coordinate_system !== "working_image_pixels") issues.push("Unsupported coordinate system.");
    if (!stableId(item.root_id) || !context.roots.some(root => root.toothId === toothId && root.rootId === item.root_id && !root.provisional)) issues.push("Missing, invalid, or provisional root association.");
    if (!Array.isArray(item.validation_warnings) || !item.validation_warnings.every(warning => typeof warning === "string")) issues.push("Validation warnings are missing or invalid.");
    else if (item.validation_warnings.length) issues.push(...item.validation_warnings.map(warning => `Python validation warning: ${warning}`));
    if (item.calculation_status !== "validated") issues.push("Awaiting validated Python measurement");
    if (!text(item.measurement_revision)) issues.push("Measurement revision is missing.");
    const source = record(item.source_review) ? item.source_review : null;
    const current = context.currentReview;
    if (!source || !current || !(source.draft_id === null || text(source.draft_id)) || !text(source.version) || !text(source.anatomy_fingerprint)
      || source.draft_id !== current.draftId || source.version !== current.version || !toothId || source.anatomy_fingerprint !== current.anatomyFingerprints[toothId]) issues.push("Measurement source review is missing or stale.");
    if (toothId && context.editedToothIds.includes(toothId)) issues.push("Measurement anatomy has changed since the source review.");
    const expected = toothId && imageSide ? context.expectedMeasurementRevisions[toothId]?.[imageSide] : undefined;
    if (expected && item.measurement_revision !== expected) issues.push("Measurement revision is stale.");
    if (toothId && imageSide && candidates.filter(candidate => record(candidate) && candidate.tooth_id === toothId && candidate.image_side === imageSide).length > 1) issues.push("Multiple measurements for the same tooth and side require explicit backend selection.");
    if (!finite(item.cej_to_bone_level_distance) || item.cej_to_bone_level_distance < 0) issues.push("CEJ-to-bone-level distance is missing or invalid.");
    if (!finite(item.cej_to_root_apex_distance) || item.cej_to_root_apex_distance <= 0) issues.push("CEJ-to-root-apex distance is missing or invalid.");
    if (!finite(item.bone_loss_percentage) || item.bone_loss_percentage < 0 || item.bone_loss_percentage > 100) issues.push("Bone-loss percentage is missing or outside 0–100; it has not been clamped.");
    if (item.distance_unit !== "px" && item.distance_unit !== "mm") issues.push("Unsupported distance units.");
    if (item.backend_approval_status !== undefined && !["not_reviewed", "needs_correction", "approved", "revoked"].includes(String(item.backend_approval_status))) issues.push("Unsupported backend approval status.");
    const geometry = record(item.geometry) ? item.geometry : null;
    const cej = checkedPoint(geometry?.cej, "cej", item, context);
    const bone = checkedPoint(geometry?.bone_level, "crest", item, context);
    const apex = checkedPoint(geometry?.root_apex, "apex", item, context);
    if (!cej || !bone || !apex) issues.push("Measurement coordinates or endpoint tooth/root/image-side associations are missing, invalid, or do not match current landmarks.");
    if (issues.length) { output.warnings.push(...issues.map(message => ({ toothId, imageSide, message }))); continue; }
    // The cast follows the explicit runtime checks above, not a trust of JSON input.
    output.measurements.push(item as unknown as PythonMeasurement);
  }
  return output;
}

export function measurementFor(set: ValidatedMeasurementSet, toothId: string, imageSide: MeasurementSide): PythonMeasurement | undefined {
  return set.measurements.find(item => item.tooth_id === toothId && item.image_side === imageSide);
}

export function measurementLineEligible(measurement: PythonMeasurement, context: MeasurementContext): boolean {
  return validatePythonMeasurements({ contract_version: "proposed_v1", case_id: context.caseId, measurements: [measurement] }, context).measurements.length === 1;
}

export function toothHasValidatedMeasurements(set: ValidatedMeasurementSet, toothId: string): boolean {
  return !!measurementFor(set, toothId, "image_left") && !!measurementFor(set, toothId, "image_right");
}