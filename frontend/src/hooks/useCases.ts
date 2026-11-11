import { useEffect, useState } from "react";

import {
  getCaseById,
  getCaseSummary,
  listCases,
  subscribeToCases,
  type CaseRecord,
  type CaseSummary,
} from "@/data/caseStore";

/** Subscribes UI to the centralized case repository. */
export function useCases(): { cases: CaseRecord[]; summary: CaseSummary } {
  const [snapshot, setSnapshot] = useState(() => ({
    cases: listCases(),
    summary: getCaseSummary(),
  }));

  useEffect(() => {
    const update = () =>
      setSnapshot({ cases: listCases(), summary: getCaseSummary() });
    update();
    return subscribeToCases(update);
  }, []);

  return snapshot;
}

/** Subscribes UI to a single case in the centralized repository. */
export function useCase(caseId: string | undefined): CaseRecord | undefined {
  const [record, setRecord] = useState(() =>
    caseId ? getCaseById(caseId) : undefined,
  );

  useEffect(() => {
    const update = () => setRecord(caseId ? getCaseById(caseId) : undefined);
    update();
    return subscribeToCases(update);
  }, [caseId]);

  return record;
}
