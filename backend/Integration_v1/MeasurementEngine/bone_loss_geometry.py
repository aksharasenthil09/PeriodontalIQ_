
import math
import numpy as np


def _point(value, name):
    p = np.asarray(value, dtype=float)

    if p.shape != (2,) or not np.all(np.isfinite(p)):
        raise ValueError(f"{name} must be a finite XY coordinate")

    return p


def calculate_bone_loss(
    cej_xy,
    bone_xy,
    apex_xy,
    axis_origin_xy,
    axis_direction_xy,
    approved=False
):
    """
    Calculate an axis-projected bone-loss percentage.

    All coordinates must share one image coordinate system.

    The axis direction must point from crown toward root apex.
    This is a geometric research calculation, not a diagnosis.
    """

    if not approved:
        return {
            "status": "WITHHELD_PENDING_APPROVAL",
            "bone_loss_percent": None
        }

    cej = _point(cej_xy, "CEJ")
    bone = _point(bone_xy, "Bone level")
    apex = _point(apex_xy, "Root apex")
    origin = _point(axis_origin_xy, "Axis origin")
    direction = _point(axis_direction_xy, "Axis direction")

    norm = np.linalg.norm(direction)

    if norm < 1e-8:
        return {
            "status": "INVALID_AXIS",
            "bone_loss_percent": None
        }

    unit_axis = direction / norm

    cej_position = float(np.dot(cej - origin, unit_axis))
    bone_position = float(np.dot(bone - origin, unit_axis))
    apex_position = float(np.dot(apex - origin, unit_axis))

    root_length = apex_position - cej_position
    bone_displacement = bone_position - cej_position

    if root_length <= 1e-6:
        return {
            "status": "INVALID_ROOT_GEOMETRY",
            "bone_loss_percent": None
        }

    if bone_displacement < -1e-6:
        return {
            "status": "BONE_CORONAL_TO_CEJ_REVIEW",
            "bone_loss_percent": None
        }

    if bone_displacement > root_length + 1e-6:
        return {
            "status": "BONE_BEYOND_APEX_REVIEW",
            "bone_loss_percent": None
        }

    percentage = 100.0 * bone_displacement / root_length

    return {
        "status": "GEOMETRY_CALCULATED",
        "bone_loss_percent": round(percentage, 2),
        "cej_to_bone_axis_px": round(bone_displacement, 3),
        "cej_to_apex_axis_px": round(root_length, 3),
        "method": "longitudinal_axis_projection",
        "clinical_validation": "NOT_ESTABLISHED"
    }
