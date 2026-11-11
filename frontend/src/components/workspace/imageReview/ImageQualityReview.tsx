import { useEffect, useState } from "react";
import { FileImage } from "lucide-react";
import { toast } from "sonner";

import {
  EMPTY_QUALITY_CHECKS,
  getCaseById,
  saveImageReview,
  type CaseRecord,
  type QualityChecks,
  type ReviewOrientation,
} from "@/data/caseStore";
import { ImageViewerControls } from "./ImageViewerControls";
import { OrientationControl } from "./OrientationControl";
import { QualityChecklist } from "./QualityChecklist";
import { ImageReviewActions } from "./ImageReviewActions";

const ZOOM_STEP = 0.25;
const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;

const NEXT_ORIENTATION: Record<ReviewOrientation, ReviewOrientation> = {
  0: 90,
  90: 180,
  180: 270,
  270: 0,
};
const PREV_ORIENTATION: Record<ReviewOrientation, ReviewOrientation> = {
  0: 270,
  90: 0,
  180: 90,
  270: 180,
};

interface ImageQualityReviewProps {
  caseData: CaseRecord;
  onReturnToUpload: () => void;
}

/**
 * Phase B1 — dentist-controlled image quality & orientation review.
 * No image-quality model is connected; nothing on this panel is AI output.
 */
export function ImageQualityReview({
  caseData,
  onReturnToUpload,
}: ImageQualityReviewProps) {
  const { imageReview } = caseData;
  const [zoom, setZoom] = useState(1);
  const [orientation, setOrientation] = useState<ReviewOrientation>(
    imageReview.orientation,
  );
  const [checks, setChecks] = useState<QualityChecks>(
    imageReview.qualityChecks,
  );
  const [notSuitable, setNotSuitable] = useState(false);

  // Re-sync only when a different case is opened; local edits are preserved
  // for the case currently under review.
  const caseKey = caseData.caseId;
  useEffect(() => {
    const stored = getCaseById(caseKey);
    setZoom(1);
    setOrientation(stored?.imageReview.orientation ?? 0);
    setChecks(stored?.imageReview.qualityChecks ?? EMPTY_QUALITY_CHECKS);
    setNotSuitable(false);
  }, [caseKey]);


  const approved = imageReview.approved;
  const allChecked = Object.values(checks).every(Boolean);

  const handleToggle = (key: keyof QualityChecks, value: boolean) => {
    setChecks((prev) => ({ ...prev, [key]: value }));
  };

  const handleApprove = () => {
    saveImageReview(caseData.caseId, {
      orientation,
      qualityChecks: checks,
      approved: true,
    });
    setNotSuitable(false);
    toast("Image review saved.", {
      description:
        "Tooth detection is now ready. No analysis has been run yet.",
    });
  };

  const handleNotSuitable = () => {
    setNotSuitable(true);
    saveImageReview(caseData.caseId, {
      orientation,
      qualityChecks: checks,
      approved: false,
    });
  };

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
            Image Quality &amp; Orientation
          </h2>
          <p className="mt-1 text-sm text-card-foreground">
            Review the radiograph before starting tooth detection.
          </p>
        </div>
        {approved ? (
          <span className="rounded-full bg-stat-green px-3 py-1 text-xs font-semibold text-stat-green-strong">
            Reviewed &amp; Approved
          </span>
        ) : (
          <span className="rounded-full bg-stat-blue px-3 py-1 text-xs font-semibold text-stat-blue-strong">
            Awaiting Review
          </span>
        )}
      </div>

      <div className="mt-4 grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(260px,1fr)]">
        <div className="space-y-3">
          <div className="flex min-h-[380px] items-center justify-center overflow-hidden rounded-lg border border-border bg-[hsl(215_35%_10%)] p-4">
            {caseData.radiographUrl ? (
              <img
                src={caseData.radiographUrl}
                alt={`Periapical radiograph under review for case ${caseData.caseId}`}
                className="max-h-[480px] w-auto max-w-full object-contain transition-transform duration-200"
                style={{
                  transform: `rotate(${orientation}deg) scale(${zoom})`,
                }}
              />
            ) : (
              <div className="flex flex-col items-center gap-2 text-center">
                <FileImage className="h-6 w-6 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  No radiograph available for this case.
                </p>
              </div>
            )}
          </div>

          <ImageViewerControls
            zoom={zoom}
            disabled={!caseData.radiographUrl}
            onZoomIn={() =>
              setZoom((z) => Math.min(MAX_ZOOM, +(z + ZOOM_STEP).toFixed(2)))
            }
            onZoomOut={() =>
              setZoom((z) => Math.max(MIN_ZOOM, +(z - ZOOM_STEP).toFixed(2)))
            }
            onFitToView={() => setZoom(1)}
          />

          <OrientationControl
            orientation={orientation}
            disabled={!caseData.radiographUrl}
            onRotateLeft={() => setOrientation((o) => PREV_ORIENTATION[o])}
            onRotateRight={() => setOrientation((o) => NEXT_ORIENTATION[o])}
            onReset={() => setOrientation(0)}
          />

          <p className="text-xs text-muted-foreground">
            Viewer controls affect the on-screen display only. The uploaded file
            is not modified.
          </p>
        </div>

        <div className="space-y-5">
          <QualityChecklist checks={checks} onToggle={handleToggle} />
          <ImageReviewActions
            canApprove={allChecked && Boolean(caseData.radiographUrl)}
            approved={approved}
            notSuitable={notSuitable}
            onApprove={handleApprove}
            onMarkNotSuitable={handleNotSuitable}
            onReturnToUpload={onReturnToUpload}
          />
        </div>
      </div>
    </section>
  );
}
