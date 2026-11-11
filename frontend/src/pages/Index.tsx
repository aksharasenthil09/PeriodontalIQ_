import { ArrowRight, ChevronDown, History, Microscope, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { cn } from "@/lib/utils";


interface NavCard {
  title: string;
  description: string;
  to: string;
  icon: React.ElementType;
  tile: string;
  rule: string;
  card: string;
  heading: string;
  body: string;
  link: string;
  ring: string;
}

const navCards: NavCard[] = [
  {
    title: "New Analysis",
    description:
      "Start a case: add case details, upload a periapical radiograph, and begin dentist review.",
    to: "/new-case",
    icon: Microscope,
    tile: "bg-nav-analysis-tile text-nav-analysis-icon",
    rule: "bg-nav-analysis-accent",
    card: "border-nav-analysis-border bg-nav-analysis-bg hover:border-nav-analysis-accent/40",
    heading: "text-nav-analysis-heading",
    body: "text-nav-analysis-body",
    link: "text-nav-analysis-accent",
    ring: "focus-visible:ring-nav-analysis-ring",
  },
  {
    title: "Review Saved Cases",
    description:
      "Open previously saved cases.",
    to: "/case-history",
    icon: History,
    tile: "bg-nav-history-tile text-nav-history-accent",
    rule: "bg-nav-history-accent",
    card: "border-nav-history-border bg-nav-history-bg hover:border-nav-history-accent/40",
    heading: "text-nav-history-heading",
    body: "text-nav-history-body",
    link: "text-nav-history-accent",
    ring: "focus-visible:ring-nav-history-ring",
  },
];

export default function Index() {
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
            <div className="mx-auto w-full max-w-6xl space-y-8">
              {/* Welcome banner */}
              <section className="relative overflow-hidden rounded-xl bg-hero-light shadow-card">
                
                <div className="absolute inset-0 bg-gradient-hero-light" />
                <div className="relative flex items-center justify-between gap-6 px-8 py-9">
                  <div>
                    <h1 className="text-2xl font-bold tracking-tight text-foreground">
                      Periodontal IQ
                    </h1>
                  </div>
                </div>
              </section>

              {/* Welcome introduction */}
              <section className="max-w-2xl">
                <h2 className="text-xl font-semibold tracking-tight text-foreground">
                  Welcome to PeriodontalIQ
                </h2>
              </section>

              {/* Primary navigation */}
              <section className="grid gap-4 sm:grid-cols-2">
                {navCards.map((card) => (
                  <Link
                    key={card.title}
                    to={card.to}
                    className={cn(
                      "group flex flex-col overflow-hidden rounded-xl border p-6 shadow-card transition-all duration-200 hover:-translate-y-0.5 hover:shadow-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-offset-background",
                      card.card,
                      card.ring,
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={cn("h-1 w-10 rounded-full", card.rule)}
                    />
                    <span
                      className={cn(
                        "mt-5 flex h-11 w-11 items-center justify-center rounded-lg",
                        card.tile,
                      )}
                    >
                      <card.icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span
                      className={cn(
                        "mt-4 text-base font-semibold",
                        card.heading,
                      )}
                    >
                      {card.title}
                    </span>
                    <span
                      className={cn(
                        "mt-1.5 text-sm leading-relaxed",
                        card.body,
                      )}
                    >
                      {card.description}
                    </span>
                    <span
                      className={cn(
                        "mt-5 inline-flex items-center gap-1.5 text-sm font-medium",
                        card.link,
                      )}
                    >
                      Open
                      <ArrowRight className="h-4 w-4 transition-transform duration-200 group-hover:translate-x-0.5" />
                    </span>
                  </Link>
                ))}
              </section>
            </div>

            {/* Footer note */}
            <footer className="mx-auto mt-10 w-full max-w-6xl">
              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck
                  className="h-3.5 w-3.5 shrink-0 text-accent"
                  aria-hidden="true"
                />
                Research prototype · Dentist review required.
              </p>
            </footer>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}

