"""Windows-only local research API. Run with --host 127.0.0.1."""
from pathlib import Path
import importlib.util,sys,uuid,io,json
from fastapi import UploadFile,File,HTTPException,Form
from datetime import date
from typing import Optional
from patient_registry import patient_exists, register_case, get_case_patient
from PIL import Image,UnidentifiedImageError
ROOT=Path(__file__).resolve().parent
API_DIR=ROOT/'Integration_v1'/'LocalAPI'
PIPELINE=ROOT/'Integration_v1'/'InferencePipeline'
sys.path.insert(0,str(API_DIR))
sys.path.insert(0,str(PIPELINE))
spec=importlib.util.spec_from_file_location('pi_local_api',API_DIR/'local_api.py')
module=importlib.util.module_from_spec(spec)
sys.modules[spec.name]=module
spec.loader.exec_module(module)
app=module.app
MAX_BYTES=15*1024*1024
MAX_PIXELS=25_000_000
@app.post('/frontend/infer-upload')
async def infer_upload(
    file: UploadFile = File(...),
    patient_mode: str = Form(...),
    radiograph_date: str = Form(...),
    patient_id: Optional[str] = Form(None)
):
    if patient_mode not in ("new", "existing"):
        raise HTTPException(400, "Invalid patient mode")
    try:
        parsed_date = date.fromisoformat(radiograph_date)
        if parsed_date.isoformat() != radiograph_date or parsed_date > date.today():
            raise ValueError("Invalid date")
    except (ValueError, TypeError):
        raise HTTPException(400, "Invalid radiograph date")

    if patient_mode == "existing":
        if not patient_id or not patient_exists(patient_id):
            raise HTTPException(404, "Patient ID not found")
    elif patient_id:
        raise HTTPException(400, "New patients must not supply a Patient ID")
    if file.content_type not in ('image/png','image/jpeg'):
        raise HTTPException(400,'Only anonymized PNG or JPEG research radiographs are supported')
    raw=await file.read(MAX_BYTES+1)
    if not raw or len(raw)>MAX_BYTES:
        raise HTTPException(413,'Image must be 15 MB or smaller')
    try:
        with Image.open(io.BytesIO(raw)) as source:
            if source.format not in ('PNG','JPEG') or getattr(source,'n_frames',1)!=1:
                raise ValueError('Unsupported image encoding')
            if source.width*source.height>MAX_PIXELS:
                raise ValueError('Image dimensions exceed safety limit')
            img=source.convert('RGB')
    except (UnidentifiedImageError,OSError,ValueError) as exc:
        raise HTTPException(400,'Invalid or oversized image') from exc
    output=PIPELINE/'LocalAPICases'
    output.mkdir(parents=True,exist_ok=True)
    case_id='api_'+uuid.uuid4().hex[:12]
    # Save input in case-specific directory outside pipeline output to avoid collision.
    uploads=ROOT/'research_images'
    uploads.mkdir(parents=True,exist_ok=True)
    image_path=uploads/(case_id+'.png')
    img.save(image_path,'PNG')
    try:
        from run_pipeline import run_periodontaliq
        from dentist_review_generator import make_review
        run_periodontaliq(image_path=image_path,output_root=output,rotation_degrees=0.0,score_threshold=0.90,case_id=case_id)
        manifest=output/case_id/'combined_predictions.json'
        if not manifest.is_file():
            raise RuntimeError('Inference completed without prediction manifest')
        review_path=output/case_id/'dentist_review'/'dentist_review.json'
        review_path.parent.mkdir(parents=True,exist_ok=True)
        make_review(manifest,review_path)
    except Exception:
        # Retain artifacts for local debugging, but do not report success.
        raise HTTPException(500,'Local inference failed; inspect the Python terminal')
    try:
        registration = register_case(
            case_id,
            radiograph_date,
            patient_id if patient_mode == "existing" else None
        )
    except Exception:
        raise HTTPException(500, "Inference completed but patient registration failed; inspect backend logs")

    return {
        **registration,
        'reviewStatus': 'PENDING',
        'dentistReviewRequired': True,
        'clinicalMeasurementsGenerated': False
    }


@app.get('/frontend/patients/{patient_id}')
def lookup_patient(patient_id: str):
    if not patient_exists(patient_id):
        raise HTTPException(404, "Patient ID not found")
    return {'patientId': patient_id, 'exists': True}


@app.get("/frontend/cases/{case_id}/patient")
def frontend_case_patient(case_id: str):
    record = get_case_patient(case_id)
    if record is None:
        raise HTTPException(404, "Case ID not found in patient registry")
    return record
# Research report: separate from formal dentist approval.
import research_case_report as _pi_research_report
from approval_draft_guard import load_verified_draft as _pi_load_verified_draft
_pi_research_report.register(app, module.find_case, module._pi_bridge_module, _pi_load_verified_draft)


@app.get('/frontend/research-reports/saved')
def frontend_saved_research_reports(patient_id: str = ""):
    return _pi_research_report.list_saved_reports(PIPELINE/'LocalAPICases', patient_id)
