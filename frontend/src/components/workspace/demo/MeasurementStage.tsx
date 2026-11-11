import { AlertTriangle, FlipVertical2, Lock, RotateCcw, RotateCw, Undo2, Crosshair } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  axisUnit, isMeasurementApproved, measureTooth, projectFrom,
  type SideResult, type ToothAxis, type ToothMeasurement,
} from "@/data/boneLoss";
import { normAngle } from "@/data/axisEstimate";
import type { DemoResults } from "@/data/demoResults";
import { cn } from "@/lib/utils";
import { previewForMeasure } from "@/data/stepApproval";

export const MEASURE_DISCLAIMER =
  "Experimental research measurement. Not clinically validated. Requires qualified dental professional review. Not intended for independent diagnosis or treatment decisions.";

const SIDE_COLOR = { mesial: "hsl(200 95% 60%)", distal: "hsl(25 95% 58%)" } as const;
const AXIS_COLOR = "hsl(0 0% 100%)";
const fmt = (n: number | null | undefined) => (n === null || n === undefined || !Number.isFinite(n) ? "—" : n.toFixed(2));

/* ------------------------------ SVG overlay ------------------------------ */

export function AxisAndGeometry({
  r, selectedTooth, showGeometry, onAxisHandleDown,
}: {
  r: DemoResults; selectedTooth: string; showGeometry: boolean;
  onAxisHandleDown: (e: React.PointerEvent, toothId: string) => void;
}) {
  return (
    <>
      {r.teeth.map((t) => {
        const a = r.axes?.[t.toothId];
        if (!a || a.source === "none") return null;
        const u = axisUnit(a);
        const half = Math.hypot(t.bbox[2] - t.bbox[0], t.bbox[3] - t.bbox[1]) * 0.55;
        const m = measureTooth(previewForMeasure(r), t.toothId);
        const sel = t.toothId === selectedTooth;
        return (
          <g key={`axis-${t.toothId}`} data-testid={`axis-${t.toothId}`}>
            <line x1={a.cx - u.x * half} y1={a.cy - u.y * half} x2={a.cx + u.x * half} y2={a.cy + u.y * half}
              stroke={AXIS_COLOR} strokeOpacity={sel ? 0.95 : 0.5} strokeWidth={a.confirmed ? 4 : 3} strokeDasharray="18 10" />
            {/* rootward arrow head */}
            <circle cx={a.cx + u.x * half} cy={a.cy + u.y * half} r={7} fill={AXIS_COLOR} fillOpacity={0.8} />
            <circle cx={a.cx} cy={a.cy} r={sel && !a.confirmed ? 14 : 9} fill={a.confirmed ? AXIS_COLOR : "transparent"}
              stroke={AXIS_COLOR} strokeWidth={3} style={{ cursor: a.confirmed ? "default" : "move" }}
              onPointerDown={(e) => onAxisHandleDown(e, t.toothId)} />
            {showGeometry && m.ready && (["mesial", "distal"] as const).map((s) => {
              const side = m[s];
              return side ? <SideGeometry key={s} side={side} u={u} /> : null;
            })}
          </g>
        );
      })}
    </>
  );
}

function SideGeometry({ side, u }: { side: SideResult; u: { x: number; y: number } }) {
  if (side.status !== "ok" || !side.cej || !side.bone || !side.selected) return null;
  const c = side.cej;
  const pb = projectFrom(c, side.bone, u);
  const pr = projectFrom(c, side.selected.root, u);
  const col = SIDE_COLOR[side.side];
  return (
    <g pointerEvents="none">
      {/* projection of root level (dotted) and bone level (solid) along the axis from the CEJ */}
      <line x1={c.x} y1={c.y} x2={pr.x} y2={pr.y} stroke={col} strokeWidth={3} strokeDasharray="3 6" />
      <line x1={c.x} y1={c.y} x2={pb.x} y2={pb.y} stroke={col} strokeWidth={5} />
      {/* perpendicular drop from original points to projected points */}
      <line x1={side.bone.x} y1={side.bone.y} x2={pb.x} y2={pb.y} stroke={col} strokeWidth={1.5} strokeOpacity={0.7} />
      <line x1={side.selected.root.x} y1={side.selected.root.y} x2={pr.x} y2={pr.y} stroke={col} strokeWidth={1.5} strokeOpacity={0.7} />
      <rect x={pb.x - 7} y={pb.y - 7} width={14} height={14} fill={col} />
      <rect x={pr.x - 7} y={pr.y - 7} width={14} height={14} fill="none" stroke={col} strokeWidth={3} />
    </g>
  );
}

export function MeasureLegend() {
  const Line = ({ color, dash, w = 3 }: { color: string; dash?: string; w?: number }) => (
    <svg width="28" height="8"><line x1="0" y1="4" x2="28" y2="4" stroke={color} strokeWidth={w} strokeDasharray={dash} /></svg>
  );
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      <span className="flex items-center gap-1.5"><span className="rounded bg-foreground/80 p-0.5"><Line color="white" dash="6 3" /></span>Tooth axis (dot = rootward end)</span>
      <span className="flex items-center gap-1.5"><Line color={SIDE_COLOR.mesial} w={4} />Mesial CEJ→bone (projected)</span>
      <span className="flex items-center gap-1.5"><Line color={SIDE_COLOR.distal} w={4} />Distal CEJ→bone (projected)</span>
      <span className="flex items-center gap-1.5"><Line color="hsl(215 15% 50%)" dash="2 3" />CEJ→root level (projected)</span>
      <span>■ projected bone level · □ projected root level · circles = landmarks</span>
    </div>
  );
}

/* ------------------------------ Side panel ------------------------------ */

interface PanelProps {
  r: DemoResults;
  selectedTooth: string;
  setSelectedTooth: (t: string) => void;
  update: (fn: (r: DemoResults) => DemoResults) => void;
  axisPlacing: boolean;
  setAxisPlacing: (v: boolean) => void;
  showGeometry: boolean;
  setShowGeometry: (v: boolean) => void;
}

export function MeasurementPanel(p: PanelProps) {
  const { r, selectedTooth, update } = p;
  const axis = r.axes?.[selectedTooth];
  const setAxis = (fn: (a: ToothAxis) => ToothAxis) =>
    update((d) => {
      const cur = d.axes?.[selectedTooth];
      if (!cur) return d;
      return { ...d, axes: { ...(d.axes ?? {}), [selectedTooth]: fn(cur) } };
    });
  const edited = (a: ToothAxis): ToothAxis["source"] => (a.source === "pca" ? "pca_edited" : a.source);
  const rotate = (deg: number) => setAxis((a) => ({ ...a, angleDeg: normAngle(a.angleDeg + deg), source: edited(a), confirmed: false }));
  const locked = !axis;

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        {r.teeth.map((t) => (
          <Button key={t.toothId} size="sm" variant={selectedTooth === t.toothId ? "default" : "outline"} onClick={() => p.setSelectedTooth(t.toothId)}>{t.toothId}</Button>
        ))}
      </div>

      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={p.showGeometry} onChange={(e) => p.setShowGeometry(e.target.checked)} data-testid="toggle-geometry" />
        Show measurement geometry
      </label>

      {/* Axis controls */}
      <div className="rounded-lg border border-border p-3">
        <p className="font-medium text-card-foreground">Tooth axis · {selectedTooth}</p>
        {!axis ? (
          <p className="text-xs text-muted-foreground">Estimating axis from the Model 1 mask…</p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground" data-testid="axis-status">
              {axis.source === "none" ? "No axis — manual placement required" :
                axis.source === "pca" ? "PCA estimate (orientation only, not a verified anatomical axis)" :
                axis.source === "pca_edited" ? "PCA estimate, adjusted by dentist" : "Placed manually by dentist"}
              {" · "}{axis.confirmed ? "Confirmed by dentist" : "Not confirmed"}
            </p>
            {axis.unsuitableReason && (
              <p className="mt-1 flex items-start gap-1 text-xs text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{axis.unsuitableReason} Place the axis manually.</p>
            )}
            {axis.source !== "none" && (
              <p className="text-xs text-muted-foreground">Centre ({fmt(axis.cx)}, {fmt(axis.cy)}) · direction {fmt(axis.angleDeg)}° (rootward)</p>
            )}
            <div className="mt-2 flex flex-wrap gap-1">
              <Button size="sm" variant="outline" disabled={locked || axis.source === "none"} onClick={() => rotate(-5)} aria-label="Rotate axis -5°"><RotateCcw className="h-3.5 w-3.5" />5°</Button>
              <Button size="sm" variant="outline" disabled={locked || axis.source === "none"} onClick={() => rotate(-1)}>−1°</Button>
              <Button size="sm" variant="outline" disabled={locked || axis.source === "none"} onClick={() => rotate(1)}>+1°</Button>
              <Button size="sm" variant="outline" disabled={locked || axis.source === "none"} onClick={() => rotate(5)} aria-label="Rotate axis +5°"><RotateCw className="h-3.5 w-3.5" />5°</Button>
              <Button size="sm" variant="outline" disabled={locked || axis.source === "none"} onClick={() => rotate(180)} title="Flip crown/root direction (inverted tooth)"><FlipVertical2 className="h-3.5 w-3.5" />Flip</Button>
            </div>
            <div className="mt-1 flex flex-wrap gap-1">
              <Button size="sm" variant={p.axisPlacing ? "default" : "outline"} disabled={locked} className="gap-1" onClick={() => p.setAxisPlacing(!p.axisPlacing)}>
                <Crosshair className="h-3.5 w-3.5" />Place manually
              </Button>
              <Button size="sm" variant="outline" disabled={locked || !axis.pca || !!axis.unsuitableReason} className="gap-1"
                onClick={() => setAxis((a) => (a.pca ? { ...a, cx: a.pca.cx, cy: a.pca.cy, angleDeg: a.pca.angleDeg, source: "pca", confirmed: false } : a))}>
                <Undo2 className="h-3.5 w-3.5" />Reset to PCA
              </Button>
            </div>
            {p.axisPlacing && <p className="mt-1 text-xs font-medium text-primary">Click the crown end, then the root end of {selectedTooth}.</p>}
            {!locked && axis.source !== "none" && <p className="mt-1 text-xs text-muted-foreground">Drag the axis centre circle on the image to reposition.</p>}
            <p className="mt-1 text-xs text-muted-foreground">The axis is confirmed together with the measurements using "Approve All Measurements". Moving it cancels that tooth's approval.</p>
          </>
        )}
      </div>

      {r.teeth.map((t) => (
        <ToothResult key={t.toothId} r={r} m={measureTooth(previewForMeasure(r), t.toothId)} selected={t.toothId === selectedTooth}
          onSelect={() => p.setSelectedTooth(t.toothId)} update={update} />
      ))}

      <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs text-foreground" data-testid="measure-disclaimer">{MEASURE_DISCLAIMER}</p>
    </div>
  );
}

function ToothResult({ r, m, selected, onSelect, update }: {
  r: DemoResults; m: ToothMeasurement; selected: boolean; onSelect: () => void;
  update: (fn: (r: DemoResults) => DemoResults) => void;
}) {
  const tooth = r.teeth.find((t) => t.toothId === m.toothId);
  const axis = r.axes?.[m.toothId];
  const approved = !!axis?.confirmed && isMeasurementApproved(r, measureTooth(r, m.toothId));
  const stale = !!r.measurementApproved?.[m.toothId] && !approved;
  void update;

  return (
    <div className={cn("rounded-lg border p-3", selected ? "border-primary" : "border-border")} onClick={onSelect} data-testid={`result-${m.toothId}`}>
      <div className="flex items-center justify-between">
        <span className="font-semibold text-card-foreground">{m.toothId}</span>
        <span className={cn("text-xs font-medium", approved ? "text-success" : "text-warning")}>
          {!m.ready ? "Measurement unavailable" : approved ? "Approved by dentist" : "Pending Dentist Review"}
        </span>
      </div>
      <ul className="mt-1 space-y-0.5 text-xs text-muted-foreground">
        <li>Segmentation: {tooth?.approved ? "approved" : "not approved"}</li>
        <li>Landmarks + bone level: {r.landmarksApproved[m.toothId] && r.crestApproved[m.toothId] ? "approved" : "not approved"}</li>
        <li>Axis: {axis?.confirmed ? "confirmed" : "not confirmed"}</li>
      </ul>
      {!m.ready ? (
        <p className="mt-2 flex items-start gap-1 text-xs text-muted-foreground"><Lock className="mt-0.5 h-3 w-3 shrink-0" />Needs: {m.blockers.join("; ")}.</p>
      ) : (
        <div className="mt-2 space-y-2">
          {(["mesial", "distal"] as const).map((s) => <SideRow key={s} side={m[s]!} />)}
        </div>
      )}
      {m.warnings.map((w) => <p key={w} className="mt-1 flex items-start gap-1 text-xs text-destructive"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />{w}</p>)}
      {stale && <p className="mt-1 text-xs text-destructive">Earlier approval invalidated — landmarks or axis changed. Values recalculated.</p>}
    </div>
  );
}

function SideRow({ side }: { side: SideResult }) {
  const name = side.side === "mesial" ? "Mesial" : "Distal";
  if (side.status !== "ok" || !side.selected) {
    return (
      <div className="text-xs" data-testid={`side-${side.side}`}>
        <p className="font-medium text-card-foreground">{name}: Measurement unavailable</p>
        {side.missing.length > 0 && <p className="text-muted-foreground">Missing: {side.missing.join(", ")}</p>}
        {[...side.warnings, ...side.candidates.flatMap((c) => c.issues.map((i) => `${c.label}: ${i}`))].map((w) => <p key={w} className="text-destructive">{w}</p>)}
      </div>
    );
  }
  const c = side.selected;
  return (
    <div className="text-xs" data-testid={`side-${side.side}`}>
      <p className="font-medium text-card-foreground">{name} bone loss: <span data-testid={`pct-${side.side}`}>{fmt(side.percent)}%</span></p>
      <p className="text-muted-foreground">Root level used: {c.label}</p>
      <p className="text-muted-foreground">Projected CEJ→bone {fmt(c.numerator)} px / CEJ→root {fmt(c.denominator)} px (image pixels, not mm)</p>
      {side.candidates.length > 1 && (
        <p className="text-muted-foreground">Other candidates: {side.candidates.filter((x) => x !== c).map((x) => `${x.label} ${x.valid ? fmt(x.percent) + "%" : "invalid"}`).join("; ")}</p>
      )}
      {side.warnings.map((w) => <p key={w} className="text-destructive">{w}</p>)}
    </div>
  );
}
