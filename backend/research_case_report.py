"""Local research-only case measurement report; never clinical approval."""
from pathlib import Path
import json, math, hashlib, os, tempfile
from datetime import datetime, timezone
from fastapi import APIRouter, HTTPException, Body
from pydantic import BaseModel

router = APIRouter()


def list_saved_reports(root, patient_id=""):
    """Index the existing local report files, including older latest-only saves."""
    items = []
    query = patient_id.strip().casefold()
    for folder in Path(root).glob("api_*"):
        if not folder.is_dir():
            continue
        paths = list((folder/"research_reports").glob("assessment_*.json"))
        legacy = folder/"research_reports/latest_research_report.json"
        if legacy.is_file():
            paths.append(legacy)
        for path in paths:
            try:
                record = json.loads(path.read_text(encoding="utf-8"))
                report = record["report"]
                if report.get("caseId") != folder.name:
                    continue
                pid = record.get("patientId") or report.get("patientId") or ""
                if query and pid.strip().casefold() != query:
                    continue
                items.append({"caseId": folder.name,
                    "savedId": record.get("savedId") or "legacy",
                    "approvalId": report.get("approvalId"),
                    "draftId": report.get("draftId"), "patientId": pid,
                    "savedUtc": record.get("savedUtc", "")})
            except (OSError, ValueError, KeyError, TypeError, AttributeError):
                continue
    items.sort(key=lambda item: item["savedUtc"], reverse=True)
    return {"cases": items}


def _report_hash(report):
    return hashlib.sha256(json.dumps(report, sort_keys=True, allow_nan=False,
        separators=(",", ":")).encode("utf-8")).hexdigest()

def _valid_point(p, width, height):
    return (isinstance(p, dict) and isinstance(p.get('id'), str)
        and p.get('kind') in ('cej','apex','crest')
        and isinstance(p.get('toothId'), str)
        and all(type(p.get(k)) in (int,float) and math.isfinite(p[k]) and 0 <= p[k] <= lim
                for k,lim in (('x',width),('y',height))))

def _editor_points(original, editor, width, height):
    if not isinstance(original, list) or not all(_valid_point(p,width,height) for p in original):
        raise HTTPException(422, 'Invalid original AI landmarks')
    if len({p['id'] for p in original}) != len(original):
        raise HTTPException(422,'Duplicate original landmark IDs')
    if editor is None:
        return original
    if not isinstance(editor,dict) or editor.get('version') != 2:
        raise HTTPException(422,'Invalid saved editor version')
    old={p['id']:p for p in original}
    deleted=editor.get('deleted',[])
    moved=editor.get('corrections',{})
    added=editor.get('added',{})
    associations=editor.get('associations',{})
    if not isinstance(deleted,list) or not isinstance(moved,dict) or not isinstance(added,dict) or not isinstance(associations,dict):
        raise HTTPException(422,'Invalid editor collections')
    if len(deleted)!=len(set(deleted)) or not set(deleted)<=set(old) or not set(moved)<=set(old) or set(deleted)&set(moved) or set(added)&set(old):
        raise HTTPException(422,'Invalid editor landmark references')
    points=[]
    for key,p in old.items():
        if key in deleted: continue
        q=moved.get(key,p)
        if not _valid_point(q,width,height) or any(q.get(k)!=p.get(k) for k in ('id','toothId','kind','imageSide')):
            raise HTTPException(422,'Invalid landmark correction')
        points.append(dict(q))
    for key,p in added.items():
        if not key.startswith('editor_') or not _valid_point(p,width,height) or p['id']!=key:
            raise HTTPException(422,'Invalid added landmark')
        points.append(dict(p))
    active={p['id'] for p in points}
    if not set(associations)<=active:
        raise HTTPException(422,'Association references inactive landmark')
    for p in points:
        assoc=associations.get(p['id'])
        if assoc is not None:
            if not isinstance(assoc,dict) or assoc.get('landmarkId')!=p['id'] or not isinstance(assoc.get('toothId'),str):
                raise HTTPException(422,'Invalid landmark association')
            p['toothId']=assoc['toothId']
            p['imageSide']=assoc.get('imageSide')
            p['association']=assoc
    return points

def _calculate(points, teeth, review):
    # Strict identity: require one confirmed non-provisional root for each triple.
    root_ids={}
    for tooth in review.get('teeth',[]):
        tooth_id=str(tooth.get('tooth_id'))
        roots=tooth.get('roots',[])
        ids={str(r['root_id']) for r in roots if isinstance(r,dict) and r.get('root_id') is not None}
        root_ids[tooth_id]=ids
        root_ids['T'+tooth_id]=ids
    output=[]
    for tooth in teeth:
        tid=tooth['toothId']
        for side in ('image_left','image_right'):
            available=[p for p in points if p['toothId']==tid]
            cej=[p for p in available if p['kind']=='cej' and p.get('imageSide')==side]
            bone=[p for p in available if p['kind']=='crest' and p.get('imageSide')==side]
            apex=[p for p in available if p['kind']=='apex']
            row={'toothId':tid,'side':side,'status':'unavailable','percentage':None,'reason':'Unique, confirmed CEJ/bone/apex/root associations are required.','lines':[]}
            if len(cej)==1 and len(bone)==1 and len(apex)==1:
                selected=[cej[0],bone[0],apex[0]]
                assocs=[p.get('association') for p in selected]
                if all(isinstance(a,dict) and a.get('confirmationStatus')=='association_confirmed' and a.get('toothId')==tid and a.get('rootId') is not None for a in assocs):
                    roots={str(a['rootId']) for a in assocs}
                    if len(roots)==1 and roots <= root_ids.get(tid,set()) and all(a.get('imageSide')==side for a in assocs[:2]):
                        c,b,a=selected
                        dx=a['x']-c['x']; dy=a['y']-c['y']; denom=dx*dx+dy*dy
                        if denom>1e-8:
                            t=((b['x']-c['x'])*dx+(b['y']-c['y'])*dy)/denom
                            if 0<=t<=1:
                                pct=100*t
                                row.update(status='calculated_research',percentage=round(pct,2),reason=None,
                                    lines=[{'kind':'root','x1':c['x'],'y1':c['y'],'x2':a['x'],'y2':a['y']},
                                           {'kind':'bone','x1':c['x'],'y1':c['y'],'x2':c['x']+t*dx,'y2':c['y']+t*dy}])
                            else: row['reason']='Bone-level projection lies outside CEJ-to-apex segment.'
                        else: row['reason']='CEJ and apex coincide.'
            if row['status']=='unavailable':
                # Never infer root identity by proximity. A provisional nearest-apex
                # connection can borrow a landmark from an overlapping tooth crop.
                # Preserve explicitly confirmed associations only.
                if len(bone) != 1:
                    row['reason'] = 'Unique bone-level landmark missing for this side; review required.'
                elif len(cej) != 1:
                    row['reason'] = 'Unique side-specific CEJ missing; review required.'
                elif not apex:
                    row['reason'] = 'No root apex assigned to this tooth; review required.'
                elif len(apex) > 1:
                    row['reason'] = 'Multiple apex candidates; confirm tooth and root association.'
                else:
                    row['reason'] = 'CEJ, bone crest, and apex require confirmed tooth/root association.'
            output.append(row)
    return output

def build_report(case_id, draft_id, find_case, bridge, load_verified_draft):
    case_dir=find_case(case_id)
    original_path=case_dir/'dentist_review'/'dentist_review.json'
    if not original_path.is_file(): raise HTTPException(404,'Original review missing')
    original=json.loads(original_path.read_text(encoding='utf-8'))
    if draft_id:
        try: verified=load_verified_draft(case_dir,case_id,draft_id)
        except ValueError as exc: raise HTTPException(422,str(exc)) from exc
        draft=verified['draft']
        editor=draft['teeth'][0].get('editor_review_v2') if draft.get('teeth') else None
        if editor is None: raise HTTPException(422,'Saved draft lacks editor snapshot')
    else: editor=None
    predictions=bridge.frontend_results(case_id)
    width,height=predictions['imageWidth'],predictions['imageHeight']
    points=_editor_points(predictions['landmarks'],editor,width,height)
    known={t['toothId'] for t in predictions['teeth']}
    if any(p['toothId'] not in known for p in points): raise HTTPException(422,'Unknown landmark tooth')
    rows=_calculate(points,predictions['teeth'],original)
    return {'caseId':case_id,'draftId':draft_id,'status':'RESEARCH_ONLY_NOT_CLINICALLY_VALIDATED',
            'imageWidth':width,'imageHeight':height,'teeth':predictions['teeth'],
            'landmarks':points,'measurements':rows}

def register(app,find_case,bridge,load_verified_draft):
    def load_approval(case_id, approval_id):
        import re
        if not re.fullmatch(r'[0-9a-f]{32}', approval_id):
            raise HTTPException(400, 'Invalid approval ID')
        path = find_case(case_id)/'dentist_review'/'approvals'/('approval_'+approval_id+'.json')
        if not path.is_file():
            raise HTTPException(404, 'Approved snapshot not found')
        record = json.loads(path.read_text(encoding='utf-8'))
        approved = record.get('approved_review', {})
        if (record.get('case_id') != case_id or record.get('approval_id') != approval_id
                or approved.get('case_id') != case_id or approved.get('approval_id') != approval_id
                or approved.get('source_draft_id') != record.get('draft_id')
                or record.get('status') not in ('APPROVED_UNVERIFIED_IDENTITY', 'REVIEWED_NO_MEASUREMENTS_APPROVED')):
            raise HTTPException(422, 'Approval case/draft/approval identity mismatch')
        return record

    def report_from_record(case_id, approval_id, record, calculate=False):
        approved = record['approved_review']
        snapshot = approved.get('snapshot')
        if snapshot is not None:
            if snapshot.get('caseId') != case_id or snapshot.get('version') != 1:
                raise HTTPException(422, 'Invalid frozen snapshot')
            width, height = snapshot['imageWidth'], snapshot['imageHeight']
            points, teeth = snapshot['landmarks'], snapshot['teeth']
            results = []
            if calculate:
                import importlib.util
                path = Path(__file__).parent/'Integration_v1/MeasurementEngine/measurement_processor_minimax.py'
                spec = importlib.util.spec_from_file_location('approved_snapshot_processor', path)
                processor = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(processor)
                results = processor.process_review(approved)['teeth']
        else:
            # Historical approvals remain byte-for-byte unchanged. Their stored
            # measurements are retained; only legacy display metadata needs predictions.
            predictions = bridge.frontend_results(case_id)
            width, height = predictions['imageWidth'], predictions['imageHeight']
            editor = approved['teeth'][0].get('editor_review_v2') if approved.get('teeth') else None
            if editor is None:
                raise HTTPException(422, 'Historical approved editor snapshot missing')
            points = _editor_points(predictions['landmarks'], editor, width, height)
            teeth = predictions['teeth']
            results = record.get('measurement_results', {}).get('teeth', []) if calculate else []
        rows, maxima = [], []
        if calculate and len(results) != len(approved['teeth']):
            raise HTTPException(422, 'Approved measurement tooth count mismatch')
        for tooth, measured in zip(approved['teeth'], results):
            if str(tooth['tooth_id']) != str(measured.get('tooth_id')):
                raise HTTPException(422, 'Approved tooth measurement identity mismatch')
            maxima.append({'toothId': str(tooth['tooth_id']),
                'percentage': measured.get('maximum_bone_loss_percent'),
                'validSideCount': measured.get('valid_side_count', 0)})
            for side in ('image_left', 'image_right'):
                result = measured['sides'][side]
                valid = result.get('status') == 'GEOMETRY_CALCULATED'
                geometry = result.get('geometry') or {}
                rows.append({'toothId':str(tooth['tooth_id']), 'side':side,
                    'status':'calculated_research' if valid else 'unavailable',
                    'percentage':result.get('bone_loss_percent') if valid else None,
                    'reason':result.get('reason'),
                    'lines':geometry.get('measurement_lines', []) if valid else []})
        return {'caseId':case_id,'approvalId':approval_id,'draftId':record['draft_id'],
            'status':'APPROVED_RESEARCH_ONLY_NOT_CLINICALLY_VALIDATED',
            'snapshotVersion': 1 if snapshot else 0,
            'imageWidth':width,'imageHeight':height,'teeth':teeth,
            'landmarks':points,'measurements':rows,'maxima':maxima}

    @router.get('/frontend/cases/{case_id}/approved-report/{approval_id}')
    def approved_report(case_id: str, approval_id: str):
        return report_from_record(case_id, approval_id, load_approval(case_id, approval_id))

    @router.post('/frontend/cases/{case_id}/approved-report/{approval_id}/calculate')
    def calculate_approved_report(case_id: str, approval_id: str, payload: dict = Body(...)):
        record = load_approval(case_id, approval_id)
        if payload.get('draftId') != record['draft_id']:
            raise HTTPException(422, 'Calculation draft identity mismatch')
        return report_from_record(case_id, approval_id, record, calculate=True)

    @router.get('/frontend/cases/{case_id}/approved-report/{approval_id}/image')
    def approved_image(case_id: str, approval_id: str):
        import base64
        from fastapi.responses import Response
        record = load_approval(case_id, approval_id)
        snapshot = record['approved_review'].get('snapshot')
        if snapshot is None:
            return bridge.frontend_image(case_id)
        data = base64.b64decode(snapshot['imagePngBase64'], validate=True)
        if hashlib.sha256(data).hexdigest() != snapshot['imageSha256']:
            raise HTTPException(422, 'Frozen image integrity mismatch')
        return Response(data, media_type='image/png')

    def read_saved(case_id, saved_id):
        import re
        if saved_id != "legacy" and not re.fullmatch(r"[0-9a-f]{32}", saved_id):
            raise HTTPException(400, "Invalid saved assessment ID")
        name = "latest_research_report.json" if saved_id == "legacy" else "assessment_"+saved_id+".json"
        path = find_case(case_id)/"research_reports"/name
        if not path.is_file():
            raise HTTPException(404, "Saved assessment not found")
        record = json.loads(path.read_text(encoding="utf-8"))
        if (record.get("report", {}).get("caseId") != case_id
                or (saved_id != "legacy" and record.get("savedId") != saved_id)):
            raise HTTPException(422, "Saved assessment identity mismatch")
        if record.get("reportSha256") and _report_hash(record["report"]) != record["reportSha256"]:
            raise HTTPException(422, "Saved assessment integrity mismatch")
        return record

    @router.post('/frontend/cases/{case_id}/approved-report/{approval_id}/save')
    def save_approved_case(case_id: str, approval_id: str, payload: dict = Body(...)):
        import re, uuid
        record = load_approval(case_id, approval_id)
        if payload.get("draftId") != record["draft_id"]:
            raise HTTPException(422, "Save draft identity mismatch")
        snapshot = record["approved_review"].get("snapshot")
        if snapshot is None:
            raise HTTPException(422, "A complete approved snapshot is required")
        # Validate the completed assessment using the unchanged approved-report
        # adapter. Never build a provisional report or read raw AI landmarks.
        expected = report_from_record(case_id, approval_id, record, calculate=True)
        if not expected["measurements"] or payload.get("report") != expected:
            raise HTTPException(422, "Completed results do not match the approved snapshot")
        patient_id = payload.get("patientId")
        if not isinstance(patient_id, str) or not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_-]{0,63}", patient_id.strip()):
            raise HTTPException(422, "Enter a Patient ID using letters, numbers, dashes or underscores")
        patient_id = patient_id.strip()
        notes = payload.get("notes", "")
        if not isinstance(notes, str) or len(notes) > 5000:
            raise HTTPException(422, "Invalid notes")
        saved_id = payload.get("savedId", uuid.uuid4().hex)
        if not isinstance(saved_id, str) or not re.fullmatch(r"[0-9a-f]{32}", saved_id):
            raise HTTPException(422, "Invalid save request ID")
        folder = find_case(case_id)/"research_reports"
        folder.mkdir(exist_ok=True)
        dest = folder/("assessment_"+saved_id+".json")
        if dest.exists():
            existing = read_saved(case_id, saved_id)
            if existing.get("patientId") != patient_id or existing["report"] != expected or existing.get("notes", "") != notes:
                raise HTTPException(409, "Save request already belongs to another assessment")
            return {"status": "SAVED_LOCAL_RESEARCH_CASE", "caseId": case_id,
                "savedId": saved_id, "savedUtc": existing["savedUtc"]}
        from patient_registry import get_case_patient
        patient = get_case_patient(case_id) or {}
        approval_path = find_case(case_id)/"dentist_review"/"approvals"/("approval_"+approval_id+".json")
        saved = {"schemaVersion": 1, "savedId": saved_id, "patientId": patient_id,
            "radiographDate": patient.get("radiographDate"), "report": expected,
            "reportSha256": _report_hash(expected), "notes": notes,
            "savedUtc": datetime.now(timezone.utc).isoformat(),
            "approvedSnapshotReference": {"approvalId": approval_id,
                "draftId": record["draft_id"],
                "sha256": hashlib.sha256(approval_path.read_bytes()).hexdigest()},
            "deletedLandmarkIds": snapshot.get("deletedLandmarkIds", []),
            "imagePngBase64": snapshot["imagePngBase64"],
            "imageSha256": snapshot["imageSha256"]}
        # Reuse the existing exclusive atomic local-file publisher. Never
        # replace another assessment or the legacy latest-report file.
        from approval_persistence import _atomic_new_json, ApprovalPersistenceError
        try:
            _atomic_new_json(dest, saved)
        except (FileExistsError, ApprovalPersistenceError):
            raise HTTPException(409, "This save request is already being stored")
        return {"status": "SAVED_LOCAL_RESEARCH_CASE", "caseId": case_id,
            "savedId": saved_id, "savedUtc": saved["savedUtc"]}

    @router.delete('/frontend/cases/{case_id}/research-reports/{saved_id}')
    def archive_saved_case(case_id: str, saved_id: str, payload: dict = Body(...)):
        import uuid
        record = read_saved(case_id, saved_id)
        if payload.get("savedUtc") != record.get("savedUtc", ""):
            raise HTTPException(409, "The selected assessment changed; refresh Case History")
        folder = find_case(case_id)/"research_reports"
        name = "latest_research_report.json" if saved_id == "legacy" else "assessment_"+saved_id+".json"
        source = folder/name
        archive = folder/"archive"
        archive.mkdir(exist_ok=True)
        destination = archive/(source.stem+"_"+uuid.uuid4().hex+".json")
        try:
            # Publish an exclusive byte-for-byte archive before removing only
            # the selected active report. Case data and approvals stay in place.
            os.link(source, destination)
        except FileNotFoundError:
            raise HTTPException(404, "Saved assessment not found")
        except FileExistsError:
            raise HTTPException(409, "Archive destination already exists")
        try:
            source.unlink()
        except OSError:
            destination.unlink(missing_ok=True)
            raise
        return {"status": "ARCHIVED_LOCAL_RESEARCH_CASE", "caseId": case_id,
            "savedId": saved_id}

    @router.get('/frontend/cases/{case_id}/research-reports/{saved_id}')
    def get_saved_case(case_id: str, saved_id: str):
        record = read_saved(case_id, saved_id)
        # Saved results are returned verbatim; opening never recalculates.
        return {"savedId": saved_id, "patientId": record.get("patientId", ""),
            "radiographDate": record.get("radiographDate", ""),
            "savedUtc": record.get("savedUtc"), "report": record["report"]}

    @router.get('/frontend/cases/{case_id}/research-reports/{saved_id}/image')
    def get_saved_image(case_id: str, saved_id: str):
        import base64
        from fastapi.responses import Response
        record = read_saved(case_id, saved_id)
        if saved_id == "legacy" and not record.get("imagePngBase64"):
            return bridge.frontend_image(case_id)
        data = base64.b64decode(record["imagePngBase64"], validate=True)
        if hashlib.sha256(data).hexdigest() != record["imageSha256"]:
            raise HTTPException(422, "Saved image integrity mismatch")
        return Response(data, media_type="image/png")

    @router.get('/frontend/cases/{case_id}/research-report')
    def get_report(case_id:str,draft:str=''):
        return build_report(case_id,draft or None,find_case,bridge,load_verified_draft)
    @router.post('/frontend/cases/{case_id}/research-report/save')
    def save_report(case_id:str,payload:dict=Body(...)):
        draft=payload.get('draftId')
        if draft is not None and not isinstance(draft,str): raise HTTPException(422,'Invalid draft ID')
        report=build_report(case_id,draft or None,find_case,bridge,load_verified_draft)
        notes=payload.get('notes','')
        if not isinstance(notes,str) or len(notes)>5000: raise HTTPException(422,'Invalid notes')
        record={'report':report,'notes':notes,'savedUtc':datetime.now(timezone.utc).isoformat()}
        folder=find_case(case_id)/'research_reports'
        folder.mkdir(exist_ok=True)
        dest=folder/'latest_research_report.json'
        fd,tmp=tempfile.mkstemp(dir=str(folder),prefix='.pending_',suffix='.json')
        try:
            with os.fdopen(fd,'w',encoding='utf-8') as f: json.dump(record,f,indent=2)
            os.replace(tmp,dest)
        finally:
            if os.path.exists(tmp): os.unlink(tmp)
        return {'status':'SAVED_LOCAL_RESEARCH_CASE','caseId':case_id,'savedUtc':record['savedUtc']}
    app.include_router(router)
