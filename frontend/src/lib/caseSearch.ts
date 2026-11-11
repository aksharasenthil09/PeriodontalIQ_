/**
 * Case History search. Reads only fields that exist on records; never infers a
 * patient from Case ID, filename or creation order. No backend patient search yet.
 */

export type SearchMode = "auto" | "patient" | "case";

export interface CaseHistoryRow {
  caseId: string;
  patientId?: string | null;
  patientIdVerified?: boolean;
  radiographDate?: string | null;
}

export type SearchQuery =
  | { kind: "none" }
  | { kind: "invalid"; message: string }
  | { kind: "ambiguous"; message: string }
  | { kind: "patient" | "case"; value: string };

const CASE_RE = /^(piq-\d+|api_[a-z0-9]+)$/i;
const PATIENT_RE = /^pt-\d+$/i;

export function normalizeQuery(q: string): string {
  return q.trim().toUpperCase();
}

export function parseSearch(raw: string, mode: SearchMode): SearchQuery {
  const t = raw.trim();
  if (!t) return { kind: "none" };
  if (!/^[A-Za-z0-9_-]{1,64}$/.test(t)) return { kind: "invalid", message: "Use only letters, numbers, dashes or underscores." };
  if (mode === "case") return { kind: "case", value: t };
  if (mode === "patient") {
    if (CASE_RE.test(t)) return { kind: "invalid", message: "That looks like a Case ID. Switch to Case ID search." };
    return { kind: "patient", value: t };
  }
  if (CASE_RE.test(t)) return { kind: "case", value: t };
  if (PATIENT_RE.test(t)) return { kind: "patient", value: t };
  return { kind: "ambiguous", message: "Choose Patient ID or Case ID to search this value." };
}

/** Valid YYYY-MM-DD radiograph date, or null ("Not recorded"). Never falls back to creation date. */
export function radiographDateOf(row: CaseHistoryRow): string | null {
  const d = row.radiographDate;
  return typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(new Date(`${d}T00:00:00`).getTime()) ? d : null;
}

export function patientIdOf(row: CaseHistoryRow): string | null {
  return typeof row.patientId === "string" && row.patientId.trim() ? row.patientId.trim() : null;
}

/** Case ID search: case-insensitive partial match. */
export function filterByCase<T extends CaseHistoryRow>(rows: T[], value: string): T[] {
  const q = normalizeQuery(value);
  return rows.filter((r) => r.caseId.toUpperCase().includes(q));
}

/** Patient ID search: exact case-insensitive match on recorded IDs, newest radiograph first, undated last. */
export function filterByPatient<T extends CaseHistoryRow>(rows: T[], value: string): T[] {
  const q = normalizeQuery(value);
  return rows
    .filter((r) => patientIdOf(r)?.toUpperCase() === q)
    .sort((a, b) => {
      const da = radiographDateOf(a), db = radiographDateOf(b);
      if (da === db) return a.caseId.localeCompare(b.caseId);
      if (!da) return 1;
      if (!db) return -1;
      return db.localeCompare(da);
    });
}

/** Cases created by the local Python service use api_ IDs; React cannot delete those. */
export function isBackendManagedCase(caseId: string): boolean {
  return caseId.startsWith("api_");
}
