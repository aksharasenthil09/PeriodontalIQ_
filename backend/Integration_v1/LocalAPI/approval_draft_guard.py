"""Read-only verification of a locally saved PeriodontalIQ review draft."""

import hashlib
import json
import re
from pathlib import Path


class DraftVerificationError(ValueError):
    pass


def load_verified_draft(case_dir: Path, case_id: str, draft_id: str):
    if not re.fullmatch(r"[0-9a-f]{32}", draft_id):
        raise DraftVerificationError("Invalid draft ID")

    original_path = case_dir / "dentist_review" / "dentist_review.json"
    draft_path = case_dir / "dentist_review" / "drafts" / f"draft_{draft_id}.json"

    if not original_path.is_file() or not draft_path.is_file():
        raise DraftVerificationError("Original review or saved draft not found")

    original_bytes = original_path.read_bytes()
    draft_bytes = draft_path.read_bytes()

    try:
        original = json.loads(original_bytes)
        draft = json.loads(draft_bytes)
    except (ValueError, UnicodeDecodeError) as exc:
        raise DraftVerificationError("Invalid review JSON") from exc

    if not isinstance(original, dict) or not isinstance(draft, dict):
        raise DraftVerificationError("Review records must be objects")

    if draft.get("draft_id") != draft_id:
        raise DraftVerificationError("Draft identity mismatch")

    if draft.get("original_review_sha256") != hashlib.sha256(original_bytes).hexdigest():
        raise DraftVerificationError("Original review changed after draft creation")

    if draft.get("coordinate_system") != original.get("coordinate_system"):
        raise DraftVerificationError("Coordinate system mismatch")

    original_teeth = original.get("teeth")
    draft_teeth = draft.get("teeth")

    if not isinstance(original_teeth, list) or not isinstance(draft_teeth, list):
        raise DraftVerificationError("Invalid tooth records")

    if [t.get("tooth_id") for t in original_teeth] != [
        t.get("tooth_id") for t in draft_teeth
    ]:
        raise DraftVerificationError("Tooth identity mismatch")

    if original.get("case_id") != case_id or draft.get("case_id") != case_id:
        raise DraftVerificationError("Case identity mismatch")

    return {
        "draft": draft,
        "draft_sha256": hashlib.sha256(draft_bytes).hexdigest(),
        "draft_path": str(draft_path),
        "verified": True,
    }
