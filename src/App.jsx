import { lazy, Suspense } from "react";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import ErrorBoundary from "./components/ErrorBoundary";
import Layout from "./components/layout/Layout";
import LandingPage from "./pages/LandingPage";

// Route-level code splitting for faster initial page loads
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ResumeBuilder = lazy(() => import("./pages/ResumeBuilder"));
const JobMatch = lazy(() => import("./pages/JobMatch"));
const Login = lazy(() => import("./pages/Login"));
const GoogleAuth = lazy(() => import("./pages/auth/GoogleAuth"));
const LinkedInAuth = lazy(() => import("./pages/auth/LinkedInAuth"));
const GitHubAuth = lazy(() => import("./pages/auth/GitHubAuth"));
const TemplatesPage = lazy(() => import("./pages/TemplatesPage"));
const CoverLetterPage = lazy(() => import("./pages/CoverLetterPage"));
const AtsCheckerPage = lazy(() => import("./pages/AtsCheckerPage"));
const ResumesPage = lazy(() => import("./pages/ResumesPage"));
const AnalyticsPage = lazy(() => import("./pages/AnalyticsPage"));
const AiAssistantPage = lazy(() => import("./pages/AiAssistantPage"));
const SkillInsightsPage = lazy(() => import("./pages/SkillInsightsPage"));
const SettingsPage = lazy(() => import("./pages/SettingsPage"));
const HelpPage = lazy(() => import("./pages/HelpPage"));

function PageLoader() {
  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-[#070b14] text-slate-400 text-xs font-medium">
      <div className="flex items-center gap-3">
        <div className="w-4 h-4 rounded-full border-2 border-indigo-500 border-t-transparent animate-spin" />
        <span>Loading workspace...</span>
      </div>
    </div>
  );
}

function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense fallback={<PageLoader />}>
          <Routes>
            {/* Public Landing & Auth Pages */}
            <Route path="/" element={<LandingPage />} />
            <Route path="/login" element={<Login />} />
            <Route path="/auth/google" element={<GoogleAuth />} />
            <Route path="/auth/linkedin" element={<LinkedInAuth />} />
            <Route path="/auth/github" element={<GitHubAuth />} />

            {/* App pages with sidebar */}
            <Route element={<Layout />}>
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/resumes" element={<ResumesPage />} />
              <Route path="/templates" element={<TemplatesPage />} />
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/ai-assistant" element={<AiAssistantPage />} />
              <Route path="/job-match" element={<JobMatch />} />
              <Route path="/cover-letter" element={<CoverLetterPage />} />
              <Route path="/ats-checker" element={<AtsCheckerPage />} />
              <Route path="/skill-insights" element={<SkillInsightsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/help" element={<HelpPage />} />
              <Route path="/builder/new" element={<ResumeBuilder />} />
              <Route path="/builder/:id" element={<ResumeBuilder />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}

export default App;
