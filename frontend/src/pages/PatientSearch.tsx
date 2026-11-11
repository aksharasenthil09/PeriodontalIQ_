import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { IntegrationPending, PatientPageShell } from "@/components/patients/PatientPageShell";
import { patientIdIssue } from "@/lib/livePatients";

/** Patient search. No backend endpoint exists yet, so no results are ever listed. */
export default function PatientSearch() {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const search = (e: React.FormEvent) => {
    e.preventDefault();
    const issue = patientIdIssue(query);
    setError(issue);
    setSubmitted(issue ? null : query.trim());
  };

  return (
    <PatientPageShell>
      <Link to="/case-history" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"><ArrowLeft className="h-4 w-4" />Case History</Link>
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Patient Search</h1>
        <p className="mt-1 text-sm text-muted-foreground">Find a pseudonymous Patient ID to see its visits and cases. Names and other identifying details are never used.</p>
      </div>
      <section className="space-y-4 rounded-xl border border-border bg-card p-6 shadow-card">
        <form onSubmit={search} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="grid flex-1 gap-1.5">
            <Label htmlFor="pid">Patient ID</Label>
            <Input id="pid" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="e.g. P-000123" autoComplete="off" />
          </div>
          <Button type="submit"><Search className="mr-1.5 h-4 w-4" />Search</Button>
        </form>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {submitted ? (
          <div className="space-y-3">
            <IntegrationPending title={`No records available for ${submitted}`}>
              Patient records are not connected yet. They will come from the local AI service once patient storage is added there. Nothing is saved in this browser.
            </IntegrationPending>
            <Button variant="outline" onClick={() => navigate(`/patients/${encodeURIComponent(submitted)}`)}>Open patient view</Button>
          </div>
        ) : (
          <IntegrationPending title="Patient records — integration pending">Search results will appear here once the local AI service provides patient records.</IntegrationPending>
        )}
      </section>
    </PatientPageShell>
  );
}
