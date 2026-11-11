import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Clock, Download, ExternalLink, FileText, MessageSquareText, UserRound } from "lucide-react";
import { ImageOff as ToothIcon } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import type { DemoResults } from "@/data/demoResults";
import { buildReportSummary, REPORT_DISCLAIMER } from "@/data/reportSummary";
import { buildReportPdf } from "@/lib/report/buildPdf";
import { StepApprovalBar } from "./StepApprovalBar";

interface Props {
  r: DemoResults;
  caseId: string;
  imageReviewedAt: string | null;
  update: (fn: (r: DemoResults) => DemoResults) => void;
}

export function ReportStage({ r, caseId, imageReviewedAt, update }: Props) {
  const summary = useMemo(() => buildReportSummary(r), [r]);
  const [pdf, setPdf] = useState<{ url: string; name: string; reference: string; approved: boolean; annotationOk: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Any change to the case makes an earlier preview outdated.
  useEffect(() => { setPdf(null); }, [r]);
  // Keep the current blob URL alive while shown; revoke only when replaced or when leaving the screen.
  const liveUrl = useRef<string | null>(null);
  useEffect(() => {
    const prev = liveUrl.current;
    liveUrl.current = pdf?.url ?? null;
    if (prev && prev !== liveUrl.current) setTimeout(() => URL.revokeObjectURL(prev), 30_000);
  }, [pdf]);
  useEffect(() => () => { const u = liveUrl.current; if (u) setTimeout(() => URL.revokeObjectURL(u), 30_000); }, []);
  // Browsers block their built-in PDF viewer inside embedded/sandboxed frames (e.g. the editor preview),
  // which shows a grey broken-document box. Only embed when the viewer is available and we are top-level.
  const canEmbed = typeof window !== "undefined" && window.self === window.top && (navigator as Navigator & { pdfViewerEnabled?: boolean }).pdfViewerEnabled !== false;

  const generate = async () => {
    setBusy(true); setError(null);
    try {
      const out = await buildReportPdf({ caseId, reviewer: r.reportReviewer ?? "", comment: r.reportComment ?? "", imageReviewedAt, results: r, summary });
      const blob = out.blob.type === "application/pdf" ? out.blob : new Blob([out.blob], { type: "application/pdf" });
      if (blob.size === 0) throw new Error("Empty PDF");
      setPdf({ url: URL.createObjectURL(blob), name: `${out.reference}.pdf`, reference: out.reference, approved: out.approved, annotationOk: out.annotationOk });
    } catch (e) {
      console.error("Report generation failed:", e);
      setPdf(null); setError("The report could not be generated. Please try again.");
    } finally { setBusy(false); }
  };

  const statusIcon = (s: "ok" | "pending" | "na") =>
    s === "ok" ? <CheckCircle2 className="h-4 w-4 shrink-0 text-success" aria-label="Approved" />
    : s === "pending" ? <Clock className="h-4 w-4 shrink-0 text-warning" aria-label="Pending" />
    : <AlertTriangle className="h-4 w-4 shrink-0 text-destructive" aria-label="Unavailable" />;

  const Thumb = ({ toothId, size = 64 }: { toothId: string; size?: number }) => {
    const t = r.teeth.find((x) => x.toothId === toothId);
    if (!t || !r.imageUrl) return <div className="flex items-center justify-center rounded-md border border-border bg-muted" style={{ width: size, height: size }}><ToothIcon className="h-5 w-5 text-muted-foreground" /></div>;
    const [x1, y1, x2, y2] = t.bbox; const pad = 8;
    return (
      <svg viewBox={`${x1 - pad} ${y1 - pad} ${x2 - x1 + pad * 2} ${y2 - y1 + pad * 2}`} preserveAspectRatio="xMidYMid meet"
        className="rounded-md border border-border bg-foreground" style={{ width: size, height: size }} role="img" aria-label={`${toothId} crop from case X-ray`}>
        <image href={r.imageUrl} width={r.imageWidth} height={r.imageHeight} />
      </svg>
    );
  };

  return (
    <div className="space-y-5">
      <StepApprovalBar r={r} step="report" update={update} />
      <section className="rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-base font-semibold text-foreground">Review Status</h3>
          <span data-testid="report-status" className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold ${summary.approved ? "border-success/40 bg-success/10 text-success" : "border-warning/50 bg-warning/10 text-foreground"}`}>
            {summary.approved ? <CheckCircle2 className="h-4 w-4" /> : <Clock className="h-4 w-4 text-warning" />}
            Report will be labelled: {summary.approved ? "Dentist Approved" : "Draft — Not Fully Reviewed"}
          </span>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-3 md:grid-cols-3">
          {summary.rows.map((t) => {
            const axis = r.axes?.[t.toothId];
            const meas = t.measurement === "Dentist Approved" ? "ok" : t.measurement === "Unavailable" ? "na" : "pending";
            const items: [string, "ok" | "pending" | "na", string][] = [
              ["Segmentation", t.segmentation === "Approved" ? "ok" : "pending", t.segmentation],
              ["CEJ + root landmarks", r.landmarksApproved[t.toothId] ? "ok" : "pending", r.landmarksApproved[t.toothId] ? "Approved" : "Pending"],
              ["Bone-level landmarks", r.crestApproved[t.toothId] ? "ok" : "pending", r.crestApproved[t.toothId] ? "Approved" : "Pending"],
              ["Tooth axis", axis?.confirmed ? "ok" : "pending", axis?.confirmed ? "Confirmed" : "Pending"],
              ["Measurement", meas, t.measurement],
            ];
            return (
              <div key={t.toothId} data-testid={`report-row-${t.toothId}`} className="rounded-lg border border-border bg-secondary/40 p-3">
                <div className="flex items-center gap-3">
                  <Thumb toothId={t.toothId} />
                  <p className="text-2xl font-bold text-foreground">{t.toothId}</p>
                </div>
                <ul className="mt-3 space-y-1.5 text-xs">
                  {items.map(([label, s, text]) => (
                    <li key={label} className="flex items-start gap-2">{statusIcon(s)}<span className="text-muted-foreground">{label}:</span><span className="ml-auto text-right font-medium text-card-foreground">{text}</span></li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="bone-loss-summary-heading" className="rounded-xl border border-border bg-card shadow-sm">
        <h3 id="bone-loss-summary-heading" className="rounded-t-xl border-b border-border bg-secondary/60 px-4 py-2.5 font-semibold text-foreground">Bone-Loss Results Summary</h3>
        <div className="divide-y divide-border" data-testid="bone-loss-summary">
          {summary.rows.map((t, i) => {
            const m = summary.measurements[i];
            const meas = t.measurement === "Dentist Approved" ? "ok" : t.measurement === "Unavailable" ? "na" : "pending";
            const panel = {
              ok: ["border-success/40 bg-success/10", "Dentist Approved", "Approved in Step 7; any later edit cancels this."],
              pending: ["border-warning/50 bg-warning/10", "Pending Dentist Approval", "Calculated from current points; use Approve All Measurements in Step 7."],
              na: ["border-destructive/40 bg-destructive/10", "Measurement Unavailable", "Required points or approvals are missing."],
            }[meas];
            return (
              <div key={t.toothId} data-testid={`bone-loss-summary-${t.toothId}`} className="grid grid-cols-1 gap-3 p-4 sm:grid-cols-[auto_1fr_1fr] lg:grid-cols-[auto_1fr_1fr_14rem] lg:items-center">
                <div className="flex items-center gap-3"><Thumb toothId={t.toothId} size={52} /><span className="text-lg font-bold text-foreground">{t.toothId}</span></div>
                {(["mesial", "distal"] as const).map((side) => {
                  const cell = t[side]; const s = m?.[side];
                  const valid = !cell.text.startsWith("Unavailable") && !cell.text.startsWith("Measurement unavailable") && s?.percent != null;
                  const pct = valid ? s!.percent! : null;
                  const out = pct !== null && (pct < 0 || pct > 100);
                  return (
                    <div key={side} data-testid={`bone-loss-summary-${t.toothId}-${side}`} className="min-w-0">
                      <p className="text-xs capitalize text-muted-foreground">{side} bone loss (%)</p>
                      {pct !== null ? <>
                        <p className="text-xl font-bold text-foreground">{pct.toFixed(2)}%</p>
                        {out ? <p className="flex items-center gap-1 text-xs text-destructive"><AlertTriangle className="h-3.5 w-3.5" />Outside 0–100% — check the points and axis.</p>
                          : <div className="mt-1 h-1.5 w-full rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} /></div>}
                        <p className="mt-1 text-xs text-muted-foreground">{cell.text.replace(/^[^(]*\(|\)$/g, "")} · root {cell.root}</p>
                      </> : <p className="font-semibold text-destructive">{cell.text}</p>}
                      {cell.note && <p className="mt-1 break-words text-xs text-muted-foreground">{cell.note}</p>}
                    </div>
                  );
                })}
                <div className={`rounded-lg border p-2.5 sm:col-span-3 lg:col-span-1 ${panel[0]}`}>
                  <p className="flex items-center gap-1.5 text-sm font-semibold text-foreground">{statusIcon(meas as "ok")}{panel[1]}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{panel[2]}</p>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <label className="block rounded-xl border border-border bg-card p-4 shadow-sm">
          <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><UserRound className="h-4 w-4 text-primary" />Reviewer name</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">Entered manually — not a digital signature</span>
          <Input className="mt-2" maxLength={80} value={r.reportReviewer ?? ""} data-testid="reviewer-name"
            onChange={(e) => update((d) => ({ ...d, reportReviewer: e.target.value }))} />
        </label>
        <label className="block rounded-xl border border-border bg-card p-4 shadow-sm">
          <span className="flex items-center gap-2 text-sm font-semibold text-foreground"><MessageSquareText className="h-4 w-4 text-primary" />Reviewer comments</span>
          <span className="mt-0.5 block text-xs text-muted-foreground">Reviewer-provided observations, not an AI diagnosis</span>
          <Textarea className="mt-2" rows={4} maxLength={2000} value={r.reportComment ?? ""} data-testid="reviewer-comment"
            onChange={(e) => update((d) => ({ ...d, reportComment: e.target.value }))} />
        </label>
      </section>
      <p className="text-xs text-muted-foreground">Do not enter patient names, dates of birth or other identifying details.</p>

      <Button className="w-full gap-1" onClick={generate} disabled={busy} data-testid="generate-report">
        <FileText className="h-4 w-4" />{busy ? "Generating…" : "Generate PDF Report"}
      </Button>
      {error && <p className="text-xs text-destructive">{error}</p>}
      {pdf && (
        <div className="space-y-2">
          {!pdf.annotationOk && <p className="text-xs text-destructive">The annotated image could not be created; the report states this and shows only the original X-ray.</p>}
          {canEmbed ? (
            <iframe title="Report preview" src={pdf.url} className="h-[520px] w-full rounded-lg border border-border" data-testid="report-preview" />
          ) : (
            <div className="rounded-lg border border-border bg-secondary/40 p-4 text-sm text-foreground" data-testid="report-preview-fallback">
              <p className="font-semibold">Report {pdf.reference} is ready.</p>
              <p className="mt-1 text-xs text-muted-foreground">This browser window can't show the PDF inside the page. Use "Open PDF in New Tab" to view it, or download it.</p>
            </div>
          )}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Button asChild variant="outline" className="gap-1">
              <a href={pdf.url} download={pdf.name} data-testid="download-report"><Download className="h-4 w-4" />Download PDF ({pdf.approved ? "approved" : "draft"})</a>
            </Button>
            <Button asChild variant="outline" className="gap-1">
              <a href={pdf.url} target="_blank" rel="noopener" data-testid="open-report"><ExternalLink className="h-4 w-4" />Open PDF in New Tab</a>
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">Generated in your browser only. Nothing is uploaded or saved online.</p>
        </div>
      )}
      <p className="rounded-lg border border-warning/40 bg-warning/10 p-2 text-xs text-foreground">{REPORT_DISCLAIMER}</p>
    </div>
  );
}
