/**
 * Mock data layer for PeriodontalIQ.
 *
 * Contains sample seed cases used before backend APIs and AI analysis
 * pipelines are connected. The centralized case repository (`caseStore.ts`)
 * consumes this seed data; replace it with real API calls in a later phase.
 */

export type CaseStatus =
  | "Awaiting Upload"
  | "Awaiting AI Analysis"
  | "AI Review"
  | "Dentist Review"
  | "Completed";

export type RadiographType = "Periapical (IOPA)";

export interface PeriodontalCase {
  id: string;
  caseId: string;
  radiographType: RadiographType;
  createdAt: string;
  status: CaseStatus;
  lastUpdatedAt: string;
}

export interface DashboardSummary {
  totalCases: number;
  pendingReview: number;
  completed: number;
  casesThisMonth: number;
}

export const MOCK_RECENT_CASES: PeriodontalCase[] = [
  {
    id: "case_001",
    caseId: "PIQ-000124",
    radiographType: "Periapical (IOPA)",
    createdAt: "2026-09-04T14:32:00Z",
    status: "Dentist Review",
    lastUpdatedAt: "2026-09-04T16:10:00Z",
  },
  {
    id: "case_002",
    caseId: "PIQ-000123",
    radiographType: "Periapical (IOPA)",
    createdAt: "2026-09-03T09:15:00Z",
    status: "AI Review",
    lastUpdatedAt: "2026-09-03T11:45:00Z",
  },
  {
    id: "case_003",
    caseId: "PIQ-000122",
    radiographType: "Periapical (IOPA)",
    createdAt: "2026-09-02T16:50:00Z",
    status: "Completed",
    lastUpdatedAt: "2026-09-03T08:20:00Z",
  },
  {
    id: "case_004",
    caseId: "PIQ-000121",
    radiographType: "Periapical (IOPA)",
    createdAt: "2026-09-01T10:05:00Z",
    status: "Awaiting Upload",
    lastUpdatedAt: "2026-09-01T10:05:00Z",
  },
  {
    id: "case_005",
    caseId: "PIQ-000120",
    radiographType: "Periapical (IOPA)",
    createdAt: "2026-08-28T13:22:00Z",
    status: "Completed",
    lastUpdatedAt: "2026-08-29T09:00:00Z",
  },
];
