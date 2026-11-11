import { AlertTriangle, Check, CheckCircle2, Clock, RotateCcw } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { DemoResults } from "@/data/demoResults";
import { approveStep, reopenStep, stepState, STEP_BUTTON, type ApprovalStep } from "@/data/stepApproval";
import { cn } from "@/lib/utils";

export function StepApprovalBar({ r, step, update }: { r: DemoResults; step: ApprovalStep; update: (fn: (r: DemoResults) => DemoResults) => void }) {
  const s = stepState(r, step);
  const tone = s.status === "Approved" ? "border-success/40 bg-success/10" : s.status === "Needs Review" ? "border-destructive/40 bg-destructive/5" : "border-warning/50 bg-warning/10";
  const Icon = s.status === "Approved" ? CheckCircle2 : s.status === "Needs Review" ? AlertTriangle : Clock;
  return (
    <div data-testid={`step-approval-${step}`} className={cn("mt-2 rounded-lg border px-4 py-3", tone)}>
      <div className="flex flex-wrap items-center gap-3">
        <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground" data-testid="step-status">
          <Icon className={cn("h-4 w-4", s.status === "Approved" ? "text-success" : s.status === "Needs Review" ? "text-destructive" : "text-warning")} />
          {s.status}
        </span>
        {step !== "report" && <span className="text-xs text-muted-foreground">{s.approvedCount} of {s.total} teeth approved</span>}
        <div className="ml-auto flex gap-2">
          {s.status !== "Approved" && (
            <Button size="sm" className="gap-1" disabled={!s.eligible.length} onClick={() => update((d) => approveStep(d, step))} data-testid={`approve-step-${step}`}>
              <Check className="h-3.5 w-3.5" />{STEP_BUTTON[step]}{s.issues.length && s.eligible.length ? ` (${s.eligible.length} eligible)` : ""}
            </Button>
          )}
          {(s.approvedCount > 0 || s.status === "Approved") && (
            <Button size="sm" variant="outline" className="gap-1" onClick={() => update((d) => reopenStep(d, step))} data-testid={`reopen-step-${step}`}>
              <RotateCcw className="h-3.5 w-3.5" />Reopen
            </Button>
          )}
        </div>
      </div>
      {s.issues.length > 0 && (
        <p className="mt-1.5 text-xs text-foreground" data-testid="step-issues">
          <span className="font-medium">Not approved — please correct: </span>
          {s.issues.map((i) => `${i.toothId} (${i.reason})`).join(" · ")}
        </p>
      )}
      {s.status === "Approved" && step !== "report" && <p className="mt-1 text-xs text-muted-foreground">Editing a point, mask or axis cancels the affected approval and any later ones.</p>}
    </div>
  );
}
