import { useMemo, useState } from "react";
import { ChevronDown, ClipboardList } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  ALL_TEETH, NOT_CONNECTED_MESSAGE, NO_REVIEWED_MESSAGE, acceptResults, compareResults, displayPercent, filterOptions, filterTeeth,
  formatPp, hasReviewedMeasurements, radiographStatusLabel, sortRadiographs, toothLabel, toothStatusLabel, type PatientBoneLossResults,
} from "@/lib/boneLossResults";

const Note = ({ children }: { children: React.ReactNode }) => <p role="status" className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-sm text-muted-foreground">{children}</p>;

/** `data` must come from the backend; null means none supplied. Nothing is fetched or stored here. */
export function BoneLossResults({ data, patientId, backendAvailable }: { data: PatientBoneLossResults | null; patientId: string; backendAvailable: boolean }) {
  const ok = useMemo(() => acceptResults(data, patientId), [data, patientId]);
  const radiographs = useMemo(() => sortRadiographs(ok?.radiographs ?? []), [ok]);
  const [filter, setFilter] = useState(ALL_TEETH);
  const options = filterOptions(radiographs);
  const cmp = useMemo(() => compareResults(ok, patientId, filter), [ok, patientId, filter]);

  const header = <div className="flex items-center gap-2"><ClipboardList className="h-5 w-5 text-accent" /><h2 className="text-lg font-semibold text-foreground">Bone-Loss Results</h2></div>;
  if (!backendAvailable) return <div className="space-y-4">{header}<Note>{NOT_CONNECTED_MESSAGE}</Note></div>;
  if (!ok || !radiographs.length) return <div className="space-y-4">{header}<Note>{NO_REVIEWED_MESSAGE}</Note></div>;

  const shown = radiographs.map((r) => ({ r, teeth: filterTeeth(r, filter) })).filter((x) => filter === ALL_TEETH || x.teeth.length);

  return <div className="space-y-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      {header}
      <label className="flex flex-col gap-1.5 text-xs font-medium text-muted-foreground">Tooth Number
        <Select value={filter} onValueChange={setFilter}><SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value={ALL_TEETH}>All Teeth</SelectItem>{options.map((o) => <SelectItem key={o} value={o}>Tooth {o}</SelectItem>)}</SelectContent></Select>
      </label>
    </div>
    {!hasReviewedMeasurements(ok) && <Note>{NO_REVIEWED_MESSAGE}</Note>}
    {!shown.length && <Note>No radiographs contain a verified tooth {filter}.</Note>}

    <div className="space-y-3">{shown.map(({ r, teeth }, i) => (
      <Collapsible key={`${r.case_id}-${r.report_version ?? "none"}`} defaultOpen={i === 0} className="rounded-lg border border-border bg-card shadow-card">
        <CollapsibleTrigger className="group flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
          <span className="font-semibold text-foreground">{r.radiograph_date || "Date not recorded"}</span>
          <span className="text-muted-foreground">Case {r.case_id}</span>
          <Badge variant={r.review_status === "validated" ? "default" : "secondary"}>{radiographStatusLabel[r.review_status] ?? r.review_status}</Badge>
          <span className="ml-auto text-xs text-muted-foreground">{teeth.length} {teeth.length === 1 ? "tooth" : "teeth"}</span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-data-[state=open]:rotate-180" />
        </CollapsibleTrigger>
        <CollapsibleContent className="overflow-x-auto border-t border-border">
          {teeth.length ? <Table><TableHeader><TableRow><TableHead>Tooth Number</TableHead><TableHead>Root</TableHead><TableHead>Image Left Bone Loss (%)</TableHead><TableHead>Image Right Bone Loss (%)</TableHead><TableHead>Review Status</TableHead></TableRow></TableHeader>
            <TableBody>{teeth.map((t, j) => <TableRow key={`${t.tooth_id}-${t.root_id ?? ""}-${j}`}>
              <TableCell className="font-medium">{toothLabel(t)}</TableCell><TableCell>{t.root_id ?? "—"}</TableCell>
              <TableCell>{displayPercent(r, t, "left")}</TableCell><TableCell>{displayPercent(r, t, "right")}</TableCell>
              <TableCell className="text-muted-foreground">{toothStatusLabel(r, t)}</TableCell></TableRow>)}</TableBody></Table>
            : <p className="px-4 py-3 text-sm text-muted-foreground">No analyzed teeth were reported for this radiograph.</p>}
        </CollapsibleContent>
      </Collapsible>))}</div>

    <section className="space-y-3">
      <h3 className="text-base font-semibold text-foreground">Bone-Loss Comparison</h3>
      {cmp.rows.length ? <div className="overflow-x-auto rounded-lg border border-border bg-card"><Table><TableHeader><TableRow><TableHead>Tooth Number</TableHead><TableHead>Anatomical Site</TableHead><TableHead>Baseline Date</TableHead><TableHead>Baseline (%)</TableHead><TableHead>Latest Date</TableHead><TableHead>Latest (%)</TableHead><TableHead>Change</TableHead></TableRow></TableHeader>
        <TableBody>{cmp.rows.map((c) => <TableRow key={`${c.toothNumber}-${c.rootId}-${c.site}`}>
          <TableCell className="font-medium">{c.toothNumber}</TableCell><TableCell className="capitalize">{c.rootId ? `Root ${c.rootId} · ` : ""}{c.site}</TableCell>
          <TableCell>{c.baseline.date}</TableCell><TableCell>{c.baseline.value.toFixed(2)}%</TableCell><TableCell>{c.latest.date}</TableCell><TableCell>{c.latest.value.toFixed(2)}%</TableCell>
          <TableCell>{formatPp(c.change)}</TableCell></TableRow>)}</TableBody></Table></div>
        : <Note>No valid comparison is available. Changes are shown only for the same verified tooth, root and site, measured with the same method and dentist-reviewed on two different dates.</Note>}
      <p className="text-xs text-muted-foreground">Change is shown in percentage points (latest minus baseline) and is not a diagnosis of disease progression.</p>
      {!!cmp.notes.length && <ul className="list-disc space-y-1 pl-5 text-xs text-muted-foreground">{cmp.notes.map((n) => <li key={n}>{n}</li>)}</ul>}
    </section>
  </div>;
}
