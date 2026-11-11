
from pathlib import Path
from PIL import Image, ImageOps
import numpy as np
import json
import math


SUPPORTED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png",
    ".tif", ".tiff", ".bmp"
}


def rotation_affines(original_size_wh, working_size_wh, degrees):
    """
    Affine mapping using continuous pixel-center coordinates.

    Positive angles follow Pillow's counterclockwise convention.
    The output size is taken from the actual Pillow rotation.

    Returns original->working and working->original matrices.
    """

    width, height = map(float, original_size_wh)
    out_width, out_height = map(float, working_size_wh)

    angle = math.radians(float(degrees))
    c = math.cos(angle)
    s = math.sin(angle)

    linear = np.array([
        [c, s],
        [-s, c]
    ], dtype=np.float64)

    # Pixel-center coordinates: image center at (W-1)/2.
    old_center = np.array([
        (width - 1.0) / 2.0,
        (height - 1.0) / 2.0
    ])

    new_center = np.array([
        (out_width - 1.0) / 2.0,
        (out_height - 1.0) / 2.0
    ])

    forward = np.eye(3, dtype=np.float64)
    forward[:2, :2] = linear
    forward[:2, 2] = (
        new_center - linear @ old_center
    )

    inverse = np.linalg.inv(forward)

    return forward, inverse


def transform_xy(xy, matrix):
    xy = np.asarray(xy, dtype=np.float64)

    if xy.shape != (2,) or not np.isfinite(xy).all():
        raise ValueError("Expected finite [x, y] coordinates")

    matrix = np.asarray(matrix, dtype=np.float64)

    if matrix.shape != (3, 3):
        raise ValueError("Expected a 3x3 affine matrix")

    result = matrix @ np.array([
        xy[0], xy[1], 1.0
    ])

    return [float(result[0]), float(result[1])]


def prepare_xray(
    image_path,
    output_dir,
    rotation_degrees=0
):
    image_path = Path(image_path)
    output_dir = Path(output_dir)

    if not image_path.is_file():
        raise FileNotFoundError(image_path)

    if image_path.suffix.lower() not in SUPPORTED_EXTENSIONS:
        raise ValueError("Unsupported image format")

    rotation_degrees = float(rotation_degrees)

    if not math.isfinite(rotation_degrees):
        raise ValueError("Rotation must be finite")

    with Image.open(image_path) as source:
        if getattr(source, "n_frames", 1) != 1:
            raise ValueError(
                "Multi-frame images are not supported"
            )

        source = ImageOps.exif_transpose(source)

        # Preserve existing inference behavior:
        # normalize to 8-bit grayscale.
        image = source.convert("L")

        original_size = image.size

        if rotation_degrees == 0:
            working = image.copy()
        else:
            working = image.rotate(
                rotation_degrees,
                resample=Image.Resampling.BILINEAR,
                expand=True,
                fillcolor=0
            )

    working_size = working.size

    forward, inverse = rotation_affines(
        original_size,
        working_size,
        rotation_degrees
    )

    output_dir.mkdir(parents=True, exist_ok=True)

    working_path = output_dir / "working_radiograph.png"
    metadata_path = output_dir / "image_metadata.json"

    working.save(working_path)

    metadata = {
        "source_image": str(image_path),
        "working_image": str(working_path),
        "original_size_wh": list(original_size),
        "working_size_wh": list(working_size),
        "rotation_degrees": rotation_degrees,
        "coordinate_system": "working_image_pixels",
        "original_coordinate_system": "original_radiograph_pixels",
        "coordinate_convention": "pixel_centers",
        "original_to_working_affine": forward.tolist(),
        "working_to_original_affine": inverse.tolist(),
        "original_coordinate_mapping": "implemented",
        "image_metadata_path": str(metadata_path)
    }

    with metadata_path.open("w", encoding="utf-8") as f:
        json.dump(metadata, f, indent=2)

    return metadata
