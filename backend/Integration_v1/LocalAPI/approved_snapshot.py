"""Self-contained original-coordinate research snapshots. No inference or identity claims."""
import base64
from copy import deepcopy
import hashlib
import io
import json
import math
from pathlib import Path

from PIL import Image, ImageOps

SIDES = ('image_left', 'image_right')


def freeze_snapshot(case_dir, case_id, approved, predictions):
    case_dir = Path(case_dir)
    if predictions.get('caseId') != case_id or approved.get('case_id') != case_id:
        raise ValueError('Snapshot case identity mismatch')
    metadata = json.loads((case_dir / 'input/image_metadata.json').read_text(encoding='utf-8'))
    manifest = json.loads((case_dir / 'combined_predictions.json').read_text(encoding='utf-8'))
    if manifest.get('case_id') != case_id:
        raise ValueError('Manifest case identity mismatch')
    size = metadata['original_size_wh']
    if metadata['working_size_wh'] != [predictions['imageWidth'], predictions['imageHeight']]:
        raise ValueError('Snapshot image dimensions mismatch')
    matrix = metadata.get('working_to_original_affine')
    if (not isinstance(matrix, list) or len(matrix) != 3 or any(
            not isinstance(row, list) or len(row) != 3 or any(
                type(x) not in (int, float) or not math.isfinite(x) for x in row) for row in matrix)
            or matrix[2] != [0, 0, 1]):
        raise ValueError('Original image coordinate mapping unavailable')

    def transform(point):
        x, y = point
        result = [matrix[0][0]*x + matrix[0][1]*y + matrix[0][2],
                  matrix[1][0]*x + matrix[1][1]*y + matrix[1][2]]
        if not all(math.isfinite(v) for v in result):
            raise ValueError('Nonfinite original coordinate')
        return result

    def in_image(point):
        return all(0 <= v < limit for v, limit in zip(point, size))

    editor = approved['teeth'][0]['editor_review_v2']
    originals = {p['id']: deepcopy(p) for p in predictions['landmarks']}
    points = {**originals, **deepcopy(editor['corrections']), **deepcopy(editor['added'])}
    for key in editor['deleted']:
        points.pop(key, None)
    proposals = predictions.get('_associationProposals')
    associations = proposals['associations'] if proposals else editor['associations']
    frozen = []
    for key, point in points.items():
        association = deepcopy(associations.get(key, {
            'landmarkId': key, 'toothId': point['toothId'], 'rootId': None,
            'imageSide': point.get('imageSide'),
            'origin': 'dentist_added' if key in editor['added'] else 'ai_prediction',
            'confirmationStatus': 'unreviewed'}))
        detail = proposals['details'][key] if proposals else {}
        xy = transform([point['x'], point['y']])
        frozen.append({**point, 'x': xy[0], 'y': xy[1],
            'sourceToothId': originals.get(key, point)['toothId'],
            'toothId': association['toothId'], 'imageSide': association.get('imageSide'),
            'provenance': 'dentist_added' if key in editor['added'] else
                'dentist_edited' if key in editor['corrections'] else 'ai_prediction',
            'association': association,
            'associationSource': detail.get('associationSource', 'manual_correction' if key in editor['associations'] else 'ai_proposed'),
            'resolution': detail.get('resolution', 'resolved' if association.get('confirmationStatus') == 'association_confirmed' else 'unresolved'),
            'unresolvedReason': detail.get('reason'),
            'acceptedThroughCaseApproval': proposals is not None,
            'coordinate_system': 'original_radiograph_pixels',
            'inside_original_image': in_image(xy)})

    # Approved calculation inputs use the same original coordinates as displayed points.
    for tooth in approved['teeth']:
        for root in tooth['roots']:
            if root.get('approved_apex_xy') is not None:
                root['approved_apex_xy'] = transform(root['approved_apex_xy'])
        for side_name in SIDES:
            side = tooth['sides'][side_name]
            if side['measurement_approved']:
                for field in ('approved_cej_xy', 'approved_bone_level_xy'):
                    side[field] = transform(side[field])
                root = next(r for r in tooth['roots'] if r['root_id'] == side['selected_root_id'])
                if not all(in_image(p) for p in (side['approved_cej_xy'],
                        side['approved_bone_level_xy'], root['approved_apex_xy'])):
                    side['measurement_approved'] = False
                    side['unavailable_reason'] = 'LANDMARK_OUTSIDE_ORIGINAL_IMAGE'
            else:
                relevant = [p for p in frozen if p['toothId'] == str(tooth['tooth_id'])
                            and p.get('imageSide') == side_name]
                cej = [p for p in relevant if p['kind'] == 'cej']
                crest = [p for p in relevant if p['kind'] == 'crest']
                if not cej:
                    reason = 'CEJ_MISSING_OR_SIDE_UNASSIGNED'
                elif not crest:
                    reason = 'BONE_CREST_MISSING'
                elif len(cej) > 1 or len(crest) > 1:
                    reason = 'AMBIGUOUS_SIDE_LANDMARKS'
                else:
                    reason = 'ROOT_OR_LANDMARK_ASSOCIATION_UNRESOLVED'
                if proposals:
                    proposed_side = next(s for s in proposals['sides'] if s['toothId'] == str(tooth['tooth_id']) and s['side'] == side_name)
                    reason = proposed_side['reason'] or reason
                side['unavailable_reason'] = reason

    source = Path(manifest['source_radiograph'])
    with Image.open(source) as image:
        image = ImageOps.exif_transpose(image).convert('RGB')
        if list(image.size) != size:
            raise ValueError('Original image size mismatch')
        buffer = io.BytesIO()
        image.save(buffer, format='PNG')
    image_bytes = buffer.getvalue()
    approved['coordinate_system'] = 'original_radiograph_pixels'
    approved['snapshot'] = {
        'version': 1, 'caseId': case_id, 'coordinateSystem': 'original_radiograph_pixels',
        'imageWidth': size[0], 'imageHeight': size[1],
        'landmarks': frozen, 'teeth': [{'toothId': str(t['tooth_id'])} for t in approved['teeth']],
        'deletedLandmarkIds': list(editor['deleted']),
        'workingToOriginalAffine': matrix,
        'imagePngBase64': base64.b64encode(image_bytes).decode('ascii'),
        'imageSha256': hashlib.sha256(image_bytes).hexdigest()}
    if proposals and 'associationFiltering' in proposals:
        filtering = deepcopy(proposals['associationFiltering'])
        if filtering.get('reviewedProposalHash') != proposals.get('proposal_sha256'):
            raise ValueError('Filtering metadata does not match reviewed proposal')
        # Optional additive metadata. Historical v1 snapshots stay readable.
        # Evidence retains its declared working-image coordinate system; the
        # original-to-working mapping above preserves its interpretation.
        approved['snapshot']['associationFiltering'] = filtering
    return approved
