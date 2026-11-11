import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, createRoutesFromElements, RouterProvider, Route } from "react-router-dom";
import Index from "./pages/Index";
import NewCase from "./pages/NewCase";
import CaseWorkspace from "./pages/CaseWorkspace";
import CaseHistory from "./pages/CaseHistory";
import NotFound from "./pages/NotFound";
import LiveCasePreview from "./pages/LiveCasePreview";
import LiveCaseReport from "./pages/LiveCaseReport";
import About from "./pages/About";
import PatientSearch from "./pages/PatientSearch";
import PatientDetail from "./pages/PatientDetail";

const queryClient = new QueryClient();
const router = createBrowserRouter(createRoutesFromElements(<>
  <Route path="/" element={<Index />} />
  <Route path="/about" element={<About />} />
  <Route path="/new-case" element={<NewCase />} />
  <Route path="/case-workspace/:caseId" element={<CaseWorkspace />} />
  <Route path="/case-history" element={<CaseHistory />} />
  <Route path="/patients" element={<PatientSearch />} />
  <Route path="/patients/:patientId" element={<PatientDetail />} />
  <Route path="/live-case" element={<LiveCasePreview />} />
  <Route path="/live-report" element={<LiveCaseReport />} />
  <Route path="*" element={<NotFound />} />
</>));

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <RouterProvider router={router} />
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
