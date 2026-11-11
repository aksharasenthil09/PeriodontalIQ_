"""Local research review approval. No identity or credential verification."""
import hashlib
import json
import os
from pathlib import Path
import uuid
from datetime import datetime, timezone

from approval_draft_guard import load_verified_draft, DraftVerificationError

class ApprovalPersistenceError(ValueError):
    pass


def _json_bytes(value):
    return json.dumps(value, sort_keys=True, allow_nan=False, indent=2).encode('utf-8')


def _atomic_new_json(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name('.' + path.name + '.' + uuid.uuid4().hex + '.tmp')
    try:
        with tmp.open('xb') as handle:
            handle.write(_json_bytes(data))
            handle.flush()
            os.fsync(handle.fileno())
        # Avoid overwriting an existing approval. IDs are random and collisions unlikely.
        if path.exists():
            raise ApprovalPersistenceError('Approval record already exists')
        os.link(tmp, path)  # Exclusive publish: cannot overwrite an existing approval.
    finally:
        tmp.unlink(missing_ok=True)


def approve_saved_draft(case_dir, case_id, draft_id, decisions, reviewer, approval_module, processor_module, geometry_candidates=None, snapshot_predictions=None):
    case_dir = Path(case_dir)
    verified = load_verified_draft(case_dir, case_id, draft_id)
    draft = verified['draft']
    if not isinstance(decisions, dict):
        raise ApprovalPersistenceError('Explicit decisions required')
    if not isinstance(reviewer, dict):
        raise ApprovalPersistenceError('Reviewer details required')
    # Approval must be grounded in the exact, server-reconciled saved editor.
    if any(isinstance(t, dict) and 'editor_review_v2' in t for t in draft.get('teeth', [])):
        if geometry_candidates is None:
            raise ApprovalPersistenceError('Server-side geometry reconciliation required')
        from approval_geometry_reconciliation import verify_decisions_against_candidates
        verify_decisions_against_candidates(decisions, draft, geometry_candidates)
    # Reject older drafts if another saved draft was created later.
    drafts = list((case_dir / 'dentist_review' / 'drafts').glob('draft_*.json'))
    if any(p.stat().st_mtime_ns > Path(verified['draft_path']).stat().st_mtime_ns for p in drafts):
        raise ApprovalPersistenceError('A newer saved draft exists; approve the latest draft')
    approved = approval_module.build_approved_review(
        draft=draft, decisions=decisions, reviewer=reviewer,
        draft_sha256=verified['draft_sha256'])
    if snapshot_predictions is None:
        raise ApprovalPersistenceError('Complete snapshot predictions required')
    proposals = snapshot_predictions.get('_associationProposals')
    if proposals is not None:
        approved['case_approval'] = {'scope': 'complete_displayed_case',
            'proposal_sha256': proposals['proposal_sha256'], 'unresolved_points_retained': True}
    from approved_snapshot import freeze_snapshot
    freeze_snapshot(case_dir, case_id, approved, snapshot_predictions)
    # Calculation is requested separately on Screen 3, from this record only.
    measurements = {'measurements_calculated': 0, 'teeth': []}
    # Research measurements only; never claim clinical validation.
    approved['clinical_validation'] = 'NOT_ESTABLISHED'
    approved['professional_credentials_verified'] = False
    approved['source_draft_id'] = draft_id
    approved['research_measurements_generated'] = measurements['measurements_calculated']
    record = {
        'case_id': case_id, 'draft_id': draft_id,
        'approval_id': approved['approval_id'],
        'approval_created_utc': approved['approval_created_utc'],
        'status': approved['review_status'],
        'clinical_validation': 'NOT_ESTABLISHED',
        'professional_credentials_verified': False,
        'approved_review': approved,
        'measurement_results': measurements,
    }
    path = case_dir / 'dentist_review' / 'approvals' / ('approval_' + approved['approval_id'] + '.json')
    _atomic_new_json(path, record)
    return {
        'case_id': case_id, 'draft_id': draft_id,
        'approval_id': approved['approval_id'],
        'status': approved['review_status'],
        'persisted_approval': True,
        'professional_credentials_verified': False,
        'clinical_validation': 'NOT_ESTABLISHED',
        'measurement_results': measurements,
    }
