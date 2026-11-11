
import io
import json
from pathlib import Path

import numpy as np
from PIL import Image
from fastapi import APIRouter, HTTPException, Body
from fastapi.responses import FileResponse, Response

router = APIRouter()

def _case(case_id):
    if not case_id.startswith("api_"):
        raise HTTPException(404, "Case not found")

    root = (Path(__file__).resolve().parents[1] / "InferencePipeline" / "LocalAPICases").resolve()

    case = (root / case_id).resolve()

    if case.parent != root or not case.is_dir():
        raise HTTPException(404, "Case not found")

    return case

def _manifest(case):
    path = case / "combined_predictions.json"
    if not path.is_file():
        raise HTTPException(404, "Predictions unavailable")
    return json.loads(path.read_text(encoding="utf-8"))

@router.get("/frontend/cases/{case_id}/image")
def frontend_image(case_id: str):
    case = _case(case_id)
    image = case / "input/working_radiograph.png"
    if not image.is_file():
        raise HTTPException(404, "Image unavailable")
    return FileResponse(image, media_type="image/png")


@router.get("/frontend/cases/{case_id}/masks/{tooth_id}")
def frontend_mask(case_id: str, tooth_id: int):
    case = _case(case_id)
    manifest = _manifest(case)

    tooth = next(
        (
            t for t in manifest["teeth"]
            if int(t["tooth_id"]) == tooth_id
        ),
        None
    )

    if tooth is None:
        raise HTTPException(404, "Tooth not found")

    mask_file = case / "model1/model1_masks.npz"
    if not mask_file.is_file():
        raise HTTPException(404, "Masks unavailable")

    width, height = manifest["working_image_size_wh"]

    with np.load(mask_file, allow_pickle=False) as archive:
        masks = archive["masks"]
        boxes = archive["boxes"]

        expected = np.asarray(
            tooth["segmentation_box_xyxy"],
            dtype=float
        )

        distances = np.max(
            np.abs(boxes.astype(float) - expected),
            axis=1
        )

        matches = np.flatnonzero(distances < 1.0)

        if len(matches) != 1:
            raise HTTPException(
                409,
                "Unable to uniquely associate tooth and mask"
            )

        mask = masks[int(matches[0])]

        if mask.ndim == 3 and mask.shape[0] == 1:
            mask = mask[0]

        if mask.shape != (height, width):
            raise HTTPException(
                409,
                "Mask dimensions do not match radiograph"
            )

        alpha = (
            (mask > 0.5).astype(np.uint8) * 89
        )

    rgba = np.zeros((height, width, 4), dtype=np.uint8)

    # Cyan tooth-mask overlay with transparent background.
    rgba[:, :, 0] = 0
    rgba[:, :, 1] = 210
    rgba[:, :, 2] = 235
    rgba[:, :, 3] = alpha

    image = Image.fromarray(rgba, mode="RGBA")
    buffer = io.BytesIO()
    image.save(buffer, format="PNG")

    return Response(
        content=buffer.getvalue(),
        media_type="image/png"
    )

@router.get("/frontend/cases/{case_id}/results")
def frontend_results(case_id: str):
    case = _case(case_id)
    data = _manifest(case)

    width, height = data["working_image_size_wh"]

    teeth = []
    landmarks = []

    for tooth in data["teeth"]:
        tooth_id = str(tooth["tooth_id"])

        teeth.append({
            "toothId": tooth_id,
            "confidence": tooth["segmentation_confidence"],
            "bbox": tooth["segmentation_box_xyxy"],
            "overlayUrl": (
                f"/frontend/cases/{case_id}/masks/"
                f"{tooth_id}"
            ),
            "visible": True,
            "approved": False
        })

        for kind, key, model in (
            ("cej", "cej_candidates", "model2"),
            ("apex", "apex_candidates", "model2")
        ):
            for index, candidate in enumerate(tooth[key]):
                x, y = candidate["radiograph_xy"]
                landmarks.append({
                    "id": f"{case_id}_{tooth_id}_{kind}_{index}",
                    "toothId": tooth_id,
                    "kind": kind,
                    "x": x,
                    "y": y,
                    "origin": "ai",
                    "score": candidate.get("peak_score"),
                    "model": model
                })

        for side, candidate in tooth[
            "bone_level_candidates"
        ].items():
            x, y = candidate["radiograph_xy"]
            landmarks.append({
                "id": f"{case_id}_{tooth_id}_crest_{side}",
                "toothId": tooth_id,
                "kind": "crest",
                "x": x,
                "y": y,
                "origin": "ai",
                "model": "model3",
                "imageSide": side
            })

    return {
        "caseId": case_id,
        "imageUrl": f"/frontend/cases/{case_id}/image",
        "imageWidth": width,
        "imageHeight": height,
        "coordinateSystem": data["coordinate_system"],
        "rotationDegrees": data["rotation_degrees"],
        "teeth": teeth,
        "landmarks": landmarks,
        "landmarksApproved": {
            t["toothId"]: False for t in teeth
        },
        "crestApproved": {
            t["toothId"]: False for t in teeth
        },
        "axes": {},
        "measurementApproved": {},
        "reviewStatus": "PENDING",
        "clinicalMeasurementsGenerated": False
    }



def association_proposals_for(case_id, editor):
    from association_policy import association_proposals
    case = _case(case_id)
    predictions = frontend_results(case_id)
    review = json.loads((case/'dentist_review/dentist_review.json').read_text(encoding='utf-8'))
    masks = {}
    path = case/'model1/model1_masks.npz'
    if path.is_file():
        with np.load(path, allow_pickle=False) as archive:
            boxes = archive['boxes'].astype(float)
            for tooth in predictions['teeth']:
                matches = np.flatnonzero(np.max(np.abs(boxes - np.asarray(tooth['bbox'])), axis=1) < 1.0)
                if len(matches) == 1:
                    mask = archive['masks'][int(matches[0])]
                    if mask.ndim == 3 and mask.shape[0] == 1:
                        mask = mask[0]
                    if mask.shape == (predictions['imageHeight'], predictions['imageWidth']):
                        masks[tooth['toothId']] = mask > .5
    return association_proposals(case_id, predictions, editor, review, masks)


@router.post('/frontend/cases/{case_id}/association-proposals')
def frontend_association_proposals(case_id: str, editor: dict = Body(...)):
    return association_proposals_for(case_id, editor)
