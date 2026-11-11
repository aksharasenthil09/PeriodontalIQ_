import { LiveAssociationPanel } from "@/components/workspace/LiveAssociationPanel";
import { LiveFilteringSummary, type AssociationFiltering } from "@/components/workspace/LiveFilteringSummary";

import { useEffect, useReducer, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { Button } from "@/components/ui/button";
import { Plus, Trash2, Undo2, X } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { LiveReportManagement } from "@/components/workspace/LiveReportManagement";
import { LiveImagePreparation } from "@/components/workspace/LiveImagePreparation";
import { requestLiveInference } from "@/lib/liveInference";
import { LiveImageQualityPanel } from "@/components/workspace/LiveImageQualityPanel";
import { LiveConfidenceLegend, LiveLandmarkDetails } from "@/components/workspace/LiveConfidenceDetails";
import { emptyQualityReview, invalidateQualityImage, qualityDecision, technicalImageMetadata, validateImageQuality } from "@/lib/liveImageQuality";
import { model1Confidence } from "@/lib/liveConfidence";
import { LiveExplainabilityPanel } from "@/components/workspace/LiveExplainabilityPanel";
import { comparisonLandmarks, type OverlayComparisonMode } from "@/lib/liveExplainability";
import { appendActivity, emptyActivity, recordEditorActivity, reviewActivity, type ActivityInput } from "@/lib/liveReviewActivity";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { imageFileIssue, preparedUploadBody, SubmissionGuard } from "@/lib/liveImagePreparation";
import { validateReportHistory } from "@/lib/liveReports";
import { LiveMeasurementGeometry, LiveMeasurementLegend, LiveMeasurementTable } from "@/components/workspace/LiveMeasurementDisplay";
import { toothHasValidatedMeasurements, validatePythonMeasurements, type MeasurementContext } from "@/lib/liveMeasurements";
import { changedReviewTeeth, emptySessionReview, sessionLandmarkIssues, sessionReviewLabel, shouldBlockDraftReload, transitionReview, type ReviewRequirements } from "@/lib/liveDentistReview";
import { associationFor, rootsFromReview, sideSelectionsFromReview, type ReviewSideSelections, validateAssociations, type ReviewRoot, type LandmarkAssociation } from "@/lib/liveLandmarkAssociations";
import { editedLandmarks, editorReducer, emptyEditor, hasUnsupportedEdits, type EditorAction } from "@/lib/liveLandmarkEditor";
import { proposeAxisFromConfirmedAssociations } from "@/lib/liveRootGeometry";
import { buildEditorDraft, editorSnapshot, loadEditorDraft, verifyEditorDraft, DraftRevisionGuard } from "@/lib/liveDraftValidation";
import { hasUnsavedLiveChanges, inferenceCaseId, liveCaseLocation, liveCaseUrl, LiveCaseRequestScope } from "@/lib/liveCaseNavigation";
import { useLiveNavigationProtection } from "@/lib/useLiveNavigationProtection";


type Tooth = { toothId: string; confidence: number; bbox: number[]; overlayUrl: string };
type Landmark = { id: string; toothId: string; kind: "cej" | "apex" | "crest"; x: number; y: number; imageSide?: string };
type Review = { coordinate_system: string; teeth: Array<{ tooth_id: number | string; [key: string]: unknown }>; [key: string]: unknown };
type Result = { caseId: string; imageWidth: number; imageHeight: number; teeth: Tooth[]; landmarks: Landmark[]; reviewStatus: string; rotationDegrees: number };
type Proposals = { caseId: string; proposal_sha256: string;
  associationFiltering?: AssociationFiltering;
  associations: Record<string, LandmarkAssociation>; roots: ReviewRoot[];
  details: Record<string, { associationSource: string; resolution: string; reason: string | null }>;
  sides: Array<{ toothId: string; side: string; eligible: boolean; reason: string | null }> };
type ApprovalCandidate = {
  tooth_id: unknown;
  root_id: unknown;
  apex_xy: unknown;
  axis_origin_xy: unknown;
  axis_direction_xy: unknown;
  sides?: Record<string, { cej_xy: unknown; bone_level_xy: unknown }>;
};
type ApprovalSideDecision = {
  approve_measurement: boolean;
  selected_root_id?: string;
  cej_xy?: unknown;
  bone_level_xy?: unknown;
};
const colors = { cej: "hsl(var(--live-case-cej))", apex: "hsl(var(--live-case-apex))", crest: "hsl(var(--live-case-crest))" };

export default function LiveCasePreview() {
  const location = useLocation();
  const { caseId } = liveCaseLocation(location.search);
  return <LiveCaseSession key={caseId} caseId={caseId} />;
}

function LiveCaseSession({ caseId }: { caseId: string }) {
  const location = useLocation();
  const navigate = useNavigate();
  const requestedDraft = liveCaseLocation(location.search).draftId;
  const requestScope = useRef<LiveCaseRequestScope | null>(null);
  const BASE = `/api/frontend/cases/${encodeURIComponent(caseId)}`;
  useEffect(() => {
    if (!caseId) {
      setPatientInfo(null);
      return;
    }

    const controller = new AbortController();
    setPatientInfo(null);

    fetch(`${BASE}/patient`, { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error(`Patient lookup HTTP ${response.status}`);
        return response.json() as Promise<{
          caseId: string;
          patientId: string;
          radiographDate: string;
        }>;
      })
      .then(data => {
        if (!controller.signal.aborted && data.caseId === caseId) {
          setPatientInfo(data);
        }
      })
      .catch(error => {
        if (!controller.signal.aborted) {
          console.warn("Patient information unavailable:", error);
        }
      });

    return () => controller.abort();
  }, [caseId, BASE]);
  const [uploading, setUploading] = useState(false);
  const uploadGuard = useRef(new SubmissionGuard());
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [patientInfo, setPatientInfo] = useState<{
    caseId: string;
    patientId: string;
    radiographDate: string;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [masksVisible, setMasksVisible] = useState(true);
  const [landmarksVisible, setLandmarksVisible] = useState(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [editor, dispatchEditor] = useReducer(editorReducer, undefined, emptyEditor);
  const [sessionReview, setSessionReview] = useState(emptySessionReview);
  const [activity, setActivity] = useState(emptyActivity);
  const activityRef = useRef(activity);
  activityRef.current = activity;
  const [comparisonMode, setComparisonMode] = useState<OverlayComparisonMode>("current");
  const [qualityReview, setQualityReview] = useState(() => emptyQualityReview(caseId));
  const qualityAssessment = validateImageQuality(null, null);
  const technicalMetadata = technicalImageMetadata({ width: result?.imageWidth, height: result?.imageHeight });
  const [movementDirty, setMovementDirty] = useState(false);
  const [hiddenMasks, setHiddenMasks] = useState<string[]>([]);
  const savedEditorRef = useRef(JSON.stringify({ corrections: {}, added: {}, deleted: [], associations: {}, provisionalRoots: [] }));
  const editorRef = useRef(editor);
  editorRef.current = editor;
  const draftGuard = useRef(new DraftRevisionGuard());
  const caseIdRef = useRef(caseId);
  caseIdRef.current = caseId;
  const reviewRef = useRef(sessionReview);
  reviewRef.current = sessionReview;
  const [sideSelections, setSideSelections] = useState<ReviewSideSelections>({});
  const [suppliedRoots, setSuppliedRoots] = useState<ReviewRoot[]>([]);
  const [rootStatus, setRootStatus] = useState("Review root information not loaded.");
  const [validationVisible, setValidationVisible] = useState(false);
  const [loadingDraft, setLoadingDraft] = useState(false);
  const corrections = editor.corrections;
  const [selectedLandmark, setSelectedLandmark] = useState<string | null>(null);
  const [placementMode, setPlacementMode] = useState<Landmark["kind"] | null>(null);
  const dragChangedRef = useRef(false);
  const unsupportedEdits = hasUnsupportedEdits(editor);
  const editorDirty = JSON.stringify(editorSnapshot(editor)) !== savedEditorRef.current;
  const visibleLandmarks = result ? editedLandmarks(result.landmarks, editor) : [];
  const compared = comparisonLandmarks(result?.landmarks ?? [], editor, comparisonMode, selected);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [saveStatus, setSaveStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [proposals, setProposals] = useState<{ signature: string; data: Proposals } | null>(null);
  const [proposalError, setProposalError] = useState("");
  const proposalSignature = JSON.stringify(editorSnapshot(editor));
  const proposalsReady = proposals?.signature === proposalSignature && proposals.data.caseId === caseId;
  const editingDisabled = saving || loadingDraft || uploading;
  const roots = [...new Map([...(proposals?.data.roots ?? []), ...suppliedRoots, ...editor.provisionalRoots]
    .map(root => [`${root.toothId}:${typeof root.rootId}:${root.rootId}`, root])).values()];
  const activeAssociations = Object.fromEntries(visibleLandmarks.map(point => [point.id, editor.associations[point.id] ?? proposals?.data.associations[point.id] ?? associationFor(point, !!editor.added[point.id], sideSelections)]));
  const associationWarnings = validateAssociations(visibleLandmarks, { ...editor.associations, ...activeAssociations }, result?.teeth.map(t => t.toothId) ?? [], roots, editor.deleted);
  const provisionalAxes = roots
    .map(root => proposeAxisFromConfirmedAssociations(
      root.toothId,
      root.rootId,
      visibleLandmarks,
      activeAssociations
    ))
    .filter(axis => axis !== null);
  const measurementContext: MeasurementContext = {
    caseId, toothIds: result?.teeth.map(tooth => tooth.toothId) ?? [],
    imageWidth: result?.imageWidth ?? 0, imageHeight: result?.imageHeight ?? 0,
    roots, landmarks: visibleLandmarks, associations: activeAssociations,
    currentReview: null, expectedMeasurementRevisions: {}, editedToothIds: [],
  };
  // No measurement response or review-version contract has been confirmed. Do not
  // read guessed fields from existing prediction/draft endpoints or create requests.
  const measurements = validatePythonMeasurements(null, measurementContext);
  const reviewRequirements: Record<string, ReviewRequirements> = Object.fromEntries((result?.teeth ?? []).map(tooth => {
    const issues = sessionLandmarkIssues(tooth.toothId, result?.landmarks ?? [], editor, result?.teeth.map(t => t.toothId) ?? [], roots, sideSelections, result?.imageWidth ?? 0, result?.imageHeight ?? 0);
    return [tooth.toothId, { landmarkIssues: issues, validatedMeasurement: toothHasValidatedMeasurements(measurements, tooth.toothId), backendPersistence: false }];
  }));
  function dispatch(action: EditorAction) {
    const next = editorReducer(editorRef.current, action);
    if (next !== editorRef.current) draftGuard.current.changed();
    const timestamp = new Date().toISOString();
    activityRef.current = recordEditorActivity(activityRef.current, caseId, action, result?.landmarks ?? [], editorRef.current, next, sideSelections, timestamp);
    setActivity(activityRef.current);
    const affected = changedReviewTeeth(result?.teeth.map(tooth => tooth.toothId) ?? [], result?.landmarks ?? [], editorRef.current, next, sideSelections);
    if (affected.length) {
      const reviewed = transitionReview(reviewRef.current, { type: "invalidate", toothIds: affected, source: "landmarks" });
      recordActivity(reviewActivity(reviewRef.current, reviewed, true), timestamp);
      reviewRef.current = reviewed; setSessionReview(reviewed);
    }
    if (action.type === "move" || action.type === "undo") setMovementDirty(true);
    if (action.type === "reset" || action.type === "saved") setMovementDirty(false);
    editorRef.current = next;
    dispatchEditor(action);
  }
  function recordActivity(inputs: ActivityInput[], timestamp = new Date().toISOString()) {
    activityRef.current = appendActivity(activityRef.current, caseId, inputs, timestamp);
    setActivity(activityRef.current);
  }
  const unsavedSession = hasUnsavedLiveChanges({ unsupported: editorDirty, movements: movementDirty, dentistReview: sessionReview.dirty, imageQuality: qualityReview.dirty });
  const { authorizedNavigation, permittedDraftNavigation } = useLiveNavigationProtection(unsavedSession);
  const selectedPoint = visibleLandmarks.find(point => point.id === selectedLandmark);
  const selectedAssociation = selectedPoint ? activeAssociations[selectedPoint.id] : null;
  const toothPoints = visibleLandmarks.filter(point => !selected || point.toothId === selected);
  const confirmedCount = toothPoints.filter(point => editor.associations[point.id]?.confirmationStatus === "association_confirmed").length;
  function updateAssociation(association: LandmarkAssociation) {
    dispatch({ type: "associate", association });
    setSelected(association.toothId || null);
    setSaveStatus("Unsaved association correction; accepted with case approval.");
  }
  const svgRef = useRef<SVGSVGElement | null>(null);
  const draggingRef = useRef<string | null>(null);
  const reviewUrl = `/api/cases/${encodeURIComponent(caseId)}/review`;
  const draftsUrl = `/api/cases/${encodeURIComponent(caseId)}/review-drafts`;

  useEffect(() => {
    if (!result || result.caseId !== caseId) return;
    const controller = new AbortController();
    setProposalError("");
    fetch(`${BASE}/association-proposals`, { method: "POST", signal: controller.signal,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ version: 2, ...editorSnapshot(editor) }) })
      .then(async response => {
        if (!response.ok) throw new Error(`Association proposals HTTP ${response.status}: ${(await response.text()).slice(0,200)}`);
        return response.json() as Promise<Proposals>;
      }).then(data => {
        if (data.caseId !== caseId || !data.proposal_sha256 || !data.associations || !Array.isArray(data.sides)) throw new Error("Association proposal identity mismatch");
        if (!controller.signal.aborted) setProposals({ signature: proposalSignature, data });
      }).catch(e => { if (!controller.signal.aborted) setProposalError(e instanceof Error ? e.message : "Association proposals unavailable"); });
    return () => controller.abort();
  }, [result, caseId, proposalSignature]);

  function coordsFromPointer(event: React.PointerEvent<SVGSVGElement>) {
    const svg = svgRef.current;
    if (!svg) return null;
    const point = svg.createSVGPoint();
    point.x = event.clientX; point.y = event.clientY;
    const matrix = svg.getScreenCTM();
    if (!matrix) return null;
    const local = point.matrixTransform(matrix.inverse());
    if (!result) return null;
    return { x: Math.max(0, Math.min(result.imageWidth, local.x)), y: Math.max(0, Math.min(result.imageHeight, local.y)) };
  }

  function selectTooth(id: string | null) {
    setSelected(id);
    setSelectedLandmark(null);
    setPlacementMode(null);
  }

  function placePoint(event: React.PointerEvent<SVGSVGElement>) {
    if (!placementMode || !selected || editingDisabled || !result) return;
    if (!result.teeth.some(tooth => tooth.toothId === selected)) return;
    const position = coordsFromPointer(event);
    if (!position) return;
    dispatch({ type: "add", landmark: { id: `editor_${crypto.randomUUID()}`, toothId: selected, kind: placementMode, ...position } });
    setPlacementMode(null);
    setSelectedLandmark(null);
    setSaveStatus("Unsaved landmark addition");
  }

  function movePoint(event: React.PointerEvent<SVGSVGElement>) {
    const id = draggingRef.current;
    if (!id || !result || editingDisabled) return;
    const position = coordsFromPointer(event);
    const landmark = visibleLandmarks.find(l => l.id === id);
    if (!position || !landmark || (landmark.x === position.x && landmark.y === position.y)) return;
    const originalPoint = result.landmarks.find(point => point.id === id);
    dispatch({ type: "move", landmark: { ...landmark, ...position, ...(originalPoint ? { toothId: originalPoint.toothId, imageSide: originalPoint.imageSide } : {}) }, checkpoint: !dragChangedRef.current });
    dragChangedRef.current = true;
    setSaveStatus("Unsaved corrections");
  }

  function finishDrag(event: React.PointerEvent<SVGSVGElement>) {
    draggingRef.current = null;
    dragChangedRef.current = false;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  }

  async function loadDraft(id: string, predictions = result, permitted = false) {
    const scope = requestScope.current;
    if (!predictions || !scope?.active(caseId) || predictions.caseId !== caseId) return;
    if (!permitted && shouldBlockDraftReload(JSON.stringify(editorSnapshot(editorRef.current)) !== savedEditorRef.current, movementDirty, reviewRef.current.dirty)) {
      setSaveStatus("Reload blocked: unsaved edits or Session Review — Not Persisted decisions must be preserved. Save supported corrections or undo session-only edits; review decisions cannot be saved yet.");
      return;
    }
    const token = draftGuard.current.begin(caseId);
    setLoadingDraft(true);
    try {
    const response = await fetch(`${draftsUrl}/${encodeURIComponent(id)}`, { signal: scope.controller.signal });
    if (!response.ok) throw new Error(`Could not load draft (HTTP ${response.status})`);
    const loaded = loadEditorDraft(await response.json(), { ...predictions, caseId }, id);
    if (!scope.active(caseId)) return;
    if (!draftGuard.current.current(token, caseIdRef.current) || (!permitted && (JSON.stringify(editorSnapshot(editorRef.current)) !== savedEditorRef.current || reviewRef.current.dirty))) {
      setSaveStatus("Reload not applied: newer edits were made while the draft was loading. Edits and Undo were preserved.");
      return;
    }
    savedEditorRef.current = JSON.stringify(loaded);
    dispatch({ type: "reset", snapshot: loaded });
    if (permitted) { reviewRef.current = emptySessionReview(); setSessionReview(reviewRef.current); setQualityReview(emptyQualityReview(caseId)); activityRef.current = emptyActivity(); setActivity(activityRef.current); }
    setSelectedLandmark(null); setPlacementMode(null);
    setDraftId(id);
    setSaveStatus(`Loaded saved draft ${id.slice(0, 8)} (${Object.keys(loaded.corrections).length} moved, ${Object.keys(loaded.added).length} added, ${loaded.deleted.length} deleted)`);
    } catch (e) { if (scope.active(caseId)) setSaveStatus(e instanceof Error ? e.message : "Draft load failed; current edits were preserved."); }
    finally { if (scope.active(caseId)) setLoadingDraft(false); }
  }

  async function saveCorrections() {
    const scope = requestScope.current;
    if (!scope?.active(caseId)) return;
    if (!result || saving || loadingDraft) return;
    const pending = editorRef.current;
    const editCount = Object.keys(pending.corrections).length + Object.keys(pending.added).length +
      pending.deleted.length + Object.keys(pending.associations).length + pending.provisionalRoots.length;
    if (!editCount || JSON.stringify(editorSnapshot(pending)) === savedEditorRef.current) return;
    const snapshot = editorRef.current;
    const token = draftGuard.current.begin(caseId);
    const context = { ...result, caseId };
    setSaving(true); setSaveStatus("Saving draft locally…");
    try {
      const response = await fetch(reviewUrl, { signal: scope.controller.signal });
      if (!response.ok) throw new Error(`Could not read original review (HTTP ${response.status})`);
      const payload = buildEditorDraft(await response.json(), snapshot, context);
      if (!scope.active(caseId) || !draftGuard.current.current(token, caseIdRef.current)) throw new Error("Save cancelled: newer edits exist. Edits and Undo were preserved; save again.");
      const saved = await fetch(draftsUrl, { signal: scope.controller.signal, method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!saved.ok) throw new Error(`Draft save failed (HTTP ${saved.status}): ${(await saved.text()).slice(0, 300)}`);
      const data = await saved.json();
      if (data?.status !== "DRAFT_SAVED" || typeof data.draft_id !== "string" || !data.draft_id) throw new Error("Backend did not confirm draft save; edits and Undo were preserved.");
      // A status alone cannot prove that all corrections were accepted. Read back
      // through the existing draft endpoint before marking this snapshot saved.
      const readback = await fetch(`${draftsUrl}/${encodeURIComponent(data.draft_id)}`, { signal: scope.controller.signal });
      if (!readback.ok) throw new Error("Could not verify the saved corrections. Edits and Undo were preserved; retry verification on the local backend.");
      verifyEditorDraft(editorSnapshot(snapshot), loadEditorDraft(await readback.json(), context, data.draft_id));
      if (!scope.active(caseId) || !draftGuard.current.current(token, caseIdRef.current)) throw new Error("Save response not applied: newer edits exist. Edits and Undo were preserved; save again.");
      setDraftId(data.draft_id);
      savedEditorRef.current = JSON.stringify(editorSnapshot(snapshot));
      dispatch({ type: "saved" });
      authorizedNavigation.current = true;
      navigate(liveCaseUrl(caseId, data.draft_id), { replace: true });
      setSaveStatus(`Saved and verified unapproved draft ${data.draft_id.slice(0, 8)}.`);
    } catch (e) { if (scope.active(caseId)) setSaveStatus(e instanceof Error ? e.message : "Save failed; edits and Undo were preserved."); }
    finally { if (scope.active(caseId)) setSaving(false); }
  }
  async function continueToReport() {
    const scope = requestScope.current;
    if (!scope?.active(caseId) || !result || editingDisabled || !proposalsReady) return;
    const snapshot = editorRef.current;
    const displayedProposalHash = proposals!.data.proposal_sha256;
    const token = draftGuard.current.begin(caseId);
    setSaving(true); setSaveStatus("Saving and verifying landmark edits…");
    try {
      const originalResponse = await fetch(reviewUrl, { signal: scope.controller.signal });
      if (!originalResponse.ok) throw new Error(`Original review HTTP ${originalResponse.status}`);
      const payload = buildEditorDraft(await originalResponse.json(), snapshot, { ...result, caseId });
      if (!draftGuard.current.current(token, caseIdRef.current)) throw new Error("Landmarks changed during save. Try again.");
      const savedResponse = await fetch(draftsUrl, { method: "POST", signal: scope.controller.signal,
        headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
      if (!savedResponse.ok) throw new Error(`Draft save HTTP ${savedResponse.status}: ${(await savedResponse.text()).slice(0, 180)}`);
      const saved = await savedResponse.json();
      if (saved.status !== "DRAFT_SAVED" || typeof saved.draft_id !== "string") throw new Error("Draft not confirmed by backend");
      const check = await fetch(`${draftsUrl}/${encodeURIComponent(saved.draft_id)}`, { signal: scope.controller.signal });
      if (!check.ok) throw new Error("Saved draft read-back failed");
      verifyEditorDraft(editorSnapshot(snapshot), loadEditorDraft(await check.json(), { ...result, caseId }, saved.draft_id));
      if (!draftGuard.current.current(token, caseIdRef.current) || !scope.active(caseId)) throw new Error("New edits detected; save again");
      const candidatesResponse = await fetch(`${draftsUrl}/${encodeURIComponent(saved.draft_id)}/approval-candidates?case_wide=true`, { signal: scope.controller.signal });
      if (!candidatesResponse.ok) throw new Error(`Approval candidates HTTP ${candidatesResponse.status}: ${(await candidatesResponse.text()).slice(0,200)}`);
      const candidateData = await candidatesResponse.json() as {
        case_id: unknown; draft_id: unknown; draft_sha256: unknown; proposal_sha256: unknown;
        candidates: ApprovalCandidate[];
      };
      if (candidateData.case_id !== caseId || candidateData.draft_id !== saved.draft_id || typeof candidateData.draft_sha256 !== "string" || !Array.isArray(candidateData.candidates)) throw new Error("Approval candidates identity mismatch");
      if (candidateData.proposal_sha256 !== displayedProposalHash) throw new Error("Proposals changed since display. Refresh the case and review before approving.");
      const decisions = { teeth: payload.teeth.map((tooth) => {
        const tid = String(tooth.tooth_id);
        const candidates = candidateData.candidates.filter((c) => String(c.tooth_id) === tid);
        const roots = candidates.map((c) => ({ root_id: String(c.root_id), approve_root: true,
          apex_xy: c.apex_xy, axis_origin_xy: c.axis_origin_xy, axis_direction_xy: c.axis_direction_xy }));
        const sides: Record<string, ApprovalSideDecision> = {};
        for (const side of ["image_left", "image_right"]) {
          const matches = candidates.filter((c) => c.sides?.[side]);
          sides[side] = matches.length === 1 ? { approve_measurement: true,
            selected_root_id: String(matches[0].root_id), cej_xy: matches[0].sides[side].cej_xy,
            bone_level_xy: matches[0].sides[side].bone_level_xy } : { approve_measurement: false };
        }
        return { tooth_id: tooth.tooth_id, approve_mask: true, roots, sides };
      }) };
      if (!draftGuard.current.current(token, caseIdRef.current) || !scope.active(caseId)) throw new Error("Edits changed before approval");
      const approvalResponse = await fetch(`${draftsUrl}/${encodeURIComponent(saved.draft_id)}/approve`, {
        method: "POST", signal: scope.controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draft_sha256: candidateData.draft_sha256, decisions,
          case_wide_approval: true, proposal_sha256: displayedProposalHash,
          reviewer: { approval_kind: "LOCAL_OPERATOR_REVIEW", identity_verified: false } }) });
      if (!approvalResponse.ok) throw new Error(`Approval HTTP ${approvalResponse.status}: ${(await approvalResponse.text()).slice(0,300)}`);
      const approved = await approvalResponse.json();
      if (approved.case_id !== caseId || approved.draft_id !== saved.draft_id || !approved.persisted_approval || typeof approved.approval_id !== "string") throw new Error("Backend did not persist approval");
      savedEditorRef.current = JSON.stringify(editorSnapshot(snapshot));
      setDraftId(saved.draft_id);
      authorizedNavigation.current = true;
      navigate(`/live-report?case=${encodeURIComponent(caseId)}&draft=${encodeURIComponent(saved.draft_id)}&approval=${encodeURIComponent(approved.approval_id)}`);
    } catch (e) { if (scope.active(caseId)) setSaveStatus(e instanceof Error ? e.message : "Unable to continue"); }
    finally { if (scope.active(caseId)) setSaving(false); }
  }
  async function uploadResearchImage(file: File): Promise<boolean> {
    const scope = requestScope.current;
    if (!scope?.active(caseId)) return false;
    if (saving || loadingDraft || uploading) return false;
    if (unsavedSession && !window.confirm("Opening a new case will discard unsaved edits and session review decisions. Continue?")) return false;
    const issue = imageFileIssue(file);
    if (issue) { setUploadError(issue); return false; }
    if (!uploadGuard.current.start()) return false;
    setUploading(true); setUploadError(null);
    try {
      if (!patientInfo) throw new Error("Patient information is not loaded.");

      const nextCase = await requestLiveInference(
        file,
        scope.controller.signal,
        caseId,
        {
          patientMode: "existing",
          patientId: patientInfo.patientId,
          radiographDate: patientInfo.radiographDate,
        }
      );

      if (!scope.active(caseId)) return false;
      authorizedNavigation.current = true;
      navigate(liveCaseUrl(nextCase.caseId));
      return true;
    } catch (e) { if (scope.active(caseId)) setUploadError(e instanceof Error ? e.message : "Upload failed"); return false; }
    finally { uploadGuard.current.finish(); if (scope.active(caseId)) setUploading(false); }
  }
  useEffect(() => {
    const guard = draftGuard.current;
    activityRef.current = emptyActivity(); setActivity(activityRef.current); setComparisonMode("current");
    setQualityReview(emptyQualityReview(caseId));
    setSideSelections({}); setSuppliedRoots([]); setRootStatus("Loading dentist-review root information…"); setValidationVisible(false);
    savedEditorRef.current = JSON.stringify(editorSnapshot(emptyEditor()));
    setResult(null); setError(null); dispatch({ type: "reset" }); setSessionReview(emptySessionReview()); setHiddenMasks([]); setSelectedLandmark(null); setPlacementMode(null); setSaveStatus("");
    draggingRef.current = null; dragChangedRef.current = false;
    const scope = new LiveCaseRequestScope(caseId);
    requestScope.current = scope;
    const controller = scope.controller;
    if (!caseId) { setError("No case ID was supplied in the URL."); return () => scope.cancel(); }
    fetch(`${BASE}/results`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Backend returned HTTP ${response.status}`);
        return response.json() as Promise<Result>;
      })
      .then((data) => {
        if (!scope.active(caseId)) return;
        if (data.caseId !== caseId) throw new Error("Prediction response belongs to a different case.");
        if (!Array.isArray(data.teeth) || !Array.isArray(data.landmarks) || !data.imageWidth || !data.imageHeight) {
          throw new Error("Backend response is missing required prediction fields");
        }
        setResult(data);
        setSelected(null);
        void fetch(reviewUrl, { signal: controller.signal }).then(async response => {
          if (!response.ok) throw new Error(`Review unavailable (HTTP ${response.status})`);
          const review = await response.json() as Review;
          if (review.case_id !== caseId || !Array.isArray(review.teeth)) throw new Error("Review does not match this case");
          const loadedRoots = rootsFromReview(review, data.teeth.map(tooth => tooth.toothId));
          if (controller.signal.aborted) return;
          setSuppliedRoots(loadedRoots);
          setSideSelections(sideSelectionsFromReview(review, data.teeth.map(tooth => tooth.toothId)));
          setRootStatus(loadedRoots.length ? "Supplied root identifiers loaded from dentist review." : "No root records with identifiers available. Unassigned roots remain unresolved; supplied side selections are preserved and provisional labels are session-only.");
        }).catch(error => { if (!controller.signal.aborted) setRootStatus(error instanceof Error ? `${error.message}. Root information remains unavailable.` : "Root information unavailable."); });
      })
      .catch((e: Error) => { if (!controller.signal.aborted) setError(e.message); });
    return () => { scope.cancel(); guard.changed(); };
  }, [caseId]);
  useEffect(() => {
    const guard = draftGuard.current;
    if (!result || requestedDraft === draftId) return;
    const permitted = permittedDraftNavigation.current;
    permittedDraftNavigation.current = false;
    if (!requestedDraft) {
      savedEditorRef.current = JSON.stringify(editorSnapshot(emptyEditor()));
      dispatch({ type: "reset" }); setDraftId(null); setSaveStatus("");
      setSelectedLandmark(null); setPlacementMode(null);
      reviewRef.current = emptySessionReview(); setSessionReview(reviewRef.current);
      setQualityReview(emptyQualityReview(caseId)); activityRef.current = emptyActivity(); setActivity(activityRef.current);
      return;
    }
    void loadDraft(requestedDraft, result, permitted);
    return () => { guard.changed(); };
  }, [requestedDraft, result]);
  return <SidebarProvider><div className="flex min-h-screen w-full bg-background"><AppSidebar />
    <div className="min-w-0 flex-1"><header className="flex h-16 items-center gap-4 border-b bg-card px-6"><SidebarTrigger /><span className="font-semibold">Landmark Review</span></header>
      <main className="mx-auto max-w-6xl space-y-5 p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">Screen 2 - Landmark Review</h1>
            <p className="text-sm text-muted-foreground">
              Patient ID: {patientInfo?.patientId ?? "Not available"} | Case ID: {caseId}
            </p>
            <p className="text-sm text-muted-foreground">
              Radiograph Date: {patientInfo?.radiographDate ?? "Not available"} | AI predictions are unreviewed
            </p>
          </div>
        </div>
        {qualityReview.decision === "Image Quality Concern" && <div role="alert" className="sticky top-0 z-10 border border-destructive bg-background p-3 text-sm text-destructive">Image Quality Concern · Reconsider masks, landmarks, measurements, and final case review. Existing decisions remain separate.</div>}
        {uploadError && <p role="alert" className="text-sm text-destructive">{uploadError}</p>}
        {error && <div className="rounded-lg border border-destructive p-4 text-sm"><strong>Backend connection unavailable:</strong> {error}. Start FastAPI on 127.0.0.1:8001, then refresh this page.</div>}
        {!error && !result && <p>Loading predictions from local FastAPI…</p>}
        {result && <><div className="flex flex-wrap items-center gap-4 rounded-lg border p-3 text-sm"><label><input type="checkbox" checked={masksVisible} onChange={e => setMasksVisible(e.target.checked)} /> Tooth masks</label><label><input type="checkbox" checked={landmarksVisible} onChange={e => setLandmarksVisible(e.target.checked)} /> Landmarks</label></div>
          <div className="grid gap-5 lg:grid-cols-[minmax(0,3fr)_minmax(220px,1fr)]"><div className="rounded-lg border live-case-canvas p-2"><svg ref={svgRef} onPointerDown={comparisonMode === "original" ? undefined : placePoint} onPointerMove={movePoint} onPointerUp={finishDrag} onPointerCancel={finishDrag} aria-label="Radiograph landmark editor" viewBox={`0 0 ${result.imageWidth} ${result.imageHeight}`} className={`mx-auto h-auto w-full max-h-[75vh] touch-none ${placementMode ? "cursor-crosshair" : ""}`} preserveAspectRatio="xMidYMid meet">
            <image href={`${BASE}/image`} width={result.imageWidth} height={result.imageHeight} />
            {result.teeth.map(t => <g key={t.toothId} opacity={selected && selected !== t.toothId ? .35 : 1}>
              {masksVisible && !hiddenMasks.includes(t.toothId) && <image href={`${BASE}/masks/${encodeURIComponent(t.toothId.replace(/^T/, ""))}`} width={result.imageWidth} height={result.imageHeight} />}
              <rect x={t.bbox[0]} y={t.bbox[1]} width={t.bbox[2]-t.bbox[0]} height={t.bbox[3]-t.bbox[1]} fill="none" stroke="hsl(var(--live-case-box))" strokeWidth="2" />
            </g>)}
            {landmarksVisible && comparisonMode !== "original" && <LiveMeasurementGeometry measurements={measurements} selected={selected} />}
            {landmarksVisible && compared.original.map(point => <g key={`original_${point.id}`} pointerEvents="none"><circle data-original-landmark-id={point.id} cx={point.x} cy={point.y} r={11} fill="none" stroke={colors[point.kind]} strokeDasharray="3 2" strokeWidth={2} />{point.removed && <path d={`M ${point.x - 8} ${point.y - 8} l 16 16 M ${point.x + 8} ${point.y - 8} l -16 16`} stroke={colors[point.kind]} strokeWidth={2} />}<title>Original AI · {point.id}{point.removed ? " · Removed from current review" : ""}</title></g>)}
            {landmarksVisible && compared.current.map(l => <g key={l.id}><circle data-landmark-id={l.id} data-association-resolution={proposals?.data.details[l.id]?.resolution} data-association-source={proposals?.data.details[l.id]?.associationSource} aria-label={`${l.toothId} ${l.kind} landmark`} cx={l.x} cy={l.y} r={selectedLandmark === l.id ? 9 : 6} strokeDasharray={editor.added[l.id] ? "3 2" : undefined} fill={colors[l.kind]} stroke={selectedLandmark === l.id || corrections[l.id] || editor.added[l.id] ? "hsl(var(--live-case-corrected-outline))" : "hsl(var(--live-case-point-outline))"} strokeWidth={selectedLandmark === l.id ? 3 : 2} style={{ cursor: "grab", touchAction: "none" }} onPointerDown={e => { if (placementMode) return; e.stopPropagation(); e.preventDefault(); if (editingDisabled) return; setSelectedLandmark(l.id); draggingRef.current = l.id; dragChangedRef.current = false; e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId); }} /><title>{l.toothId} · {l.kind} · {editor.added[l.id] ? "Dentist Added" : "AI Prediction"} · {proposals?.data.details[l.id]?.associationSource ?? "Updating proposal"} · {activeAssociations[l.id]?.imageSide ?? "Side unresolved"} · Root {String(activeAssociations[l.id]?.rootId ?? "unresolved")} · {proposals?.data.details[l.id]?.reason ?? proposals?.data.details[l.id]?.resolution}</title></g>)}
          </svg>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-white/20 bg-black px-3 py-3 text-sm font-medium text-white" aria-label="Landmark color key">
              {([{ kind: "cej", label: "CEJ — Cementoenamel junction" }, { kind: "apex", label: "Root apex — Root tip" }, { kind: "crest", label: "Bone level — Alveolar bone crest" }] as const).map(item => (
                <span key={item.kind} className="inline-flex items-center gap-2">
                  <span className="inline-block h-3 w-3 shrink-0 rounded-full border border-foreground/40" style={{ backgroundColor: colors[item.kind] }} aria-hidden="true" />
                  <span className="text-white">{item.label}</span>
                </span>
              ))}
            </div>
          </div><aside className="space-y-3 rounded-lg border p-4"><h2 className="font-semibold">Detected teeth</h2><Button size="sm" variant={selected === null ? "default" : "outline"} className="w-full" onClick={() => selectTooth(null)}>Show all teeth</Button>{result.teeth.map(t => <Button key={t.toothId} className="w-full justify-between" variant={selected === t.toothId ? "default" : "outline"} onClick={() => selectTooth(t.toothId)}><span>Tooth {t.toothId}</span></Button>)}<div className="border-t pt-3 space-y-2"><div className="grid grid-cols-1 gap-2">
                {([{ kind: "cej", label: "Add CEJ" }, { kind: "apex", label: "Add Apex" }, { kind: "crest", label: "Add Bone Level" }] as const).map(tool => <Button key={tool.kind} size="sm" variant={placementMode === tool.kind ? "default" : "outline"} disabled={!selected || editingDisabled} aria-pressed={placementMode === tool.kind} onClick={() => { setComparisonMode("current"); setPlacementMode(tool.kind); setSelectedLandmark(null); setLandmarksVisible(true); }}><Plus className="h-4 w-4 mr-2" />{tool.label}</Button>)}
                <div className="flex gap-2">
                  <Tooltip><TooltipTrigger asChild><Button size="icon" variant="outline" aria-label="Delete Selected Landmark" disabled={!selectedLandmark || editingDisabled} onClick={() => { if (!selectedLandmark) return; dispatch({ type: "delete", id: selectedLandmark }); setSelectedLandmark(null); setSaveStatus("Unsaved landmark deletion"); }}><Trash2 className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Delete Selected Landmark</TooltipContent></Tooltip>
                  <Tooltip><TooltipTrigger asChild><Button size="icon" variant="outline" aria-label="Undo Last Edit" disabled={!editor.history.length || editingDisabled} onClick={() => { dispatch({ type: "undo" }); setSelectedLandmark(null); setPlacementMode(null); setSaveStatus("Last edit undone"); }}><Undo2 className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Undo Last Edit</TooltipContent></Tooltip>
                  <Tooltip><TooltipTrigger asChild><Button size="icon" variant="outline" aria-label="Cancel Editing Mode" disabled={!placementMode} onClick={() => setPlacementMode(null)}><X className="h-4 w-4" /></Button></TooltipTrigger><TooltipContent>Cancel Editing Mode</TooltipContent></Tooltip>
                </div>
              </div>
              {placementMode && <p role="status" className="text-xs text-accent">Placing {placementMode === "crest" ? "bone level" : placementMode.toUpperCase()} · Tooth {selected}</p>}
              <p className="text-xs">AI-proposed associations are included in case approval. Hover a point to inspect its proposal; select it only to correct an association. Unresolved associations withhold only affected sides.</p>
              <p role="status" className="text-xs">{proposalsReady ? `${proposals!.data.sides.filter(s => s.eligible).length} of ${proposals!.data.sides.length} sides have resolved proposals. Approve & Continue approves the complete displayed case and resolved associations.` : "Updating association proposals…"}</p>
              <LiveFilteringSummary ready={proposalsReady} filtering={proposals?.data.associationFiltering} />
              {proposalError && <p role="alert" className="text-xs text-destructive">{proposalError}</p>}
              {selectedPoint && selectedAssociation && <LiveAssociationPanel
                key={selectedPoint.id} point={selectedPoint} association={selectedAssociation}
                toothIds={result.teeth.map(t => t.toothId)} roots={roots} disabled={editingDisabled || !proposalsReady}
                proposalDetail={proposals?.data.details[selectedPoint.id]}
                warnings={associationWarnings.filter(w => w.landmarkId === selectedPoint.id)}
                onChange={a => updateAssociation(a)} />}
              <Button className="w-full" size="sm" disabled={editingDisabled || saving || !editorDirty} onClick={() => void saveCorrections()}>{saving ? "Saving…" : "Save Landmarks"}</Button>
              {saveStatus && <p role="status" className="text-xs break-words text-destructive">{saveStatus}</p>}
              <Button className="w-full" size="sm" disabled={editingDisabled || !result || !proposalsReady} onClick={() => void continueToReport()}>Approve &amp; Continue</Button>
              
            </div>
            </aside></div></>}
      </main></div></div></SidebarProvider>;
}





