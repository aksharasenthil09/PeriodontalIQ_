import { radiographDateOf } from "@/lib/caseSearch";
import { liveCaseUrl } from "@/lib/liveCaseNavigation";
import { patientIdIssue, validatePatientHistory, type PatientCaseHistory } from "@/lib/livePatients";

/** Proposed backend snapshots only. Never accepts browser case records or infers visits from dates. */
export function patientRecord(raw: unknown, patientId: string) {
  if (patientIdIssue(patientId)) return null;
  const history = validatePatientHistory(raw, patientId);
  if (!history || history.patient.permanent !== true) return null;
  const visits = [...history.visits].sort((a, b) => {
    const da = radiographDateOf({ caseId: "", radiographDate: a.visit_date });
    const db = radiographDateOf({ caseId: "", radiographDate: b.visit_date });
    if (da === db) return a.visit_id.localeCompare(b.visit_id);
    if (!da) return 1;
    if (!db) return -1;
    return db.localeCompare(da);
  });
  const dates = visits.flatMap((v) => v.visit_date ? [v.visit_date] : []).sort();
  return { history, visits, visitCount: visits.length, caseCount: visits.reduce((n, v) => n + v.cases.length, 0), earliestDate: dates[0] ?? null, latestDate: dates[dates.length - 1] ?? null };
}

export function newVisitNavigation(patientId: string) {
  if (patientIdIssue(patientId)) return null;
  return { pathname: "/new-case", search: `?patient=${encodeURIComponent(patientId)}`, state: { patientId, patientRecordVisit: true } };
}

/** State and URL must agree; navigation is never proof of backend verification. */
export function newVisitPatient(state: unknown, queryId: string | null): string | null {
  if (!state || typeof state !== "object" || !("patientRecordVisit" in state) || state.patientRecordVisit !== true || !("patientId" in state) || typeof state.patientId !== "string") return null;
  return state.patientId === queryId && !patientIdIssue(state.patientId) ? state.patientId : null;
}

export function patientCaseDestination(history: PatientCaseHistory, caseId: string): string | null {
  const record = patientRecord(history, history.patient.patient_id);
  const c = record?.visits.flatMap((v) => v.cases).find((c) => c.case_id === caseId);
  if (!c || !c.radiograph_available || !/^api_[a-zA-Z0-9]+$/.test(c.case_id)) return null;
  return liveCaseUrl(c.case_id);
}

/** Future selection requires backend-verified anatomical mapping, not image-side equivalence. */
export interface PatientComparisonSelection {
  toothId: string;
  rootId: string | null;
  anatomicalSiteId: string;
  orientationAndSiteMappingVerified: boolean;
  radiographDate: string;
  approvedReportVersion: number;
  boneLossPercentage: number;
  measurementMethod: string;
  validityStatus: string;
}