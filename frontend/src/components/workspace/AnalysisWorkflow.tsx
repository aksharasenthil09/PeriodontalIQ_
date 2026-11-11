import { getAnalysisMode } from "@/data/caseStore";
import { Check, Circle, Lock } from "lucide-react";

import type { CaseRecord } from "@/data/caseStore";
import { cn } from "@/lib/utils";

type StageState = "completed" | "pending" | "locked";

interface WorkflowStage {
  label: string;
  state: StageState;
  note: string;
}

/**
 * Workflow stages only. No AI model has been run — these describe the
 * planned sequence for this case, not any produced result.
 */
function buildWorkflowStages(caseData?: CaseRecord): WorkflowStage[] {
  const imageApproved = caseData?.imageReview.approved ?? false;
  const demoStarted = caseData?.toothDetection.mode === "demo";
  const uploadMode = !!caseData && getAnalysisMode(caseData) === "upload";
  // Demo results never describe the user's uploaded X-ray.
  const demo = uploadMode ? undefined : caseData?.demoResults;
  const teethApproved = !!demo && demo.teeth.every((t) => t.approved);
  const lmApproved = !!demo && Object.values(demo.landmarksApproved).every(Boolean);
  const crestApproved = !!demo && Object.values(demo.crestApproved).every(Boolean);

  return [
    { label: "Radiograph", state: "completed", note: "Completed" },
    {
      label: "Image Quality & Orientation",
      state: imageApproved ? "completed" : "pending",
      note: imageApproved ? "Completed" : "Awaiting Review",
    },
    {
      label: "Tooth Detection",
      state: demo ? "completed" : imageApproved ? "pending" : "locked",
      note: demo
        ? "Demo results loaded (precomputed Model 1)"
        : demoStarted && uploadMode
        ? "AI not available for uploaded X-rays"
        : demoStarted
        ? "Demo Mode — AI predictions not yet loaded"
        : imageApproved
        ? "Ready"
        : "Locked until image review is completed",
    },
    {
      label: "Tooth Review",
      state: teethApproved ? "completed" : demo ? "pending" : "locked",
      note: teethApproved ? "All teeth approved" : demo ? "Awaiting dentist approval" : "Locked",
    },
    {
      label: "CEJ + Apex",
      state: lmApproved ? "completed" : teethApproved ? "pending" : "locked",
      note: lmApproved ? "Approved by dentist" : teethApproved ? "Experimental AI suggestions — not yet approved" : "Locked",
    },
    {
      label: "Bone Level",
      state: crestApproved ? "completed" : teethApproved ? "pending" : "locked",
      note: crestApproved ? "Manually annotated, approved" : teethApproved ? "Manual annotation" : "Locked",
    },
    {
      label: "Bone-loss Measurement",
      state: lmApproved && crestApproved ? "pending" : "locked",
      note: lmApproved && crestApproved ? "Experimental — pending dentist review" : "Unavailable until landmarks are approved",
    },
    { label: "Final Review", state: demo ? "pending" : "locked", note: demo ? "Available — draft until fully approved" : "Locked" },
    { label: "Report", state: demo ? "pending" : "locked", note: demo ? "PDF generated in the browser" : "Locked" },
  ];
}

const iconByState: Record<StageState, typeof Check> = {
  completed: Check,
  pending: Circle,
  locked: Lock,
};

interface AnalysisWorkflowProps {
  caseData?: CaseRecord;
}

export function AnalysisWorkflow({ caseData }: AnalysisWorkflowProps) {
  const stages = buildWorkflowStages(caseData);

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        Analysis Workflow
      </h2>
      <ol className="mt-4 space-y-1">
        {stages.map((stage, index) => {
          const Icon = iconByState[stage.state];
          return (
            <li key={stage.label} className="flex gap-3">
              <div className="flex flex-col items-center">
                <span
                  className={cn(
                    "flex h-7 w-7 shrink-0 items-center justify-center rounded-full border",
                    stage.state === "completed" &&
                      "border-transparent bg-stat-green text-stat-green-strong",
                    stage.state === "pending" &&
                      "border-transparent bg-stat-blue text-stat-blue-strong",
                    stage.state === "locked" &&
                      "border-border bg-muted text-muted-foreground",
                  )}
                >
                  <Icon className="h-3.5 w-3.5" />
                </span>
                {index < stages.length - 1 && (
                  <span className="my-1 w-px flex-1 bg-border" />
                )}
              </div>
              <div className="pb-3">
                <p
                  className={cn(
                    "text-sm font-medium",
                    stage.state === "locked"
                      ? "text-muted-foreground"
                      : "text-card-foreground",
                  )}
                >
                  {index + 1}. {stage.label}
                </p>
                <p className="text-xs text-muted-foreground">{stage.note}</p>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
