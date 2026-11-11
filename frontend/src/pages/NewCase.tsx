import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Upload, ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { LiveImagePreparation } from "@/components/workspace/LiveImagePreparation";

import { imageFileIssue } from "@/lib/liveImagePreparation";
import { requestLiveInference } from "@/lib/liveInference";
import { liveCaseUrl } from "@/lib/liveCaseNavigation";
import { newCaseSubmissionIssue, patientIdIssue, todayIso, type PatientMode } from "@/lib/livePatients";
import { newVisitPatient } from "@/lib/patientRecord";

export default function NewCase() {
  const navigate = useNavigate();
  // Temporary display reference only â€” no case record is created here.

  const [params] = useSearchParams();
  const location = useLocation();
  const visitPatient = newVisitPatient(location.state, params.get("patient"));
  const [patientMode, setPatientMode] = useState<PatientMode>(params.get("patient") ? "existing" : "new");
  const [existingId, setExistingId] = useState(params.get("patient") ?? "");
  useEffect(() => {
    if (visitPatient) { setPatientMode("existing"); setExistingId(visitPatient); }
  }, [visitPatient]);
  // Radiograph acquisition date (YYYY-MM-DD), kept separate from the analysis time. Not sent yet.
  const [radiographDate, setRadiographDate] = useState(() => todayIso());
  const patientIssue = patientMode === "existing" ? patientIdIssue(existingId) : null;
  const submitIssue = newCaseSubmissionIssue({ mode: patientMode, patientId: existingId, radiographDate, patientLookupAvailable: true });
  const [file, setFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const controller = useRef<AbortController | null>(null);
  useEffect(() => () => controller.current?.abort(), []);

  const pick = (f: File | undefined) => {
    if (!f) return;
    const issue = imageFileIssue(f);
    setError(issue);
    setFile(issue ? null : f);
  };

  async function runAnalysis(prepared: File): Promise<boolean> {
    if (running || submitIssue) return false;
    controller.current = new AbortController();
    setRunning(true); setError(null);
    try {
      const result = await requestLiveInference(
        prepared,
        controller.current.signal,
        "",
        {
          patientMode,
          radiographDate,
          patientId: patientMode === "existing" ? existingId.trim() : undefined
        }
      );
      const caseId = result.caseId;
      navigate(liveCaseUrl(caseId));
      return true;
    } catch (e) {
      if (!controller.current.signal.aborted) setError(e instanceof Error ? e.message : "AI analysis failed. Check the local backend.");
      return false;
    } finally { setRunning(false); }
  }

  const drag = (e: React.DragEvent) => {
    e.preventDefault(); e.stopPropagation();
    if (e.type === "dragenter" || e.type === "dragover") setDragActive(true);
    else if (e.type === "dragleave") setDragActive(false);
  };

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex flex-1 flex-col">
          <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6">
            <SidebarTrigger className="-ml-2" />
            <button className="flex items-center gap-2.5 rounded-full px-2 py-1.5 transition-colors hover:bg-muted">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">PI</span>
              <span className="text-sm font-medium text-foreground">Account</span>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </button>
          </header>

          <main className="flex-1 p-4 sm:p-6 lg:p-8">
            <div className="mx-auto max-w-4xl space-y-4">
              <div className="text-center">
                <h1 className="text-2xl font-bold tracking-tight text-foreground">New Case</h1>
              </div>

              <section className="space-y-4 rounded-xl border border-border bg-card p-5 shadow-card">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="grid gap-1.5">
                    <Label>Patient</Label>
                    <div role="radiogroup" aria-label="Patient type" className="inline-flex w-fit rounded-md border border-border p-0.5">
                      {(["new", "existing"] as const).map((m) => (
                        <Button
                          key={m}
                          type="button"
                          variant="ghost"
                          disabled={!!visitPatient && m === "new"}
                          role="radio"
                          aria-checked={patientMode === m}
                          onClick={() => setPatientMode(m)}
                          className={`rounded px-3 py-1.5 text-sm ${patientMode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}
                        >
                          {m === "new" ? "New Patient" : "Existing Patient"}
                        </Button>
                      ))}
                    </div>
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="radiographDate">Radiograph Date</Label>
                    <Input
                      id="radiographDate"
                      type="date"
                      required
                      value={radiographDate}
                      max={todayIso()}
                      onChange={(e) => setRadiographDate(e.target.value)}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="patientRef">Patient ID</Label>
                    {patientMode === "new" ? (
                      <div id="patientRef" className="rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-sm text-muted-foreground">
                        Pending assignment
                      </div>
                    ) : (
                      <Input
                        id="patientRef"
                        readOnly={!!visitPatient}
                        value={existingId}
                        onChange={(e) => setExistingId(e.target.value)}
                        placeholder="P-000123"
                        autoComplete="off"
                      />
                    )}
                    {patientMode === "existing" && existingId && patientIssue && (
                      <p className="text-xs text-destructive">{patientIssue}</p>
                    )}
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="caseRef">Case ID</Label>
                    <div id="caseRef" aria-readonly="true" className="rounded-md border border-border bg-muted/50 px-3 py-2 font-mono text-sm text-muted-foreground">
                      Assigned on analysis
                    </div>
                  </div>
                </div>
                {!file ? (
                  <div
                    onDragEnter={drag} onDragLeave={drag} onDragOver={drag}
                    onDrop={(e) => { drag(e); setDragActive(false); pick(e.dataTransfer.files?.[0]); }}
                    className={`relative flex min-h-[260px] flex-col items-center justify-center rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${dragActive ? "border-accent bg-accent/5" : "border-border bg-muted/30 hover:bg-muted/50"}`}
                  >
                    <input type="file" accept=".jpg,.jpeg,.png,image/jpeg,image/png" onChange={(e) => pick(e.target.files?.[0])} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" aria-label="Choose X-ray" />
                    <div className="pointer-events-none flex flex-col items-center">
                      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-accent/10"><Upload className="h-7 w-7 text-accent" /></div>
                      <p className="mt-4 text-sm font-medium text-foreground">Drag and drop your X-ray here</p>
                      <p className="mt-1 text-sm text-muted-foreground">or</p>
                      <Button type="button" className="mt-3">Choose X-ray</Button>
                      <p className="mt-4 text-xs text-muted-foreground">JPG, JPEG or PNG Â· up to 15 MB</p>
                    </div>
                  </div>
                ) : (
                  <LiveImagePreparation initialFile={file} busy={running} disabled={!!submitIssue} onSubmit={runAnalysis} />
                )}
                {file && submitIssue && (
                  <p role="alert" className="text-sm text-destructive">{submitIssue}</p>
                )}

                {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              </section>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}



