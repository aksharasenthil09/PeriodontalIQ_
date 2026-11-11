import type { ReactNode } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";

export function PatientPageShell({ children }: { children: ReactNode }) {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-16 items-center border-b border-border bg-card px-6">
            <SidebarTrigger className="-ml-2" />
          </header>
          <main className="flex-1 p-4 sm:p-6 lg:p-8"><div className="mx-auto max-w-5xl space-y-6">{children}</div></main>
        </div>
      </div>
    </SidebarProvider>
  );
}

export function IntegrationPending({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center">
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
