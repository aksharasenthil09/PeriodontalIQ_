import { ArrowRight, ChevronDown, FlaskConical } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { Button } from "@/components/ui/button";
import { openDemoCase } from "@/data/caseStore";
import { DEMO_CASES, type DemoCaseKey } from "@/data/demoResults";

const DEMO_CARDS: { key: DemoCaseKey; title: string; text: string }[] = [
  { key: "denpar1", title: "DenPAR 1", text: "Original demonstration" },
  { key: "denpar18", title: "DenPAR 18", text: "Anterior teeth" },
  { key: "denpar51", title: "DenPAR 51", text: "Manual annotation demonstration" },
  { key: "denpar150", title: "DenPAR 150", text: "Multi-rooted molars" },
];

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";

export default function DemoCases() {
  const navigate = useNavigate();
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
            <div className="mx-auto max-w-5xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  <FlaskConical className="mr-2 inline h-6 w-6 text-primary" />Demo Cases
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Bundled DenPAR research X-rays with precomputed AI predictions. Opening a case restores your saved work for that X-ray.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="demo-cases-page">
                {DEMO_CARDS.map((d) => {
                  const def = DEMO_CASES.find((c) => c.key === d.key)!;
                  return (
                    <div key={d.key} className="flex flex-col overflow-hidden rounded-xl border border-border bg-card shadow-card">
                      <img src={def.imageUrl} alt={`${d.title} X-ray`} className="h-44 w-full bg-foreground object-cover" />
                      <div className="flex flex-1 flex-col p-4">
                        <p className="text-lg font-semibold text-card-foreground">{d.title}</p>
                        <p className="mb-4 text-sm text-muted-foreground">{d.text}</p>
                        <Button className="mt-auto gap-1" data-testid={`open-case-${d.key}`}
                          onClick={() => navigate(`/case-workspace/${openDemoCase(d.key)}`)}>
                          Open Case <ArrowRight className="h-4 w-4" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
