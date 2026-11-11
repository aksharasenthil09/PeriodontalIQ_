import { Maximize, ZoomIn, ZoomOut } from "lucide-react";

import { Button } from "@/components/ui/button";

interface ImageViewerControlsProps {
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFitToView: () => void;
  disabled?: boolean;
}

/** Display-only viewer controls. The uploaded file is never modified. */
export function ImageViewerControls({
  zoom,
  onZoomIn,
  onZoomOut,
  onFitToView,
  disabled,
}: ImageViewerControlsProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onZoomIn}
        disabled={disabled}
      >
        <ZoomIn className="h-4 w-4" />
        Zoom In
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onZoomOut}
        disabled={disabled}
      >
        <ZoomOut className="h-4 w-4" />
        Zoom Out
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onFitToView}
        disabled={disabled}
      >
        <Maximize className="h-4 w-4" />
        Fit to View
      </Button>
      <span className="text-xs font-medium text-muted-foreground">
        Zoom: {Math.round(zoom * 100)}%
      </span>
    </div>
  );
}
