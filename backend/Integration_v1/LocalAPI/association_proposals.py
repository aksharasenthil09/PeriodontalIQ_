"""Deterministic, unapproved associations from existing outputs; no model inference."""
from copy import deepcopy
import hashlib
import json
import math

SIDES = ('image_left', 'image_right')


def proposal_root_registry(points, overrides=None):
    """Stable apex candidate identities, not a claim of anatomical root count."""
    overrides = overrides if isinstance(overrides, dict) else {}
    return [{'toothId': (overrides.get(key) if isinstance(overrides.get(key), dict) else {}).get('toothId', p.get('toothId')),
             'rootId': 'ai_apex:' + key, 'label': 'AI apex ' + key.rsplit('_', 1)[-1],
             'provisional': False}
            for key, p in points.items() if isinstance(p, dict) and p.get('kind') == 'apex']


def build_proposals(case_id, predictions, editor, review, masks):
    from landmark_draft_validation import validate_editor_review
    originals = {p['id']: p for p in predictions['landmarks']}
    ids = [t['toothId'] for t in predictions['teeth']]
    width, height = predictions['imageWidth'], predictions['imageHeight']
    supplied = [{'toothId': str(t['tooth_id']), 'rootId': r['root_id'],
                 'label': str(r.get('label', r['root_id'])), 'provisional': False}
                for t in review['teeth'] for r in t.get('roots', [])]
    added = editor.get('added', {}) if isinstance(editor.get('added'), dict) else {}
    registry = proposal_root_registry({**originals, **added}, editor.get('associations'))
    validate_editor_review(editor, originals, ids, width, height, supplied + registry)
    points = {**deepcopy(originals), **deepcopy(editor['corrections']), **deepcopy(added)}
    for key in editor['deleted']:
        points.pop(key, None)
    manual = editor['associations']
    # Tooth reassignment is an explicit correction; the source record is retained.
    for key, point in points.items():
        point['toothId'] = manual.get(key, {}).get('toothId', point['toothId'])
    roots = { (r['toothId'], r['rootId']): r for r in supplied + registry + editor['provisionalRoots'] }
    associations, details = {}, {}

    def inside(point):
        return all(type(point.get(k)) in (int, float) and math.isfinite(point[k])
                   and 0 <= point[k] < limit for k, limit in (('x', width), ('y', height)))

    def on_mask(point, mask):
        return (inside(point) and mask is not None and
                bool(mask[int(point['y']), int(point['x'])]))

    def near_mask(point, mask, tolerance):
        if not inside(point) or mask is None:
            return False
        x, y = point['x'], point['y']
        radius = math.ceil(tolerance)
        x0, y0 = max(0, int(x)-radius), max(0, int(y)-radius)
        patch = mask[y0:min(height, int(y)+radius+1), x0:min(width, int(x)+radius+1)]
        ys, xs = patch.nonzero()
        return bool(len(xs) and ((xs+x0-x)**2 + (ys+y0-y)**2 <= tolerance**2).any())

    def axis_supported_endpoint(point, cejs, mask, tolerance):
        """Additional geometric support for a sole, slightly distal AI apex."""
        if not inside(point) or mask is None:
            return False
        import numpy as np
        from scipy.ndimage import label
        usable_cejs = [p for p in cejs if near_mask(p, mask, tolerance)]
        ys, xs = mask.nonzero()
        if not usable_cejs or len(xs) < 20:
            return False
        xy = np.column_stack((xs, ys))
        eigenvalues, axes = np.linalg.eigh(np.cov(xy.T))
        if eigenvalues[0] <= 0 or eigenvalues[1] < 2.5*eigenvalues[0]:
            return False
        crown = np.mean([[p['x'], p['y']] for p in usable_cejs], axis=0)
        offset = np.array([point['x'], point['y']])-crown
        norm = np.linalg.norm(offset)
        if norm < 4*tolerance:
            return False
        axis = axes[:, 1]
        longitudinal = (xy-crown) @ axis
        # Orient from mask extent beyond the CEJ level, not from the candidate:
        # a coronal outlier must not choose its own apparent root direction.
        if longitudinal.max() < -longitudinal.min():
            axis = -axis
            longitudinal = -longitudinal
        if longitudinal.max() < 1.5*max(0.0, -float(longitudinal.min())):
            return False
        if axis @ (offset/norm) < .95 or abs(axis[1]) < .5:
            return False
        across = np.array([axis[1], -axis[0]])
        transverse = (xy-crown) @ across
        end, along = float(longitudinal.max()), float(offset @ axis)
        # Only a distal extension, at most 2.5% of mask length and 18 pixels.
        # Sideways/coronal outliers do not inherit this local allowance.
        endpoint_limit = min(18.0, float(np.ptp(longitudinal))*.025)
        if (endpoint_limit <= tolerance or end < 4*tolerance
                or not end < along <= end+endpoint_limit
                or not near_mask(point, mask, endpoint_limit)):
            return False
        region = np.zeros_like(mask)
        keep = longitudinal >= .75*end
        region[ys[keep], xs[keep]] = True
        labels, count = label(region)
        sizes = np.bincount(labels.ravel())
        if sum(sizes[i] >= max(20, region.sum()*.01) for i in range(1, count+1)) != 1:
            return False
        centers, widths = [], []
        for fraction in (.75, .85, .95):
            band = np.abs(longitudinal-fraction*end) <= max(2.0, .025*end)
            if int(band.sum()) < 20:
                return False
            centers.append((float(np.median(longitudinal[band])),
                            float(np.median(transverse[band]))))
            widths.append(float(np.ptp(transverse[band])))
        locations, offsets = np.array(centers).T
        fit = np.polyfit(locations, offsets, 1)
        if max(np.abs(offsets-np.polyval(fit, locations))) > max(1.0, .25*tolerance):
            return False
        return abs(float(offset @ across)-float(np.polyval(fit, along))) <= min(tolerance, min(widths)*.25)

    def branch_apices(apices, cejs, mask, tolerance):
        # Two distinct connected apical mask branches must independently support
        # one apex each, with the same left/right ordering at multiple cuts.
        # No nearest-apex ranking, inferred root count, or invented coordinates.
        if mask is None or len(apices) != 2 or not cejs or not all(inside(p) for p in apices):
            return {}
        import numpy as np
        from scipy.ndimage import label
        crown_y = sum(p['y'] for p in cejs) / len(cejs)
        apex_y = sum(p['y'] for p in apices) / 2
        direction = 1 if apex_y > crown_y else -1
        extent = min(direction * (p['y']-crown_y) for p in apices)
        if extent < 4*tolerance:
            return {}
        proposals = []
        for fraction in (.45, .55, .65):
            cut = int(crown_y + direction*extent*fraction)
            region = mask.copy()
            if direction > 0:
                region[:cut] = False
            else:
                region[cut+1:] = False
            labels, count = label(region)
            sizes = np.bincount(labels.ravel())
            substantial = [i for i in range(1, count+1) if sizes[i] >= max(20, region.sum()*.01)]
            if len(substantial) != 2:
                continue
            matches = [[p for p in apices if near_mask(p, labels == i, tolerance)] for i in substantial]
            if any(len(group) != 1 for group in matches) or matches[0][0]['id'] == matches[1][0]['id']:
                continue
            # Order branches where they meet the same coronal cut; this follows
            # tooth inclination instead of sorting apex x coordinates.
            xs = [np.flatnonzero(labels[cut] == i) for i in substantial]
            if any(len(row) < 3 for row in xs):
                continue
            order = sorted(range(2), key=lambda i: float(xs[i].mean()))
            if float(xs[order[1]].min()-xs[order[0]].max()) <= 2*tolerance:
                continue
            proposals.append(tuple(matches[i][0]['id'] for i in order))
        if len(proposals) >= 2 and len(set(proposals)) == 1:
            return dict(zip(SIDES, proposals[0]))
        if proposals or len(cejs) != 2:
            return {}
        # A fused silhouette need not split into root components. Accept only
        # a unique radiographic side pairing supported by an independently
        # estimated mask axis and well-separated distal apex positions.
        ys, xs = mask.nonzero()
        if len(xs) < 20:
            return {}
        xy = np.column_stack((xs, ys))
        eigenvalues, axes = np.linalg.eigh(np.cov(xy.T))
        if eigenvalues[0] <= 0 or eigenvalues[1] < 2.5*eigenvalues[0]:
            return {}
        crown = np.mean([[p['x'], p['y']] for p in cejs], axis=0)
        distal = np.mean([[p['x'], p['y']] for p in apices], axis=0)-crown
        norm = np.linalg.norm(distal)
        if norm < 4*tolerance:
            return {}
        axis = axes[:, 1]
        if np.dot(axis, distal) < 0:
            axis = -axis
        if np.dot(axis, distal/norm) < .95 or abs(axis[1]) < .5:
            return {}
        across = np.array([axis[1], -axis[0]])
        if across[0] < 0:
            across = -across
        longitudinal = (xy-crown) @ axis
        transverse = (xy-crown) @ across
        end = float(longitudinal.max())
        apex_positions = [float(np.dot([p['x']-crown[0], p['y']-crown[1]], axis)) for p in apices]
        # Inclined branches can remain joined under horizontal image cuts.
        # The mask PCA above is independent of apex ordering. Extend the original
        # tolerance using 2.5% of mask length, capped at 14 image pixels;
        # this allowance is local to this two-apex, separated-branch path.
        endpoint_tolerance = min(14.0, max(tolerance, float(np.ptp(longitudinal))*.025))
        cej_across = [float((np.array([p['x'], p['y']])-crown) @ across)
                      for p in sorted(cejs, key=lambda p: p['x'])]
        inclined_proposals = []
        if (end >= 4*tolerance
                and all(.85*end <= l <= end+endpoint_tolerance for l in apex_positions)
                and cej_across[0] < -2*endpoint_tolerance
                and cej_across[1] > 2*endpoint_tolerance):
            for fraction in (.55, .65, .75, .85, .90):
                cut = min(apex_positions)*fraction
                region = np.zeros_like(mask)
                keep = longitudinal >= cut
                region[ys[keep], xs[keep]] = True
                labels, count = label(region)
                sizes = np.bincount(labels.ravel())
                substantial = [i for i in range(1, count+1)
                               if sizes[i] >= max(20, region.sum()*.01)]
                if len(substantial) != 2:
                    continue
                matches = [[p for p in apices
                            if near_mask(p, labels == i, endpoint_tolerance)]
                           for i in substantial]
                if (any(len(group) != 1 for group in matches)
                        or matches[0][0]['id'] == matches[1][0]['id']):
                    continue
                # Compare the branches at a common inclined coronal section,
                # not by apex x coordinates or nearest-apex ranking.
                sections = [transverse[(labels[ys, xs] == i) & (longitudinal < cut+2)]
                            for i in substantial]
                if any(len(section) < 3 for section in sections):
                    continue
                order = sorted(range(2), key=lambda i: float(sections[i].mean()))
                if float(sections[order[1]].min()-sections[order[0]].max()) <= 2*endpoint_tolerance:
                    continue
                inclined_proposals.append(tuple(matches[i][0]['id'] for i in order))
        if len(set(inclined_proposals)) > 1:
            return {}
        if len(inclined_proposals) >= 3:
            return dict(zip(SIDES, inclined_proposals[0]))
        # Narrow terminal bifurcations need not satisfy a gap based on the
        # much larger outside-mask allowance above. Here each apex must instead
        # lie on one unique component within pixel-quantization error, and the
        # same pairing must persist across a measurable depth at three cuts.
        terminal_proposals = []
        if (end >= 4*tolerance
                and all(.85*end <= l <= end+1.5 for l in apex_positions)
                and cej_across[0] < -2*endpoint_tolerance
                and cej_across[1] > 2*endpoint_tolerance):
            for fraction in np.arange(.92, 1.0, .01):
                cut = min(apex_positions)*float(fraction)
                region = np.zeros_like(mask)
                keep = longitudinal >= cut
                region[ys[keep], xs[keep]] = True
                labels, count = label(region)
                sizes = np.bincount(labels.ravel())
                substantial = [i for i in range(1, count+1)
                               if sizes[i] >= max(40, region.sum()*.02)]
                if len(substantial) != 2:
                    continue
                matches = [[p for p in apices if near_mask(p, labels == i, 1.5)]
                           for i in substantial]
                if (any(len(group) != 1 for group in matches)
                        or matches[0][0]['id'] == matches[1][0]['id']):
                    continue
                sections = [transverse[(labels[ys, xs] == i) & (longitudinal < cut+2)]
                            for i in substantial]
                if any(len(section) < 3 for section in sections):
                    continue
                order = sorted(range(2), key=lambda i: float(sections[i].mean()))
                if float(sections[order[1]].min()-sections[order[0]].max()) <= 3.0:
                    continue
                pairing = tuple(matches[i][0]['id'] for i in order)
                terminal_proposals.append((cut, pairing))
        terminal_pairs = {pair for _, pair in terminal_proposals}
        if (len(terminal_pairs) > 1 or (terminal_pairs and inclined_proposals
                and any(pair not in terminal_pairs for pair in inclined_proposals))):
            return {}
        if (len(terminal_proposals) >= 3
                and terminal_proposals[-1][0]-terminal_proposals[0][0]
                    >= max(6.0, float(np.ptp(longitudinal))*.01)):
            return dict(zip(SIDES, terminal_proposals[0][1]))
        if end < 4*tolerance or any(l < .85*end or l > end+tolerance for l in apex_positions):
            return {}
        # This fallback is only for one connected distal silhouette; it must
        # not bypass conflicting evidence from separated mask branches.
        region = np.zeros_like(mask)
        keep = longitudinal >= .65*end
        region[ys[keep], xs[keep]] = True
        labels, count = label(region)
        sizes = np.bincount(labels.ravel())
        if sum(sizes[i] >= max(20, region.sum()*.01) for i in range(1, count+1)) != 1:
            return {}
        paired = {}
        for kind, candidates in (('cej', cejs), ('apex', apices)):
            by_side = {}
            for point in candidates:
                if not near_mask(point, mask, tolerance):
                    return {}
                offset = np.array([point['x'], point['y']])-crown
                along, cross = float(offset @ axis), float(offset @ across)
                section = transverse[np.abs(longitudinal-along) <= tolerance]
                if len(section) < 3:
                    return {}
                center = float((section.min()+section.max())/2)
                if abs(cross-center) <= 2*tolerance:
                    return {}
                side = 'image_left' if cross < center else 'image_right'
                if side in by_side:
                    return {}
                by_side[side] = point['id']
            if set(by_side) != set(SIDES):
                return {}
            paired[kind] = by_side
        # The existing CEJ side convention must agree with the inclined mask.
        ordered_cejs = sorted(cejs, key=lambda p: p['x'])
        if [paired['cej'][side] for side in SIDES] != [p['id'] for p in ordered_cejs]:
            return {}
        return paired['apex']

    for tooth in predictions['teeth']:
        tid = tooth['toothId']
        owned = [p for p in points.values() if p['toothId'] == tid]
        apices = [p for p in owned if p['kind'] == 'apex']
        mask = masks.get(tid)
        mask_rows = mask.nonzero()[0] if mask is not None else []
        tolerance = min(12.0, max(2.0, (float(max(mask_rows)-min(mask_rows))+1)*.02)) if len(mask_rows) else 2.0
        source_tooth = next(t for t in review['teeth'] if str(t['tooth_id']) == tid)
        root_for_apex = {p['id']: 'ai_apex:' + p['id'] for p in apices}
        explicit_roots = source_tooth.get('roots', [])
        for root in explicit_roots:
            matches = [p for p in apices if root.get('apex_landmark_id') == p['id'] or
                       root.get('approved_apex_xy') == [p['x'], p['y']] or
                       (p['id'] in originals and root.get('approved_apex_xy') ==
                        [originals[p['id']]['x'], originals[p['id']]['y']])]
            if len(matches) == 1:
                root_for_apex[matches[0]['id']] = root['root_id']
        for point in apices:
            if point['id'] in manual:
                root_for_apex[point['id']] = manual[point['id']].get('rootId')
        # Exactly one detected valid apex may be shared, unless supplied anatomy
        # contradicts that configuration. Multiple apices never use proximity.
        shared = (root_for_apex[apices[0]['id']] if len(apices) == 1
                  and (near_mask(apices[0], mask, tolerance) or apices[0]['id'] in editor['corrections'] or apices[0]['id'] in added
                       or axis_supported_endpoint(apices[0], [p for p in owned if p['kind'] == 'cej'], mask, tolerance))
                  and inside(apices[0]) and len(explicit_roots) <= 1 else None)
        branches = branch_apices(apices, [p for p in owned if p['kind'] == 'cej'], mask, tolerance)
        for point in owned:
            key, kind = point['id'], point['kind']
            side = point.get('imageSide') if point.get('imageSide') in SIDES else None
            if kind in ('cej', 'crest') and side is None and near_mask(point, mask, tolerance):
                # A local mask cross-section follows inclination; it does not
                # turn a single CEJ into two measurements or use nearest crest.
                y, x = int(point['y']), point['x']
                xs = mask[y].nonzero()[0]
                if len(xs):
                    center = (float(xs[0]) + float(xs[-1])) / 2
                    margin = max(1.0, (float(xs[-1]) - float(xs[0])) * .02)
                    if x < center - margin:
                        side = 'image_left'
                    elif x > center + margin:
                        side = 'image_right'
            root_id = root_for_apex[key] if kind == 'apex' else shared
            if kind != 'apex' and side in SIDES and root_id is None:
                selected = source_tooth.get('sides', {}).get(side, {}).get('selected_root_id')
                if selected is not None and selected in root_for_apex.values():
                    root_id = selected
                elif selected is None and not explicit_roots and side in branches:
                    root_id = root_for_apex[branches[side]]
            baseline = {'landmarkId': key, 'toothId': tid, 'rootId': root_id,
                        'imageSide': side, 'origin': 'dentist_added' if key in added else 'ai_prediction',
                        'confirmationStatus': 'unreviewed'}
            # Explicit nulls and corrections override AI, including old drafts.
            associations[key] = deepcopy(manual.get(key, baseline))
            details[key] = {'associationSource': 'manual_correction' if key in manual else 'ai_proposed',
                            'resolution': 'unresolved', 'reason': None}

    groups = {}
    for key, assoc in associations.items():
        point = points[key]
        root = (assoc['toothId'], assoc.get('rootId'))
        side = None if point['kind'] == 'apex' else assoc.get('imageSide')
        groups.setdefault((root, point['kind'], side), []).append(key)
    for key, assoc in associations.items():
        point = points[key]
        root = (assoc['toothId'], assoc.get('rootId'))
        side = None if point['kind'] == 'apex' else assoc.get('imageSide')
        if not inside(point):
            reason = 'LANDMARK_OUTSIDE_IMAGE'
        elif point['kind'] != 'apex' and side not in SIDES:
            reason = 'IMAGE_SIDE_UNRESOLVED'
        elif root[1] is None or root not in roots:
            reason = 'ROOT_ASSOCIATION_UNRESOLVED'
        elif len(groups.get((root, 'apex', None), [])) != 1:
            reason = 'APEX_ASSOCIATION_AMBIGUOUS_OR_MISSING'
        elif len(groups[(root, point['kind'], side)]) != 1:
            reason = 'DUPLICATE_SIDE_LANDMARKS'
        else:
            reason = None
        details[key].update(resolution='resolved' if reason is None else 'unresolved', reason=reason)
    sides = []
    for tid in ids:
        for side in SIDES:
            cej = [k for k, a in associations.items() if a['toothId'] == tid
                   and a.get('imageSide') == side and points[k]['kind'] == 'cej']
            crest = [k for k, a in associations.items() if a['toothId'] == tid
                     and a.get('imageSide') == side and points[k]['kind'] == 'crest']
            reason = None
            if len(cej) != 1:
                reason = 'CEJ_MISSING_OR_AMBIGUOUS'
            elif len(crest) != 1:
                reason = 'BONE_CREST_MISSING_OR_AMBIGUOUS'
            elif any(details[k]['resolution'] != 'resolved' for k in cej + crest):
                reason = next(details[k]['reason'] for k in cej + crest if details[k]['reason'])
            elif associations[cej[0]]['rootId'] != associations[crest[0]]['rootId']:
                reason = 'SIDE_ROOT_ASSOCIATIONS_DISAGREE'
            sides.append({'toothId': tid, 'side': side, 'eligible': reason is None, 'reason': reason})
    result = {'caseId': case_id, 'version': 1, 'associations': associations,
              'roots': list(roots.values()), 'details': details, 'sides': sides}
    # Include all edited coordinates: approval must match what was displayed.
    signature = {'proposals': result, 'points': points}
    result['proposal_sha256'] = hashlib.sha256(json.dumps(
        signature, sort_keys=True, allow_nan=False, separators=(',', ':')).encode()).hexdigest()
    return result
