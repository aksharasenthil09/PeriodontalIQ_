import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import type { QualityChecks } from "@/data/caseStore";

const QUALITY_CHECK_ITEMS: Array<{
  key: keyof QualityChecks;
  label: string;
}> = [
  { key: "imageVisible", label: "Radiograph is clearly visible" },
  { key: "teethVisible", label: "Teeth are sufficiently visible" },
  { key: "rootsVisible", label: "Root regions are visible" },
  { key: "orientationAcceptable", label: "Radiograph orientation is acceptable" },
  {
    key: "suitableForSegmentation",
    label: "Image is suitable for tooth segmentation",
  },
];

interface QualityChecklistProps {
  checks: QualityChecks;
  onToggle: (key: keyof QualityChecks, value: boolean) => void;
  disabled?: boolean;
}

/** Manual dentist review items. These are not AI findings. */
export function QualityChecklist({
  checks,
  onToggle,
  disabled,
}: QualityChecklistProps) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-card-foreground">
        Dentist Review Checklist
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Confirm each item manually. No automated image-quality assessment is
        performed.
      </p>
      <ul className="mt-3 space-y-2.5">
        {QUALITY_CHECK_ITEMS.map((item) => (
          <li key={item.key} className="flex items-start gap-2.5">
            <Checkbox
              id={`quality-${item.key}`}
              checked={checks[item.key]}
              disabled={disabled}
              onCheckedChange={(value) => onToggle(item.key, value === true)}
            />
            <Label
              htmlFor={`quality-${item.key}`}
              className="cursor-pointer text-sm font-normal leading-5 text-card-foreground"
            >
              {item.label}
            </Label>
          </li>
        ))}
      </ul>
    </div>
  );
}
