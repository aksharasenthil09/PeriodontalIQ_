import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { liveCaseLocation, liveCaseUrl } from "@/lib/liveCaseNavigation";

type Landmark = { id: string; toothId: string; kind: "cej" | "apex" | "crest"; x: number; y: number };
type Line = { kind: string; x1: number; y1: number; x2: number; y2: number };
type Measurement = { toothId: string; side: string; status: string; percentage: number | null; reason: string | null; associationStatus?: string; lines: Line[] };
type ResearchReport = { approvalId: string; maxima: Array<{ toothId: string; percentage: number | null; validSideCount: number }>; caseId: string; draftId: string | null; imageWidth: number; imageHeight: number; landmarks: Landmark[]; teeth: Array<{toothId: string}>; measurements: Measurement[] };
type DiagnosticPreview = { caseId: string; status: string; source: string; researchOnly: boolean; measurements: Measurement[] };
type Patient = { caseId: string; patientId: string; radiographDate: string };
const colors = { cej: "hsl(var(--live-case-cej))", apex: "hsl(var(--live-case-apex))", crest: "hsl(var(--live-case-crest))" };

function CaseNotes({ caseId, initialNotes }: { caseId: string; initialNotes: string }) {
  const storageKey = `periodontaliq:case-notes:${caseId}`;
  const [notes, setNotes] = useState(() => {
    try { return localStorage.getItem(storageKey) ?? initialNotes; }
    catch { return initialNotes; }
  });
  const [error, setError] = useState("");
  return <>
    <details className="rounded-lg border p-3 print:hidden">
      <summary className="cursor-pointer text-sm font-semibold">Notes</summary>
      <textarea aria-label="Case notes" rows={3} maxLength={5000} value={notes}
        className="mt-2 w-full rounded-md border bg-background p-2 text-sm"
        placeholder="Optional observations"
        onChange={event => {
          const value = event.target.value;
          setNotes(value);
          try { localStorage.setItem(storageKey, value); setError(""); }
          catch { setError("Notes could not be saved locally. Browser storage may be unavailable or full."); }
        }} />
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </details>
    {notes && <section className="hidden print:block"><h2 className="font-semibold">Notes</h2><p className="whitespace-pre-wrap break-words text-sm">{notes}</p></section>}
  </>;
}

export default function LiveCaseReport() {
  const location = useLocation();
  const { caseId, draftId } = liveCaseLocation(location.search);
  const approvalId = new URLSearchParams(location.search).get("approval");
  const savedId = new URLSearchParams(location.search).get("saved");
  const [savePatientId, setSavePatientId] = useState("");
  const [savingCase, setSavingCase] = useState(false);
  const [saveComplete, setSaveComplete] = useState(false);
  const [saveStatus, setSaveStatus] = useState("");
  const saveRequestId = useRef("");
  const saveScope = useRef<AbortController | null>(null);
  const [calculated, setCalculated] = useState(false);
  const [calculating, setCalculating] = useState(false);
  const calculationScope = useRef<AbortController | null>(null);
  const [report, setReport] = useState<ResearchReport | null>(null);
  const [savedNotes, setSavedNotes] = useState("");
  const [patient, setPatient] = useState<Patient | null>(null);
  const [error, setError] = useState("");
  const base = `/api/frontend/cases/${encodeURIComponent(caseId)}`;
  useEffect(() => {
    calculationScope.current?.abort(); setCalculating(false);
    setReport(null); setPatient(null); setError(""); setCalculated(false); setSavedNotes("");
    saveScope.current?.abort(); setSavingCase(false); setSaveComplete(false); setSaveStatus(""); setSavePatientId("");
    saveRequestId.current = crypto.randomUUID().replace(/-/g, "");
    if (!caseId || (!approvalId && !savedId)) { setError("Missing case or approved snapshot ID. Return to Screen 2 and use Approve & Continue."); return; }
    const controller = new AbortController();
    if (savedId) {
      fetch(`${base}/research-reports/${encodeURIComponent(savedId)}`, { signal: controller.signal })
        .then(async response => { if (!response.ok) throw new Error(`Saved case HTTP ${response.status}`); return response.json(); })
        .then(data => {
          const r: ResearchReport = { ...data.report, approvalId: data.report.approvalId ?? "", maxima: data.report.maxima ?? [] };
          if (r.caseId !== caseId || (approvalId && r.approvalId !== approvalId) || (draftId && r.draftId !== draftId)) throw new Error("Saved case identity mismatch");
          if (!controller.signal.aborted) {
            setReport(r); setPatient({ caseId, patientId: data.patientId || "Not recorded", radiographDate: data.radiographDate || "Not recorded" });
            setSavePatientId(data.patientId || ""); setCalculated(true); setSaveComplete(true);
            setSavedNotes(typeof data.notes === "string" ? data.notes : "");
            setSaveStatus(data.savedUtc ? `Saved ${new Date(data.savedUtc).toLocaleString()}` : "Saved assessment");
          }
        }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load saved case"); });
      return () => { controller.abort(); calculationScope.current?.abort(); saveScope.current?.abort(); };
    }
    Promise.all([
      fetch(`${base}/approved-report/${encodeURIComponent(approvalId)}`, { signal: controller.signal })
        .then(async r => { if (!r.ok) throw new Error(`Research report HTTP ${r.status}: ${(await r.text()).slice(0,200)}`); return r.json() as Promise<ResearchReport>; }),
      fetch(`${base}/patient`, { signal: controller.signal })
        .then(async r => { if (!r.ok) throw new Error(`Patient HTTP ${r.status}`); return r.json() as Promise<Patient>; }),
    ]).then(([r,p]) => {
      if (r.caseId !== caseId || p.caseId !== caseId || r.draftId !== (draftId ?? null) || r.approvalId !== approvalId) throw new Error("Case/draft identity mismatch");
      if (!controller.signal.aborted) { setReport(r); setPatient(p); setSavePatientId(p.patientId); }
    }).catch(e => { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Unable to load research report"); });
    return () => { controller.abort(); calculationScope.current?.abort(); saveScope.current?.abort(); };
  }, [caseId, draftId, approvalId, savedId, base]);
  async function calculate(parentSignal?: AbortSignal) {
    if ((calculating && !parentSignal) || !approvalId || parentSignal?.aborted) return;
    const controller = new AbortController();
    calculationScope.current?.abort(); calculationScope.current = controller;
    parentSignal?.addEventListener("abort", () => controller.abort(), { once: true });
    setCalculating(true); setError("");
    try {
      const response = await fetch(`${base}/approved-report/${encodeURIComponent(approvalId)}/calculate`, {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId }) });
      if (!response.ok) throw new Error(`Calculation HTTP ${response.status}: ${(await response.text()).slice(0,200)}`);
      const data: ResearchReport = await response.json();
      if (data.caseId !== caseId || data.draftId !== draftId || data.approvalId !== approvalId) throw new Error("Calculation identity mismatch");
      if (!controller.signal.aborted) { setReport(data); setCalculated(true); }
    } catch (e) { if (!controller.signal.aborted) setError(e instanceof Error ? e.message : "Calculation failed"); }
    finally { if (!controller.signal.aborted) setCalculating(false); }
  }
  async function saveCase() {
    if (!report || !calculated || !approvalId || savingCase || saveComplete) return;
    const controller = new AbortController();
    saveScope.current?.abort(); saveScope.current = controller;
    setSavingCase(true); setSaveStatus("");
    try {
      let notes = "";
      try { notes = localStorage.getItem(`periodontaliq:case-notes:${caseId}`) ?? ""; } catch { /* Notes storage must not block saving the assessment. */ }
      const response = await fetch(`${base}/approved-report/${encodeURIComponent(approvalId)}/save`, {
        method: "POST", signal: controller.signal, headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ draftId, patientId: savePatientId.trim(), savedId: saveRequestId.current, report, notes }) });
      if (!response.ok) throw new Error(`Save Case HTTP ${response.status}: ${(await response.text()).slice(0, 220)}`);
      const data = await response.json();
      if (data.caseId !== caseId || data.savedId !== saveRequestId.current || data.status !== "SAVED_LOCAL_RESEARCH_CASE") throw new Error("Saved case identity mismatch");
      if (!controller.signal.aborted) {
        setSaveComplete(true); setSaveStatus("Case saved. Available in Review Saved Cases.");
        setPatient(current => current ? { ...current, patientId: savePatientId.trim() } : current);
      }
    } catch (e) { if (!controller.signal.aborted) setSaveStatus(e instanceof Error ? e.message : "Unable to save case"); }
    finally { if (!controller.signal.aborted) setSavingCase(false); }
  }
  return <SidebarProvider><div className="flex min-h-screen w-full bg-background"><div className="print:hidden"><AppSidebar /></div>
    <div className="min-w-0 flex-1"><header className="flex h-16 items-center gap-4 border-b bg-card px-6 print:hidden"><SidebarTrigger /><span className="font-semibold">Research Results</span></header>
      <main className="mx-auto max-w-6xl space-y-5 p-6">
        <div className="relative flex flex-wrap items-center justify-between gap-3 print:pr-[76px]"><img src="/LOGO.png" alt="PeriodontalIQ logo" className="absolute right-0 top-0 hidden h-auto w-[60px] print:block" /><div><h1 className="text-2xl font-bold">PeriodontalIQ - Research Results</h1><p className="text-sm">Case: {caseId || "-"} | Patient: {patient?.patientId ?? "-"} | X-ray: {patient?.radiographDate ?? "-"}</p></div>
          <div className="flex gap-2 print:hidden"><Button variant="outline" asChild><Link to={liveCaseUrl(caseId,draftId ?? undefined)}>Back to Landmarks</Link></Button><Button disabled={!report || !calculated} variant="outline" onClick={() => window.print()}>Print / Save PDF</Button></div></div>
        {error && <p role="alert" className="text-destructive">{error}</p>}
                 {report && <div className="space-y-3 print:hidden"><Button onClick={() => void calculate()} disabled={calculated || calculating}>{calculating ? "Calculatingâ€¦" : calculated ? "Bone Loss Calculated" : "Calculate Bone Loss"}</Button>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1"><label htmlFor="save-patient-id" className="text-sm">Patient ID</label><Input id="save-patient-id" value={savePatientId} onChange={event => setSavePatientId(event.target.value)} placeholder="DEMO-001" maxLength={64} disabled={savingCase || saveComplete} autoComplete="off" /></div>
            <Button onClick={() => void saveCase()} disabled={!calculated || !approvalId || !/^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/.test(savePatientId.trim()) || savingCase || saveComplete}>{savingCase ? "Saving..." : "Save Case"}</Button>
          </div>
          {saveStatus && <p role="status" className="text-sm">{saveStatus}</p>}
        </div>}
        {report && <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)] print:block"><section className="rounded-lg border p-3"><h2 className="mb-3 font-semibold">X-ray with corrected landmarks and eligible measurement lines</h2>
          <svg viewBox={`0 0 ${report.imageWidth} ${report.imageHeight}`} className="mx-auto block w-full max-w-[740px] max-h-[460px]" role="img" aria-label="X-ray with edited landmarks and calculated measurement lines">
            <image href={savedId ? `${base}/research-reports/${encodeURIComponent(savedId)}/image` : `${base}/approved-report/${encodeURIComponent(approvalId!)}/image`} width={report.imageWidth} height={report.imageHeight} />
            {report.measurements.flatMap((m,i) => m.lines.map((line,j) => <line key={`${i}-${j}`} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke={line.kind === "root" ? "#00ffff" : line.kind === "bone" ? "#39ff14" : "#ffffff"} strokeWidth="3" strokeDasharray={m.associationStatus === "provisional_geometry" ? "9 5" : undefined} />))}
            {report.landmarks.map(p => <circle key={p.id} cx={p.x} cy={p.y} r="5" fill={colors[p.kind]} stroke="white" strokeWidth="1"><title>{p.toothId}: {p.kind}</title></circle>)}
            {report.teeth.map(tooth => {
              const toothPoints = report.landmarks.filter(p => p.toothId === tooth.toothId);
              if (toothPoints.length === 0) return null;
              const cejPoints = toothPoints.filter(p => p.kind === "cej");
              const anchors = cejPoints.length > 0 ? cejPoints : toothPoints;
              const x = Math.max(32, Math.min(report.imageWidth - 32, anchors.reduce((sum, p) => sum + p.x, 0) / anchors.length));
              const y = Math.max(22, Math.min(report.imageHeight - 16, Math.min(...toothPoints.map(p => p.y)) - 42));
              const label = `T${tooth.toothId}`;
              const labelWidth = Math.max(42, 16 + label.length * 12);
              return <g key={`tooth-label-${tooth.toothId}`} aria-label={`Tooth ${tooth.toothId}`}>
                <rect x={x - labelWidth / 2} y={y - 19} width={labelWidth} height="30" rx="7" fill="#111827" fillOpacity="0.92" stroke="#ffffff" strokeWidth="1.5" />
                <text x={x} y={y + 2} fill="#ffffff" fontSize="20" fontWeight="700" textAnchor="middle">{label}</text>
                <title>Tooth {tooth.toothId}</title>
              </g>;
            })}
          </svg><p className="text-xs"></p></section>
          {calculated && <section className="rounded-lg border p-4 print:mt-4"><h2 className="font-semibold">Bone loss by tooth and side</h2><div className="mt-3 space-y-2">{report.measurements.map(m => <div key={`${m.toothId}-${m.side}`} className="border-b pb-2 text-sm"><div className="flex justify-between gap-2"><span>Tooth {m.toothId} Â· {m.side === "image_left" ? "Image-left" : "Image-right"}</span><strong>{m.status === "calculated_research" && m.percentage !== null ? `${m.percentage.toFixed(2)}%` : "Unavailable"}</strong></div>{m.reason && <p className="text-xs text-muted-foreground">{m.reason}</p>}</div>)}{report.maxima.map(m => <div key={`max-${m.toothId}`} className="border-t pt-2 text-sm"><strong>Tooth {m.toothId} maximum: {m.percentage !== null ? `${m.percentage.toFixed(2)}%` : "Unavailable"}</strong><p className="text-xs">{m.validSideCount} of 2 sides available</p></div>)}</div></section>}</div>}
        {report?.caseId === caseId && calculated && <CaseNotes key={`${caseId}:${savedId ?? approvalId}`} caseId={caseId} initialNotes={savedNotes} />}
        <p className="text-xs"></p>
      </main></div></div></SidebarProvider>;
}

