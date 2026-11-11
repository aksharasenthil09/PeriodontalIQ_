import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { DEMO_CASES, type DemoCaseKey } from "@/data/demoResults";

interface Props {
  value: DemoCaseKey;
  onChange: (key: DemoCaseKey) => void;
}

/** Choose which bundled DenPAR demonstration X-ray to review. */
export function DemoCaseSelector({ value, onChange }: Props) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-medium text-muted-foreground">Demo case</span>
      <Select value={value} onValueChange={(v) => onChange(v as DemoCaseKey)}>
        <SelectTrigger className="h-9 w-[300px] bg-card" aria-label="Demo case">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {DEMO_CASES.map((c) => (
            <SelectItem key={c.key} value={c.key}>{c.label}</SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
