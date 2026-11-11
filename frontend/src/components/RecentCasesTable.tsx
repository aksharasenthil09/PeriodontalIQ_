import { MoreHorizontal, Trash2 } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { CaseRecord } from "@/data/caseStore";
import type { CaseStatus } from "@/data/mockCases";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { isBackendManagedCase, patientIdOf, radiographDateOf } from "@/lib/caseSearch";

interface RecentCasesTableProps {
  cases: CaseRecord[];
  onViewCase?: (caseId: string) => void;
  onDeleteCase?: (caseId: string) => void;
}



const statusStyles: Record<CaseStatus, string> = {
  "Awaiting Upload": "bg-muted text-muted-foreground",
  "Awaiting AI Analysis": "bg-accent/10 text-accent",
  "AI Review": "bg-stat-blue-strong/15 text-stat-blue-strong",
  "Dentist Review": "bg-stat-amber-strong/15 text-stat-amber-strong",
  Completed: "bg-stat-green-strong/15 text-stat-green-strong",
};

function formatDate(ymd: string): string {
  const date = new Date(`${ymd}T00:00:00`);
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function RecentCasesTable({
  cases,
  onViewCase,
  onDeleteCase,
}: RecentCasesTableProps) {
  if (cases.length === 0) {
    return null;
  }

  return (
    <Table>
      <TableHeader>
        <TableRow className="bg-muted/60 hover:bg-muted/60">
          <TableHead className="w-[140px] rounded-l-lg">Case ID</TableHead>
          <TableHead>Patient ID</TableHead>
          <TableHead className="w-[160px]">Radiograph Date</TableHead>
          <TableHead className="w-[170px]">Review Status</TableHead>
          <TableHead className="w-[160px] rounded-r-lg text-right">Actions</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {cases.map((caseItem) => (
          <TableRow key={caseItem.id}>
            <TableCell className="font-medium text-card-foreground">
              {caseItem.caseId}
            </TableCell>
            <TableCell>
              {(() => {
                const pid = patientIdOf(caseItem);
                if (!pid) return <span className="text-muted-foreground">Unassigned</span>;
                return caseItem.patientIdVerified
                  ? <Link to={`/patients/${encodeURIComponent(pid)}`} className="font-mono text-primary underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm">{pid}</Link>
                  : <span className="font-mono text-muted-foreground" title="Patient ID not verified">{pid}</span>;
              })()}
            </TableCell>
            <TableCell className="text-muted-foreground">
              {(() => { const d = radiographDateOf(caseItem); return d ? formatDate(d) : "Not recorded"; })()}
            </TableCell>
            <TableCell>
              <Badge
                variant="outline"
                className={cn(
                  "rounded-full border-transparent px-2.5 py-0.5 text-xs font-medium",
                  statusStyles[caseItem.status],
                )}
              >
                {caseItem.status}
              </Badge>
            </TableCell>
            <TableCell className="text-right">
              <div className="flex items-center justify-end gap-1">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-lg border-primary/40 text-xs font-medium text-primary hover:bg-primary/5 hover:text-primary"
                  onClick={() => onViewCase?.(caseItem.caseId)}
                  aria-label={`View case ${caseItem.caseId}`}
                >
                  View Case
                </Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" aria-label={`More actions for ${caseItem.caseId}`}>
                      <MoreHorizontal className="h-4 w-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="w-56">
                    {isBackendManagedCase(caseItem.caseId) ? (
                      <DropdownMenuItem disabled className="flex-col items-start gap-0.5">
                        <span className="flex items-center gap-2"><Trash2 className="h-4 w-4" />Delete Case</span>
                        <span className="text-xs">Unavailable — this case is stored by the local AI service.</span>
                      </DropdownMenuItem>
                    ) : (
                      <DropdownMenuItem
                        className="gap-2 text-destructive focus:bg-destructive/10 focus:text-destructive"
                        onSelect={() => onDeleteCase?.(caseItem.caseId)}
                      >
                        <Trash2 className="h-4 w-4" />Delete Case
                      </DropdownMenuItem>
                    )}
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
