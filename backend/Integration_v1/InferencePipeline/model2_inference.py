
from pathlib import Path
import json
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
import torchvision.models as models
from PIL import Image
from scipy.ndimage import maximum_filter


class DecoderBlock(nn.Module):
    def __init__(self, in_channels, out_channels):
        super().__init__()
        self.conv = nn.Sequential(
            nn.Conv2d(in_channels, out_channels, 3, padding=1,
                      bias=False),
            nn.GroupNorm(8, out_channels),
            nn.ReLU(inplace=True),
            nn.Conv2d(out_channels, out_channels, 3, padding=1,
                      bias=False),
            nn.GroupNorm(8, out_channels),
            nn.ReLU(inplace=True),
        )

    def forward(self, x):
        return self.conv(x)


class ResNet34LandmarkUNet(nn.Module):
    def __init__(self):
        super().__init__()

        encoder = models.resnet34(weights=None)
        encoder.fc = nn.Identity()

        self.encoder = encoder

        self.dec4 = DecoderBlock(512 + 256, 256)
        self.dec3 = DecoderBlock(256 + 128, 128)
        self.dec2 = DecoderBlock(128 + 64, 64)
        self.dec1 = DecoderBlock(64 + 64, 64)

        self.final_conv = nn.Sequential(
            nn.Conv2d(64, 32, 3, padding=1),
            nn.ReLU(inplace=True),
            nn.Conv2d(32, 2, 1),
        )

    def forward(self, x):
        original_h, original_w = x.shape[-2:]

        pad_h = (32 - original_h % 32) % 32
        pad_w = (32 - original_w % 32) % 32

        x = F.pad(x, (0, pad_w, 0, pad_h))

        e = self.encoder

        s0 = e.relu(e.bn1(e.conv1(x)))
        s1 = e.layer1(e.maxpool(s0))
        s2 = e.layer2(s1)
        s3 = e.layer3(s2)
        s4 = e.layer4(s3)

        def up(decoder, low, skip):
            low = F.interpolate(
                low, size=skip.shape[-2:],
                mode="bilinear", align_corners=False
            )
            return decoder(torch.cat([low, skip], dim=1))

        d4 = up(self.dec4, s4, s3)
        d3 = up(self.dec3, d4, s2)
        d2 = up(self.dec2, d3, s1)
        d1 = up(self.dec1, d2, s0)

        out = self.final_conv(d1)

        out = F.interpolate(
            out, size=x.shape[-2:],
            mode="bilinear", align_corners=False
        )

        return out[..., :original_h, :original_w]


def load_model(checkpoint_path):
    checkpoint = torch.load(
        checkpoint_path,
        map_location="cpu",
        weights_only=True
    )

    if isinstance(checkpoint, dict):
        state = checkpoint.get(
            "model",
            checkpoint.get(
                "model_state_dict",
                checkpoint.get("state_dict", checkpoint)
            )
        )
    else:
        raise ValueError("Unexpected checkpoint format")

    model = ResNet34LandmarkUNet()

    # Fail if checkpoint and architecture do not match.
    model.load_state_dict(state, strict=True)
    model.eval()

    return model


def extract_peaks(heatmap, threshold=0.30, min_distance=12):
    local_max = maximum_filter(
        heatmap, size=3, mode="constant"
    )

    candidates = np.argwhere(
        (heatmap >= threshold) &
        (heatmap == local_max)
    )

    candidates = sorted(
        candidates,
        key=lambda yx: float(heatmap[yx[0], yx[1]]),
        reverse=True
    )

    selected = []

    for y, x in candidates:
        if all(
            np.hypot(x - sx, y - sy) >= min_distance
            for sy, sx in selected
        ):
            selected.append((int(y), int(x)))

    return [
        {
            "heatmap_xy": [float(x), float(y)],
            "peak_score": float(heatmap[y, x])
        }
        for y, x in selected
    ]


@torch.inference_mode()
def predict_landmarks(
    crops_dir,
    crop_metadata_path,
    checkpoint_path,
    output_dir,
    threshold=0.30,
    min_distance=12
):
    crops_dir = Path(crops_dir)
    output_dir = Path(output_dir)

    with open(crop_metadata_path, encoding="utf-8") as f:
        metadata = json.load(f)

    if metadata["coordinate_system"] != "working_image_pixels":
        raise ValueError("Unsupported coordinate system")

    torch.set_num_threads(min(2, torch.get_num_threads()))
    model = load_model(checkpoint_path)

    mean = torch.tensor(
        [0.485, 0.456, 0.406]
    ).view(3, 1, 1)

    std = torch.tensor(
        [0.229, 0.224, 0.225]
    ).view(3, 1, 1)

    results = []
    start = time.perf_counter()

    for tooth in metadata["teeth"]:
        with Image.open(crops_dir / tooth["image_file"]) as im:
            im = im.convert("RGB")
            crop_width, crop_height = im.size
            resized = im.resize(
                (256, 256), Image.Resampling.BILINEAR
            )

        array = np.asarray(resized).copy()
        tensor = (
            torch.from_numpy(array)
            .permute(2, 0, 1)
            .float() / 255.0
        )

        tensor = ((tensor - mean) / std).unsqueeze(0)

        heatmaps = torch.sigmoid(
            model(tensor)
        )[0].cpu().numpy()

        x1, y1, x2, y2 = tooth["crop_box_xyxy"]

        def convert_landmarks(peaks):
            converted = []

            for peak in peaks:
                hx, hy = peak["heatmap_xy"]

                cx = hx * crop_width / 256.0
                cy = hy * crop_height / 256.0

                converted.append({
                    "heatmap_xy": [hx, hy],
                    "crop_xy": [cx, cy],
                    "radiograph_xy": [x1 + cx, y1 + cy],
                    "peak_score": peak["peak_score"]
                })

            return converted

        cej = convert_landmarks(
            extract_peaks(
                heatmaps[0], threshold, min_distance
            )
        )

        apex = convert_landmarks(
            extract_peaks(
                heatmaps[1], threshold, min_distance
            )
        )

        results.append({
            "tooth_id": tooth["tooth_id"],
            "crop_box_xyxy": tooth["crop_box_xyxy"],
            "cej": cej,
            "apex": apex,
            "dentist_approved": False
        })

    elapsed = time.perf_counter() - start

    output = {
        "source_radiograph": metadata["source_image"],
        "checkpoint": str(checkpoint_path),
        "input_size": [256, 256],
        "peak_threshold": threshold,
        "min_peak_distance_px": min_distance,
        "coordinates": "working_image_pixels",
        "inference_seconds": round(elapsed, 3),
        "landmarks_are_unreviewed": True,
        "teeth": results
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    result_path = output_dir / "model2_landmarks.json"

    with open(result_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)

    del model

    return output, result_path
