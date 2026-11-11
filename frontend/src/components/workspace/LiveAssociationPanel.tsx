import { Button } from "@/components/ui/button";
import type { LiveLandmark } from "@/lib/liveLandmarkEditor";
import type { AssociationWarning, LandmarkAssociation, ReviewRoot } from "@/lib/liveLandmarkAssociations";

interface Props {
  point: LiveLandmark;
  association: LandmarkAssociation;
  toothIds: string[];
  roots: ReviewRoot[];
  disabled: boolean;
  warnings: AssociationWarning[];
  onChange: (association: LandmarkAssociation) => void;
  proposalDetail?: { associationSource: string; resolution: string; reason: string | null };
}

export function LiveAssociationPanel({ point, association, toothIds, roots, disabled, proposalDetail, onChange }: Props) {
  return <section className="border-t pt-3 space-y-2" aria-label="Landmark information">
    <p className="text-xs">{point.kind.toUpperCase()} · Tooth {association.toothId} · X {point.x.toFixed(2)} · Y {point.y.toFixed(2)}</p>
    <p className="text-xs">{proposalDetail?.reason ?? proposalDetail?.resolution ?? "Updating proposal"}. Included in case-wide approval.</p>
    <details key={point.id}>
      <summary className="cursor-pointer text-xs">Optional association correction</summary>
      <p className="my-2 text-xs">Use only to correct an incorrect or ambiguous proposal. No individual confirmation is needed.</p>
      <p className="text-xs">Tooth</p>
      <div className="flex flex-wrap gap-1">{toothIds.map(id => <Button key={id} size="sm" variant={association.toothId === id ? "default" : "outline"} disabled={disabled} onClick={() => onChange({ ...association, toothId: id, rootId: null })}>{id}</Button>)}</div>
      {point.kind !== "apex" && <>
        <p className="mt-2 text-xs">Image side</p>
        <div className="flex gap-1">{(["image_left", "image_right"] as const).map(side => <Button key={side} size="sm" variant={association.imageSide === side ? "default" : "outline"} disabled={disabled} onClick={() => onChange({ ...association, imageSide: side })}>{side === "image_left" ? "Image-left" : "Image-right"}</Button>)}</div>
      </>}
      <p className="mt-2 text-xs">Apex candidate association</p>
      <div className="flex flex-wrap gap-1">{roots.filter(root => root.toothId === association.toothId).map(root => <Button key={String(root.rootId)} size="sm" variant={association.rootId === root.rootId ? "default" : "outline"} disabled={disabled} onClick={() => onChange({ ...association, rootId: root.rootId })}>{root.label}</Button>)}</div>
      <p className="mt-2 text-xs">Apex candidate IDs describe measurement associations, not anatomical root count.</p>
    </details>
  </section>;
}
