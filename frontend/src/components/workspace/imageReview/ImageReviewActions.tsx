import { CheckCircle2, Upload, XCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

interface ImageReviewActionsProps {
  canApprove: boolean;
  approved: boolean;
  notSuitable: boolean;
  onApprove: () => void;
  onMarkNotSuitable: () => void;
  onReturnToUpload: () => void;
}

export function ImageReviewActions({
  canApprove,
  approved,
  notSuitable,
  onApprove,
  onMarkNotSuitable,
  onReturnToUpload,
}: ImageReviewActionsProps) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          className="gap-2 bg-success text-success-foreground hover:bg-success/90"
          disabled={!canApprove || approved}
          onClick={onApprove}
        >
          <CheckCircle2 className="h-4 w-4" />
          {approved ? "Image Approved" : "Approve Image & Continue"}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="gap-2"
          onClick={onMarkNotSuitable}
        >
          <XCircle className="h-4 w-4" />
          Image Not Suitable
        </Button>
      </div>

      {!canApprove && !approved ? (
        <p className="text-xs text-muted-foreground">
          Confirm all checklist items to enable “Approve Image &amp; Continue”.
        </p>
      ) : null}

      {notSuitable ? (
        <div className="rounded-lg border border-border bg-muted/60 p-4">
          <p className="text-sm font-medium text-card-foreground">
            Please upload a clearer or correctly positioned radiograph before
            continuing.
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-3 gap-2"
            onClick={onReturnToUpload}
          >
            <Upload className="h-4 w-4" />
            Return to Upload
          </Button>
        </div>
      ) : null}
    </div>
  );
}
