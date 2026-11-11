
from pathlib import Path
import json
import time

import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F
from torchvision.models import resnet34
from PIL import Image


class DecoderBlock(nn.Module):
    def __init__(self, in_channels, out_channels):
        super().__init__()

        self.block = nn.Sequential(
            nn.Conv2d(
                in_channels, out_channels,
                kernel_size=3, padding=1, bias=False
            ),
            nn.BatchNorm2d(out_channels),
            nn.ReLU(inplace=True),
            nn.Conv2d(
                out_channels, out_channels,
                kernel_size=3, padding=1, bias=False
            ),
            nn.BatchNorm2d(out_channels),
            nn.ReLU(inplace=True)
        )

    def forward(self, x):
        return self.block(x)


class Model3ResNet34UNet(nn.Module):
    def __init__(self):
        super().__init__()

        encoder = resnet34(weights=None)

        # Model 3 was trained with grayscale + mask input.
        self.conv1 = nn.Conv2d(
            2, 64, kernel_size=7, stride=2,
            padding=3, bias=False
        )

        self.bn1 = encoder.bn1
        self.relu = encoder.relu
        self.maxpool = encoder.maxpool

        self.layer1 = encoder.layer1
        self.layer2 = encoder.layer2
        self.layer3 = encoder.layer3
        self.layer4 = encoder.layer4

        self.dec4 = DecoderBlock(512 + 256, 256)
        self.dec3 = DecoderBlock(256 + 128, 128)
        self.dec2 = DecoderBlock(128 + 64, 64)
        self.dec1 = DecoderBlock(64 + 64, 64)
        self.dec0 = DecoderBlock(64, 32)

        self.head = nn.Conv2d(32, 2, kernel_size=1)

    def forward(self, x):
        input_size = x.shape[-2:]

        s0 = self.relu(self.bn1(self.conv1(x)))

        s1 = self.layer1(self.maxpool(s0))
        s2 = self.layer2(s1)
        s3 = self.layer3(s2)
        s4 = self.layer4(s3)

        def up_with_skip(decoder, low, skip):
            low = F.interpolate(
                low,
                size=skip.shape[-2:],
                mode="bilinear",
                align_corners=False
            )
            return decoder(torch.cat([low, skip], dim=1))

        d4 = up_with_skip(self.dec4, s4, s3)
        d3 = up_with_skip(self.dec3, d4, s2)
        d2 = up_with_skip(self.dec2, d3, s1)
        d1 = up_with_skip(self.dec1, d2, s0)

        d0 = F.interpolate(
            d1,
            size=input_size,
            mode="bilinear",
            align_corners=False
        )
        d0 = self.dec0(d0)

        return self.head(d0)


def load_model(checkpoint_path):
    checkpoint = torch.load(
        checkpoint_path,
        map_location="cpu",
        weights_only=True
    )

    state = checkpoint["model_state_dict"]

    model = Model3ResNet34UNet()
    model.load_state_dict(state, strict=True)
    model.eval()

    return model


@torch.inference_mode()
def predict_bone_levels(
    crops_dir,
    crop_metadata_path,
    checkpoint_path,
    output_dir
):
    crops_dir = Path(crops_dir)
    output_dir = Path(output_dir)

    with open(crop_metadata_path, encoding="utf-8") as f:
        metadata = json.load(f)

    if metadata.get("coordinate_system") != "working_image_pixels":
        raise ValueError("Expected working_image_pixels coordinates")

    torch.set_num_threads(min(2, torch.get_num_threads()))

    model = load_model(checkpoint_path)

    results = []
    start = time.perf_counter()

    for tooth in metadata["teeth"]:
        image_path = crops_dir / tooth["image_file"]
        mask_path = crops_dir / tooth["mask_file"]

        with Image.open(image_path) as image:
            image = image.convert("L")
            crop_width, crop_height = image.size

            image = image.resize(
                (256, 256),
                Image.Resampling.BILINEAR
            )
            gray = np.asarray(
                image, dtype=np.float32
            ) / 255.0

        with Image.open(mask_path) as mask:
            if mask.size != (crop_width, crop_height):
                raise ValueError(
                    f"Mask dimensions mismatch for tooth "
                    f"{tooth['tooth_id']}"
                )

            mask = mask.convert("L").resize(
                (256, 256),
                Image.Resampling.NEAREST
            )

            binary_mask = (
                np.asarray(mask) >= 128
            ).astype(np.float32)

        model_input = np.stack(
            [gray, binary_mask],
            axis=0
        )

        tensor = torch.from_numpy(
            model_input.copy()
        ).unsqueeze(0)

        logits = model(tensor)[0].cpu().numpy()

        if logits.shape != (2, 256, 256):
            raise RuntimeError(
                f"Unexpected output shape: {logits.shape}"
            )

        x1, y1, x2, y2 = tooth["crop_box_xyxy"]

        landmarks = {}

        for channel, side in enumerate(
            ("image_left", "image_right")
        ):
            heatmap = logits[channel]

            peak_index = int(np.argmax(heatmap))
            hy, hx = np.unravel_index(
                peak_index, heatmap.shape
            )

            cx = float(hx) * crop_width / 256.0
            cy = float(hy) * crop_height / 256.0

            landmarks[side] = {
                "heatmap_xy": [float(hx), float(hy)],
                "crop_xy": [cx, cy],
                "radiograph_xy": [
                    float(x1 + cx),
                    float(y1 + cy)
                ],
                "raw_peak_logit": float(
                    heatmap[hy, hx]
                ),
                "supervision_status": "unknown",
                "dentist_approved": False
            }

        results.append({
            "tooth_id": tooth["tooth_id"],
            "crop_box_xyxy": tooth["crop_box_xyxy"],
            "bone_level": landmarks,
            "dentist_approved": False
        })

    elapsed = time.perf_counter() - start

    output = {
        "source_radiograph": metadata["source_image"],
        "checkpoint": str(checkpoint_path),
        "input_channels": [
            "grayscale_image",
            "binary_tooth_mask"
        ],
        "input_size": [256, 256],
        "coordinates": "working_image_pixels",
        "inference_seconds": round(elapsed, 3),
        "landmarks_are_unreviewed": True,
        "channel_presence_not_verified": True,
        "teeth": results
    }

    output_dir.mkdir(parents=True, exist_ok=True)
    result_path = output_dir / "model3_bone_level.json"

    with open(result_path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2)

    del model

    return output, result_path
