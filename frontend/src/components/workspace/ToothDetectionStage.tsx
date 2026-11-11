import { useState } from "react";
import { Download, Info } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { getAnalysisMode, loadDemoResults, setAnalysisMode, type CaseRecord } from "@/data/caseStore";
import { DEFAULT_DEMO_CASE, getDemoCase, type DemoCaseKey } from "@/data/demoResults";
import { RadiographViewer } from "./RadiographViewer";
import { DemoAnnotationStage } from "./demo/DemoAnnotationStage";
import { DemoCaseSelector } from "./demo/DemoCaseSelector";

interface ToothDetectionStageProps {
  caseData: CaseRecord;
}

export const UPLOAD_AI_UNAVAILABLE =
  "AI analysis is not available for newly uploaded X-rays in this prototype. The AI models are not connected to this browser workflow.";

/**
 * Two strictly separate modes: the user's uploaded X-ray (no predictions ever) and
 * bundled DenPAR demo cases (precomputed predictions on their own X-rays).
 */
export function ToothDetectionStage({ caseData }: ToothDetectionStageProps) {
  const [pending, setPending] = useState<DemoCaseKey>(caseData.activeDemoCase ?? DEFAULT_DEMO_CASE);
  const mode = caseData.demoOnly ? "demo" : getAnalysisMode(caseData);

  const tabs = (
    <div role="tablist" aria-label="Analysis source" className="inline-flex rounded-lg border border-border bg-card p-1 text-sm">
      {(caseData.demoOnly ? (["demo"] as const) : (["upload", "demo"] as const)).map((m) => (
        <button key={m} role="tab" aria-selected={mode === m} data-testid={`mode-${m}`}
          onClick={() => setAnalysisMode(caseData.caseId, m)}
          className={`rounded-md px-3 py-1.5 font-medium ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}>
          {m === "upload" ? "Uploaded X-ray" : "Demo Cases"}
        </button>
      ))}
    </div>
  );

  if (mode === "upload") {
    return (
      <section className="space-y-3" data-testid="upload-mode">
        {tabs}
        <div className="flex items-start gap-3 rounded-lg border border-border bg-stat-blue px-4 py-3 text-sm font-medium text-stat-blue-strong">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          {UPLOAD_AI_UNAVAILABLE}
        </div>
        <p className="text-xs text-muted-foreground">
          No tooth outlines, landmarks, confidence scores or measurements are shown for this X-ray. Manual measurement in this
          prototype needs an approved tooth outline, and outlines can't yet be drawn by hand, so measurement and the PDF report
          are unavailable for uploaded X-rays. Use "Demo Cases" to try the full review on a bundled research X-ray.
        </p>
        {caseData.radiographUrl ? (
          <RadiographViewer imageUrl={caseData.radiographUrl} caseId={`Uploaded X-ray · ${caseData.caseId}`} overlay={null} />
        ) : (
          <p className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
            The uploaded image is not available after the page was refreshed (it was too large to keep in this browser).
          </p>
        )}
      </section>
    );
  }

  if (caseData.demoResults && caseData.activeDemoCase) {
    const active = caseData.activeDemoCase;
    return (
      <section className="space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          {tabs}
          <DemoCaseSelector value={active} onChange={(k) => {
            loadDemoResults(caseData.caseId, k);
            toast(`Switched to ${getDemoCase(k).label}.`, { description: "Each demo X-ray keeps its own approvals and edits." });
          }} />
        </div>
        {/* Keyed by demo case so viewer selection state never carries across X-rays. */}
        <DemoAnnotationStage key={active} caseData={caseData} />
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {tabs}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-stat-blue px-4 py-3 text-sm font-medium text-stat-blue-strong">
        <Info className="h-4 w-4 shrink-0" />
        Demo Cases — choose a bundled DenPAR X-ray with precomputed AI predictions.
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <DemoCaseSelector value={pending} onChange={setPending} />
          <Button size="sm" className="gap-2" onClick={() => {
            loadDemoResults(caseData.caseId, pending);
            toast("Demo case loaded.", { description: `Precomputed predictions for ${getDemoCase(pending).label}. No model was run in the app.` });
          }}>
            <Download className="h-4 w-4" />
            Load Demo Case
          </Button>
        </div>
      </div>
      <p className="text-xs text-muted-foreground">Demo predictions are shown only on their own bundled DenPAR X-ray, never on your upload.</p>
    </section>
  );
}
