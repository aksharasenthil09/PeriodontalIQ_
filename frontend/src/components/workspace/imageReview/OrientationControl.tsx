import { RotateCcw, RotateCw, Undo2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { ReviewOrientation } from "@/data/caseStore";

interface OrientationControlProps {
  orientation: ReviewOrientation;
  onRotateLeft: () => void;
  onRotateRight: () => void;
  onReset: () => void;
  disabled?: boolean;
}

/**
 * Orientation is chosen by the dentist. No automatic orientation
 * classification is performed and no orientation is suggested as correct.
 */
export function OrientationControl({
  orientation,
  onRotateLeft,
  onRotateRight,
  onReset,
  disabled,
}: OrientationControlProps) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onRotateLeft}
        disabled={disabled}
      >
        <RotateCcw className="h-4 w-4" />
        Rotate Left 90°
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onRotateRight}
        disabled={disabled}
      >
        <RotateCw className="h-4 w-4" />
        Rotate Right 90°
      </Button>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="gap-1.5"
        onClick={onReset}
        disabled={disabled}
      >
        <Undo2 className="h-4 w-4" />
        Reset Orientation
      </Button>
      <span
        className="rounded-full bg-stat-blue px-3 py-1 text-xs font-semibold text-stat-blue-strong"
        aria-live="polite"
      >
        Orientation: {orientation}°
      </span>
    </div>
  );
}
