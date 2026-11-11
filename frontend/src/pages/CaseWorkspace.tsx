import { useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/AppSidebar";
import { CaseHeader } from "@/components/workspace/CaseHeader";
import { CaseInformation } from "@/components/workspace/CaseInformation";
import { AnalysisWorkflow } from "@/components/workspace/AnalysisWorkflow";
import { WorkspaceActions } from "@/components/workspace/WorkspaceActions";
import { ImageQualityReview } from "@/components/workspace/imageReview/ImageQualityReview";
import { ToothDetectionStage } from "@/components/workspace/ToothDetectionStage";
import { useCase } from "@/hooks/useCases";
import { startDemoToothDetection } from "@/data/caseStore";

export default function CaseWorkspace() {
  const navigate = useNavigate();
  const { caseId } = useParams<{ caseId: string }>();
  const caseData = useCase(caseId);


  if (!caseData) {
    return (
      <SidebarProvider>
        <div className="flex min-h-screen w-full bg-background">
          <AppSidebar />
          <div className="flex flex-1 flex-col">
            <header className="flex h-16 items-center border-b border-border bg-card px-6">
              <SidebarTrigger className="-ml-2" />
            </header>
            <main className="flex flex-1 items-center justify-center p-6">
              <div className="text-center">
                <h1 className="text-xl font-semibold text-foreground">
                  Case not found
                </h1>
                <p className="mt-2 text-sm text-muted-foreground">
                  {caseId
                    ? `No case is available for ${caseId} in this session.`
                    : "Create a new case to get started."}
                </p>
                <div className="mt-4 flex items-center justify-center gap-3">
                  <Button variant="outline" onClick={() => navigate("/")}>
                    Back to Dashboard
                  </Button>
                  <Button onClick={() => navigate("/new-case")}>New Case</Button>
                </div>
              </div>
            </main>
          </div>
        </div>
      </SidebarProvider>
    );
  }

  return (
    <SidebarProvider>
      <div className="flex min-h-screen w-full bg-background">
        <AppSidebar />

        <div className="flex flex-1 flex-col">
          <header className="flex h-16 items-center border-b border-border bg-card px-6">
            <SidebarTrigger className="-ml-2" />
          </header>

          <main className="flex-1 p-6 lg:p-8">
            <div className="mx-auto max-w-6xl space-y-6">
              {caseData.demoOnly ? (
                <>
                  <div className="flex justify-end">
                    <Button variant="outline" size="sm" onClick={() => navigate("/demo-cases")}>
                      All Demo Cases
                    </Button>
                  </div>
                  <ToothDetectionStage caseData={caseData} />
                </>
              ) : (
              <>
              <CaseHeader caseData={caseData} />

              <CaseInformation caseData={caseData} />

              <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
                <ImageQualityReview
                  caseData={caseData}
                  onReturnToUpload={() => navigate("/new-case")}
                />
                <AnalysisWorkflow caseData={caseData} />
              </div>

              {caseData.toothDetection.mode === "demo" && (
                <ToothDetectionStage caseData={caseData} />
              )}

              {caseData.toothDetection.mode !== "demo" && <WorkspaceActions
                canStart={caseData.imageReview.approved}
                onStartAnalysis={() => {
                  startDemoToothDetection(caseData.caseId);
                  toast("Analysis area opened.", {
                    description:
                      "No AI model was run. Choose your uploaded X-ray or a demo case.",
                  });
                }}
                onBackToDashboard={() => navigate("/")}
              />}
              </>
              )}
            </div>
          </main>
        </div>
      </div>
    </SidebarProvider>
  );
}
