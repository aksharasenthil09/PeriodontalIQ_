
from pathlib import Path
import importlib.util
import json
import time
import uuid


PIPELINE_DIR = Path(__file__).resolve().parent

ROOT = PIPELINE_DIR.parent.parent

# Model checkpoints stored in the local Windows backend.
MODEL1_CHECKPOINT = ROOT / "models" / "model1_maskrcnn.pth"

MODEL2_CHECKPOINT = ROOT / "models" / "model2_cej_apex.pt"

MODEL3_CHECKPOINT = ROOT / "models" / "model3_bone_level.pt"


def import_module(name, filename):
    path = PIPELINE_DIR / filename

    spec = importlib.util.spec_from_file_location(
        name, path
    )

    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    return module


def run_periodontaliq(
    image_path,
    output_root,
    rotation_degrees=0.0,
    score_threshold=0.90,
    case_id=None
):
    image_path = Path(image_path)
    output_root = Path(output_root)

    if not image_path.is_file():
        raise FileNotFoundError(image_path)

    for checkpoint in (
        MODEL1_CHECKPOINT,
        MODEL2_CHECKPOINT,
        MODEL3_CHECKPOINT
    ):
        if not checkpoint.is_file():
            raise FileNotFoundError(checkpoint)

    if case_id is None:
        case_id = "case_" + uuid.uuid4().hex[:12]

    # Prevent path traversal and accidental reuse.
    if not isinstance(case_id, str):
        raise ValueError("case_id must be a string")

    if not case_id or not all(
        c.isascii() and (c.isalnum() or c in "_-")
        for c in case_id
    ):
        raise ValueError("Invalid case_id")

    case_dir = output_root / case_id

    # Never overwrite an existing case.
    case_dir.mkdir(
        parents=True,
        exist_ok=False
    )

    xray = import_module(
        "periodontaliq_xray_input",
        "xray_input.py"
    )

    model1 = import_module(
        "periodontaliq_model1",
        "model1_inference.py"
    )

    crops = import_module(
        "periodontaliq_crops",
        "tooth_crops.py"
    )

    model2 = import_module(
        "periodontaliq_model2",
        "model2_inference.py"
    )

    model3 = import_module(
        "periodontaliq_model3",
        "model3_inference.py"
    )

    start = time.perf_counter()

    # --------------------------------------------------------
    # 1. Prepare image and apply rotation before inference.
    # --------------------------------------------------------

    image_meta = xray.prepare_xray(
        image_path=image_path,
        output_dir=case_dir / "input",
        rotation_degrees=rotation_degrees
    )

    working_image = image_meta["working_image"]

    # --------------------------------------------------------
    # 2. Model 1: tooth segmentation.
    # --------------------------------------------------------

    m1, masks_path, m1_path = model1.predict_teeth(
        working_image_path=working_image,
        checkpoint_path=MODEL1_CHECKPOINT,
        output_dir=case_dir / "model1",
        score_threshold=score_threshold,
        mask_threshold=0.50
    )

    # --------------------------------------------------------
    # 3. Standardized tooth crops.
    # --------------------------------------------------------

    crop_meta, crop_meta_path = (
        crops.generate_tooth_crops(
            working_image_path=working_image,
            model1_result_path=m1_path,
            model1_masks_path=masks_path,
            output_dir=case_dir / "crops",
            horizontal_margin_px=25,
            vertical_margin_px=47
        )
    )

    # --------------------------------------------------------
    # 4. Model 2: CEJ and apex.
    # 5. Model 3: bone-level landmarks.
    # --------------------------------------------------------

    if m1["detections"] > 0:
        m2, m2_path = model2.predict_landmarks(
            crops_dir=case_dir / "crops",
            crop_metadata_path=crop_meta_path,
            checkpoint_path=MODEL2_CHECKPOINT,
            output_dir=case_dir / "model2",
            threshold=0.30,
            min_distance=12
        )

        m3, m3_path = model3.predict_bone_levels(
            crops_dir=case_dir / "crops",
            crop_metadata_path=crop_meta_path,
            checkpoint_path=MODEL3_CHECKPOINT,
            output_dir=case_dir / "model3"
        )

    else:
        # No detected teeth is a valid inference outcome.
        # Do not fabricate tooth or landmark predictions.
        m2 = {"teeth": []}
        m3 = {"teeth": []}
        m2_path = None
        m3_path = None

    # --------------------------------------------------------
    # 6. Combine predictions by explicit tooth ID.
    # --------------------------------------------------------

    m2_by_id = {
        int(t["tooth_id"]): t
        for t in m2["teeth"]
    }

    m3_by_id = {
        int(t["tooth_id"]): t
        for t in m3["teeth"]
    }

    m1_ids = {
        int(t["id"]) for t in m1["teeth"]
    }

    if (
        set(m2_by_id) != m1_ids
        or set(m3_by_id) != m1_ids
    ):
        raise RuntimeError(
            "Model tooth IDs do not align"
        )

    combined_teeth = []

    for tooth in m1["teeth"]:
        tooth_id = int(tooth["id"])

        m2_tooth = m2_by_id[tooth_id]
        m3_tooth = m3_by_id[tooth_id]

        combined_teeth.append({
            "tooth_id": tooth_id,
            "segmentation_confidence": tooth["score"],
            "segmentation_box_xyxy": tooth["box"],
            "crop_box_xyxy": m2_tooth["crop_box_xyxy"],
            "cej_candidates": m2_tooth["cej"],
            "apex_candidates": m2_tooth["apex"],
            "bone_level_candidates": (
                m3_tooth["bone_level"]
            ),
            "tooth_mask_approved": False,
            "landmarks_reviewed": False,
            "measurement_approved": False
        })

    elapsed = time.perf_counter() - start

    # --------------------------------------------------------
    # 7. Save combined case manifest.
    # --------------------------------------------------------

    manifest = {
        "schema_version": "1.0",
        "project": "PeriodontalIQ",
        "case_id": case_id,
        "source_radiograph": str(image_path),
        "working_radiograph": str(working_image),
        "rotation_degrees": rotation_degrees,
        "working_image_size_wh": (
            image_meta["working_size_wh"]
        ),
        "coordinate_system": "working_image_pixels",
        "original_coordinate_mapping": (
            "not_implemented"
        ),
        "model1_checkpoint": str(
            MODEL1_CHECKPOINT
        ),
        "model2_checkpoint": str(
            MODEL2_CHECKPOINT
        ),
        "model3_checkpoint": str(
            MODEL3_CHECKPOINT
        ),
        "tooth_count": len(combined_teeth),
        "total_pipeline_seconds": round(elapsed, 3),
        "ai_predictions_are_unreviewed": True,
        "dentist_review_required": True,
        "clinical_measurements_generated": False,
        "review_status": "PENDING",
        "files": {
            "image_metadata": str(
                case_dir / "input/image_metadata.json"
            ),
            "model1_results": str(m1_path),
            "model1_masks": str(masks_path),
            "crop_metadata": str(crop_meta_path),
            "model2_results": (
                str(m2_path) if m2_path else None
            ),
            "model3_results": (
                str(m3_path) if m3_path else None
            )
        },
        "teeth": combined_teeth
    }

    manifest_path = (
        case_dir / "combined_predictions.json"
    )

    with open(
        manifest_path, "w", encoding="utf-8"
    ) as f:
        json.dump(manifest, f, indent=2)

    return manifest, manifest_path
