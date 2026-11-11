import { BrainCircuit, ScanLine, Code2, Server, Database, Ruler, ShieldCheck, Eye, UserCheck, Lock, AlertTriangle } from "lucide-react";
import { AppSidebar } from "@/components/AppSidebar";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";


const technologies = [
  { title: "Artificial Intelligence", icon: BrainCircuit, items: ["PyTorch", "Torchvision", "Mask R-CNN", "ResNet34 U-Net"] },
  { title: "Image Processing", icon: ScanLine, items: ["OpenCV", "NumPy", "Tooth segmentation", "Landmark heatmaps"] },
  { title: "Frontend", icon: Code2, items: ["React", "TypeScript", "Vite", "Tailwind CSS"] },
  { title: "Backend", icon: Server, items: ["Python", "FastAPI", "REST API architecture"] },
  { title: "Data Management", icon: Database, items: ["Local case records", "Dentist review drafts", "Review-state management", "Local data storage architecture"] },
  { title: "Clinical Geometry", icon: Ruler, items: ["Cementoenamel junction (CEJ)", "Root-apex landmarks", "Alveolar bone-level landmarks", "Deterministic measurement methodology"] },
];

export default function About() {
  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />
        <div className="min-w-0 flex-1">
          <header className="flex h-16 items-center gap-3 border-b border-border bg-card px-6">
            <SidebarTrigger className="-ml-2" />
            <span className="text-sm font-medium text-muted-foreground">About</span>
          </header>
          <main className="mx-auto max-w-6xl space-y-10 p-6 lg:p-8">
            <section className="relative overflow-hidden rounded-lg bg-hero-light">
              
              <div className="absolute inset-0 bg-gradient-hero-light" />
              <div className="relative max-w-2xl px-6 py-9 sm:px-8">
                <h1 className="text-3xl font-semibold text-foreground">About PeriodontalIQ</h1>
                <p className="mt-3 text-sm italic leading-relaxed text-foreground/80">Explainable AI for Periodontal Radiograph Analysis</p>
              </div>
            </section>

            <section aria-labelledby="purpose">
              <h2 id="purpose" className="text-xl font-semibold text-foreground">Our Purpose</h2>
              <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
                PeriodontalIQ is an AI-assisted research prototype for periodontal radiograph analysis. It is designed to support
                dentists in identifying anatomical landmarks and reviewing periodontal bone levels.
              </p>
            </section>

            <section aria-labelledby="how-it-works">
              <h2 id="how-it-works" className="text-xl font-semibold text-foreground">How It Works</h2>
              <ol className="mt-5 grid gap-6 sm:grid-cols-3">
                {[
                  ["Tooth Detection", "Mask R-CNN identifies and segments teeth."],
                  ["Landmark Detection", "AI models identify the CEJ, root apex, and alveolar bone level."],
                  ["Dentist Review", "Dentists inspect, correct, and review AI predictions before quantitative assessment."],
                ].map(([title, description], index) => (
                  <li key={title} className="border-t-2 border-accent pt-4">
                    <p className="text-xs font-semibold text-accent">0{index + 1}</p>
                    <h3 className="mt-2 text-sm font-semibold text-foreground">{title}</h3>
                    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{description}</p>
                  </li>
                ))}
              </ol>
            </section>

            <section aria-labelledby="technology-stack">
              <h2 id="technology-stack" className="text-xl font-semibold text-foreground">Technology Stack</h2>
              <div className="mt-6 grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {technologies.map(({ title, icon: Icon, items }) => (
                  <article key={title} className="h-full rounded-lg border border-border bg-card p-5 shadow-card">
                    <Icon className="h-6 w-6 text-accent" aria-hidden="true" />
                    <h3 className="mt-4 text-base font-semibold text-foreground">{title}</h3>
                    <ul className="mt-4 space-y-2 text-sm leading-relaxed text-muted-foreground">
                      {items.map(item => <li key={item} className="flex gap-2"><span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" aria-hidden="true" /><span>{item}</span></li>)}
                    </ul>
                  </article>
                ))}
              </div>
            </section>

            <section aria-labelledby="core-principles" className="border-t border-border pt-8">
              <h2 id="core-principles" className="text-xl font-semibold text-foreground">Core Principles</h2>
              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                {[
                  [Eye, "Explainable AI", "Predictions are shown as visible masks and landmarks that a dentist can inspect."],
                  [UserCheck, "Human-in-the-Loop Review", "Dentists review and correct AI suggestions; they are not diagnoses."],
                  [Lock, "Privacy-Focused Architecture", "Analysis is designed to run on a local service, and no patient names are requested."],
                ].map(([Icon, title, text]) => {
                  const I = Icon as typeof Eye;
                  return (
                    <div key={title as string} className="rounded-lg border border-border bg-card p-5 shadow-card">
                      <I className="h-5 w-5 text-accent" aria-hidden="true" />
                      <h3 className="mt-3 text-sm font-semibold text-foreground">{title as string}</h3>
                      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{text as string}</p>
                    </div>
                  );
                })}
              </div>
            </section>

            <section aria-labelledby="disclaimer" className="flex gap-3 rounded-lg border border-border bg-muted/40 p-5">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <h2 id="disclaimer" className="text-sm font-semibold text-foreground">Research Disclaimer</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                  PeriodontalIQ is a research prototype that has not been clinically validated. It is not intended to replace
                  professional dental judgment or serve as a standalone clinical diagnostic system.
                </p>
              </div>
            </section>
            <footer className="flex items-center gap-2 pb-2 text-xs text-muted-foreground">
              <ShieldCheck className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              Research prototype · Dentist review required.
            </footer>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
