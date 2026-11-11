import { Button } from "@/components/ui/button";
import type { QualityAssessment, SessionQualityReview, TechnicalImageMetadata } from "@/lib/liveImageQuality";

export function LiveImageQualityPanel({ technical, assessment, review, disabled, onDecision }: { technical: TechnicalImageMetadata; assessment: QualityAssessment; review: SessionQualityReview; disabled: boolean; onDecision: (action: "accept" | "flag" | "clear") => void }) {
  return <section aria-label="Image Quality" className="space-y-3 border-y py-4">
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-semibold">Image Quality</h2><span className="text-xs text-muted-foreground">Session Review — Not Persisted</span></div>
    <dl className="grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">{[["Working-image dimensions", technical.dimensions], ["Image format", technical.format], ["Preparation rotation", technical.rotation], ["Assessment status", assessment.status]].map(([label, value]) => <div key={label}><dt className="text-xs text-muted-foreground">{label}</dt><dd className="break-words font-medium">{value}</dd></div>)}</dl>
    <p className="text-xs text-muted-foreground">Technical image information is not a clinical quality assessment.</p>
    {assessment.status === "Assessment Unavailable" && <p className="text-sm">Automated image-quality assessment unavailable</p>}
    {assessment.findings.map((finding, index) => <p key={index} className="text-sm">{finding}</p>)}
    {[...technical.warnings, ...assessment.warnings].map((warning, index) => <p key={index} className="text-sm text-destructive">{warning}</p>)}
    <p className="text-sm">Dentist quality-review status: <strong>{review.decision}</strong></p>
    <div className="flex flex-wrap gap-2"><Button size="sm" variant="outline" disabled={disabled} aria-pressed={review.decision === "Accepted for Research Review"} onClick={() => onDecision("accept")}>Accept Image for Review</Button><Button size="sm" variant="outline" disabled={disabled} aria-pressed={review.decision === "Image Quality Concern"} onClick={() => onDecision("flag")}>Flag Image Quality Concern</Button><Button size="sm" variant="ghost" disabled={disabled || review.decision === "Not Reviewed"} onClick={() => onDecision("clear")}>Clear Quality Decision</Button></div>
    <p className="text-xs text-muted-foreground">Acceptance permits research review only; it does not validate AI predictions or approve masks, landmarks, or measurements.</p>
    {review.reconsider && <p role="status" className="text-sm text-destructive">Quality decision or preparation changed. Reconsider masks, landmarks, measurements, and final case review. Existing session decisions have not been overridden.</p>}
  </section>;
}