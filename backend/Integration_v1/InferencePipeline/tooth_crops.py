
from pathlib import Path
import json
import numpy as np
from PIL import Image


def generate_tooth_crops(
    working_image_path,
    model1_result_path,
    model1_masks_path,
    output_dir,
    horizontal_margin_px=25,
    vertical_margin_px=47
):
    working_image_path = Path(working_image_path)
    model1_result_path = Path(model1_result_path)
    model1_masks_path = Path(model1_masks_path)
    output_dir = Path(output_dir)

    if horizontal_margin_px < 0 or vertical_margin_px < 0:
        raise ValueError("Crop margins must be nonnegative")

    with open(model1_result_path, encoding="utf-8") as f:
        model1 = json.load(f)

    if model1.get("coordinate_system") != "working_image_pixels":
        raise ValueError("Unexpected Model 1 coordinate system")

    with Image.open(working_image_path) as image:
        image = image.convert("RGB")
        width, height = image.size

        if model1["image_size"] != [width, height]:
            raise ValueError("Model 1 image dimensions do not match")

        with np.load(model1_masks_path) as saved:
            masks = saved["masks"].copy()
            boxes = saved["boxes"].copy()
            scores = saved["scores"].copy()

        if masks.shape != (len(model1["teeth"]), height, width):
            raise ValueError("Mask dimensions or count mismatch")

        if boxes.shape != (len(model1["teeth"]), 4):
            raise ValueError("Bounding-box dimensions mismatch")

        if scores.shape != (len(model1["teeth"]),):
            raise ValueError("Confidence-score dimensions mismatch")

        output_dir.mkdir(parents=True, exist_ok=True)

        records = []

        for index, tooth in enumerate(model1["teeth"]):
            tooth_id = int(tooth["id"])
            mask = masks[index].astype(bool)

            ys, xs = np.where(mask)

            if len(xs) == 0:
                raise ValueError(
                    f"Tooth {tooth_id} has an empty segmentation mask"
                )

            # Determine crop from actual predicted mask pixels.
            x_min = int(xs.min())
            x_max = int(xs.max()) + 1
            y_min = int(ys.min())
            y_max = int(ys.max()) + 1

            x1 = max(0, x_min - horizontal_margin_px)
            y1 = max(0, y_min - vertical_margin_px)
            x2 = min(width, x_max + horizontal_margin_px)
            y2 = min(height, y_max + vertical_margin_px)

            crop_box = [x1, y1, x2, y2]

            tooth_image = image.crop(tuple(crop_box))
            tooth_mask = (
                mask[y1:y2, x1:x2].astype(np.uint8) * 255
            )

            image_name = f"tooth_{tooth_id:02d}_image.png"
            mask_name = f"tooth_{tooth_id:02d}_mask.png"

            tooth_image.save(output_dir / image_name)
            Image.fromarray(tooth_mask).save(
                output_dir / mask_name
            )

            records.append({
                "tooth_id": tooth_id,
                "confidence": float(scores[index]),
                "crop_box_xyxy": crop_box,
                "crop_size_wh": [x2 - x1, y2 - y1],
                "image_file": image_name,
                "mask_file": mask_name,
                "dentist_approved": False,
                "touches_image_boundary": bool(
                    x1 == 0 or y1 == 0 or
                    x2 == width or y2 == height
                )
            })

    metadata = {
        "schema_version": "1.0",
        "source_image": str(working_image_path),
        "source_size_wh": [width, height],
        "coordinate_system": "working_image_pixels",
        "crop_policy": "predicted_mask_bbox_plus_fixed_margins",
        "horizontal_margin_px": horizontal_margin_px,
        "vertical_margin_px": vertical_margin_px,
        "dentist_review_required": True,
        "teeth": records
    }

    metadata_path = output_dir / "crop_metadata.json"

    with open(metadata_path, "w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata, metadata_path
