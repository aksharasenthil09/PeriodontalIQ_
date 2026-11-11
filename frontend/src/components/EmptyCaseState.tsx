import { PlusCircle, FileX } from "lucide-react";
import { Button } from "@/components/ui/button";

interface EmptyCaseStateProps {
  onCreateCase?: () => void;
}

export function EmptyCaseState({ onCreateCase }: EmptyCaseStateProps) {
  return (
    <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-card p-12 text-center shadow-sm">
      <div className="flex h-12 w-12 items-center justify-center rounded-full bg-muted">
        <FileX className="h-6 w-6 text-muted-foreground" />
      </div>
      <h3 className="mt-4 text-lg font-semibold text-card-foreground">
        No cases yet
      </h3>
      <p className="mt-1 max-w-sm text-sm text-muted-foreground">
        Create your first case to upload a periapical radiograph and begin the
        AI-assisted review workflow.
      </p>
      <Button className="mt-6 gap-2" onClick={onCreateCase}>
        <PlusCircle className="h-4 w-4" />
        Create your first case
      </Button>
    </div>
  );
}
