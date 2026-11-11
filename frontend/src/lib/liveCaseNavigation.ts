export function liveCaseLocation(search: string) {
  const params = new URLSearchParams(search);
  return { caseId: params.get("case") ?? "", draftId: params.get("draft") || null };
}

export function liveCaseUrl(caseId: string, draftId?: string) {
  const params = new URLSearchParams({ case: caseId });
  if (draftId) params.set("draft", draftId);
  return `/live-case?${params}`;
}

export function hasUnsavedLiveChanges(changes: { movements: boolean; unsupported: boolean; dentistReview: boolean; imageQuality: boolean }) {
  return changes.movements || changes.unsupported || changes.dentistReview || changes.imageQuality;
}

export function protectLiveUnload(event: { preventDefault(): void; returnValue: string }, dirty: boolean) {
  if (!dirty) return;
  event.preventDefault(); event.returnValue = "";
}

export function inferenceCaseId(payload: unknown, previousCaseId: string): string {
  if (!payload || typeof payload !== "object" || !("caseId" in payload) || typeof payload.caseId !== "string" || !payload.caseId || payload.caseId === previousCaseId) throw new Error("A separate case ID is required for the prepared working image. Existing predictions and reviews were preserved.");
  return payload.caseId;
}

export class LiveCaseRequestScope {
  readonly controller = new AbortController();
  constructor(readonly caseId: string) {}
  active(caseId = this.caseId) { return !this.controller.signal.aborted && caseId === this.caseId; }
  cancel() { this.controller.abort(); }
}