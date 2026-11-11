"""Installation paths for the unchanged local PeriodontalIQ backend."""

from pathlib import Path


def installation_paths():
    """Return installed locations without loading models or creating runtime data."""
    backend = Path(__file__).resolve().parent / "_backend"
    models = backend / "models"
    return {
        "backend": str(backend),
        "models": str(models),
        "model1": str(models / "model1_maskrcnn.pth"),
        "model2": str(models / "model2_cej_apex.pt"),
        "model3": str(models / "model3_bone_level.pt"),
        "cases": str(backend / "Integration_v1/InferencePipeline/LocalAPICases"),
        "registry": str(backend / "patient_registry.sqlite3"),
    }
