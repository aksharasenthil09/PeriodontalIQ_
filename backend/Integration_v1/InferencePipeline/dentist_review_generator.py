
from pathlib import Path
from datetime import datetime, timezone
import json
import math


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


def make_review(manifest_path, output_path):
    manifest_path = Path(manifest_path)
    output_path = Path(output_path)

    with open(manifest_path, encoding="utf-8") as f:
        manifest = json.load(f)

    if manifest.get("coordinate_system") != "working_image_pixels":
        raise ValueError(
            "Expected working-image coordinate system"
        )

    if manifest.get("clinical_measurements_generated") is not False:
        raise ValueError(
            "Source manifest must not contain clinical measurements"
        )

    if manifest.get("ai_predictions_are_unreviewed") is not True:
        raise ValueError(
            "Source predictions must be marked unreviewed"
        )

    teeth = []
    seen_ids = set()

    for prediction in manifest["teeth"]:
        tooth_id = int(prediction["tooth_id"])

        if tooth_id in seen_ids:
            raise ValueError("Duplicate tooth ID")
        seen_ids.add(tooth_id)

        cej_candidates = prediction["cej_candidates"]
        apex_candidates = prediction["apex_candidates"]
        bone_candidates = prediction["bone_level_candidates"]

        for point in cej_candidates + apex_candidates:
            if not valid_xy(point.get("radiograph_xy")):
                raise ValueError(
                    f"Invalid landmark for tooth {tooth_id}"
                )

        for side in ("image_left", "image_right"):
            if side not in bone_candidates:
                raise ValueError(
                    f"Missing bone candidate for {side}"
                )
            if not valid_xy(
                bone_candidates[side].get("radiograph_xy")
            ):
                raise ValueError(
                    f"Invalid bone point for tooth {tooth_id}"
                )

        # Preserve all AI CEJ suggestions without assigning
        # anatomical sides automatically.
        #
        # Side association must be reviewed by the dentist.
        sides = {}

        for side in ("image_left", "image_right"):
            sides[side] = {
                "ai_cej_candidates": [
                    dict(point) for point in cej_candidates
                ],
                "ai_bone_level_candidate": dict(
                    bone_candidates[side]
                ),
                "approved_cej_xy": None,
                "approved_bone_level_xy": None,
                "selected_root_id": None,
                "landmarks_reviewed": False,
                "measurement_approved": False
            }

        issues = [
            "Tooth segmentation requires dentist review",
            "CEJ landmarks require anatomical side assignment",
            "Root apex candidates require root association",
            "Bone-level landmarks require dentist verification",
            "Root-axis geometry requires dentist review",
            "Clinical measurements are withheld"
        ]

        if not cej_candidates:
            issues.append("No CEJ candidate detected")

        if not apex_candidates:
            issues.append("No root-apex candidate detected")

        x1, y1, x2, y2 = prediction["crop_box_xyxy"]
        width, height = manifest["working_image_size_wh"]

        if (
            x1 <= 0 or y1 <= 0
            or x2 >= width or y2 >= height
        ):
            issues.append(
                "Crop touches working-image boundary; "
                "verify anatomy is fully visible"
            )

        teeth.append({
            "tooth_id": tooth_id,
            "crop_box_xyxy": prediction["crop_box_xyxy"],
            "ai_apex_candidates": [
                dict(point) for point in apex_candidates
            ],
            "roots": [],
            "sides": sides,
            "review_issues": issues,
            "tooth_mask_approved": False,
            "overall_review_complete": False
        })

    review = {
        "schema_version": "1.1",
        "project": "PeriodontalIQ",
        "case_id": manifest["case_id"],
        "source_radiograph": manifest["source_radiograph"],
        "working_radiograph": manifest["working_radiograph"],
        "working_image_size_wh": (
            manifest["working_image_size_wh"]
        ),
        "rotation_degrees": manifest["rotation_degrees"],
        "coordinate_system": "working_image_pixels",
        "original_coordinate_mapping": (
            manifest.get(
                "original_coordinate_mapping",
                "not_implemented"
            )
        ),
        "created_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "source_manifest": str(manifest_path),
        "review_status": "PENDING",
        "reviewer": None,
        "ai_predictions_are_unreviewed": True,
        "clinical_measurements_generated": False,
        "measurement_processor_status": (
            "BLOCKED_UNTIL_WORKING_COORDINATE_SUPPORT"
        ),
        "teeth": teeth
    }

    # Exclusive creation protects existing dentist edits.
    output_path.parent.mkdir(parents=True, exist_ok=True)

    with output_path.open("x", encoding="utf-8") as f:
        json.dump(review, f, indent=2)

    return review, output_path
