
"""PeriodontalIQ minimax measurement adapter.

Research prototype only. No clinical validation established.
Uses dentist-approved CEJ, bone crest and explicitly selected apex.
Does not modify the original measurement processor.
"""

import importlib.util
import math
from pathlib import Path


_MINIMAX_PATH = Path(__file__).with_name("minimax_measurement.py")

_spec = importlib.util.spec_from_file_location(
    "periodontaliq_minimax_geometry",
    _MINIMAX_PATH
)
_minimax = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_minimax)


def valid_xy(value):
    return (
        isinstance(value, (list, tuple))
        and len(value) == 2
        and all(
            isinstance(v, (int, float))
            and not isinstance(v, bool)
            and math.isfinite(v)
            for v in value
        )
    )


def withheld(reason, root_id=None, geometry=None):
    return {
        "status": "WITHHELD",
        "bone_loss_percent": None,
        "reason": reason,
        "geometry": geometry,
        "selected_root_id": root_id
    }


def process_side(tooth, side_name):
    if not isinstance(tooth, dict):
        return withheld("INVALID_TOOTH_RECORD")

    sides = tooth.get("sides")
    if not isinstance(sides, dict):
        return withheld("INVALID_SIDES_RECORD")

    side = sides.get(side_name)
    if not isinstance(side, dict):
        return withheld("SIDE_RECORD_MISSING")

    if side.get("unavailable_reason"):
        return withheld(side["unavailable_reason"])

    if tooth.get("tooth_mask_approved") is not True:
        return withheld("MASK_NOT_APPROVED")

    if tooth.get("overall_review_complete") is not True:
        return withheld("REVIEW_INCOMPLETE")

    if side.get("landmarks_reviewed") is not True:
        return withheld("LANDMARKS_NOT_REVIEWED")

    if side.get("measurement_approved") is not True:
        return withheld("MEASUREMENT_NOT_APPROVED")

    cej = side.get("approved_cej_xy")
    crest = side.get("approved_bone_level_xy")

    if not valid_xy(cej) or not valid_xy(crest):
        return withheld("INVALID_APPROVED_LANDMARKS")

    root_id = side.get("selected_root_id")
    if not isinstance(root_id, str) or not root_id.strip():
        return withheld("ROOT_NOT_SELECTED")

    roots = tooth.get("roots")
    if not isinstance(roots, list):
        return withheld("INVALID_ROOT_RECORDS", root_id)

    matches = [
        root for root in roots
        if isinstance(root, dict)
        and root.get("root_id") == root_id
    ]

    if len(matches) != 1:
        return withheld("ROOT_ASSOCIATION_INVALID", root_id)

    root = matches[0]

    if root.get("reviewed") is not True:
        return withheld("ROOT_NOT_REVIEWED", root_id)

    apex = root.get("approved_apex_xy")
    if not valid_xy(apex):
        return withheld("INVALID_APPROVED_APEX", root_id)

    try:
        calculation = _minimax.measure_side(
            cej=cej,
            crest=crest,
            apex=apex,
            min_x_span=1.0
        )
    except (ValueError, TypeError, ArithmeticError, OverflowError):
        return withheld("MINIMAX_CALCULATION_ERROR", root_id)

    if calculation.get("status") != "ok":
        return withheld(
            calculation.get("reason") or "MINIMAX_REVIEW_REQUIRED",
            root_id,
            calculation
        )

    percentage = calculation.get("percentage")
    if (
        not isinstance(percentage, (int, float))
        or not math.isfinite(percentage)
        
    ):
        return withheld("INVALID_MINIMAX_RESULT", root_id, calculation)

    return {
        "status": "GEOMETRY_CALCULATED",
        "bone_loss_percent": percentage,
        "reason": None,
        "geometry": calculation,
        "selected_root_id": root_id
    }


def process_review(review):
    if not isinstance(review, dict):
        raise ValueError("Review must be a dictionary")

    if review.get("coordinate_system") not in (
        "original_radiograph_pixels",
        "working_image_pixels"
    ):
        raise ValueError("Unsupported coordinate system")

    teeth = review.get("teeth")
    if not isinstance(teeth, list):
        raise ValueError("Review must contain a teeth list")

    results = []
    calculated = 0

    for tooth in teeth:
        if not isinstance(tooth, dict):
            raise ValueError("Invalid tooth record")

        side_results = {}

        for side_name in ("image_left", "image_right"):
            result = process_side(tooth, side_name)
            side_results[side_name] = result

            if result["status"] == "GEOMETRY_CALCULATED":
                calculated += 1

        valid_percentages = [
            result["bone_loss_percent"]
            for result in side_results.values()
            if result["status"] == "GEOMETRY_CALCULATED"
        ]

        results.append({
            "tooth_id": tooth.get("tooth_id"),
            "sides": side_results,
            "maximum_bone_loss_percent": (
                max(valid_percentages)
                if valid_percentages else None
            ),
            "valid_side_count": len(valid_percentages)
        })

    return {
        "project": "PeriodontalIQ",
        "measurement_method": "signed_cej_to_apex_orthogonal_projection",
        "source_radiograph": review.get("source_radiograph"),
        "clinical_validation": "NOT_ESTABLISHED",
        "research_only": True,
        "measurements_calculated": calculated,
        "teeth": results
    }
