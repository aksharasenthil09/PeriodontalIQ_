import { useState } from "react";
import { Download, ExternalLink, FileText, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { buildPatientReportPdf, reportFileName, reportIssues, type PatientReportData } from "@/lib/report/patientReport";

function save(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob); const a = document.createElement("a");
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

/** Lists backend-supplied report versions only; every version stays listed. Nothing is fetched or stored here. */
export function PatientReports({ reports, patientId, backendAvailable }: { reports: PatientReportData[] | null; patientId: string; backendAvailable: boolean }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const header = <div className="mb-4 flex items-center gap-2"><FileText className="h-5 w-5 text-accent" /><h2 className="text-lg font-semibold text-foreground">Reports</h2></div>;
  const note = (t: string) => <p role="status" className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">{t}</p>;
  if (!backendAvailable) return <div>{header}{note("Reports will be available after local backend integration. Download PDF and Print Report are disabled because no reviewed report data exists yet.")}</div>;
  const list = [...(reports ?? [])].sort((a, b) => b.radiograph.radiograph_date.localeCompare(a.radiograph.radiograph_date) || b.report_version - a.report_version);
  if (!list.length) return <div>{header}{note("No reports are available for this patient.")}</div>;

  const run = async (d: PatientReportData, mode: "open" | "download" | "print") => {
    const key = `${d.report_id}:${d.report_version}`;
    const win = mode === "download" ? null : window.open("", "_blank");
    setBusy(key); setError(null);
    try {
      const blob = await buildPatientReportPdf(d);
      if (mode === "download") return save(blob, reportFileName(d));
      const url = URL.createObjectURL(blob);
      if (win) { win.location.href = url; if (mode === "print") win.addEventListener("load", () => win.print(), { once: true }); }
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (e) { win?.close(); setError(e instanceof Error ? e.message : "The report could not be generated."); }
    finally { setBusy(null); }
  };

  return <div>{header}
    {error && <p role="alert" className="mb-3 text-sm text-destructive">{error}</p>}
    <ul className="divide-y divide-border">{list.map((d) => {
      const key = `${d.report_id}:${d.report_version}`, issues = reportIssues(d, patientId), off = !!issues.length || busy === key;
      return <li key={key} className="flex flex-wrap items-center justify-between gap-3 py-3">
        <div className="min-w-0 text-sm"><p className="font-medium text-foreground">{d.radiograph.radiograph_date} · Case <span className="font-mono">{d.radiograph.case_id}</span></p>
          <p className="text-xs text-muted-foreground">Report v{d.report_version} · {d.report_id}</p>
          {!!issues.length && <p className="mt-1 text-xs text-muted-foreground">Unavailable: {issues.join(" ")}</p>}</div>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="outline" disabled={off} onClick={() => run(d, "open")}><ExternalLink className="mr-1.5 h-4 w-4" />Open</Button>
          <Button size="sm" variant="outline" disabled={off} onClick={() => run(d, "download")}><Download className="mr-1.5 h-4 w-4" />Download PDF</Button>
          <Button size="sm" variant="outline" disabled={off} onClick={() => run(d, "print")}><Printer className="mr-1.5 h-4 w-4" />Print Report</Button>
        </div></li>;
    })}</ul></div>;
}
