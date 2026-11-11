
"""Validation for PeriodontalIQ landmark editor drafts.

Research prototype only. This module validates editor data;
it does not authorize clinical measurements or approvals.
"""

import math
from fastapi import HTTPException


def reject(message):
    raise HTTPException(status_code=422, detail=message)


def valid_id(value):
    return (
        isinstance(value, str)
        and bool(value)
        and not any(char.isspace() for char in value)
    )


def valid_root_id(value):
    return (
        isinstance(value, str) and bool(value)
    ) or (
        type(value) is int and value >= 0
    )


def validate_landmark(point, width, height):
    if not isinstance(point, dict):
        reject("Landmark must be an object")

    if not valid_id(point.get("id")):
        reject("Invalid landmark ID")

    if not valid_id(point.get("toothId")):
        reject("Invalid landmark tooth ID")

    if point.get("kind") not in ("cej", "apex", "crest"):
        reject("Invalid landmark type")

    for coordinate, limit in (
        ("x", width),
        ("y", height),
    ):
        value = point.get(coordinate)

        if (
            type(value) not in (int, float)
            or not math.isfinite(value)
            or value < 0
            or value > limit
        ):
            reject("Invalid landmark coordinates")

    if point.get("imageSide") not in (
        None, "image_left", "image_right"
    ):
        reject("Invalid image side")


def validate_editor_review(
    editor,
    original_landmarks,
    tooth_ids,
    image_width,
    image_height,
    known_roots=None,
):
    """Validate an unapproved complete editor snapshot."""

    if not isinstance(editor, dict):
        reject("Editor review must be an object")

    if editor.get("version") != 2:
        reject("Unsupported editor review version")

    if (
        type(image_width) not in (int, float)
        or type(image_height) not in (int, float)
        or not math.isfinite(image_width)
        or not math.isfinite(image_height)
        or image_width <= 0
        or image_height <= 0
    ):
        reject("Invalid working image dimensions")

    expected = {
        "version",
        "corrections",
        "added",
        "deleted",
        "associations",
        "provisionalRoots",
    }

    if set(editor) != expected:
        reject("Invalid editor review fields")

    corrections = editor["corrections"]
    added = editor["added"]
    deleted = editor["deleted"]
    associations = editor["associations"]
    provisional_roots = editor["provisionalRoots"]

    if not all(
        isinstance(value, dict)
        for value in (corrections, added, associations)
    ):
        reject("Invalid editor landmark mappings")

    if not isinstance(deleted, list):
        reject("Invalid deleted landmark list")

    if not isinstance(provisional_roots, list):
        reject("Invalid provisional root list")

    if not isinstance(original_landmarks, dict):
        reject("Invalid original landmark registry")

    if not isinstance(tooth_ids, (list, set, tuple)):
        reject("Invalid tooth registry")

    tooth_ids = set(tooth_ids)
    original_ids = set(original_landmarks)
    added_ids = set(added)

    if original_ids & added_ids:
        reject("Added landmark conflicts with AI landmark")

    if len(deleted) != len(set(deleted)):
        reject("Duplicate deleted landmark")

    if not set(deleted) <= original_ids:
        reject("Deletion references unknown AI landmark")

    if not set(corrections) <= original_ids:
        reject("Correction references unknown AI landmark")

    if set(corrections) & set(deleted):
        reject("Deleted landmark also has a correction")

    for mapping in (corrections, added):
        for landmark_id, point in mapping.items():
            validate_landmark(
                point, image_width, image_height
            )

            if landmark_id != point["id"]:
                reject("Landmark key and ID mismatch")

            if point["toothId"] not in tooth_ids:
                reject("Unknown landmark tooth")

    for landmark_id, point in corrections.items():
        original = original_landmarks[landmark_id]

        if any(
            point.get(field) != original.get(field)
            for field in ("id", "toothId", "kind", "imageSide")
        ):
            reject("AI landmark identity was modified")

    for landmark_id in added:
        if not landmark_id.startswith("editor_"):
            reject("Invalid dentist-added landmark ID")

    available_ids = (original_ids | added_ids) - set(deleted)

    if not set(associations) <= available_ids:
        reject("Association references inactive landmark")

    root_registry = set()

    for root in known_roots or []:
        if not isinstance(root, dict):
            reject("Invalid known root")

        tooth_id = root.get("toothId")
        root_id = root.get("rootId")

        if tooth_id not in tooth_ids or not valid_root_id(root_id):
            reject("Invalid known root identity")

        root_registry.add((tooth_id, root_id))

    provisional_keys = set()

    for root in provisional_roots:
        if not isinstance(root, dict):
            reject("Invalid provisional root")

        tooth_id = root.get("toothId")
        root_id = root.get("rootId")

        if (
            tooth_id not in tooth_ids
            or not valid_root_id(root_id)
            or root.get("provisional") is not True
            or not isinstance(root.get("label"), str)
            or ("confirmed" in root and type(root["confirmed"]) is not bool)
        ):
            reject("Invalid provisional root record")

        key = (tooth_id, root_id)

        if key in root_registry or key in provisional_keys:
            reject("Duplicate root identity")

        provisional_keys.add(key)

    root_registry.update(provisional_keys)

    for landmark_id, association in associations.items():
        if not isinstance(association, dict):
            reject("Invalid association")

        if association.get("landmarkId") != landmark_id:
            reject("Association landmark ID mismatch")

        tooth_id = association.get("toothId")

        if tooth_id not in tooth_ids:
            reject("Association references unknown tooth")

        root_id = association.get("rootId")

        if root_id is not None and (
            tooth_id, root_id
        ) not in root_registry:
            reject("Association references unknown root")

        if association.get("imageSide") not in (
            None, "image_left", "image_right"
        ):
            reject("Invalid association image side")

        expected_origin = (
            "dentist_added"
            if landmark_id in added
            else "ai_prediction"
        )

        if association.get("origin") != expected_origin:
            reject("Invalid association origin")

        if association.get("confirmationStatus") not in (
            "unreviewed",
            "association_confirmed",
        ):
            reject("Invalid association status")

    return True
