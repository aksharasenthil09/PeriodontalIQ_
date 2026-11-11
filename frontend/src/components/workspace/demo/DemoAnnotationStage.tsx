import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { AlertTriangle, Eye, EyeOff, Minus, Plus, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { updateDemoResults, type CaseRecord } from "@/data/caseStore";
import {
  getDemoCase,
  newLandmarkId,
  type DemoResults,
  type Landmark,
  type LandmarkKind,
  type LandmarkSite,
} from "@/data/demoResults";
import { cn } from "@/lib/utils";
import { axisFromPca, normAngle, pcaFromMask } from "@/data/axisEstimate";
import { ReportStage } from "./ReportStage";
import { StepApprovalBar } from "./StepApprovalBar";
import type { ApprovalStep } from "@/data/stepApproval";
import { AxisAndGeometry, MeasureLegend, MeasurementPanel } from "./MeasurementStage";

type Stage = "detection" | "review" | "landmarks" | "bone" | "measure" | "report";

const KIND_COLOR: Record<LandmarkKind, string> = {
  cej: "hsl(330 85% 60%)",
  apex: "hsl(45 95% 55%)",
  crest: "hsl(160 75% 50%)",
};
const KIND_LABEL: Record<LandmarkKind, string> = { cej: "CEJ", apex: "Root apex / level", crest: "Bone level" };
const SITE_SHORT = { mesial: "M", distal: "D", central: "C" } as const;
const pointName = (l: Landmark) => `${KIND_LABEL[l.kind]}${l.site ? ` (${l.site})` : ""}`;
const ORIGIN_LABEL = { ai: "AI suggestion", ai_edited: "AI, moved by dentist", manual: "Manually annotated" };

interface Props { caseData: CaseRecord }

export function DemoAnnotationStage({ caseData }: Props) {
  const r = caseData.demoResults as DemoResults;
  const caseId = caseData.caseId;
  const W = r.imageWidth;
  const H = r.imageHeight;
  const [stage, setStage] = useState<Stage>("detection");
  const [zoom, setZoom] = useState(1);
  const [selectedTooth, setSelectedTooth] = useState(r.teeth[0]?.toothId ?? "T1");
  const [selectedPoint, setSelectedPoint] = useState<string | null>(null);
  const [addKind, setAddKind] = useState<LandmarkKind | null>(null);
  const [addSite, setAddSite] = useState<LandmarkSite>("mesial");
  const [showGeometry, setShowGeometry] = useState(true);
  const [axisPlacing, setAxisPlacing] = useState(false);
  const axisFirst = useRef<{ x: number; y: number } | null>(null);
  const dragAxis = useRef<string | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const dragId = useRef<string | null>(null);

  // Estimate an initial (unconfirmed) PCA axis from each tooth's Model 1 mask when first needed.
  useEffect(() => {
    if (stage !== "measure") return;
    let cancelled = false;
    for (const t of r.teeth) {
      if (r.axes?.[t.toothId]) continue;
      pcaFromMask(t.overlayUrl, W, H).catch(() => null).then((p) => {
        if (cancelled) return;
        const lm = r.landmarks.filter((l) => l.toothId === t.toothId);
        const mean = (k: LandmarkKind) => { const a = lm.filter((l) => l.kind === k); return a.length ? { x: a.reduce((s, l) => s + l.x, 0) / a.length, y: a.reduce((s, l) => s + l.y, 0) / a.length } : null; };
        const c = mean("cej"), ap = mean("apex");
        const hint = c && ap ? { x: ap.x - c.x, y: ap.y - c.y } : null;
        const axis = axisFromPca(p, hint);
        update((d) => (d.axes?.[t.toothId] ? d : { ...d, axes: { ...(d.axes ?? {}), [t.toothId]: axis } }));
      });
    }
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage, r.caseKey]);

  const update = (fn: (r: DemoResults) => DemoResults) => updateDemoResults(caseId, fn);
  const allTeethApproved = r.teeth.every((t) => t.approved);

  /** Screen → original image pixel coordinates (independent of zoom/resize). */
  const toImage = (e: { clientX: number; clientY: number }) => {
    const svg = svgRef.current!;
    const pt = svg.createSVGPoint();
    pt.x = e.clientX; pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: Math.round(Math.min(W, Math.max(0, p.x))), y: Math.round(Math.min(H, Math.max(0, p.y))) };
  };

  const editableKinds: LandmarkKind[] =
    stage === "landmarks" ? ["cej", "apex"] : stage === "bone" ? ["crest"] : [];
  const lockedForTooth = (_kind: LandmarkKind, _toothId: string) => false;
  /** Any landmark edit cancels that tooth's approval for the landmark group (downstream measurement/report approvals lapse via their signatures). */
  const invalidate = (d: DemoResults, kind: LandmarkKind, toothId: string): DemoResults =>
    kind === "crest" ? { ...d, crestApproved: { ...d.crestApproved, [toothId]: false } } : { ...d, landmarksApproved: { ...d.landmarksApproved, [toothId]: false } };
  const STEP_FOR: Partial<Record<Stage, ApprovalStep>> = { review: "masks", landmarks: "landmarks", bone: "bone", measure: "measure" };

  const visibleKinds: LandmarkKind[] =
    stage === "landmarks" ? ["cej", "apex"] : stage === "bone" || stage === "measure" ? ["cej", "apex", "crest"] : [];

  const onSvgClick = (e: RPointerEvent<SVGSVGElement>) => {
    if (stage === "measure" && axisPlacing) {
      const p = toImage(e);
      if (!axisFirst.current) { axisFirst.current = p; return; }
      const a = axisFirst.current;
      axisFirst.current = null;
      setAxisPlacing(false);
      if (Math.hypot(p.x - a.x, p.y - a.y) < 5) return;
      const angleDeg = normAngle((Math.atan2(p.y - a.y, p.x - a.x) * 180) / Math.PI);
      update((d) => ({ ...d, axes: { ...(d.axes ?? {}), [selectedTooth]: { ...(d.axes?.[selectedTooth] ?? {}), cx: (a.x + p.x) / 2, cy: (a.y + p.y) / 2, angleDeg, source: "manual", confirmed: false, unsuitableReason: d.axes?.[selectedTooth]?.unsuitableReason } } }));
      return;
    }
    if (!addKind || lockedForTooth(addKind, selectedTooth)) return;
    const { x, y } = toImage(e);
    const lm: Landmark = { id: newLandmarkId(), toothId: selectedTooth, kind: addKind, x, y, origin: "manual", ...(addKind !== "apex" ? { site: addSite } : {}) };
    update((d) => invalidate({ ...d, landmarks: [...d.landmarks, lm] }, lm.kind, lm.toothId));
    setSelectedPoint(lm.id);
    setAddKind(null);
  };

  const onPointDown = (e: RPointerEvent, l: Landmark) => {
    e.stopPropagation();
    setSelectedPoint(l.id);
    setSelectedTooth(l.toothId);
    if (!editableKinds.includes(l.kind) || lockedForTooth(l.kind, l.toothId)) return;
    dragId.current = l.id;
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onAxisHandleDown = (e: RPointerEvent, toothId: string) => {
    e.stopPropagation();
    setSelectedTooth(toothId);
    dragAxis.current = toothId;
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPointMove = (e: RPointerEvent) => {
    if (dragAxis.current) {
      const tid = dragAxis.current;
      const { x, y } = toImage(e);
      update((d) => {
        const a = d.axes?.[tid];
        if (!a) return d;
        return { ...d, axes: { ...d.axes, [tid]: { ...a, cx: x, cy: y, confirmed: false, source: a.source === "pca" ? "pca_edited" : a.source } } };
      });
      return;
    }
    const id = dragId.current;
    if (!id) return;
    const { x, y } = toImage(e);
    update((d) => {
      const l0 = d.landmarks.find((l) => l.id === id);
      const next = { ...d, landmarks: d.landmarks.map((l) => l.id === id ? { ...l, x, y, origin: l.origin === "ai" ? "ai_edited" as const : l.origin } : l) };
      return l0 ? invalidate(next, l0.kind, l0.toothId) : next;
    });
  };
  const onPointUp = () => { dragId.current = null; dragAxis.current = null; };

  const deleteSelected = () => {
    if (!selectedPoint) return;
    const l0 = r.landmarks.find((l) => l.id === selectedPoint);
    update((d) => { const next = { ...d, landmarks: d.landmarks.filter((l) => l.id !== selectedPoint) }; return l0 ? invalidate(next, l0.kind, l0.toothId) : next; });
    setSelectedPoint(null);
  };

  const sel = r.landmarks.find((l) => l.id === selectedPoint);
  const selEditable = !!sel && editableKinds.includes(sel.kind) && !lockedForTooth(sel.kind, sel.toothId);
  const showMasks = stage === "detection" || stage === "review" || stage === "measure";

  const m3 = r.landmarkModel === "model3";
  const noAssoc = (stage === "landmarks" || stage === "bone") && (r.associationUnavailable ?? []).includes(selectedTooth);
  const banner =
    stage === "landmarks"
      ? { text: m3 ? "Pretrained AI Suggestions — Dentist Review Required" : "Experimental AI Suggestions — Not Yet Approved", tone: "warn" }
      : stage === "bone"
      ? m3
        ? { text: "Pretrained AI Suggestions — Dentist Review Required (bone level)", tone: "warn" }
        : { text: "Bone crest points are Manually Annotated. Model 3 has not run.", tone: "info" }
      : stage === "measure"
      ? { text: "Experimental bone-loss measurement — Pending Dentist Review. Pixel distances are not millimetres.", tone: "warn" }
      : stage === "report"
      ? { text: "Final review: the PDF is generated in your browser from this X-ray's saved data only.", tone: "info" }
      : { text: "Demo results: precomputed Model 1 masks from a static research file. Not yet approved.", tone: "info" };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
          Precomputed AI predictions — Demo Case · {getDemoCase(r.caseKey).label} · {caseId}
        </h2>
        <span className="text-xs text-muted-foreground">Image coordinates: {W} × {H} px</span>
      </div>

      <Tabs value={stage} onValueChange={(v) => { setStage(v as Stage); setAddKind(null); setSelectedPoint(null); setAxisPlacing(false); axisFirst.current = null; }} className="mt-4">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="detection">3. Tooth Detection</TabsTrigger>
          <TabsTrigger value="review">4. Tooth Review</TabsTrigger>
          <TabsTrigger value="landmarks" disabled={!allTeethApproved}>5. CEJ + Root</TabsTrigger>
          <TabsTrigger value="bone" disabled={!allTeethApproved}>6. Bone Level</TabsTrigger>
          <TabsTrigger value="measure" disabled={!allTeethApproved}>7. Measurement</TabsTrigger>
          <TabsTrigger value="report">8. Final Review &amp; Report</TabsTrigger>
        </TabsList>
        {!allTeethApproved && (
          <p className="mt-2 text-xs text-muted-foreground">Use "Approve All Tooth Masks" in Tooth Review to unlock the landmark stages.</p>
        )}

        <div
          className={cn(
            "mt-4 flex items-center gap-2 rounded-lg border px-4 py-2.5 text-sm font-medium",
            banner.tone === "warn"
              ? "border-warning/40 bg-warning/10 text-foreground"
              : "border-border bg-stat-blue text-stat-blue-strong",
          )}
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          {banner.text}
        </div>
        {noAssoc && (
          <div data-testid="no-association" className="mt-2 flex items-center gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm font-medium text-foreground">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {selectedTooth}: AI Landmark Association Unavailable — Manual Review Required
          </div>
        )}

        {STEP_FOR[stage] && (
          <StepApprovalBar r={r} step={STEP_FOR[stage]!} update={update} />
        )}

        {stage === "report" ? (
          <div className="mt-4">
            <ReportStage r={r} caseId={caseId} imageReviewedAt={caseData.imageReview.reviewedAt} update={update} />
          </div>
        ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
          {/* Viewer */}
          <div>
            <div className="mb-2 flex items-center gap-2">
              <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))} aria-label="Zoom out"><Minus className="h-4 w-4" /></Button>
              <Button size="sm" variant="outline" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))} aria-label="Zoom in"><Plus className="h-4 w-4" /></Button>
              <Button size="sm" variant="outline" onClick={() => setZoom(1)}>Fit</Button>
              <span className="text-xs text-muted-foreground">{Math.round(zoom * 100)}%</span>
              {addKind && <span className="ml-auto text-xs font-medium text-primary">Click on the image to place {KIND_LABEL[addKind]} for {selectedTooth}</span>}
            </div>
            <div className="max-h-[620px] overflow-auto rounded-lg border border-border bg-[hsl(215_35%_10%)]">
              <svg
                ref={svgRef}
                data-testid="demo-canvas"
                viewBox={`0 0 ${W} ${H}`}
                style={{ width: `calc(min(100%, ${Math.round((600 * W) / H)}px) * ${zoom})`, margin: "0 auto", display: "block", cursor: addKind || axisPlacing ? "crosshair" : "default" }}
                onPointerDown={onSvgClick}
                onPointerMove={onPointMove}
                onPointerUp={onPointUp}
              >
                <image href={r.imageUrl} x={0} y={0} width={W} height={H} />
                {showMasks && r.teeth.filter((t) => t.visible).map((t) => (
                  <g key={t.toothId}>
                    <image href={t.overlayUrl} x={0} y={0} width={W} height={H} opacity={stage === "measure" ? 0.45 : 1} />
                    {stage !== "measure" && <><rect x={t.bbox[0]} y={t.bbox[1]} width={t.bbox[2] - t.bbox[0]} height={t.bbox[3] - t.bbox[1]}
                      fill="none" stroke="white" strokeOpacity={selectedTooth === t.toothId ? 0.9 : 0.35} strokeWidth={3} strokeDasharray="10 6" />
                    <text x={t.bbox[0] + 8} y={t.bbox[1] + 30} fill="white" fontSize={26} fontWeight={600}>
                      {t.toothId} · {(t.confidence * 100).toFixed(2)}%
                    </text></>}
                  </g>
                ))}
                {r.landmarks.filter((l) => visibleKinds.includes(l.kind)).map((l) => {
                  const editable = editableKinds.includes(l.kind);
                  const isSel = l.id === selectedPoint;
                  return (
                    <g key={l.id} transform={`translate(${l.x} ${l.y})`}
                      onPointerDown={(e) => onPointDown(e, l)}
                      style={{ cursor: editable ? "grab" : "pointer" }}
                      opacity={editable || stage === "measure" ? 1 : 0.55}
                      data-testid={`lm-${l.kind}-${l.toothId}`}>
                      <circle r={isSel ? 14 : 10} fill={KIND_COLOR[l.kind]} fillOpacity={l.origin === "ai" ? 0.35 : 0.9}
                        stroke={isSel ? "white" : KIND_COLOR[l.kind]} strokeWidth={3}
                        strokeDasharray={l.origin === "ai" ? "4 3" : undefined} />
                      <text x={16} y={-10} fontSize={20} fill="white" fontWeight={600}>{l.toothId}{l.site ? ` ${SITE_SHORT[l.site]}` : ""}</text>
                    </g>
                  );
                })}
                {stage === "measure" && (
                  <AxisAndGeometry r={r} selectedTooth={selectedTooth} showGeometry={showGeometry} onAxisHandleDown={onAxisHandleDown} />
                )}
              </svg>
            </div>
            <Legend stage={stage} />
            {stage === "measure" && <MeasureLegend />}
          </div>

          {/* Side panel */}
          <div className="space-y-3 text-sm">
            {(stage === "detection" || stage === "review") && (
              <div className="space-y-2">
                {r.teeth.map((t) => (
                  <div key={t.toothId}
                    className={cn("rounded-lg border p-3", selectedTooth === t.toothId ? "border-primary" : "border-border")}
                    onClick={() => setSelectedTooth(t.toothId)}>
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-card-foreground">{t.toothId}</span>
                      <span className="text-xs text-muted-foreground">Model 1 confidence {(t.confidence * 100).toFixed(2)}%</span>
                    </div>
                    <p className="mt-1 text-xs text-muted-foreground">{t.approved ? "Approved by dentist" : "AI prediction · not approved"}</p>
                    {stage === "review" && (
                      <div className="mt-2 flex gap-2">
                        <Button size="sm" variant="outline" className="gap-1"
                          onClick={(e) => { e.stopPropagation(); update((d) => ({ ...d, teeth: d.teeth.map((x) => x.toothId === t.toothId ? { ...x, visible: !x.visible, approved: false } : x) })); }}>
                          {t.visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
                          {t.visible ? "Hide mask" : "Show mask"}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
                {stage === "detection" && <p className="text-xs text-muted-foreground">Go to Tooth Review to check each mask and approve them all at once. Only the selected demo teeth are shown; other predictions remain in the bundled file but are excluded from this demo.</p>}
              </div>
            )}

            {(stage === "landmarks" || stage === "bone") && (
              <>
                <div>
                  <p className="mb-1 text-xs font-medium text-muted-foreground">Tooth</p>
                  <div className="flex gap-2">
                    {r.teeth.map((t) => (
                      <Button key={t.toothId} size="sm" variant={selectedTooth === t.toothId ? "default" : "outline"} onClick={() => setSelectedTooth(t.toothId)}>{t.toothId}</Button>
                    ))}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  {editableKinds.map((k) => (
                    <Button key={k} size="sm" variant={addKind === k ? "default" : "outline"} className="gap-1"
                      disabled={lockedForTooth(k, selectedTooth)}
                      onClick={() => setAddKind(addKind === k ? null : k)}>
                      <Plus className="h-3.5 w-3.5" />Add {KIND_LABEL[k]}
                    </Button>
                  ))}
                </div>
                <div className="flex items-center gap-1 text-xs text-muted-foreground">
                  Side for new {stage === "bone" ? "bone level" : "CEJ"} points:
                  {(["mesial", "distal"] as const).map((s) => (
                    <Button key={s} size="sm" variant={addSite === s ? "default" : "outline"} className="h-7 px-2" onClick={() => setAddSite(s)}>{s}</Button>
                  ))}
                </div>
                <div className="rounded-lg border border-border p-3">
                  {sel ? (
                    <>
                      <p className="font-medium text-card-foreground">{pointName(sel)} · {sel.toothId}</p>
                      <p className="text-xs text-muted-foreground">{ORIGIN_LABEL[sel.origin]}{sel.score !== undefined && sel.origin !== "manual" ? ` · ${sel.model === "model3" ? "Model 3 confidence" : "Model 2 score"} ${sel.score.toFixed(3)} (not clinical accuracy)` : ""}</p>
                      {sel.keypointIndex !== undefined && <p className="text-xs text-muted-foreground">Keypoint #{sel.keypointIndex} · {sel.detectionId}</p>}
                      <p className="text-xs text-muted-foreground">x {sel.x}, y {sel.y} (original pixels)</p>
                      {sel.keypointIndex === 2 && <p className="text-xs text-destructive">Keypoint 2 is not used as a root-level candidate (anatomical role not verified).</p>}
                      {sel.kind !== "apex" && sel.keypointIndex === undefined && (
                        <div className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">Side:
                          {(["mesial", "distal"] as const).map((s) => (
                            <Button key={s} size="sm" variant={sel.site === s ? "default" : "outline"} className="h-6 px-2" disabled={!selEditable}
                              onClick={() => update((d) => invalidate({ ...d, landmarks: d.landmarks.map((l) => (l.id === sel.id ? { ...l, site: s } : l)) }, sel.kind, sel.toothId))}>{s}</Button>
                          ))}
                        </div>
                      )}
                      <Button size="sm" variant="outline" className="mt-2 gap-1" disabled={!selEditable} onClick={deleteSelected}>
                        <Trash2 className="h-3.5 w-3.5" />Delete point
                      </Button>
                    </>
                  ) : <p className="text-xs text-muted-foreground">Select a point to inspect, drag it to move, or use Add to place a missing point.</p>}
                </div>
                <ToothPoints r={r} toothId={selectedTooth} kinds={editableKinds} />
              </>
            )}

            {stage === "measure" && (
              <MeasurementPanel r={r} selectedTooth={selectedTooth} setSelectedTooth={setSelectedTooth} update={update}
                axisPlacing={axisPlacing} setAxisPlacing={(v) => { setAxisPlacing(v); axisFirst.current = null; }}
                showGeometry={showGeometry} setShowGeometry={setShowGeometry} />
            )}
          </div>
        </div>
        )}
      </Tabs>
    </section>
  );
}

function Legend({ stage }: { stage: Stage }) {
  if (stage === "detection" || stage === "review") return null;
  return (
    <div className="mt-2 flex flex-wrap gap-4 text-xs text-muted-foreground">
      {(["cej", "apex", "crest"] as LandmarkKind[]).map((k) => (
        <span key={k} className="flex items-center gap-1.5">
          <span className="inline-block h-3 w-3 rounded-full" style={{ background: KIND_COLOR[k] }} />{KIND_LABEL[k]}
        </span>
      ))}
      <span>Dashed / faint = unmodified AI suggestion · Solid = moved or placed by dentist</span>
    </div>
  );
}

function ToothPoints({ r, toothId, kinds }: { r: DemoResults; toothId: string; kinds: LandmarkKind[] }) {
  const pts = r.landmarks.filter((l) => l.toothId === toothId && kinds.includes(l.kind));
  if (!pts.length) return <p className="text-xs text-muted-foreground">No points for {toothId}. Add missing points manually.</p>;
  return (
    <ul className="space-y-0.5 text-xs text-muted-foreground">
      {pts.map((l) => <li key={l.id}>{pointName(l)} ({Math.round(l.x)}, {Math.round(l.y)}) — {ORIGIN_LABEL[l.origin]}</li>)}
    </ul>
  );
}
