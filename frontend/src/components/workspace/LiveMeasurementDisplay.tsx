import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { measurementFor, type PythonMeasurement, type ValidatedMeasurementSet } from "@/lib/liveMeasurements";

const approvalLabel = (measurement?: PythonMeasurement) => measurement?.backend_approval_status === "approved" ? "Backend approved" : measurement?.backend_approval_status === "needs_correction" ? "Needs correction" : "Not approved";
export function LiveMeasurementDetails({ toothId, measurements }: { toothId: string; measurements: ValidatedMeasurementSet }) {
  const warnings = measurements.warnings.filter(warning => !warning.toothId || warning.toothId === toothId);
  return <section aria-label={`Tooth ${toothId} measurements`} className="space-y-3">
    <h3 className="text-sm font-semibold">Tooth {toothId} · Bone-level measurements</h3>
    {(["image_left", "image_right"] as const).map(side => {
      const item = measurementFor(measurements, toothId, side);
      return <div key={side} className="space-y-2 border-b pb-3 text-xs"><p className="font-medium">{side === "image_left" ? "Image Left" : "Image Right"}</p>
        {!item && <p className="text-muted-foreground">Awaiting validated Python measurement</p>}
        <dl className="space-y-1">{[["CEJ → bone level", item ? `${item.cej_to_bone_level_distance.toFixed(2)} ${item.distance_unit}` : "Pending"], ["CEJ → root apex", item ? `${item.cej_to_root_apex_distance.toFixed(2)} ${item.distance_unit}` : "Pending"], ["Bone loss", item ? `${item.bone_loss_percentage.toFixed(2)}%` : "Pending"], ["Calculation status", item ? "Validated Python result" : "Pending"], ["Dentist approval", approvalLabel(item)]].map(([label, value]) => <div key={label} className="flex flex-wrap justify-between gap-1"><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        {item && <p className="break-words text-muted-foreground">Root {item.root_id} · Measurement revision {item.measurement_revision}</p>}
      </div>;
    })}
    {!!warnings.length && <ul role="status" className="list-disc space-y-1 pl-4 text-xs text-destructive">{warnings.map((warning, index) => <li key={index}>{warning.message}</li>)}</ul>}
  </section>;
}

export function LiveMeasurementTable({ toothIds, selected, measurements, onSelect }: { toothIds: string[]; selected: string | null; measurements: ValidatedMeasurementSet; onSelect: (id: string) => void }) {
  return <section aria-label="Case measurement summary" className="space-y-3 border-t pt-4">
    <h2 className="font-semibold">Bone-Loss Measurement Summary</h2>
    <div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead className="border-b text-xs text-muted-foreground"><tr>{["Tooth", "Image Left", "Image Right", "Validation status", "Review status"].map(label => <th key={label} className="px-3 py-2 font-medium">{label}</th>)}</tr></thead>
      <tbody>{toothIds.map(id => { const left = measurementFor(measurements, id, "image_left"); const right = measurementFor(measurements, id, "image_right"); const warnings = measurements.warnings.some(w => !w.toothId || w.toothId === id); return <tr key={id} className={selected === id ? "border-b bg-muted" : "border-b"}><td className="px-3 py-2"><Button size="sm" variant="ghost" aria-label={`Inspect tooth ${id}`} onClick={() => onSelect(id)}>{id}</Button></td><td className="px-3 py-2">{left ? `${left.bone_loss_percentage.toFixed(2)}%` : "Pending"}</td><td className="px-3 py-2">{right ? `${right.bone_loss_percentage.toFixed(2)}%` : "Pending"}</td><td className="px-3 py-2"><Badge variant="outline">{warnings ? "Needs validation" : left && right ? "Validated" : "Pending"}</Badge></td><td className="px-3 py-2">{left?.backend_approval_status === "approved" && right?.backend_approval_status === "approved" ? "Backend approved" : "Not approved"}</td></tr>; })}</tbody></table></div>
    {!!measurements.warnings.length && <details className="text-xs"><summary className="cursor-pointer font-medium">Measurement validation warnings ({measurements.warnings.length})</summary><ul className="list-disc space-y-1 pt-2 pl-4 text-destructive">{measurements.warnings.map((warning, index) => <li key={index}>{warning.toothId ? `Tooth ${warning.toothId}: ` : ""}{warning.message}</li>)}</ul></details>}
  </section>;
}

export function LiveMeasurementGeometry({ measurements, selected }: { measurements: ValidatedMeasurementSet; selected: string | null }) {
  return <g aria-label="Validated measurement geometry" pointerEvents="none">{measurements.measurements.filter(item => !selected || item.tooth_id === selected).map(item => <g key={`${item.tooth_id}_${item.image_side}_${item.measurement_revision}`}>
    <line x1={item.geometry.cej.x} y1={item.geometry.cej.y} x2={item.geometry.root_apex.x} y2={item.geometry.root_apex.y} stroke="hsl(var(--live-case-apex))" strokeDasharray="7 4" strokeWidth={2} vectorEffect="non-scaling-stroke"><title>CEJ-to-root-apex reference · {item.tooth_id} · {item.image_side}</title></line>
    <line x1={item.geometry.cej.x} y1={item.geometry.cej.y} x2={item.geometry.bone_level.x} y2={item.geometry.bone_level.y} stroke="hsl(var(--live-case-crest))" strokeWidth={3} vectorEffect="non-scaling-stroke"><title>CEJ-to-bone-level measurement · {item.tooth_id} · {item.image_side}</title></line>
  </g>)}</g>;
}

export function LiveMeasurementLegend() {
  return <div aria-label="Measurement geometry legend" className="flex flex-wrap gap-x-4 gap-y-1 pt-2 text-xs text-muted-foreground"><span className="flex items-center gap-2"><svg width="24" height="8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="hsl(var(--live-case-crest))" strokeWidth="3" /></svg>CEJ → bone level</span><span className="flex items-center gap-2"><svg width="24" height="8" aria-hidden="true"><line x1="0" y1="4" x2="24" y2="4" stroke="hsl(var(--live-case-apex))" strokeWidth="2" strokeDasharray="5 3" /></svg>CEJ → root apex</span></div>;
}