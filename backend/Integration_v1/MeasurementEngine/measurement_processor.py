
import importlib.util
import math
from pathlib import Path

_GEOMETRY_PATH = Path(__file__).with_name("bone_loss_geometry.py")
_spec = importlib.util.spec_from_file_location(
    "periodontaliq_geometry", _GEOMETRY_PATH
)
_geometry = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(_geometry)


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


def withheld(reason):
    return {
        "status": "WITHHELD",
        "bone_loss_percent": None,
        "reason": reason
    }


def process_side(tooth, side_name):
    if not isinstance(tooth, dict):
        return withheld("INVALID_TOOTH_RECORD")

    sides = tooth.get("sides", {})
    if not isinstance(sides, dict):
        return withheld("INVALID_SIDES_RECORD")

    side = sides.get(side_name)
    if not isinstance(side, dict):
        return withheld("SIDE_RECORD_MISSING")

    if tooth.get("tooth_mask_approved") is not True:
        return withheld("MASK_NOT_APPROVED")

    if tooth.get("overall_review_complete") is not True:
        return withheld("REVIEW_INCOMPLETE")

    if side.get("landmarks_reviewed") is not True:
        return withheld("LANDMARKS_NOT_REVIEWED")

    if side.get("measurement_approved") is not True:
        return withheld("MEASUREMENT_NOT_APPROVED")

    cej = side.get("approved_cej_xy")
    bone = side.get("approved_bone_level_xy")

    if not valid_xy(cej) or not valid_xy(bone):
        return withheld("INVALID_APPROVED_LANDMARKS")

    root_id = side.get("selected_root_id")
    if not isinstance(root_id, str) or not root_id.strip():
        return withheld("ROOT_NOT_SELECTED")

    roots = tooth.get("roots", [])
    if not isinstance(roots, list):
        return withheld("INVALID_ROOT_RECORDS")

    matches = [
        r for r in roots
        if isinstance(r, dict) and r.get("root_id") == root_id
    ]

    if len(matches) != 1:
        return withheld("ROOT_ASSOCIATION_INVALID")

    root = matches[0]

    if root.get("reviewed") is not True:
        return withheld("ROOT_NOT_REVIEWED")

    apex = root.get("approved_apex_xy")
    origin = root.get("axis_origin_xy")
    direction = root.get("axis_direction_xy")

    if not all(valid_xy(p) for p in (apex, origin, direction)):
        return withheld("INVALID_ROOT_GEOMETRY")

    calculation = _geometry.calculate_bone_loss(
        cej_xy=cej,
        bone_xy=bone,
        apex_xy=apex,
        axis_origin_xy=origin,
        axis_direction_xy=direction,
        approved=True
    )

    return {
        "status": calculation["status"],
        "bone_loss_percent": calculation.get("bone_loss_percent"),
        "reason": (
            None if calculation["status"] == "GEOMETRY_CALCULATED"
            else calculation["status"]
        ),
        "geometry": calculation,
        "selected_root_id": root_id
    }


def process_review(review):
    if not isinstance(review, dict):
        raise ValueError("Review must be a dictionary")

    if review.get("coordinate_system") not in ("original_radiograph_pixels", "working_image_pixels"):
        raise ValueError("Unsupported coordinate system")

    teeth = review.get("teeth")
    if not isinstance(teeth, list):
        raise ValueError("Review must contain a teeth list")

    results = []
    calculated = 0

    for tooth in teeth:
        side_results = {}

        for side_name in ("image_left", "image_right"):
            result = process_side(tooth, side_name)
            side_results[side_name] = result

            if result["status"] == "GEOMETRY_CALCULATED":
                calculated += 1

        results.append({
            "tooth_id": tooth.get("tooth_id"),
            "sides": side_results
        })

    return {
        "project": "PeriodontalIQ",
        "source_radiograph": review.get("source_radiograph"),
        "measurement_method": "longitudinal_axis_projection",
        "clinical_validation": "NOT_ESTABLISHED",
        "measurements_calculated": calculated,
        "teeth": results
    }
