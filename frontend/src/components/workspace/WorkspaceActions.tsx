import { ArrowLeft, Play } from "lucide-react";

import { Button } from "@/components/ui/button";

interface WorkspaceActionsProps {
  onStartAnalysis: () => void;
  /** Demo analysis is only available after image-quality approval. */
  canStart: boolean;
  onBackToDashboard: () => void;
}

export function WorkspaceActions({
  onStartAnalysis,
  canStart,
  onBackToDashboard,
}: WorkspaceActionsProps) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button
        className="gap-2 bg-success text-success-foreground hover:bg-success/90"
        onClick={onStartAnalysis}
        disabled={!canStart}
      >
        <Play className="h-4 w-4" />
        Start Demo Analysis
      </Button>
      <Button variant="outline" className="gap-2" onClick={onBackToDashboard}>
        <ArrowLeft className="h-4 w-4" />
        Back to Dashboard
      </Button>
    </div>
  );
}
