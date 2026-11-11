import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { deleteCase } from "@/data/caseStore";
import { ChevronDown, Search, Users, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { isBackendManagedCase, filterByCase, filterByPatient, parseSearch, type SearchMode } from "@/lib/caseSearch";

import { Button } from "@/components/ui/button";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { RecentCasesTable } from "@/components/RecentCasesTable";
import { useCases } from "@/hooks/useCases";

export default function CaseHistory() {
  const navigate = useNavigate();
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = () => {
    if (!pendingDelete || deleting) return;
    setDeleting(true);
    const id = pendingDelete;
    const ok = !isBackendManagedCase(id) && deleteCase(id);
    if (ok) toast.success(`Case ${id} deleted.`);
    else toast.error(`Case ${id} could not be deleted. Nothing was changed.`);
    setDeleting(false);
    setPendingDelete(null);
  };
  const { cases } = useCases();
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<SearchMode>("patient");
  const [submittedQuery, setSubmittedQuery] = useState("");
  const parsed = parseSearch(submittedQuery, mode);
  type SavedAssessment = { caseId: string; savedId: string; patientId: string; approvalId?: string; draftId?: string; savedUtc: string };
  const [savedCases, setSavedCases] = useState<SavedAssessment[]>([]);
  const [pendingSavedDelete, setPendingSavedDelete] = useState<SavedAssessment | null>(null);
  const [savedRevision, setSavedRevision] = useState(0);
  const confirmSavedDelete = async () => {
    if (!pendingSavedDelete || deleting) return;
    const selected = pendingSavedDelete;
    setDeleting(true);
    try {
      const response = await fetch(`/api/frontend/cases/${encodeURIComponent(selected.caseId)}/research-reports/${encodeURIComponent(selected.savedId)}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ savedUtc: selected.savedUtc }) });
      if (!response.ok) throw new Error(`Delete Case HTTP ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const result = await response.json();
      if (result.status !== "ARCHIVED_LOCAL_RESEARCH_CASE" || result.caseId !== selected.caseId || result.savedId !== selected.savedId) throw new Error("Deleted assessment identity mismatch");
      setSavedCases(current => current.filter(item => item.caseId !== selected.caseId || item.savedId !== selected.savedId));
      setSavedRevision(value => value + 1);
      setPendingSavedDelete(null);
      toast.success("Selected saved assessment archived.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The assessment could not be deleted. Nothing was changed.");
    } finally { setDeleting(false); }
  };
  const [savedLoading, setSavedLoading] = useState(false);
  const [savedError, setSavedError] = useState("");
  const patientFilter = parsed.kind === "patient" ? parsed.value : "";
  useEffect(() => {
    const controller = new AbortController();
    const load = () => {
      setSavedLoading(true); setSavedError("");
      fetch(`/api/frontend/research-reports/saved?patient_id=${encodeURIComponent(patientFilter)}`, { signal: controller.signal })
        .then(async response => { if (!response.ok) throw new Error(`Saved cases HTTP ${response.status}`); return response.json(); })
        .then(data => { if (!Array.isArray(data.cases)) throw new Error("Invalid saved case list"); if (!controller.signal.aborted) setSavedCases(data.cases); })
        .catch(error => { if (!controller.signal.aborted) { setSavedCases([]); setSavedError(error instanceof Error ? error.message : "Unable to load saved cases"); } })
        .finally(() => { if (!controller.signal.aborted) setSavedLoading(false); });
    };
    load(); window.addEventListener("focus", load);
    return () => { controller.abort(); window.removeEventListener("focus", load); };
  }, [patientFilter, savedRevision]);
  const savedShown = parsed.kind === "case" ? filterByCase(savedCases, parsed.value) : savedCases;
  const clearSearch = () => { setQuery(""); setSubmittedQuery(""); };
  const openSaved = (item: SavedAssessment) => {
    const params = new URLSearchParams({ case: item.caseId, saved: item.savedId });
    if (item.approvalId) params.set("approval", item.approvalId);
    if (item.draftId) params.set("draft", item.draftId);
    navigate(`/live-report?${params}`);
  };
  const shown = parsed.kind === "case" ? filterByCase(cases, parsed.value) : parsed.kind === "patient" ? filterByPatient(cases, parsed.value) : cases;
  const searching = parsed.kind === "case" || parsed.kind === "patient";

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />

        <div className="flex flex-1 flex-col">
          <header className="flex h-16 items-center justify-between border-b border-border bg-card px-6">
            <SidebarTrigger className="-ml-2" />
            <button className="flex items-center gap-2.5 rounded-full px-2 py-1.5 transition-colors hover:bg-muted">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
                PI
              </span>
              <span className="text-sm font-medium text-foreground">
                Account
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground" />
            </button>
          </header>

          <main className="flex-1 p-6 lg:p-8">
            <div className="mx-auto max-w-6xl space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  Case History
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Completed local assessments and existing case history.
                </p>
              </div>
              <Button variant="outline" onClick={() => navigate("/patients")}><Users className="mr-1.5 h-4 w-4" />Patient Search</Button>
              </div>

              <section className="space-y-3 rounded-xl border border-border bg-card p-4 shadow-card sm:p-6">
                <form className="flex flex-col gap-2 sm:flex-row sm:items-end" onSubmit={event => { event.preventDefault(); setSubmittedQuery(query); }}>
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute bottom-3.5 left-3 h-4 w-4 text-muted-foreground" />
                    <label htmlFor="saved-patient-search" className="mb-1 block text-sm">{mode === "case" ? "Search by Case ID" : "Search by Patient ID"}</label>
                    <Input id="saved-patient-search" aria-label={mode === "case" ? "Search by Case ID" : "Search by Patient ID"} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by Patient ID or Case ID" className="h-11 pl-9 pr-9" autoComplete="off" />
                    {query && <button type="button" aria-label="Clear search" onClick={clearSearch} className="absolute bottom-2.5 right-2 rounded p-1 text-muted-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"><X className="h-4 w-4" /></button>}
                  </div>
                  <Button type="submit" className="self-end">Search</Button>
                  <div role="radiogroup" aria-label="Search by" className="inline-flex h-11 w-fit rounded-md border border-border p-0.5">
                    {([["auto", "Auto"], ["patient", "Patient ID"], ["case", "Case ID"]] as const).map(([m, l]) => (
                      <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => { setMode(m); setSubmittedQuery(query); }}
                        className={`rounded px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${mode === m ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:bg-muted"}`}>{l}</button>
                    ))}
                  </div>
                </form>
                {(parsed.kind === "invalid" || parsed.kind === "ambiguous") && <p role="alert" className="text-sm text-destructive">{parsed.message}</p>}
                {savedError && <p role="alert" className="text-sm text-destructive">{savedError}</p>}
                {savedLoading && <p role="status" className="text-sm">Loading saved cases...</p>}
              </section>

              <section className="rounded-xl border border-border bg-card p-6 shadow-card">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-card-foreground">
                    {searching ? `${shown.length + savedShown.length} matching case${shown.length + savedShown.length === 1 ? "" : "s"}` : "All Cases"}
                  </h2>
                  {searching && <Button variant="ghost" size="sm" onClick={clearSearch}>Clear search</Button>}
                </div>
                <div className="mt-4 overflow-x-auto">
                  {savedShown.length > 0 && <table className="w-full text-sm">
                    <thead><tr className="border-b text-left"><th className="p-3">Patient ID</th><th className="p-3">Case ID</th><th className="p-3">Saved date</th><th className="p-3 text-right">Actions</th></tr></thead>
                    <tbody>{savedShown.map(item => <tr key={`${item.caseId}-${item.savedId}`} className="border-b">
                      <td className="p-3 font-mono">{item.patientId || "Not recorded"}</td><td className="p-3">{item.caseId}</td>
                      <td className="p-3">{item.savedUtc ? new Date(item.savedUtc).toLocaleString() : "Not recorded"}</td>
                      <td className="p-3 text-right"><Button size="sm" variant="outline" onClick={() => openSaved(item)}>View Case</Button><Button size="sm" variant="destructive" className="ml-2" disabled={deleting} onClick={() => setPendingSavedDelete(item)}>Delete Case</Button></td>
                    </tr>)}</tbody>
                  </table>}
                  {shown.length > 0 && <RecentCasesTable cases={shown} onViewCase={caseId => navigate(`/case-workspace/${caseId}`)} onDeleteCase={setPendingDelete} />}
                  {!savedLoading && !savedError && savedShown.length === 0 && shown.length === 0 && (
                    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
                      {searching ? parsed.kind === "patient" ? `No saved cases match Patient ID "${submittedQuery.trim()}".` : `No cases match "${submittedQuery.trim()}".` : "No saved cases yet."}
                      {!searching && <Button className="mt-4" onClick={() => navigate("/new-case")}>New Case</Button>}
                    </div>
                  )}
                </div>
              </section>
            </div>
          </main>
        </div>
      </div>
      <AlertDialog open={pendingDelete !== null || pendingSavedDelete !== null} onOpenChange={(open) => { if (!open && !deleting) { setPendingDelete(null); setPendingSavedDelete(null); } }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Case?</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingSavedDelete ? `Delete the saved assessment for Patient ID ${pendingSavedDelete.patientId || "Not recorded"}, case ${pendingSavedDelete.caseId}, saved ${pendingSavedDelete.savedUtc ? new Date(pendingSavedDelete.savedUtc).toLocaleString() : "date not recorded"}? Only this saved assessment will be archived. The X-ray, drafts, approvals, other assessments and patient record will remain intact.` : <>You are about to delete case {pendingDelete}. This action cannot be undone.</>}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={deleting} onClick={event => { if (pendingSavedDelete) { event.preventDefault(); void confirmSavedDelete(); } else confirmDelete(); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete Case
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </SidebarProvider>
  );
}
