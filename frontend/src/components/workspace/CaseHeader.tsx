import { Badge } from "@/components/ui/badge";
import type { CaseRecord } from "@/data/caseStore";

interface CaseHeaderProps {
  caseData: CaseRecord;
}

export function CaseHeader({ caseData }: CaseHeaderProps) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-muted-foreground">
          Case Workspace
        </p>
        <h1 className="mt-1 text-2xl font-bold tracking-tight text-foreground">
          {caseData.caseId}
        </h1>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Badge
          variant="outline"
          className="rounded-full border-transparent bg-stat-blue px-3 py-1 text-xs font-medium text-stat-blue-strong"
        >
          {caseData.radiographType}
        </Badge>
        <Badge
          variant="outline"
          className="rounded-full border-transparent bg-stat-amber px-3 py-1 text-xs font-medium text-stat-amber-strong"
        >
          {caseData.status}
        </Badge>
      </div>
    </div>
  );
}
