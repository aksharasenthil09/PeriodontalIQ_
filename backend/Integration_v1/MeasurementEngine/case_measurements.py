
from pathlib import Path
from datetime import datetime, timezone
import importlib.util
import json
import hashlib
import uuid


def _load_processor():
    path = Path(__file__).with_name(
        "measurement_processor_minimax.py"
    )

    spec = importlib.util.spec_from_file_location(
        "pi_case_measurement_processor", path
    )
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    return module


def calculate_case_measurements(
    review_path,
    output_dir=None
):
    """
    Calculate results from an existing dentist-review record.

    Does not approve landmarks or modify source review.
    Creates a unique, immutable-by-convention result file.

    Intended for local backend integration.
    """

    review_path = Path(review_path).resolve()

    if not review_path.is_file():
        raise FileNotFoundError(review_path)

    review_bytes = review_path.read_bytes()
    review_hash = hashlib.sha256(
        review_bytes
    ).hexdigest()

    review = json.loads(
        review_bytes.decode("utf-8")
    )

    if not isinstance(review, dict):
        raise ValueError(
            "Review JSON must contain an object"
        )

    processor = _load_processor()
    result = processor.process_review(review)

    if output_dir is None:
        output_dir = (
            review_path.parent.parent / "measurements"
        )

    output_dir = Path(output_dir)
    output_dir.mkdir(
        parents=True,
        exist_ok=True
    )

    result_id = uuid.uuid4().hex

    payload = {
        "project": "PeriodontalIQ",
        "result_id": result_id,
        "case_id": review.get("case_id"),
        "created_utc": datetime.now(
            timezone.utc
        ).isoformat(),
        "source_review": str(review_path),
        "source_review_sha256": review_hash,
        "coordinate_system": review.get(
            "coordinate_system"
        ),
        "clinical_validation": "NOT_ESTABLISHED",
        "dentist_approval_required": True,
        "measurement_results": result
    }

    output_path = (
        output_dir /
        f"measurements_{result_id}.json"
    )

    # Exclusive creation: no existing file can be overwritten.
    with output_path.open(
        "x", encoding="utf-8"
    ) as f:
        json.dump(payload, f, indent=2)

    return {
        "output_path": str(output_path),
        "result": payload
    }
