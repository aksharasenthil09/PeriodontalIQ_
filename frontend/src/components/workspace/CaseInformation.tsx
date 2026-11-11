import type { CaseRecord } from "@/data/caseStore";

interface CaseInformationProps {
  caseData: CaseRecord;
}

function formatDateTime(isoString: string): string {
  return new Date(isoString).toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function CaseInformation({ caseData }: CaseInformationProps) {
  const rows: Array<{ label: string; value: string }> = [
    { label: "Case ID", value: caseData.caseId },
    {
      label: "Patient Reference",
      value: caseData.patientReference || "Not provided",
    },
    { label: "Radiograph Type", value: caseData.radiographType },
    { label: "Created", value: formatDateTime(caseData.createdAt) },
    { label: "Last Updated", value: formatDateTime(caseData.updatedAt) },
    { label: "Status", value: caseData.status },
  ];

  return (
    <section className="rounded-xl border border-border bg-card p-5 shadow-card">
      <h2 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
        Case Information
      </h2>
      <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
        {rows.map((row) => (
          <div key={row.label}>
            <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              {row.label}
            </dt>
            <dd className="mt-1 text-sm font-medium text-card-foreground">
              {row.value}
            </dd>
          </div>
        ))}
      </dl>
      {caseData.notes ? (
        <div className="mt-4 border-t border-border pt-4">
          <dt className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Notes
          </dt>
          <dd className="mt-1 text-sm text-card-foreground">{caseData.notes}</dd>
        </div>
      ) : null}
    </section>
  );
}
