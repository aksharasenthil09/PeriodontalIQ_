
from pathlib import Path
from fastapi import FastAPI, HTTPException
import json

app = FastAPI(
    title="PeriodontalIQ Local API",
    version="0.1.0",
    description=(
        "Local research prototype backend. "
        "Not validated for clinical diagnosis."
    )
)

PIPELINE_ROOT = Path(__file__).resolve().parents[1] / "InferencePipeline"

CASE_ROOTS = [
    PIPELINE_ROOT / "EndToEndTests",
    PIPELINE_ROOT / "MultiXrayTests",
    PIPELINE_ROOT / "LocalAPICases"
]


def find_case(case_id):
    if (
        not case_id
        or "/" in case_id
        or "\\" in case_id
        or case_id in (".", "..")
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid case ID"
        )

    for root in CASE_ROOTS:
        if not root.is_dir():
            continue

        # Direct case directory
        candidate = root / case_id

        if candidate.is_dir():
            return candidate

        # Cases inside multi-X-ray test run directories
        for run in root.iterdir():
            if not run.is_dir():
                continue

            candidate = run / case_id

            if candidate.is_dir():
                return candidate

    raise HTTPException(
        status_code=404,
        detail="Case not found"
    )


def read_json(path):
    if not path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Requested record not found"
        )

    try:
        with path.open(encoding="utf-8") as f:
            return json.load(f)
    except (OSError, ValueError):
        raise HTTPException(
            status_code=500,
            detail="Unable to read case record"
        )


@app.get("/health")
def health():
    return {
        "status": "ok",
        "project": "PeriodontalIQ",
        "mode": "local_research_prototype",
        "clinical_validation": "NOT_ESTABLISHED"
    }


@app.get("/cases/{case_id}/predictions")
def get_predictions(case_id: str):
    case_dir = find_case(case_id)

    return read_json(
        case_dir / "combined_predictions.json"
    )


@app.get("/cases/{case_id}/review")
def get_review(case_id: str):
    case_dir = find_case(case_id)

    return read_json(
        case_dir / "dentist_review/dentist_review.json"
    )


@app.get("/cases/{case_id}/measurements")
def get_measurements(case_id: str):
    case_dir = find_case(case_id)
    measurement_dir = case_dir / "measurements"

    if not measurement_dir.is_dir():
        return {
            "case_id": case_id,
            "measurement_results": [],
            "message": "No measurement runs available"
        }

    files = sorted(
        measurement_dir.glob("measurements_*.json"),
        key=lambda p: p.stat().st_mtime,
        reverse=True
    )

    return {
        "case_id": case_id,
        "measurement_results": [
            read_json(path) for path in files
        ]
    }


# ============================================================
# NEW X-RAY INFERENCE — LOCAL FILE PATH ONLY
# ============================================================

from pydantic import BaseModel, Field
from fastapi import HTTPException
import importlib.util
import sys
import uuid


class InferenceRequest(BaseModel):
    image_path: str
    rotation_degrees: float = Field(
        default=0.0, ge=-180, le=180
    )


def _load_module(name, path):
    spec = importlib.util.spec_from_file_location(
        name, path
    )
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


@app.post("/cases/infer")
def infer_case(request: InferenceRequest):

    image_path = Path(request.image_path).resolve()

    # Research prototype: accept only existing local images.
    # Restrict to the known anonymized DenPAR image tree.
    allowed_root = Path(__file__).resolve().parents[2] / "research_images"

    if not image_path.is_relative_to(allowed_root):
        raise HTTPException(
            status_code=403,
            detail="Image path outside allowed dataset"
        )

    if not image_path.is_file():
        raise HTTPException(
            status_code=404,
            detail="Image not found"
        )

    if image_path.suffix.lower() not in (
        ".jpg", ".jpeg", ".png",
        ".bmp", ".tif", ".tiff"
    ):
        raise HTTPException(
            status_code=400,
            detail="Unsupported image format"
        )

    runner = _load_module(
        "pi_pipeline_api_runner",
        PIPELINE_ROOT / "run_pipeline.py"
    )

    reviewer = _load_module(
        "pi_pipeline_api_reviewer",
        PIPELINE_ROOT / "dentist_review_generator.py"
    )

    output_root = (
        PIPELINE_ROOT / "LocalAPICases"
    )
    output_root.mkdir(
        parents=True, exist_ok=True
    )

    case_id = "api_" + uuid.uuid4().hex[:12]

    # Existing reusable inference pipeline.
    manifest_path = runner.run_periodontaliq(
        image_path=image_path,
        output_root=output_root,
        rotation_degrees=request.rotation_degrees,
        score_threshold=0.90,
        case_id=case_id
    )

    review_path = (
        output_root / case_id
        / "dentist_review/dentist_review.json"
    )

    # The runner returns multiple values, not a manifest path.
    # Use the known case-specific manifest location instead.
    manifest_file = (
        output_root / case_id / "combined_predictions.json"
    )

    if not manifest_file.is_file():
        raise RuntimeError(
            "Inference finished without a combined manifest"
        )

    reviewer.make_review(
        manifest_file,
        review_path
    )

    return {
        "case_id": case_id,
        "status": "INFERENCE_COMPLETE",
        "clinical_validation": "NOT_ESTABLISHED",
        "dentist_review_required": True,
        "predictions_path": str(
            output_root / case_id
            / "combined_predictions.json"
        ),
        "review_path": str(review_path)
    }


# ============================================================
# DENTIST REVIEW DRAFTS
# Drafts are never treated as approved measurements.
# ============================================================

from fastapi import Body
from datetime import datetime, timezone
import copy
import hashlib
from landmark_draft_validation import validate_editor_review
import json
import uuid


def _strip_approvals(review):
    """Force all clinical approval gates closed."""
    review = copy.deepcopy(review)
    review["review_status"] = "PENDING"

    for tooth in review["teeth"]:
        tooth["tooth_mask_approved"] = False
        tooth["overall_review_complete"] = False

        for root in tooth.get("roots", []):
            root["reviewed"] = False

        for side in tooth.get("sides", {}).values():
            side["landmarks_reviewed"] = False
            side["measurement_approved"] = False

    return review


@app.post("/cases/{case_id}/review-drafts")
def submit_review_draft(
    case_id: str,
    submitted_review: dict = Body(...)
):
    case_dir = find_case(case_id)

    original_path = (
        case_dir /
        "dentist_review/dentist_review.json"
    )

    original = read_json(original_path)

    if not isinstance(submitted_review, dict):
        raise HTTPException(
            status_code=422,
            detail="Review must be an object"
        )

    if (
        submitted_review.get("coordinate_system")
        != original.get("coordinate_system")
    ):
        raise HTTPException(
            status_code=422,
            detail="Coordinate system mismatch"
        )

    original_teeth = original.get("teeth")
    submitted_teeth = submitted_review.get("teeth")

    if (
        not isinstance(original_teeth, list)
        or not isinstance(submitted_teeth, list)
        or len(original_teeth) != len(submitted_teeth)
    ):
        raise HTTPException(
            status_code=422,
            detail="Tooth count mismatch"
        )

    for old_tooth, new_tooth in zip(
        original_teeth, submitted_teeth
    ):
        if (
            not isinstance(new_tooth, dict)
            or old_tooth.get("tooth_id")
            != new_tooth.get("tooth_id")
        ):
            raise HTTPException(
                status_code=422,
                detail="Tooth identity/order mismatch"
            )

        if not isinstance(
            new_tooth.get("roots"), list
        ):
            raise HTTPException(
                status_code=422,
                detail="Invalid roots record"
            )

        sides = new_tooth.get("sides")
        if not isinstance(sides, dict) or not all(
            isinstance(sides.get(k), dict)
            for k in ("image_left", "image_right")
        ):
            raise HTTPException(
                status_code=422,
                detail="Invalid sides record"
            )

    # Version 2: accept the editor state only after checking the actual AI
    # predictions and original dentist-review roots on the local server.
    # Legacy movement-only drafts retain their existing behavior.
    editor_fields = [i for i, t in enumerate(submitted_teeth)
                     if "editor_review_v2" in t]
    if editor_fields:
        if editor_fields != [0]:
            raise HTTPException(422, "Editor review must occur once on the first tooth")
        if not case_id.startswith("api_"):
            raise HTTPException(422, "Editor review requires a local inference case")
        bridge = _pi_bridge_module.frontend_results(case_id)
        original_landmarks = {
            p["id"]: {k: p[k] for k in ("id", "toothId", "kind", "x", "y", "imageSide") if k in p}
            for p in bridge["landmarks"]
        }
        tooth_ids = [t["toothId"] for t in bridge["teeth"]]
        if len(original_landmarks) != len(bridge["landmarks"]):
            raise HTTPException(422, "Duplicate AI landmark identities")
        known_roots = []
        for tooth in original_teeth:
            tooth_id = str(tooth["tooth_id"])
            for root in tooth.get("roots", []):
                if isinstance(root, dict) and (
                    (type(root.get("root_id")) is int and root["root_id"] >= 0) or
                    (isinstance(root.get("root_id"), str) and bool(root["root_id"]))
                ):
                    known_roots.append({"toothId": tooth_id, "rootId": root["root_id"]})
        if (original.get("working_image_size_wh") !=
                [bridge["imageWidth"], bridge["imageHeight"]]):
            raise HTTPException(422, "Working image dimensions mismatch")
        editor_value = submitted_teeth[0]["editor_review_v2"]
        if isinstance(editor_value, dict) and isinstance(editor_value.get("deleted"), list):
            if not all(isinstance(x, str) for x in editor_value["deleted"]):
                raise HTTPException(422, "Invalid deleted landmark IDs")
        from association_proposals import proposal_root_registry
        added_points = editor_value.get('added', {}) if isinstance(editor_value, dict) else {}
        manual = editor_value.get('associations', {}) if isinstance(editor_value, dict) else {}
        if isinstance(added_points, dict):
            known_roots.extend(proposal_root_registry({**original_landmarks, **added_points}, manual))
        validate_editor_review(
            submitted_teeth[0]["editor_review_v2"], original_landmarks,
            tooth_ids, bridge["imageWidth"], bridge["imageHeight"], known_roots
        )
        # Do not accept browser-supplied changes to masks, roots, sides,
        # tooth records, or original metadata through this endpoint.
        for old_tooth, new_tooth in zip(original_teeth, submitted_teeth):
            extras = set(new_tooth) - set(old_tooth)
            if extras - {"editor_review_v2"}:
                raise HTTPException(422, "Unexpected tooth fields in editor draft")
            cleaned = {k: v for k, v in new_tooth.items() if k != "editor_review_v2"}
            if cleaned != old_tooth:
                raise HTTPException(422, "Editor draft must preserve original tooth records")

    # Prevent edits to metadata outside the reviewable
    # tooth geometry by retaining original top-level fields.
    draft = copy.deepcopy(original)
    draft["teeth"] = copy.deepcopy(submitted_teeth)
    draft = _strip_approvals(draft)

    draft_id = uuid.uuid4().hex
    draft["draft_id"] = draft_id
    draft["draft_created_utc"] = datetime.now(
        timezone.utc
    ).isoformat()

    draft["original_review_sha256"] = (
        hashlib.sha256(
            original_path.read_bytes()
        ).hexdigest()
    )

    draft_dir = case_dir / "dentist_review/drafts"
    draft_dir.mkdir(parents=True, exist_ok=True)

    draft_path = (
        draft_dir / f"draft_{draft_id}.json"
    )

    with draft_path.open(
        "x", encoding="utf-8"
    ) as f:
        json.dump(draft, f, indent=2)

    return {
        "case_id": case_id,
        "draft_id": draft_id,
        "status": "DRAFT_SAVED",
        "approval_status": "NOT_APPROVED",
        "draft_path": str(draft_path)
    }


@app.get("/cases/{case_id}/review-drafts/{draft_id}")
def get_review_draft(case_id: str, draft_id: str):
    case_dir = find_case(case_id)

    if (
        len(draft_id) != 32
        or any(
            c not in "0123456789abcdef"
            for c in draft_id
        )
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid draft ID"
        )

    path = (
        case_dir / "dentist_review/drafts"
        / f"draft_{draft_id}.json"
    )

    return read_json(path)


# ============================================================
# DRAFT MEASUREMENT EVALUATION
# Drafts cannot authorize measurements.
# ============================================================

@app.post(
    "/cases/{case_id}/review-drafts/{draft_id}/evaluate"
)
def evaluate_review_draft(
    case_id: str,
    draft_id: str
):
    case_dir = find_case(case_id)

    if (
        len(draft_id) != 32
        or any(
            c not in "0123456789abcdef"
            for c in draft_id
        )
    ):
        raise HTTPException(
            status_code=400,
            detail="Invalid draft ID"
        )

    draft_path = (
        case_dir / "dentist_review/drafts"
        / f"draft_{draft_id}.json"
    )

    draft = read_json(draft_path)

    if (
        draft.get("draft_id") != draft_id
        or draft.get("review_status") != "PENDING"
    ):
        raise HTTPException(
            status_code=422,
            detail="Invalid draft state"
        )

    # Defense in depth: refuse any draft containing
    # approval flags, even if a file was modified manually.
    for tooth in draft.get("teeth", []):
        if (
            tooth.get("tooth_mask_approved") is not False
            or tooth.get("overall_review_complete") is not False
        ):
            raise HTTPException(
                status_code=422,
                detail="Draft contains approval flags"
            )

        for root in tooth.get("roots", []):
            if root.get("reviewed") is not False:
                raise HTTPException(
                    status_code=422,
                    detail="Draft contains approved root"
                )

        for side in tooth.get("sides", {}).values():
            if (
                side.get("landmarks_reviewed") is not False
                or side.get("measurement_approved") is not False
            ):
                raise HTTPException(
                    status_code=422,
                    detail="Draft contains approved side"
                )

    engine_path = (
        PIPELINE_ROOT.parent
        / "MeasurementEngine/case_measurements.py"
    )

    workflow = _load_module(
        "pi_case_workflow_api",
        engine_path
    )

    output_dir = (
        case_dir / "measurements/draft_evaluations"
    )

    result = workflow.calculate_case_measurements(
        review_path=draft_path,
        output_dir=output_dir
    )

    measurement = result["result"][
        "measurement_results"
    ]

    if measurement["measurements_calculated"] != 0:
        raise RuntimeError(
            "Draft unexpectedly generated measurements"
        )

    return {
        "case_id": case_id,
        "draft_id": draft_id,
        "status": "EVALUATED_WITHHELD",
        "measurements_calculated": 0,
        "measurement_result_path": result[
            "output_path"
        ],
        "clinical_validation": "NOT_ESTABLISHED"
    }


# ============================================================
# RESEARCH TEST ONLY — SYNTHETIC APPROVAL EVALUATION
# No case ID, no file paths, no persistence.
# Not a dentist authentication mechanism.
# ============================================================

from fastapi import Body


@app.post("/research-tests/approval-evaluate")
def research_test_approval_evaluate(
    payload: dict = Body(...)
):
    if payload.get("test_mode") is not True:
        raise HTTPException(
            status_code=403,
            detail="Explicit test mode required"
        )

    draft = payload.get("draft")
    decisions = payload.get("decisions")

    if not isinstance(draft, dict):
        raise HTTPException(
            status_code=422,
            detail="Synthetic draft required"
        )

    if draft.get("case_id") != "SYNTHETIC_TEST_ONLY":
        raise HTTPException(
            status_code=403,
            detail="Real case approval prohibited"
        )

    if draft.get("source_radiograph") != (
        "SYNTHETIC_TEST_ONLY"
    ):
        raise HTTPException(
            status_code=403,
            detail="Real radiograph approval prohibited"
        )

    if not isinstance(decisions, dict):
        raise HTTPException(
            status_code=422,
            detail="Explicit decisions required"
        )

    approval_module = _load_module(
        "pi_test_approval_service",
        PIPELINE_ROOT.parent
        / "MeasurementEngine/review_approval.py"
    )

    processor_module = _load_module(
        "pi_test_approval_processor",
        PIPELINE_ROOT.parent
        / "MeasurementEngine/measurement_processor_minimax.py"
    )

    try:
        approved = approval_module.build_approved_review(
            draft=draft,
            decisions=decisions,
            reviewer={
                "name": "SYNTHETIC TEST ONLY",
                "role": "AUTOMATED_REGRESSION_TEST"
            },
            draft_sha256=hashlib.sha256(
                json.dumps(
                    draft,
                    sort_keys=True
                ).encode("utf-8")
            ).hexdigest()
        )

        measurements = (
            processor_module.process_review(approved)
        )

    except approval_module.ApprovalValidationError as exc:
        raise HTTPException(
            status_code=422,
            detail=str(exc)
        )

    return {
        "mode": "SYNTHETIC_TEST_ONLY",
        "persisted": False,
        "reviewer_identity_verified": False,
        "clinical_validation": "NOT_ESTABLISHED",
        "approval_record": approved,
        "measurement_results": measurements
    }


# ============================================================
# AUTHENTICATED RESEARCH APPROVAL — SYNTHETIC ONLY
#
# Authentication and audit objects are configured only by
# the local test harness at this stage.
#
# No persistent accounts, clinical approvals, or server.
# ============================================================

from fastapi import Header

_research_auth = None
_research_audit = None


def configure_research_security(auth, audit):
    global _research_auth, _research_audit
    _research_auth = auth
    _research_audit = audit


@app.post(
    "/research-tests/authenticated-approval-evaluate"
)
def authenticated_research_approval_evaluate(
    payload: dict = Body(...),
    authorization: str = Header(default="")
):
    if _research_auth is None or _research_audit is None:
        raise HTTPException(
            status_code=503,
            detail="Research security not configured"
        )

    if not authorization.startswith("Bearer "):
        raise HTTPException(
            status_code=401,
            detail="Bearer authentication required"
        )

    token = authorization[len("Bearer "):]

    auth_module = _load_module(
        "pi_auth_for_research",
        PIPELINE_ROOT.parent
        / "LocalAPI/reviewer_auth.py"
    )

    try:
        identity = _research_auth.authenticate(token)
    except type(_research_auth).authenticate.__globals__["AuthenticationError"]:
        raise HTTPException(
            status_code=401,
            detail="Invalid or expired session"
        )

    if identity.get("role") != "TEST_ONLY":
        raise HTTPException(
            status_code=403,
            detail="Research test role required"
        )

    draft = payload.get("draft")
    decisions = payload.get("decisions")

    if (
        payload.get("test_mode") is not True
        or not isinstance(draft, dict)
        or draft.get("case_id") != "SYNTHETIC_TEST_ONLY"
        or draft.get("source_radiograph")
            != "SYNTHETIC_TEST_ONLY"
        or draft.get("working_radiograph")
            != "SYNTHETIC_TEST_ONLY"
        or draft.get("source_manifest")
            != "SYNTHETIC_TEST_ONLY"
    ):
        _research_audit.append(
            event_type="RESEARCH_APPROVAL_EVALUATION",
            reviewer_id=identity["reviewer_id"],
            outcome="REJECTED_NON_SYNTHETIC",
            details={"test_only": True}
        )
        raise HTTPException(
            status_code=403,
            detail="Synthetic test payload required"
        )

    approval_module = _load_module(
        "pi_approval_for_research",
        PIPELINE_ROOT.parent
        / "MeasurementEngine/review_approval.py"
    )

    processor_module = _load_module(
        "pi_processor_for_research",
        PIPELINE_ROOT.parent
        / "MeasurementEngine/measurement_processor_minimax.py"
    )

    decision_hash = hashlib.sha256(
        json.dumps(
            decisions,
            sort_keys=True,
            allow_nan=False
        ).encode("utf-8")
    ).hexdigest()

    try:
        approved = approval_module.build_approved_review(
            draft=draft,
            decisions=decisions,
            reviewer={
                "name": identity["display_name"],
                "role": identity["role"]
            },
            draft_sha256=hashlib.sha256(
                json.dumps(
                    draft,
                    sort_keys=True,
                    allow_nan=False
                ).encode("utf-8")
            ).hexdigest()
        )

        measurements = (
            processor_module.process_review(approved)
        )

    except approval_module.ApprovalValidationError as exc:
        _research_audit.append(
            event_type="RESEARCH_APPROVAL_EVALUATION",
            reviewer_id=identity["reviewer_id"],
            outcome="REJECTED_INVALID_DECISIONS",
            details={
                "decision_sha256": decision_hash,
                "reason": str(exc)
            }
        )
        raise HTTPException(
            status_code=422,
            detail=str(exc)
        )

    event = _research_audit.append(
        event_type="RESEARCH_APPROVAL_EVALUATION",
        reviewer_id=identity["reviewer_id"],
        outcome="SUCCESS_TEST_ONLY",
        details={
            "decision_sha256": decision_hash,
            "measurements_calculated":
                measurements["measurements_calculated"]
        }
    )

    return {
        "mode": "SYNTHETIC_TEST_ONLY",
        "authenticated_reviewer_id":
            identity["reviewer_id"],
        "professional_credentials_verified": False,
        "persisted_approval": False,
        "audit_event_id": event["event_id"],
        "audit_event_hash": event["event_hash"],
        "measurement_results": measurements
    }


# PERIODONTALIQ_FRONTEND_BRIDGE_V1
import importlib.util as _pi_importlib_util
_pi_bridge_spec = _pi_importlib_util.spec_from_file_location(
    "periodontaliq_frontend_bridge",
    str(Path(__file__).resolve().parent / "frontend_bridge.py")
)
_pi_bridge_module = _pi_importlib_util.module_from_spec(
    _pi_bridge_spec
)
_pi_bridge_spec.loader.exec_module(_pi_bridge_module)
app.include_router(_pi_bridge_module.router)

# PERIODONTALIQ_PERSISTED_RESEARCH_APPROVAL_V2

def _reconciled_draft_geometry(case_id, draft_id, case_wide=False):
    from approval_draft_guard import load_verified_draft
    from approval_geometry_reconciliation import reconcile_editor
    case_dir = find_case(case_id)
    verified = load_verified_draft(case_dir, case_id, draft_id)
    draft = verified['draft']
    if not case_id.startswith('api_'):
        raise ValueError('Reconciliation requires a local inference case')
    bridge = _pi_bridge_module.frontend_results(case_id)
    original = {
        p['id']: {k: p[k] for k in ('id', 'toothId', 'kind', 'x', 'y', 'imageSide') if k in p}
        for p in bridge['landmarks']
    }
    if len(original) != len(bridge['landmarks']):
        raise ValueError('Duplicate AI landmark IDs')
    base = read_json(case_dir / 'dentist_review/dentist_review.json')
    if base.get('working_image_size_wh') != [bridge['imageWidth'], bridge['imageHeight']]:
        raise ValueError('Working image dimensions mismatch')
    known_roots = []
    for tooth in base['teeth']:
        for root in tooth.get('roots', []):
            if isinstance(root, dict) and isinstance(root.get('root_id'), (int, str)):
                known_roots.append({'toothId': str(tooth['tooth_id']), 'rootId': root['root_id']})
    proposals = None
    if case_wide:
        proposals = _pi_bridge_module.association_proposals_for(case_id, draft['teeth'][0]['editor_review_v2'])
        known_roots.extend(r for r in proposals['roots'] if not r.get('provisional'))
        bridge['_associationProposals'] = proposals
    candidates = reconcile_editor(
        draft, original, [t['toothId'] for t in bridge['teeth']],
        known_roots, bridge['imageWidth'], bridge['imageHeight'], proposals=proposals
    )
    verified['snapshot_predictions'] = bridge
    return verified, candidates


@app.get('/cases/{case_id}/review-drafts/{draft_id}/approval-candidates')
def get_reconciled_approval_candidates(case_id: str, draft_id: str, case_wide: bool = False):
    from approval_draft_guard import DraftVerificationError
    from approval_geometry_reconciliation import GeometryReconciliationError
    try:
        verified, candidates = _reconciled_draft_geometry(case_id, draft_id, case_wide)
    except (DraftVerificationError, GeometryReconciliationError, ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    return {
        'case_id': case_id, 'draft_id': draft_id,
        'draft_sha256': verified['draft_sha256'],
        'status': 'CANDIDATES_NOT_APPROVED',
        'clinical_validation': 'NOT_ESTABLISHED',
        'candidates': candidates,
        'proposal_sha256': verified['snapshot_predictions'].get('_associationProposals', {}).get('proposal_sha256')
    }


@app.post('/cases/{case_id}/review-drafts/{draft_id}/approve')
def approve_persisted_research_draft(case_id: str, draft_id: str, payload: dict = Body(...)):
    """Explicit research approval only; self-declared identity, no clinical validation."""
    from approval_persistence import approve_saved_draft, ApprovalPersistenceError
    from approval_draft_guard import DraftVerificationError
    from approval_geometry_reconciliation import GeometryReconciliationError
    case_dir = find_case(case_id)
    approval_module = _load_module(
        'pi_persisted_approval',
        PIPELINE_ROOT.parent / 'MeasurementEngine/review_approval.py'
    )
    processor_module = _load_module(
        'pi_persisted_processor',
        PIPELINE_ROOT.parent / 'MeasurementEngine/measurement_processor_minimax.py'
    )
    try:
        case_wide = payload.get('case_wide_approval') is True
        verified, candidates = _reconciled_draft_geometry(case_id, draft_id, case_wide)
        if case_wide and payload.get('proposal_sha256') != verified['snapshot_predictions']['_associationProposals']['proposal_sha256']:
            raise ApprovalPersistenceError('Displayed proposals changed; review the refreshed proposals and approve again')
        if payload.get('draft_sha256') != verified['draft_sha256']:
            raise ApprovalPersistenceError('Draft changed since reviewer inspected candidates')
        return approve_saved_draft(
            case_dir, case_id, draft_id,
            payload.get('decisions'), payload.get('reviewer'),
            approval_module, processor_module, candidates,
            snapshot_predictions=verified['snapshot_predictions']
        )
    except (DraftVerificationError, GeometryReconciliationError,
            ApprovalPersistenceError, approval_module.ApprovalValidationError,
            ValueError) as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


@app.get('/cases/{case_id}/research-approvals')
def list_persisted_research_approvals(case_id: str):
    case_dir = find_case(case_id)
    folder = case_dir / 'dentist_review' / 'approvals'
    if not folder.exists():
        return {'case_id': case_id, 'approvals': []}
    approvals = []
    for path in sorted(folder.glob('approval_*.json'), reverse=True):
        record = read_json(path)
        approvals.append({
            'approval_id': record.get('approval_id'),
            'draft_id': record.get('draft_id'),
            'status': record.get('status'),
            'approval_created_utc': record.get('approval_created_utc'),
            'clinical_validation': 'NOT_ESTABLISHED'
        })
    return {'case_id': case_id, 'approvals': approvals}
