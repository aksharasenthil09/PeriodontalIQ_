"""Reconstruct research measurement candidates from validated local editor data.

This module NEVER approves geometry. All points are server-grounded in original
AI predictions or saved, validated editor changes. Case-wide review may accept resolved displayed proposals without per-point confirmation.
"""
from collections import defaultdict
from math import hypot, isfinite


class GeometryReconciliationError(ValueError):
    pass


def _error(message):
    raise GeometryReconciliationError(message)


def _tooth_id(value):
    return str(value)


def reconcile_editor(draft, original_landmarks, valid_tooth_ids, known_roots, width, height, proposals=None):
    teeth = draft.get('teeth')
    if not isinstance(teeth, list) or not teeth:
        _error('Invalid saved review teeth')
    editor = teeth[0].get('editor_review_v2')
    if not isinstance(editor, dict) or editor.get('version') != 2:
        _error('Saved editor v2 is required')
    # Independent validation is performed again at approval time, not just at save.
    from landmark_draft_validation import validate_editor_review
    validate_editor_review(editor, original_landmarks, valid_tooth_ids, width, height, known_roots)
    originals = {key: dict(value) for key, value in original_landmarks.items()}
    originals.update(editor['corrections'])
    originals.update(editor['added'])
    for key in editor['deleted']:
        originals.pop(key, None)
    roots = {(r['toothId'], str(r['rootId'])) for r in known_roots}
    roots.update((r['toothId'], str(r['rootId'])) for r in editor['provisionalRoots'] if r.get('confirmed') is True)
    if proposals is not None:
        roots.update((r['toothId'], str(r['rootId'])) for r in proposals['roots'])
    associations = proposals['associations'] if proposals is not None else editor['associations']
    grouped = defaultdict(lambda: defaultdict(list))
    for landmark_id, point in originals.items():
        assoc = associations.get(landmark_id)
        if not isinstance(assoc, dict) or (proposals is None and assoc.get('confirmationStatus') != 'association_confirmed'):
            continue
        if proposals is not None and proposals['details'][landmark_id]['resolution'] != 'resolved':
            continue
        tooth_id = assoc['toothId']
        root_id = assoc.get('rootId')
        if root_id is None or (tooth_id, str(root_id)) not in roots:
            continue
        kind = point['kind']
        side = assoc.get('imageSide')
        if kind != 'apex' and side not in ('image_left', 'image_right'):
            continue
        grouped[(tooth_id, str(root_id))][(kind, side if kind != 'apex' else None)].append((landmark_id, point))
    candidates = []
    for (tooth_id, root_id), groups in sorted(grouped.items()):
        left = groups.get(('cej', 'image_left'), [])
        right = groups.get(('cej', 'image_right'), [])
        apex = groups.get(('apex', None), [])
        if len(apex) != 1:
            continue
        side_cej = left + right
        if not side_cej:
            continue
        p_apex = apex[0][1]
        # Axis metadata is only descriptive; actual measurement uses each side's CEJ.
        origin = [sum(p['x'] for _,p in side_cej)/len(side_cej),
                  sum(p['y'] for _,p in side_cej)/len(side_cej)]
        dx, dy = p_apex['x'] - origin[0], p_apex['y'] - origin[1]
        norm = hypot(dx, dy)
        if not isfinite(norm):
            continue
        # Descriptive midpoint metadata must not suppress an independently valid side.
        direction = [dx / norm, dy / norm] if norm >= 1e-6 else [0.0, 1.0]
        sides = {}
        for side in ('image_left', 'image_right'):
            cej = groups.get(('cej', side), [])
            bone = groups.get(('crest', side), [])
            eligible = proposals is None or any(s['toothId'] == tooth_id and s['side'] == side and s['eligible'] for s in proposals['sides'])
            if eligible and len(cej) == 1 and len(bone) == 1:
                sides[side] = {
                    'cej_xy': [cej[0][1]['x'], cej[0][1]['y']],
                    'bone_level_xy': [bone[0][1]['x'], bone[0][1]['y']],
                    'cej_landmark_id': cej[0][0],
                    'bone_landmark_id': bone[0][0],
                }
        candidates.append({
            'tooth_id': tooth_id, 'root_id': root_id,
            'apex_xy': [p_apex['x'], p_apex['y']],
            'apex_landmark_id': apex[0][0],
            'axis_origin_xy': origin,
            'axis_direction_xy': direction,
            'sides': sides,
            'status': 'CANDIDATE_REQUIRES_EXPLICIT_DENTIST_APPROVAL',
        })
    return candidates


def verify_decisions_against_candidates(decisions, draft, candidates):
    """Prevent a caller from substituting unreviewed coordinates or roots."""
    if not isinstance(decisions, dict) or not isinstance(decisions.get('teeth'), list):
        _error('Explicit tooth decisions required')
    by_key = {(str(c['tooth_id']), c['root_id']): c for c in candidates}
    for decision in decisions['teeth']:
        if not isinstance(decision, dict):
            _error('Invalid tooth decision')
        tooth_id = str(decision.get('tooth_id'))
        for root in decision.get('roots', []):
            if not isinstance(root, dict):
                _error('Invalid root decision')
            if root.get('approve_root') is not True:
                continue
            candidate = by_key.get((tooth_id, str(root.get('root_id'))))
            if candidate is None:
                _error('Approved root lacks uniquely confirmed CEJ/apex associations')
            for field in ('apex_xy', 'axis_origin_xy', 'axis_direction_xy'):
                values = root.get(field)
                expected = candidate[field]
                if not isinstance(values, (list, tuple)) or len(values) != 2 or any(
                    not isinstance(v, (int, float)) or isinstance(v, bool) or not isfinite(v) or abs(v - e) > 1e-6
                    for v, e in zip(values, expected)
                ):
                    _error('Approved root geometry does not match saved confirmed landmarks')
        for side_name, side in decision.get('sides', {}).items():
            if not isinstance(side, dict) or side.get('approve_measurement') is not True:
                continue
            candidate = by_key.get((tooth_id, str(side.get('selected_root_id'))))
            if candidate is None or side_name not in candidate['sides']:
                _error('Approved side lacks unique confirmed CEJ and bone-level landmarks')
            expected_side = candidate['sides'][side_name]
            for field in ('cej_xy', 'bone_level_xy'):
                values = side.get(field)
                expected = expected_side[field]
                if not isinstance(values, (list, tuple)) or len(values) != 2 or any(
                    not isinstance(v, (int, float)) or isinstance(v, bool) or not isfinite(v) or abs(v - e) > 1e-6
                    for v, e in zip(values, expected)
                ):
                    _error('Approved side geometry does not match saved confirmed landmarks')
    return True
