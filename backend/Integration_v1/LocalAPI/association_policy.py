"""Opt-in proposal filtering. No inference, persistence, or approval side effects."""
from copy import deepcopy
import hashlib
import json
import os

from association_proposals import build_proposals

FLAG = 'PERIODONTALIQ_GUARDED_APEX_FILTER'
FILTER_VERSION = 'cross-tooth-v1'


def association_proposals(case_id, predictions, editor, review, masks):
    # Read per request so tests can exercise both modes without server restart.
    # No configuration file or process environment is modified here.
    if os.environ.get(FLAG, 'false').strip().lower() != 'true':
        return build_proposals(case_id, predictions, editor, review, masks)
    from guarded_apex_filter import evaluate
    evaluated = evaluate(case_id, predictions, editor, review, masks)
    proposal = evaluated['experimental']
    proposal.pop('experimentalOnly', None)
    proposal.pop('requiresFreshDentistReview', None)
    audit = deepcopy(evaluated['audit'])
    by_tooth = []
    for tooth in predictions['teeth']:
        tid = tooth['toothId']
        candidates = [a for a in audit if a['toothId'] == tid]
        by_tooth.append({'toothId': tid,
            'acceptedApexIds': [a['landmarkId'] for a in candidates if not a['excluded']],
            'excludedApexIds': [a['landmarkId'] for a in candidates if a['excluded']],
            'candidateEvidence': candidates})
    proposal['associationFiltering'] = {
        'version': FILTER_VERSION, 'enabled': True,
        'coordinateSystem': 'working_image_pixels',
        'scope': 'association_candidates_only', 'teeth': by_tooth}
    # Bind *all* evidence and candidate decisions to the baseline hash, which
    # already includes every final displayed coordinate and editor override.
    signed = {'baseline_sha256': evaluated['baseline']['proposal_sha256'], 'proposal': proposal}
    digest = hashlib.sha256(json.dumps(signed, sort_keys=True, allow_nan=False,
        separators=(',', ':')).encode()).hexdigest()
    proposal['proposal_sha256'] = digest
    proposal['associationFiltering']['reviewedProposalHash'] = digest
    return proposal
