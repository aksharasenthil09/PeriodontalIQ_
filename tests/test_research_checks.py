"""Software regression checks using artificial geometry, never patient data.

Run from repository root: python -B -m unittest discover -s tests -v
These checks do not load models, start an API, or establish model accuracy.
"""
import base64
from copy import deepcopy
import hashlib
import importlib.util
import json
import os
from pathlib import Path
import sys
import tempfile
import unittest

ROOT = Path(os.environ.get("PERIODONTALIQ_SOURCE_ROOT", Path(__file__).resolve().parents[1]))
INTEGRATION = ROOT / "backend" / "Integration_v1"
sys.dont_write_bytecode = True
sys.path.insert(0, str(INTEGRATION / "LocalAPI"))


def load(name, relative):
    spec = importlib.util.spec_from_file_location(name, INTEGRATION / relative)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


geometry = load("test_geometry_target", "MeasurementEngine/minimax_measurement.py")
processor = load("test_processor_target", "MeasurementEngine/measurement_processor_minimax.py")
coordinates = load("test_coordinate_target", "InferencePipeline/xray_input.py")
reconciliation = load("test_reconciliation_target", "LocalAPI/approval_geometry_reconciliation.py")
snapshot_module = load("test_snapshot_target", "LocalAPI/approved_snapshot.py")
persistence = load("test_persistence_target", "LocalAPI/approval_persistence.py")
draft_guard = load("test_draft_guard_target", "LocalAPI/approval_draft_guard.py")


def approved_tooth():
    side = {"landmarks_reviewed": True, "measurement_approved": True,
            "approved_cej_xy": [10, 10], "approved_bone_level_xy": [10, 15],
            "selected_root_id": "r1"}
    return {"tooth_id": "1", "tooth_mask_approved": True,
            "overall_review_complete": True,
            "roots": [{"root_id": "r1", "reviewed": True, "approved_apex_xy": [10, 30]}],
            "sides": {"image_left": side, "image_right": deepcopy(side)}}


def editor_fixture():
    points = {k: {"id": k, "toothId": "1", "kind": kind, "x": x, "y": y,
                  "imageSide": side} for k, kind, x, y, side in (
        ("c", "cej", 10, 10, "image_left"),
        ("b", "crest", 10, 15, "image_left"),
        ("a", "apex", 10, 30, None))}
    editor = {"version": 2, "corrections": {}, "added": {}, "deleted": [],
              "provisionalRoots": [], "associations": {}}
    for key, point in points.items():
        editor["associations"][key] = {"landmarkId": key, "toothId": "1",
            "rootId": "r1", "imageSide": point["imageSide"],
            "origin": "ai_prediction", "confirmationStatus": "association_confirmed"}
    return points, editor


class SignedMeasurementTests(unittest.TestCase):
    def test_signed_percentages_and_lateral_projection(self):
        for crest, expected in [((0, -2), -20), ((3, 2), 20), ((0, 12), 120)]:
            with self.subTest(crest=crest):
                result = geometry.measure_side((0, 0), crest, (0, 10))
                self.assertEqual(result["status"], "ok")
                self.assertAlmostEqual(result["percentage"], expected)

    def test_zero_length_vector_withheld(self):
        result = geometry.measure_side((1, 1), (2, 3), (1, 1))
        self.assertEqual(result["reason"], "coincident_cej_apex")
        self.assertIsNone(result["percentage"])

    def test_nonfinite_landmark_withheld(self):
        result = geometry.measure_side((0, 0), (0, float("nan")), (0, 10))
        self.assertEqual(result["reason"], "nonfinite_landmark")

    def test_missing_landmark_primitive(self):
        result = geometry.measure_side(None, (0, 2), (0, 10))
        self.assertEqual(result["reason"], "invalid_landmark")
        self.assertIsNone(result["percentage"])

    def test_missing_cej_crest_or_apex_adapter(self):
        for field in ("approved_cej_xy", "approved_bone_level_xy", "approved_apex_xy"):
            with self.subTest(field=field):
                tooth = approved_tooth()
                target = tooth["roots"][0] if field == "approved_apex_xy" else tooth["sides"]["image_left"]
                target.pop(field)
                result = processor.process_side(tooth, "image_left")
                self.assertEqual(result["status"], "WITHHELD")
                self.assertIsNone(result["bone_loss_percent"])

    def test_adapter_preserves_negative_percentage(self):
        tooth = approved_tooth()
        tooth["sides"]["image_left"]["approved_bone_level_xy"] = [10, 6]
        self.assertAlmostEqual(processor.process_side(tooth, "image_left")["bone_loss_percent"], -20)

    def test_duplicate_or_unknown_root_withheld(self):
        for duplicate in (False, True):
            with self.subTest(duplicate=duplicate):
                tooth = approved_tooth()
                if duplicate:
                    tooth["roots"].append(deepcopy(tooth["roots"][0]))
                else:
                    tooth["sides"]["image_left"]["selected_root_id"] = "unknown"
                self.assertEqual(processor.process_side(tooth, "image_left")["reason"], "ROOT_ASSOCIATION_INVALID")


class CoordinateTests(unittest.TestCase):
    def test_round_trips_using_actual_pillow_output_sizes(self):
        from PIL import Image
        for size in ((80, 60), (81, 59)):
            for degrees in (0, 90, -90, 180, 27.5):
                with self.subTest(size=size, degrees=degrees), tempfile.TemporaryDirectory() as tmp:
                    source = Path(tmp) / "artificial.png"
                    Image.new("L", size, 0).save(source)
                    metadata = coordinates.prepare_xray(source, Path(tmp) / "prepared", degrees)
                    for point in ([0, 0], [size[0]-1, size[1]-1], [12.25, 20.5]):
                        working = coordinates.transform_xy(point, metadata["original_to_working_affine"])
                        recovered = coordinates.transform_xy(working, metadata["working_to_original_affine"])
                        for actual, expected in zip(recovered, point):
                            self.assertAlmostEqual(actual, expected, places=9)

    def test_known_quarter_turn_landmark(self):
        forward, _ = coordinates.rotation_affines((80, 60), (60, 80), 90)
        actual = coordinates.transform_xy([0, 0], forward)
        self.assertAlmostEqual(actual[0], 0)
        self.assertAlmostEqual(actual[1], 79)


class RootSideTests(unittest.TestCase):
    def reconcile(self, points, editor):
        return reconciliation.reconcile_editor(
            {"teeth": [{"editor_review_v2": editor}]}, points, ["1", "2"],
            [{"toothId": "1", "rootId": "r1"}, {"toothId": "2", "rootId": "r2"}], 80, 60)

    def test_confirmed_triple_only_eligible_on_its_side(self):
        points, editor = editor_fixture()
        candidates = self.reconcile(points, editor)
        self.assertEqual(len(candidates), 1)
        self.assertEqual(set(candidates[0]["sides"]), {"image_left"})
        self.assertEqual(candidates[0]["apex_landmark_id"], "a")

    def test_unconfirmed_apex_has_no_candidate(self):
        points, editor = editor_fixture()
        editor["associations"]["a"]["confirmationStatus"] = "unreviewed"
        self.assertEqual(self.reconcile(points, editor), [])

    def test_other_tooth_root_cannot_supply_this_side(self):
        points, editor = editor_fixture()
        editor["associations"]["b"].update(toothId="2", rootId="r2")
        candidates = self.reconcile(points, editor)
        self.assertEqual(candidates[0]["sides"], {})

    def test_unknown_root_rejected_by_real_validator(self):
        from fastapi import HTTPException
        points, editor = editor_fixture()
        editor["associations"]["a"]["rootId"] = "missing"
        with self.assertRaises(HTTPException) as caught:
            self.reconcile(points, editor)
        self.assertEqual(caught.exception.status_code, 422)

    def test_opposite_side_or_substituted_geometry_rejected(self):
        points, editor = editor_fixture()
        candidates = self.reconcile(points, editor)
        for side, xy in (("image_right", [10, 10]), ("image_left", [11, 10])):
            with self.subTest(side=side, xy=xy):
                decisions = {"teeth": [{"tooth_id": "1", "sides": {side: {
                    "approve_measurement": True, "selected_root_id": "r1",
                    "cej_xy": xy, "bone_level_xy": [10, 15]}}}]}
                with self.assertRaises(reconciliation.GeometryReconciliationError):
                    reconciliation.verify_decisions_against_candidates(decisions, {}, candidates)


class SnapshotTests(unittest.TestCase):
    def test_frozen_and_persisted_snapshot_isolated_from_later_editor_changes(self):
        from PIL import Image
        with tempfile.TemporaryDirectory() as tmp:
            case = Path(tmp)
            source = case / "artificial.png"
            Image.new("RGB", (80, 60), "white").save(source)
            (case / "input").mkdir()
            identity = [[1, 0, 0], [0, 1, 0], [0, 0, 1]]
            (case / "input/image_metadata.json").write_text(json.dumps({
                "original_size_wh": [80, 60], "working_size_wh": [80, 60],
                "working_to_original_affine": identity}), encoding="utf-8")
            (case / "combined_predictions.json").write_text(json.dumps({
                "case_id": "api_artificial", "source_radiograph": str(source)}), encoding="utf-8")
            points, editor = editor_fixture()
            editor["corrections"]["c"] = {**points["c"], "x": 11}
            tooth = approved_tooth()
            tooth["editor_review_v2"] = editor
            approved = {"case_id": "api_artificial", "teeth": [tooth]}
            predictions = {"caseId": "api_artificial", "imageWidth": 80,
                           "imageHeight": 60, "landmarks": list(points.values())}
            snapshot_module.freeze_snapshot(case, "api_artificial", approved, predictions)
            frozen = deepcopy(approved["snapshot"])
            stored = case / "approvals/approval_artificial.json"
            persistence._atomic_new_json(stored, {"approved_review": approved})
            saved_bytes = stored.read_bytes()
            predictions["landmarks"][0]["x"] = 55
            editor["corrections"]["c"]["x"] = 66
            editor["associations"]["c"]["rootId"] = "later_edit"
            editor["deleted"].append("b")
            self.assertEqual(approved["snapshot"], frozen)
            self.assertEqual(stored.read_bytes(), saved_bytes)
            self.assertEqual(json.loads(saved_bytes)["approved_review"]["snapshot"], frozen)
            image_bytes = base64.b64decode(frozen["imagePngBase64"], validate=True)
            self.assertEqual(hashlib.sha256(image_bytes).hexdigest(), frozen["imageSha256"])

    def test_existing_approval_record_cannot_be_overwritten(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "approval_artificial.json"
            persistence._atomic_new_json(path, {"version": 1})
            before = path.read_bytes()
            with self.assertRaises(persistence.ApprovalPersistenceError):
                persistence._atomic_new_json(path, {"version": 2})
            self.assertEqual(path.read_bytes(), before)

    def test_changed_original_review_invalidates_saved_draft(self):
        with tempfile.TemporaryDirectory() as tmp:
            case = Path(tmp)
            folder = case / "dentist_review"
            (folder / "drafts").mkdir(parents=True)
            original = {"case_id": "api_artificial", "coordinate_system": "working_image_pixels", "teeth": []}
            original_path = folder / "dentist_review.json"
            original_path.write_text(json.dumps(original), encoding="utf-8")
            draft_id = "a" * 32
            draft = {**original, "draft_id": draft_id,
                     "original_review_sha256": hashlib.sha256(original_path.read_bytes()).hexdigest()}
            (folder / "drafts" / ("draft_" + draft_id + ".json")).write_text(json.dumps(draft), encoding="utf-8")
            self.assertTrue(draft_guard.load_verified_draft(case, "api_artificial", draft_id)["verified"])
            original_path.write_text(json.dumps({**original, "changed": True}), encoding="utf-8")
            with self.assertRaises(draft_guard.DraftVerificationError):
                draft_guard.load_verified_draft(case, "api_artificial", draft_id)


if __name__ == "__main__":
    unittest.main()
