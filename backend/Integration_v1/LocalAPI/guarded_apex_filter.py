"""Guarded geometry engine, used only through the disabled-by-default policy.

Evidence is geometric, not anatomical validation. Original candidates are retained
in the result. This function never writes case storage or approves landmarks.
"""
from copy import deepcopy
import numpy as np
from association_proposals import build_proposals


def evaluate(case_id, predictions, editor, review, masks):
    baseline = build_proposals(case_id, predictions, editor, review, masks)
    result = deepcopy(baseline)
    points = {p['id']: deepcopy(p) for p in predictions['landmarks']}
    points.update(deepcopy(editor.get('corrections', {})))
    points.update(deepcopy(editor.get('added', {})))
    for key in editor['deleted']:
        points.pop(key, None)
    for key, p in points.items():
        p['toothId'] = editor['associations'].get(key, {}).get('toothId', p['toothId'])
    geometry = {}
    for tid, mask in masks.items():
        ys, xs = mask.nonzero()
        if len(xs) < 20:
            continue
        xy = np.column_stack((xs, ys))
        eigen, axes = np.linalg.eigh(np.cov(xy.T))
        cejs = [p for p in points.values() if p['toothId'] == tid and p['kind'] == 'cej']
        if not cejs:
            continue
        crown = np.mean([[p['x'], p['y']] for p in cejs], axis=0)
        axis = axes[:, 1]
        longitudinal = (xy-crown) @ axis
        if longitudinal.max() < -longitudinal.min():
            axis = -axis
            longitudinal = -longitudinal
        root_direction_clear = longitudinal.max() >= 1.5*max(0, -longitudinal.min())
        across = np.array([axis[1], -axis[0]])
        tol = min(12., max(2., (ys.max()-ys.min()+1)*.02))
        geometry[tid] = dict(xy=xy, crown=crown, axis=axis, across=across,
            along=longitudinal, cross=(xy-crown) @ across, tol=tol,
            span=float(np.ptp(longitudinal)), clear=bool(root_direction_clear
                and eigen[0] > 0 and eigen[1] >= 2.5*eigen[0] and abs(axis[1]) >= .5))

    def distance(p, tid):
        g = geometry.get(tid)
        return float(np.sqrt(np.min(np.sum((g['xy']-[p['x'], p['y']])**2, axis=1)))) if g else None

    audit = []
    for p in points.values():
        if p['kind'] != 'apex':
            continue
        tid = p['toothId']; g = geometry.get(tid)
        item = dict(landmarkId=p['id'], toothId=tid, coordinates=[p['x'], p['y']],
            classification='ambiguous / requires dentist review', excluded=False,
            reason='Insufficient independent evidence', neighbours=[])
        audit.append(item)
        if not g:
            continue
        own = distance(p, tid); item['ownMaskDistance'] = own
        # Protect all endpoints near the mask, including the live guarded range.
        support_limit = max(g['tol'], min(18., .025*g['span']))
        if own <= support_limit:
            item.update(classification='supported', reason='Within bounded mask endpoint support')
            continue
        offset = np.array([p['x'], p['y']])-g['crown']
        along, cross = float(offset @ g['axis']), float(offset @ g['across'])
        section = g['cross'][np.abs(g['along']-np.clip(along, g['along'].min(), g['along'].max())) <= g['tol']]
        lateral_distance = (max(float(section.min())-cross, cross-float(section.max()), 0.)
                            if len(section) >= 3 else 0.)
        item.update(axisAlong=along, axisLateralOutside=lateral_distance)
        # A far distal endpoint on the root axis is never discarded by this rule.
        strongly_outside = (g['clear'] and own > max(4*g['tol'], .08*g['span'])
                            and along > 0 and lateral_distance > 3*g['tol'])
        for ntid, ng in geometry.items():
            if ntid == tid:
                continue
            nd = distance(p, ntid)
            neighbours = [q for q in points.values() if q['toothId'] == ntid and q['kind'] == 'apex'
                          and q['id'] not in editor['associations']
                          and distance(q, ntid) <= max(ng['tol'], min(18., .025*ng['span']))]
            close = [(float(np.hypot(p['x']-q['x'], p['y']-q['y'])), q['id']) for q in neighbours]
            nearest = min(close) if close else None
            if (nd <= min(18., 1.5*ng['tol']) and own >= 4*max(nd, 1.)
                    and nearest and nearest[0] <= min(18., 1.5*ng['tol'])):
                item['neighbours'].append(dict(toothId=ntid, maskDistance=nd,
                    apexDistance=nearest[0], apexId=nearest[1]))
        # More than one plausible neighbouring owner is explicitly ambiguous.
        if strongly_outside and len(item['neighbours']) == 1:
            item.update(classification='suspected cross-tooth contamination',
                reason='Far outside own mask and lateral root envelope; uniquely supported neighbouring mask and apex')

    # Filter only an unedited, unassigned ORIGINAL AI candidate. No reassignment,
    # automatic deletion, subset search or ranking of competing plausible roots.
    original_ids = {p['id'] for p in predictions['landmarks']}
    for tooth in predictions['teeth']:
        tid = tooth['toothId']
        suspects = [a for a in audit if a['toothId'] == tid and a['classification'] == 'suspected cross-tooth contamination']
        candidates = [p for p in points.values() if p['toothId'] == tid and p['kind'] == 'apex']
        rt = next(t for t in review['teeth'] if str(t['tooth_id']) == tid)
        if (len(suspects) != 1 or len(candidates) not in (2, 3) or rt.get('roots')
                or any(v.get('selected_root_id') is not None for v in rt.get('sides', {}).values())):
            continue
        suspect = suspects[0]; key = suspect['landmarkId']
        owned = {p['id'] for p in points.values() if p['toothId'] == tid}
        if (key not in original_ids or key in editor['corrections'] or key in editor.get('added', {})
                or any(k in editor['associations'] for k in owned)):
            suspect['reason'] += '; protected by explicit dentist input'
            continue
        trial_editor = deepcopy(editor)
        # In-memory adapter only: the live function already understands this
        # temporary active-set exclusion. The caller's editor is unchanged.
        trial_editor['deleted'] = list(trial_editor['deleted'])+[key]
        trial = build_proposals(case_id, predictions, trial_editor, review, masks)
        old_sides = [s for s in baseline['sides'] if s['toothId'] == tid]
        new_sides = [s for s in trial['sides'] if s['toothId'] == tid]
        if not all(s['eligible'] for s in new_sides):
            suspect['reason'] += '; retained because complete unique side pairing was not established'
            continue
        if any(s['eligible'] and any(baseline['associations'][k] != trial['associations'].get(k)
                for k in owned if baseline['associations'][k].get('imageSide') == s['side']) for s in old_sides):
            suspect['reason'] += '; retained to preserve an existing eligible side'
            continue
        suspect['excluded'] = True
        for k in owned-{key}:
            result['associations'][k] = trial['associations'][k]
            result['details'][k] = trial['details'][k]
        # Keep the original candidate in the display/review inventory. It is
        # explicitly unresolved and cannot contribute to reconciliation.
        result['associations'][key]['rootId'] = None
        result['details'][key] = dict(associationSource='experimental_filter',
            resolution='unresolved', reason='EXPERIMENTAL_CROSS_TOOTH_SUSPECT')
        result['sides'] = [next(n for n in new_sides if n['side'] == s['side'])
                           if s['toothId'] == tid else s for s in result['sides']]
    result.pop('proposal_sha256', None)  # Never masquerade as an approvable live proposal.
    result['experimentalOnly'] = True
    result['requiresFreshDentistReview'] = True
    return dict(baseline=baseline, experimental=result, audit=audit,
                originalLandmarks=deepcopy(list(points.values())))
