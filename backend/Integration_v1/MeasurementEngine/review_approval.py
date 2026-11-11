
"""Controlled research-prototype review approval.

No authentication is provided by this module.
Approval identities are self-declared and unverified.
"""

from copy import deepcopy
from datetime import datetime, timezone
import hashlib
import json
import math
import uuid


class ApprovalValidationError(ValueError):
    pass


def _point(value, width, height, name):
    if not (
        isinstance(value, (list, tuple))
        and len(value) == 2
        and all(
            isinstance(v, (int, float))
            and not isinstance(v, bool)
            and math.isfinite(v)
            for v in value
        )
    ):
        raise ApprovalValidationError(
            f"{name}: invalid coordinate"
        )

    x, y = value

    if not (0 <= x < width and 0 <= y < height):
        raise ApprovalValidationError(
            f"{name}: outside working image"
        )

    return [float(x), float(y)]


def _direction(value):
    if not (
        isinstance(value, (list, tuple))
        and len(value) == 2
        and all(
            isinstance(v, (int, float))
            and not isinstance(v, bool)
            and math.isfinite(v)
            for v in value
        )
    ):
        raise ApprovalValidationError(
            "Invalid root-axis direction"
        )

    norm = math.hypot(value[0], value[1])

    if norm < 1e-8:
        raise ApprovalValidationError(
            "Root-axis direction cannot be zero"
        )

    return [
        float(value[0]) / norm,
        float(value[1]) / norm
    ]


def build_approved_review(
    draft,
    decisions,
    reviewer,
    draft_sha256
):
    """
    Create a separate reviewed record from an existing draft.

    Decisions must explicitly specify every tooth and side.
    No approval is inferred from AI candidates.
    """

    if not isinstance(draft, dict):
        raise ApprovalValidationError("Invalid draft")

    if (
        draft.get("review_status") != "PENDING"
        or draft.get("coordinate_system")
        != "working_image_pixels"
    ):
        raise ApprovalValidationError(
            "Unsupported draft state or coordinate system"
        )

    size = draft.get("working_image_size_wh")

    if not (
        isinstance(size, list)
        and len(size) == 2
        and all(
            isinstance(v, int)
            and not isinstance(v, bool)
            and v > 0
            for v in size
        )
    ):
        raise ApprovalValidationError(
            "Invalid working image dimensions"
        )

    width, height = size

    if not isinstance(reviewer, dict):
        raise ApprovalValidationError(
            "Reviewer information required"
        )

    reviewer_name = reviewer.get("name")
    reviewer_role = reviewer.get("role")

    operator_review = reviewer == {"approval_kind": "LOCAL_OPERATOR_REVIEW", "identity_verified": False}
    if not operator_review and not (
        isinstance(reviewer_name, str)
        and reviewer_name.strip()
        and isinstance(reviewer_role, str)
        and reviewer_role.strip()
    ):
        raise ApprovalValidationError(
            "Reviewer name and role required"
        )

    if not isinstance(decisions, dict):
        raise ApprovalValidationError(
            "Approval decisions required"
        )

    original_teeth = draft.get("teeth")

    if not isinstance(original_teeth, list):
        raise ApprovalValidationError(
            "Invalid draft teeth"
        )

    tooth_decisions = decisions.get("teeth")

    if not isinstance(tooth_decisions, list):
        raise ApprovalValidationError(
            "Explicit tooth decisions required"
        )

    if len(tooth_decisions) != len(original_teeth):
        raise ApprovalValidationError(
            "A decision is required for every tooth"
        )

    result = deepcopy(draft)
    any_approved = False

    for tooth, decision in zip(
        result["teeth"], tooth_decisions
    ):
        if not isinstance(decision, dict):
            raise ApprovalValidationError(
                "Invalid tooth decision"
            )

        if decision.get("tooth_id") != tooth.get(
            "tooth_id"
        ):
            raise ApprovalValidationError(
                "Tooth decision mismatch"
            )

        mask_ok = decision.get("approve_mask")

        if type(mask_ok) is not bool:
            raise ApprovalValidationError(
                "Explicit mask decision required"
            )

        tooth["tooth_mask_approved"] = mask_ok
        tooth["overall_review_complete"] = False
        tooth["roots"] = []

        root_decisions = decision.get("roots")

        if not isinstance(root_decisions, list):
            raise ApprovalValidationError(
                "Explicit root decisions required"
            )

        root_ids = set()

        for root in root_decisions:
            if not isinstance(root, dict):
                raise ApprovalValidationError(
                    "Invalid root decision"
                )

            root_id = root.get("root_id")

            if not (
                isinstance(root_id, str)
                and root_id.strip()
                and root_id not in root_ids
            ):
                raise ApprovalValidationError(
                    "Invalid or duplicate root ID"
                )

            root_ids.add(root_id)

            reviewed = root.get("approve_root")

            if type(reviewed) is not bool:
                raise ApprovalValidationError(
                    "Explicit root decision required"
                )

            record = {
                "root_id": root_id,
                "reviewed": reviewed,
                "approved_apex_xy": None,
                "axis_origin_xy": None,
                "axis_direction_xy": None
            }

            if reviewed:
                record["approved_apex_xy"] = _point(
                    root.get("apex_xy"),
                    width, height, "Apex"
                )

            tooth["roots"].append(record)

        side_decisions = decision.get("sides")

        if not isinstance(side_decisions, dict):
            raise ApprovalValidationError(
                "Explicit side decisions required"
            )

        if set(side_decisions) != {
            "image_left", "image_right"
        }:
            raise ApprovalValidationError(
                "Both image-side decisions required"
            )

        for side_name in (
            "image_left", "image_right"
        ):
            side_decision = side_decisions[side_name]

            if not isinstance(side_decision, dict):
                raise ApprovalValidationError(
                    "Invalid side decision"
                )

            approve = side_decision.get(
                "approve_measurement"
            )

            if type(approve) is not bool:
                raise ApprovalValidationError(
                    "Explicit measurement decision required"
                )

            side = tooth["sides"][side_name]

            side["landmarks_reviewed"] = False
            side["measurement_approved"] = False
            side["approved_cej_xy"] = None
            side["approved_bone_level_xy"] = None
            side["selected_root_id"] = None

            if not approve:
                continue

            if not mask_ok:
                raise ApprovalValidationError(
                    "Cannot approve side without mask"
                )

            selected = side_decision.get(
                "selected_root_id"
            )

            approved_roots = [
                r for r in tooth["roots"]
                if r["root_id"] == selected
                and r["reviewed"] is True
            ]

            if len(approved_roots) != 1:
                raise ApprovalValidationError(
                    "Selected root must be reviewed"
                )

            side["approved_cej_xy"] = _point(
                side_decision.get("cej_xy"),
                width, height, "CEJ"
            )

            side["approved_bone_level_xy"] = _point(
                side_decision.get("bone_level_xy"),
                width, height, "Bone level"
            )

            side["selected_root_id"] = selected
            side["landmarks_reviewed"] = True
            side["measurement_approved"] = True
            any_approved = True

        tooth["overall_review_complete"] = True

    result["review_status"] = (
        "APPROVED_UNVERIFIED_IDENTITY"
        if any_approved
        else "REVIEWED_NO_MEASUREMENTS_APPROVED"
    )

    result["reviewer"] = ({"name": None, "role": None,
        "approval_kind": "LOCAL_OPERATOR_REVIEW", "identity_verified": False}
        if operator_review else {"name": reviewer_name.strip(),
        "role": reviewer_role.strip(), "identity_verified": False})

    result["approval_id"] = uuid.uuid4().hex
    result["approval_created_utc"] = datetime.now(
        timezone.utc
    ).isoformat()

    result["source_draft_sha256"] = draft_sha256
    result["clinical_validation"] = "NOT_ESTABLISHED"
    result["clinical_measurements_generated"] = False
    result["measurement_processor_status"] = (
        "READY_FOR_RESEARCH_GEOMETRY"
        if any_approved
        else "NO_MEASUREMENTS_APPROVED"
    )

    return result
