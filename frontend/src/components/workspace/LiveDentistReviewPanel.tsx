import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Checkbox } from "@/components/ui/checkbox";
import { LiveMeasurementDetails } from "./LiveMeasurementDisplay";
import type { ValidatedMeasurementSet } from "@/lib/liveMeasurements";
import type { LiveLandmark } from "@/lib/liveLandmarkEditor";
import type { LandmarkAssociation } from "@/lib/liveLandmarkAssociations";
import { approvalIssues, completionIssues, sessionReviewLabel, stageStatus, type ReviewAction, type ReviewRequirements, type ReviewStage, type SessionReview } from "@/lib/liveDentistReview";

type Props = {
  teeth: { toothId: string; confidence: number }[];
  selected: string | null;
  points: LiveLandmark[];
  associations: Record<string, LandmarkAssociation>;
  review: SessionReview;
  requirements: Record<string, ReviewRequirements>;
  measurements: ValidatedMeasurementSet;
  hiddenMasks: string[];
  masksVisible: boolean;
  disabled: boolean;
  onMaskVisibility: (toothId: string, visible: boolean) => void;
  onAction: (action: ReviewAction) => void;
};
const stageLabels: Record<ReviewStage, string> = { mask: "Tooth mask", landmarks: "Landmarks", measurement: "Measurement" };

export function LiveDentistReviewPanel(props: Props) {
  const { teeth, selected, review, requirements, disabled, onAction } = props;
  const tooth = teeth.find(item => item.toothId === selected);
  const required = tooth ? requirements[tooth.toothId] : undefined;
  const outstanding = completionIssues(review, teeth.map(t => t.toothId), requirements, false);
  const count = (stage: ReviewStage) => teeth.filter(t => stageStatus(review, t.toothId, stage, requirements[t.toothId]) === "Approved").length;
  const correctionCount = teeth.filter(t => Object.values(review.teeth[t.toothId] ?? {}).includes("Needs Correction")).length;
  function controls(stage: ReviewStage) {
    if (!tooth || !required) return null;
    const issues = approvalIssues(review, tooth.toothId, stage, required);
    const status = stageStatus(review, tooth.toothId, stage, required);
    return <div className="space-y-2">
      <Badge variant={status === "Approved" ? "secondary" : "outline"}>{sessionReviewLabel(status)}</Badge>
      <div className="flex flex-col gap-2">
        <Button size="sm" variant="outline" disabled={disabled} onClick={() => onAction({ type: "correct", toothId: tooth.toothId, stage })}>Mark Needs Correction</Button>
        <Button size="sm" variant="outline" disabled={disabled || status !== "Needs Correction"} onClick={() => onAction({ type: "clearCorrection", toothId: tooth.toothId, stage })}>Clear Correction Flag</Button>
        <Button size="sm" disabled={disabled || !!issues.length || status === "Approved"} onClick={() => onAction({ type: "approve", toothId: tooth.toothId, stage })}>{stage === "mask" ? "Approve Tooth Mask — Session Only" : stage === "landmarks" ? "Mark Landmarks Reviewed — Session Only" : "Approve Measurement"}</Button>
        <Button size="sm" variant="ghost" disabled={disabled || status !== "Approved"} onClick={() => onAction({ type: "revoke", toothId: tooth.toothId, stage })}>{stage === "mask" ? "Revoke Mask Approval — Session Only" : stage === "landmarks" ? "Revoke Landmark Session Review" : "Revoke Measurement Approval"}</Button>
      </div>
      {stage === "mask" && <p role="note" className="text-xs text-muted-foreground">Clearing the flag does not repair the mask. Polygon editing is unavailable here; resolve any underlying mask issue before accepting it for session review.</p>}
      {!!issues.length && <ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{issues.map(issue => <li key={issue}>{issue}</li>)}</ul>}
    </div>;
  }
  const points = props.points.filter(point => point.toothId === selected);
  return <section aria-label="Dentist session review" className="border-t pt-3 space-y-3">
    <h2 className="font-semibold">Dentist Review</h2>
    <p className="text-xs font-medium text-destructive">Session Review — Not Persisted</p>
    <p className="text-xs text-muted-foreground">Persisted Approval Unavailable · Pending Backend Approval</p>
    <Tabs defaultValue="mask" className="min-w-0">
      <TabsList className="grid h-auto w-full grid-cols-2 gap-1"><TabsTrigger value="mask">Masks</TabsTrigger><TabsTrigger value="landmarks">Landmarks</TabsTrigger><TabsTrigger value="measurement">Measurements</TabsTrigger><TabsTrigger value="final">Final Case</TabsTrigger></TabsList>
      {tooth && required && <div className="mt-3 space-y-1"><p className="text-sm font-medium">Tooth {tooth.toothId}</p>{(["mask", "landmarks", "measurement"] as const).map(stage => <div key={stage} className="flex flex-wrap justify-between gap-1 text-xs"><span>{stageLabels[stage]}</span><span>{sessionReviewLabel(stageStatus(review, tooth.toothId, stage, required))}</span></div>)}<p className="flex justify-between gap-1 text-xs"><span>Final case review</span><span>Not Reviewed</span></p></div>}
      {!tooth && <p className="mt-3 text-xs text-muted-foreground">Case summary · {teeth.length} detected teeth</p>}
      <TabsContent value="mask" className="space-y-3">
        {tooth ? <><p className="text-xs">Model 1 confidence: {Number.isFinite(tooth.confidence) ? `${(tooth.confidence * 100).toFixed(1)}%` : "Unavailable"}</p><label className="flex items-center gap-2 text-xs"><Checkbox checked={!props.hiddenMasks.includes(tooth.toothId)} onCheckedChange={checked => props.onMaskVisibility(tooth.toothId, checked === true)} />Mask overlay visibility</label>{!props.masksVisible && <p className="text-xs text-muted-foreground">All mask overlays are currently hidden.</p>}{controls("mask")}</> : <p className="text-xs">Masks reviewed in current session: {count("mask")} / {teeth.length}</p>}
      </TabsContent>
      <TabsContent value="landmarks" className="space-y-3">
        {tooth ? <><div className="space-y-2 text-xs">{(["cej", "apex", "crest"] as const).map(kind => <p key={kind}>{kind === "cej" ? "CEJ" : kind === "apex" ? "Root-apex" : "Bone-level"}: {points.filter(point => point.kind === kind).length} available</p>)}<details><summary className="cursor-pointer">Tooth / root / image-side associations</summary><div className="space-y-2 pt-2">{points.map(point => { const association = props.associations[point.id]; return <p key={point.id} className="break-words">{point.kind} · {association?.toothId || "Unassigned tooth"} · Root {association?.rootId ?? "Unassigned"} · {association?.imageSide ?? "Unassigned side"} · {association?.confirmationStatus === "association_confirmed" ? "Association confirmed" : "Unconfirmed"}</p>; })}</div></details></div>{controls("landmarks")}</> : <p className="text-xs">Landmarks reviewed in current session: {count("landmarks")} / {teeth.length}</p>}
      </TabsContent>
      <TabsContent value="measurement" className="space-y-3">{tooth ? <><LiveMeasurementDetails toothId={tooth.toothId} measurements={props.measurements} />{controls("measurement")}</> : <p className="text-xs text-muted-foreground">Awaiting validated Python measurement</p>}</TabsContent>
      <TabsContent value="final" className="space-y-3"><dl className="space-y-1 text-xs">{[["Total detected teeth", teeth.length], ["Masks reviewed in current session", count("mask")], ["Landmarks reviewed in current session", count("landmarks")], ["Measurement session decisions", count("measurement")], ["Teeth requiring correction", correctionCount], ["Unresolved warnings", Object.values(requirements).reduce((total, item) => total + item.landmarkIssues.length, 0)]].map(([label, value]) => <div key={label} className="flex justify-between gap-2"><dt>{label}</dt><dd>{value}</dd></div>)}</dl><Button size="sm" className="w-full" disabled={disabled || !!outstanding.length} onClick={() => onAction({ type: "complete", toothIds: teeth.map(t => t.toothId) })}>Complete Case Review</Button><p className="text-xs font-medium">Outstanding requirements</p><ul className="list-disc space-y-1 pl-4 text-xs text-muted-foreground">{outstanding.map(issue => <li key={issue}>{issue}</li>)}</ul></TabsContent>
    </Tabs>
  </section>;
}