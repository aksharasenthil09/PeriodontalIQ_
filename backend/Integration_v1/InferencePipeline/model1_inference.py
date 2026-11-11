
from pathlib import Path
import json
import time

import numpy as np
import torch
from PIL import Image
from torchvision.models.detection import maskrcnn_resnet50_fpn_v2


def load_model(checkpoint_path):
    checkpoint_path = Path(checkpoint_path)

    if not checkpoint_path.is_file():
        raise FileNotFoundError(checkpoint_path)

    model = maskrcnn_resnet50_fpn_v2(
        weights=None,
        weights_backbone=None,
        num_classes=2
    )

    # Only load checkpoints from trusted project storage.
    checkpoint = torch.load(
        checkpoint_path,
        map_location="cpu",
        weights_only=True
    )

    if isinstance(checkpoint, dict):
        if "model_state_dict" in checkpoint:
            state = checkpoint["model_state_dict"]
        elif "state_dict" in checkpoint:
            state = checkpoint["state_dict"]
        elif "model" in checkpoint and isinstance(
            checkpoint["model"], dict
        ):
            state = checkpoint["model"]
        else:
            state = checkpoint
    else:
        raise ValueError("Unexpected checkpoint format")

    model.load_state_dict(state, strict=True)
    model.eval()
    return model


@torch.inference_mode()
def predict_teeth(
    working_image_path,
    checkpoint_path,
    output_dir,
    score_threshold=0.90,
    mask_threshold=0.50
):
    working_image_path = Path(working_image_path)
    output_dir = Path(output_dir)

    if not 0 <= score_threshold <= 1:
        raise ValueError("Invalid score threshold")

    if not 0 <= mask_threshold <= 1:
        raise ValueError("Invalid mask threshold")

    with Image.open(working_image_path) as im:
        image = im.convert("RGB")
        image_array = np.asarray(image).copy()

    height, width = image_array.shape[:2]

    tensor = torch.from_numpy(
        image_array
    ).permute(2, 0, 1).float() / 255.0

    torch.set_num_threads(min(2, torch.get_num_threads()))

    model = load_model(checkpoint_path)

    start = time.perf_counter()
    predictions = model([tensor])[0]
    elapsed = time.perf_counter() - start

    scores = predictions["scores"].cpu().numpy()
    labels = predictions["labels"].cpu().numpy()
    boxes = predictions["boxes"].cpu().numpy()
    masks = predictions["masks"].cpu().numpy()

    selected = np.where(
        (scores >= score_threshold) & (labels == 1)
    )[0]

    selected_boxes = boxes[selected].astype(np.float32)
    selected_scores = scores[selected].astype(np.float32)

    selected_masks = (
        masks[selected, 0] >= mask_threshold
    ).astype(np.uint8)

    # Save even when no teeth are detected.
    if len(selected) == 0:
        selected_masks = np.zeros(
            (0, height, width), dtype=np.uint8
        )

    teeth = []

    for index, detection_index in enumerate(selected):
        teeth.append({
            "id": index + 1,
            "score": float(scores[detection_index]),
            "box": [
                float(v) for v in boxes[detection_index]
            ]
        })

    output_dir.mkdir(parents=True, exist_ok=True)

    mask_path = output_dir / "model1_masks.npz"
    result_path = output_dir / "model1_result.json"

    np.savez_compressed(
        mask_path,
        masks=selected_masks,
        boxes=selected_boxes,
        scores=selected_scores
    )

    result = {
        "model": "Mask R-CNN ResNet50-FPN V2",
        "checkpoint": str(checkpoint_path),
        "image": str(working_image_path),
        "image_size": [width, height],
        "score_threshold": score_threshold,
        "mask_threshold": mask_threshold,
        "detections": len(teeth),
        "inference_seconds": round(elapsed, 3),
        "coordinate_system": "working_image_pixels",
        "dentist_approved": False,
        "teeth": teeth
    }

    with open(result_path, "w", encoding="utf-8") as f:
        json.dump(result, f, indent=2)

    del model

    return result, mask_path, result_path
