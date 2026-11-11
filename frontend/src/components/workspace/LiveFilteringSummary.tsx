export type AssociationFiltering = { version: string; enabled: boolean; reviewedProposalHash: string;
  teeth: Array<{ toothId: string; excludedApexIds: string[];
    candidateEvidence: Array<{ landmarkId: string; excluded: boolean; reason: string;
      ownMaskDistance?: number; neighbours: Array<{ toothId: string; apexId: string; maskDistance: number; apexDistance: number }> }> }> };

export function LiveFilteringSummary({ ready, filtering }: { ready: boolean; filtering?: AssociationFiltering }) {
  if (!ready || !filtering?.enabled) return null;
  return <>{filtering.teeth.flatMap(t => t.candidateEvidence.filter(c => c.excluded).map(c =>
    <p key={c.landmarkId} role="status" className="text-xs" data-excluded-apex-id={c.landmarkId}>
      Tooth {t.toothId} · apex_{c.landmarkId.split("_apex_").pop()}: proposed exclusion from root association only. {c.reason}.
      {c.ownMaskDistance !== undefined && ` Own-mask distance ${c.ownMaskDistance.toFixed(2)} px.`}
      {c.neighbours.map(n => ` Neighbour tooth ${n.toothId}, candidate ${n.apexId}: mask ${n.maskDistance.toFixed(2)} px, apex ${n.apexDistance.toFixed(2)} px.`).join("")}
      {" Original point retained for inspection and correction. Approve & Continue accepts this association exclusion with the case."}
    </p>))}</>;
}
