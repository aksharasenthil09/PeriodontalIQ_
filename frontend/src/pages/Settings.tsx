import { ChevronDown } from "lucide-react";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";

export default function Settings() {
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
            <div className="mx-auto max-w-3xl space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-foreground">
                  Settings
                </h1>
                <p className="mt-1 text-sm text-muted-foreground">
                  Settings will be available here.
                </p>
              </div>
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
