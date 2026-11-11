"""PeriodontalIQ research-only, three-point vertical-error minimax measurement.

Paper equations transcribed from user-provided description (not independently verified).
Image coordinates (x right, y down). No clinical interpretation or staging.
"""
from __future__ import annotations
import argparse
import csv
import json
import math
from pathlib import Path


def measure_side(cej, crest, apex, min_x_span=1.0):
    """Signed orthogonal CEJ->apex projection; no x-span guard or clipping."""
    try:
        c, b, a = [tuple(map(float, p)) for p in (cej, crest, apex)]
    except (ValueError, TypeError):
        return {"status":"review","reason":"invalid_landmark","percentage":None}
    if any(not math.isfinite(v) for pt in (c,b,a) for v in pt):
        return {"status":"review","reason":"nonfinite_landmark","percentage":None}
    dx, dy = a[0]-c[0], a[1]-c[1]
    denominator = dx*dx + dy*dy
    if denominator <= 1e-12:
        return {"status":"review","reason":"coincident_cej_apex","percentage":None}
    t = ((b[0]-c[0])*dx + (b[1]-c[1])*dy)/denominator
    projected = [c[0]+t*dx, c[1]+t*dy]
    return {"status":"ok","reason":None,"percentage":100*t,
            "cej_to_apex_px":math.sqrt(denominator),
            "cej_to_crest_px":t*math.sqrt(denominator),
            "projection_parameter":t,
            "projected_points":{"cej":list(c),"crest":projected,"apex":list(a)},
            "measurement_lines":[
                {"kind":"root","x1":c[0],"y1":c[1],"x2":a[0],"y2":a[1]},
                {"kind":"bone","x1":c[0],"y1":c[1],"x2":projected[0],"y2":projected[1]},
                {"kind":"projection","x1":b[0],"y1":b[1],"x2":projected[0],"y2":projected[1]}]}


def parse_point(row, prefix):
    x, y = row.get(prefix+'_x','').strip(), row.get(prefix+'_y','').strip()
    if not x or not y:
        return None
    return [float(x), float(y)]


def process_csv(source, destination, min_x_span=1.0):
    """Explicit per-side apex columns avoid unsafe automatic root assignment."""
    output = []
    with open(source, newline='', encoding='utf-8-sig') as fh:
        for row in csv.DictReader(fh):
            tooth = row.get('tooth_id', '')
            for side in ('left', 'right'):
                cej = parse_point(row, 'cej_'+side)
                crest = parse_point(row, 'bone_'+side)
                apex = parse_point(row, 'apex_'+side)
                if any(p is None for p in (cej, crest, apex)):
                    result = {"status":"review", "reason":"missing_or_unassigned_landmark", "percentage":None}
                else:
                    result = measure_side(cej, crest, apex, min_x_span)
                output.append({"tooth_id":tooth, "side":side, "landmarks":{"cej":cej,"crest":crest,"apex":apex}, **result})
    destination = Path(destination)
    destination.write_text(json.dumps({"method":"three_point_vertical_error_minimax_user_supplied_equations", "research_only":True,"min_x_span_px":min_x_span,"measurements":output},indent=2),encoding='utf-8')
    print(f"Wrote {destination} ({len(output)} side measurements; {sum(r['status']=='review' for r in output)} flagged)")


if __name__ == '__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('input_csv')
    parser.add_argument('output_json')
    parser.add_argument('--min-x-span',type=float,default=1.0)
    args=parser.parse_args()
    if args.min_x_span <= 0:
        parser.error('--min-x-span must be positive')
    process_csv(args.input_csv,args.output_json,args.min_x_span)
