import { Link, useNavigate, useParams } from "react-router-dom";
import { Activity, ArrowLeft, CalendarDays, FileText, Images, Plus, UserRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { IntegrationPending, PatientPageShell } from "@/components/patients/PatientPageShell";
import { patientIdIssue } from "@/lib/livePatients";
import { PatientReports } from "@/components/patients/PatientReports";
import { BoneLossResults } from "@/components/patients/BoneLossResults";
import { newVisitNavigation, patientCaseDestination, patientRecord } from "@/lib/patientRecord";

const reviewLabels = { not_reviewed: "Not reviewed", in_review: "In review", approved: "Approved", unknown: "Not available" };

export default function PatientDetail() {
  const { patientId = "" } = useParams();
  const navigate = useNavigate();
  const issue = patientIdIssue(patientId);
  // No patient endpoint has been confirmed. Never substitute browser-local cases.
  const record = patientRecord(null, patientId);
  const visitNavigation = newVisitNavigation(patientId);
  if (issue) return <PatientPageShell><Link to="/patients" className="text-sm text-primary">Patient Search</Link><IntegrationPending title="Invalid Patient ID">{issue}</IntegrationPending></PatientPageShell>;
  const stats = [
    { label: "Recorded visits", value: record?.visitCount ?? "Not available", icon: CalendarDays },
    { label: "Radiograph cases", value: record?.caseCount ?? "Not available", icon: Images },
    { label: "Earliest radiograph", value: record?.earliestDate ?? "Not available", icon: CalendarDays },
    { label: "Most recent radiograph", value: record?.latestDate ?? "Not available", icon: CalendarDays },
  ];
  return <PatientPageShell>
    <Link to="/patients" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Patient Search</Link>
    <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-6">
      <div className="flex min-w-0 items-start gap-3">
        <UserRound className="mt-1 h-7 w-7 shrink-0 text-primary" />
        <div className="min-w-0"><h1 className="text-2xl font-bold text-foreground">Patient Record</h1><p className="mt-1 break-all font-mono text-base text-primary">{patientId}</p><p className="mt-2 text-sm text-muted-foreground">{record ? "Verified patient history" : "Patient record not verified · Integration pending"}</p></div>
      </div>
      <Button disabled={!visitNavigation} onClick={() => { if (visitNavigation) navigate({ pathname: visitNavigation.pathname, search: visitNavigation.search }, { state: visitNavigation.state }); }}><Plus className="mr-2 h-4 w-4" />Add New Visit</Button>
    </div>
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map(({ label, value, icon: Icon }) => <div key={label} className="rounded-lg border border-border bg-card p-4 shadow-card"><div className="flex items-center gap-2 text-xs text-muted-foreground"><Icon className="h-4 w-4 text-accent" />{label}</div><p className="mt-3 text-base font-semibold text-foreground">{value}</p></div>)}
    </div>
    {!record && <div role="status" className="border-l-2 border-primary bg-muted/40 px-4 py-3 text-sm text-muted-foreground">Patient history is pending integration with the local AI service. Unavailable records do not mean this patient has no clinical history.</div>}
    <Tabs defaultValue="visits" className="space-y-5">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1 sm:w-fit"><TabsTrigger value="visits">Visit History</TabsTrigger><TabsTrigger value="trends">Bone-Loss Results</TabsTrigger><TabsTrigger value="reports">Reports</TabsTrigger></TabsList>
      <TabsContent value="visits">
        <h2 className="mb-4 text-lg font-semibold text-foreground">Visit History</h2>
        {record ? record.visits.length ? <ol className="ml-2 border-l border-border pl-6">{record.visits.map((visit) => <li key={visit.visit_id} className="relative pb-6"><span className="absolute -left-[29px] top-1 h-2 w-2 rounded-full bg-primary" /><h3 className="font-semibold text-foreground">{visit.visit_date ?? "Not available"}</h3><p className="mt-1 break-all text-xs text-muted-foreground">Visit ID: {visit.visit_id}</p>{visit.cases.map((c) => {
          const destination = patientCaseDestination(record.history, c.case_id);
          return <div key={c.case_id} className="mt-3 flex flex-wrap items-center justify-between gap-3 border-b border-border py-3"><div className="min-w-0"><p className="break-all font-mono text-sm text-foreground">{c.case_id}</p><p className="mt-1 text-xs text-muted-foreground">{reviewLabels[c.review_status]} · {c.report_ids.length ? `${c.report_ids.length} report reference(s) recorded` : "No reports recorded"}</p></div><Button size="sm" variant="outline" disabled={!destination} onClick={() => { if (destination) navigate(destination); }}>Open Case</Button></div>;
        })}</li>)}</ol> : <IntegrationPending title="No visits recorded">The verified patient record contains no visits.</IntegrationPending> : <IntegrationPending title="Visit history — integration pending">Verified visits and associated radiograph cases will appear here, newest first, when patient history is available.</IntegrationPending>}
      </TabsContent>
      <TabsContent value="trends"><BoneLossResults data={null} patientId={patientId} backendAvailable={false} /></TabsContent>
      <TabsContent value="reports"><PatientReports reports={null} patientId={patientId} backendAvailable={false} /></TabsContent>
    </Tabs>
  </PatientPageShell>;
}