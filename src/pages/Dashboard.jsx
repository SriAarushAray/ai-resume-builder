import { Link, useNavigate } from "react-router-dom";
import { TemplatePickerModal } from "./TemplatesPage";
import { calculateAtsScore } from "../utils/atsScorer";
import AiPromptModal from "../components/AiPromptModal";
import { useState, useEffect } from "react";
import { reconcileCloudSync, deleteResumeFromFirestore, deleteCoverLetterFromFirestore } from "../utils/firestoreSync";

/* ── ATS Score Bar ── */
function AtsBar({ score }) {
  const color =
    score >= 80 ? "from-emerald-500 to-emerald-400" :
    score >= 60 ? "from-amber-500 to-amber-400" :
    "from-red-500 to-red-400";

  return (
    <div className="mt-3">
      <div className="flex items-center justify-between mb-1">
        <span className="text-xs text-slate-500">ATS</span>
        <span className="text-xs font-semibold text-slate-300">{score}/100</span>
      </div>
      <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${color} transition-all duration-700`}
          style={{ width: `${score}%` }}
        />
      </div>
    </div>
  );
}

/* ── Mini Live Resume Preview for Cards ── */
export function ResumeMiniPreview({ data, template, thumbnail }) {
  if (thumbnail) {
    return (
      <div className="w-full h-full bg-[#0b1329] select-none overflow-hidden relative flex items-start justify-center">
        <img
          src={thumbnail}
          alt="Resume thumbnail"
          className="w-full h-full object-cover object-top hover:scale-105 transition-transform duration-300"
          loading="lazy"
        />
        <span className="absolute bottom-2 right-2 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider border backdrop-blur-md border-white/20 bg-black/60 text-white">
          {(template || data?.template || "modern").toLowerCase()}
        </span>
      </div>
    );
  }

  const tpl = (template || data?.template || "modern").toLowerCase();
  const personal = data?.personal || {};
  const name = personal.name || "YOUR NAME";
  const title = personal.title || personal.role || "Professional Title";
  const skills = Array.isArray(data?.skills) ? data.skills : [];
  const experiences = Array.isArray(data?.experiences) ? data.experiences : [];

  // Theme accent colors based on template
  const accentColor = 
    tpl === "executive" ? "border-amber-600/60 bg-amber-600/10 text-amber-300" :
    tpl === "creative" ? "border-purple-500/60 bg-purple-500/10 text-purple-300" :
    tpl === "minimalist" ? "border-slate-500/40 bg-slate-500/10 text-slate-300" :
    tpl === "two-column" ? "border-blue-500/60 bg-blue-500/10 text-blue-300" :
    "border-emerald-500/60 bg-emerald-500/10 text-emerald-300";

  return (
    <div className="w-full h-full bg-[#0b1329] p-3 text-[7px] text-slate-300 select-none overflow-hidden relative font-sans leading-tight flex flex-col justify-between">
      {/* Mini Sheet Canvas */}
      <div className="bg-[#121c38] rounded p-2.5 shadow-inner border border-white/[0.07] h-full flex flex-col justify-start">
        {/* Header */}
        <div className={`pb-1.5 mb-1.5 border-b border-white/10 ${tpl === "minimalist" ? "text-center" : ""}`}>
          <div className="font-extrabold text-[8.5px] text-white tracking-wide truncate">{name}</div>
          <div className="text-[6.5px] text-slate-400 truncate">{title}</div>
        </div>

        {/* Dynamic mini layout */}
        {tpl === "two-column" ? (
          <div className="grid grid-cols-5 gap-1.5 flex-1 overflow-hidden">
            <div className="col-span-2 border-r border-white/10 pr-1 space-y-1">
              <div className="font-bold text-[6px] uppercase tracking-wider text-accent-light">Skills</div>
              <div className="flex flex-wrap gap-0.5">
                {(skills.length > 0 ? skills.slice(0, 4) : ["Skill 1", "Skill 2", "Skill 3"]).map((s, i) => (
                  <span key={i} className="px-1 py-[1px] bg-white/5 rounded text-[5.5px] text-slate-300 truncate max-w-full">
                    {typeof s === "string" ? s : s?.name || "Skill"}
                  </span>
                ))}
              </div>
            </div>
            <div className="col-span-3 space-y-1 overflow-hidden">
              <div className="font-bold text-[6px] uppercase tracking-wider text-slate-300">Experience</div>
              <div className="space-y-1">
                {(experiences.length > 0 ? experiences.slice(0, 2) : [{ role: "Role", company: "Company" }]).map((exp, idx) => (
                  <div key={idx} className="truncate">
                    <span className="font-semibold text-white text-[6px]">{exp.role || "Engineer"}</span>
                    <span className="text-slate-400 text-[5.5px]"> · {exp.company || "Org"}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-1 flex-1 overflow-hidden">
            {/* Experience / Body preview */}
            <div>
              <div className="font-bold text-[6px] uppercase tracking-wider text-slate-400 mb-0.5">Experience</div>
              {(experiences.length > 0 ? experiences.slice(0, 2) : [{ role: "Senior Developer", company: "Tech Inc" }]).map((exp, idx) => (
                <div key={idx} className="flex justify-between items-center text-[6px] truncate mb-0.5">
                  <span className="font-semibold text-white truncate max-w-[65%]">{exp.role || "Developer"}</span>
                  <span className="text-slate-400 text-[5px] truncate">{exp.company || "Company"}</span>
                </div>
              ))}
            </div>

            {/* Skills Pills */}
            <div className="pt-0.5">
              <div className="font-bold text-[6px] uppercase tracking-wider text-slate-400 mb-0.5">Skills</div>
              <div className="flex flex-wrap gap-0.5">
                {(skills.length > 0 ? skills.slice(0, 5) : ["React", "Python", "SQL", "Tailwind"]).map((s, idx) => (
                  <span key={idx} className="px-1 py-[1px] bg-white/[0.07] border border-white/5 rounded text-[5px] text-slate-300">
                    {typeof s === "string" ? s : s?.name || "Skill"}
                  </span>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating template tag */}
      <span className={`absolute bottom-2 right-2 px-1.5 py-0.5 rounded text-[6px] font-bold uppercase tracking-wider border backdrop-blur-md ${accentColor}`}>
        {tpl}
      </span>
    </div>
  );
}



/* ── Dashboard Page ── */
function Dashboard() {
  const navigate = useNavigate();
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;
  const coverLettersKey = `savedCoverLetters_${userEmail}`;
  const userName = localStorage.getItem("userName") || "Sri Aarush";

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);

  // Reconcile and load data from cloud on mount
  useEffect(() => {
    async function initSync() {
      await reconcileCloudSync(userEmail);
      try {
        const updatedRes = JSON.parse(localStorage.getItem(resumesKey) || "[]");
        setResumes(updatedRes.map(r => ({
          ...r,
          lastEdited: (!r.lastEdited || r.lastEdited <= 1000) ? Date.now() : r.lastEdited
        })));
      } catch {}
      try {
        const updatedLetters = JSON.parse(localStorage.getItem(coverLettersKey) || "[]");
        setCoverLetters(updatedLetters);
      } catch {}
    }
    initSync();
  }, [userEmail, resumesKey, coverLettersKey]);

  // Daily tips list
  const tips = [
    "Action verbs at the beginning of bullets increase readability by 20%.",
    "Include clear LinkedIn and GitHub URLs in your contact header to score full points in ATS Essentials.",
    "Quantify achievements! 'Improved performance by 30%' is 5x more impactful than 'worked on performance'.",
    "Target keywords from the job description and inject them naturally in your Technical Skills section.",
    "Ensure your email address is professional (e.g. name@domain.com, not gamer99@domain.com).",
    "Use standard resume sections: Technical Skills, Work Experience, Education, Projects. Custom names can confuse ATS.",
    "Keep your resume to exactly 1 or 2 pages. Single-page layout is preferred for developers under 5 years experience."
  ];
  const [dailyTip, setDailyTip] = useState(() => {
    const index = Math.floor(Math.random() * tips.length);
    return tips[index];
  });

  const handleNextTip = () => {
    let nextIndex;
    do {
      nextIndex = Math.floor(Math.random() * tips.length);
    } while (tips[nextIndex] === dailyTip && tips.length > 1);
    setDailyTip(tips[nextIndex]);
  };

  // Recent Activity Feed state
  const activityKey = `recentActivity_${userEmail}`;
  const [activities] = useState(() => {
    try {
      const saved = localStorage.getItem(activityKey);
      if (saved) return JSON.parse(saved);
    } catch {}
    const defaults = [
      { id: 1, text: "Optimized resume matching Frontend Engineer target", time: "2 hours ago" },
      { id: 2, text: "Created cover letter draft for Stripe application", time: "Yesterday" },
      { id: 3, text: "Ran ATS compatibility checker on draft resume", time: "2 days ago" }
    ];
    localStorage.setItem(activityKey, JSON.stringify(defaults));
    return defaults;
  });


  const [coverLetters, setCoverLetters] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem(coverLettersKey) || "[]");
    } catch {
      return [];
    }
  });

  const handleDeleteCoverLetter = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this cover letter?")) {
      const updated = coverLetters.filter(c => c.id !== id);
      setCoverLetters(updated);
      localStorage.setItem(coverLettersKey, JSON.stringify(updated));
      deleteCoverLetterFromFirestore(userEmail, id);
    }
  };

  const [resumes, setResumes] = useState(() => {
    const userEmail = localStorage.getItem("userEmail") || "anonymous";
    const resumesKey = `savedResumes_${userEmail}`;

    // Gather all resumes from all accounts/guest/legacy keys in local storage to prevent any data loss
    const keys = Object.keys(localStorage);
    const resumeMap = {};

    const legacyTemplateMap = {
      minimal: "minimalist",
      corporate: "executive",
      tech: "modern"
    };

    keys.forEach(k => {
      if (k === "savedResumes" || k.startsWith("savedResumes_")) {
        try {
          const list = JSON.parse(localStorage.getItem(k) || "[]");
          if (Array.isArray(list)) {
            list.forEach(r => {
              if (r && r.id) {
                // Migrate legacy template name if present
                if (r.data && r.data.template && legacyTemplateMap[r.data.template]) {
                  r.data.template = legacyTemplateMap[r.data.template];
                }

                const existing = resumeMap[r.id];
                const rLastEdited = r.lastEdited || 0;
                const existingLastEdited = existing ? (existing.lastEdited || 0) : -1;
                
                if (!existing || rLastEdited > existingLastEdited) {
                  resumeMap[r.id] = r;
                }
              }
            });
          }
        } catch {
          // ignore invalid json
        }
      }
    });

    const allResumes = Object.values(resumeMap);

    // Save the combined list to the active user's key
    if (allResumes.length > 0) {
      localStorage.setItem(resumesKey, JSON.stringify(allResumes));
    }

    return allResumes.map(r => ({
      ...r,
      lastEdited: (!r.lastEdited || r.lastEdited <= 1000) ? Date.now() : r.lastEdited
    }));
  });

  const handleDelete = (e, id) => {
    e.preventDefault();
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this resume?")) {
      const updated = resumes.filter(r => r.id !== id);
      setResumes(updated);
      
      // Remove from all keys starting with savedResumes to prevent resurrection on reload
      Object.keys(localStorage).forEach(k => {
        if (k === "savedResumes" || k.startsWith("savedResumes_")) {
          try {
            const list = JSON.parse(localStorage.getItem(k) || "[]");
            if (Array.isArray(list)) {
              const filtered = list.filter(r => r.id !== id);
              localStorage.setItem(k, JSON.stringify(filtered));
            }
          } catch (err) {
            // ignore invalid JSON
          }
        }
      });
      deleteResumeFromFirestore(userEmail, id);
    }
  };

  const bestAts = resumes.length > 0 ? Math.max(...resumes.map(r => r.atsScore || calculateAtsScore(r.data) || 0)) : 0;
  const avgAts = resumes.length > 0 ? Math.round(resumes.reduce((acc, r) => acc + (r.atsScore || calculateAtsScore(r.data) || 0), 0) / resumes.length) : 0;
  const pdfDownloads = parseInt(localStorage.getItem("pdf_downloads") || "0", 10) || 0;

  // Days Active — days since the oldest resume was created
  const daysActive = (() => {
    if (resumes.length === 0) return 0;
    const oldest = Math.min(...resumes.map(r => r.lastEdited || Date.now()));
    return Math.max(1, Math.round((Date.now() - oldest) / (1000 * 60 * 60 * 24)));
  })();

  // Most recently edited resume (for "Continue" button)
  const lastResume = resumes.length > 0
    ? [...resumes].sort((a, b) => (b.lastEdited || 0) - (a.lastEdited || 0))[0]
    : null;

  // Relative time helper
  const relativeTime = (ts) => {
    if (!ts) return "Recently";
    const diff = Date.now() - ts;
    const mins = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);
    if (mins < 2) return "Just now";
    if (mins < 60) return `${mins} min ago`;
    if (hours < 24) return `${hours} hour${hours > 1 ? "s" : ""} ago`;
    if (days < 7) return `${days} day${days > 1 ? "s" : ""} ago`;
    return new Date(ts).toLocaleDateString();
  };

  // Live activity feed derived from actual resume + cover letter edits
  const liveActivities = (() => {
    const events = [];
    resumes.forEach(r => {
      if (r.lastEdited) {
        events.push({
          id: `res_${r.id}`,
          text: `Edited resume "${r.name || "Untitled"}" — ATS ${r.atsScore || 0}/100`,
          ts: r.lastEdited
        });
      }
    });
    coverLetters.forEach(cl => {
      if (cl.lastEdited) {
        events.push({
          id: `cl_${cl.id}`,
          text: `Updated cover letter "${cl.name || "Untitled"}" for ${cl.companyName || "a company"}`,
          ts: cl.lastEdited
        });
      }
    });
    return events
      .sort((a, b) => b.ts - a.ts)
      .slice(0, 6)
      .map(e => ({ ...e, time: relativeTime(e.ts) }));
  })();

  const stats = [
    { label: "Resumes created", value: resumes.length.toString(), sub: "Total saved", color: "text-emerald-400" },
    { label: "Avg ATS score", value: avgAts > 0 ? `${avgAts}/100` : "—", sub: avgAts >= 80 ? "Excellent" : avgAts >= 60 ? "Good" : "Needs work", color: avgAts >= 80 ? "text-emerald-400" : avgAts >= 60 ? "text-amber-400" : "text-rose-400" },
    { label: "Days active", value: daysActive.toString(), sub: "Since first resume", color: "text-accent-light" },
    { label: "Downloads", value: pdfDownloads.toString(), sub: "PDF exports", color: "text-sky-400" },
  ];

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628]">
      {/* Background Grid Pattern */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />

      {/* Ambient Radial Glows */}
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[130px] pointer-events-none animate-pulse" />
      <div className="absolute bottom-[20%] left-[-5%] w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute top-[30%] left-[40%] w-[350px] h-[350px] bg-emerald-500/5 rounded-full blur-[100px] pointer-events-none" />

      {/* Main Content Wrapper */}
      <div className="relative z-10 p-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-2xl font-bold text-white">Dashboard</h1>
          <p className="text-slate-400 text-sm mt-1">Welcome back, {userName}</p>
        </div>
        <button
          onClick={() => setShowTemplateModal(true)}
          className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-accent to-accent-violet text-white rounded-xl text-sm font-semibold hover:shadow-lg hover:shadow-accent/20 transition-all duration-300 hover:-translate-y-0.5"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
          </svg>
          New resume
        </button>
      </div>

      {/* AI Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-accent/20 via-accent-violet/10 to-transparent border border-accent/20 p-6 mb-8">
        <div className="absolute top-0 right-0 w-64 h-64 bg-accent/5 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2" />
        <div className="relative flex items-center justify-between">
          <div>
            <h2 className="text-lg font-semibold text-white mb-1">
              Paste a job description, get a tailored resume
            </h2>
            <p className="text-sm text-slate-400 max-w-lg">
              AI picks the best sections, rewrites bullets, and scores your ATS match instantly.
            </p>
          </div>
          <Link
            to="/job-match"
            className="flex-shrink-0 ml-6 px-5 py-2.5 bg-white/[0.08] hover:bg-white/[0.12] border border-white/[0.1] text-white rounded-xl text-sm font-medium transition-all duration-200 backdrop-blur-sm"
          >
            Try AI tailoring →
          </Link>
        </div>
      </div>

      {/* Stats Grid */}
      <div className="grid grid-cols-4 gap-4 mb-6">
        {stats.map((stat) => (
          <div
            key={stat.label}
            className="glass-card p-5 hover:-translate-y-0.5 transition-all duration-300 hover:border-white/[0.12]"
          >
            <p className="text-xs text-slate-500 font-medium mb-2">{stat.label}</p>
            <p className="text-3xl font-bold text-white mb-1">{stat.value}</p>
            <p className={`text-xs font-medium ${stat.color}`}>{stat.sub}</p>
          </div>
        ))}
      </div>

      {/* Quick Actions Row */}
      <div className="grid grid-cols-4 gap-4 mb-10">
        {/* Continue Last Resume */}
        {lastResume ? (
          <Link
            to={`/builder/${lastResume.id}`}
            className="glass-card p-4 flex items-center gap-3 hover:border-cyan-500/30 hover:-translate-y-0.5 transition-all text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center text-cyan-400 shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M5.25 5.653c0-.856.917-1.398 1.667-.986l11.54 6.348a1.125 1.125 0 0 1 0 1.971l-11.54 6.347a1.125 1.125 0 0 1-1.667-.985V5.653Z" />
              </svg>
            </div>
            <div className="min-w-0">
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">Continue</h4>
              <p className="text-[10px] text-slate-500 truncate">{lastResume.name || "Last resume"}</p>
            </div>
          </Link>
        ) : (
          <button
            onClick={() => setShowTemplateModal(true)}
            className="glass-card p-4 flex items-center gap-3 hover:border-accent/30 hover:-translate-y-0.5 transition-all text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-accent/10 flex items-center justify-center text-accent-light shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
            </div>
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider">New Resume</h4>
              <p className="text-[10px] text-slate-500">Pick template & start</p>
            </div>
          </button>
        )}
        <Link
          to="/job-match"
          className="glass-card p-4 flex items-center gap-3 hover:border-accent-violet/30 hover:-translate-y-0.5 transition-all text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-accent-violet/10 flex items-center justify-center text-accent-violet shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M21 13.255A23.931 23.931 0 0 1 12 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2m4 6h.01M5 20h14a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2Z" />
            </svg>
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Match Job</h4>
            <p className="text-[10px] text-slate-500">Tailor with AI</p>
          </div>
        </Link>
        <Link
          to="/ats-checker"
          className="glass-card p-4 flex items-center gap-3 hover:border-emerald-500/30 hover:-translate-y-0.5 transition-all text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-emerald-500/10 flex items-center justify-center text-emerald-400 shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
            </svg>
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Check ATS</h4>
            <p className="text-[10px] text-slate-500">Verify format/metrics</p>
          </div>
        </Link>
        <Link
          to="/cover-letter"
          className="glass-card p-4 flex items-center gap-3 hover:border-amber-500/30 hover:-translate-y-0.5 transition-all text-left"
        >
          <div className="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center text-amber-400 shrink-0">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 19v-8.93a2 2 0 0 1 .89-1.664l8-5.333a2 2 0 0 1 2.22 0l8 5.333A2 2 0 0 1 21 10.07V19M3 19a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2M3 19l6.75-4.5M21 19l-6.75-4.5M3 10l6.75 4.5M21 10l-6.75 4.5m0 0-3-2m0 0-3 2" />
            </svg>
          </div>
          <div>
            <h4 className="text-xs font-bold text-white uppercase tracking-wider">Cover Letter</h4>
            <p className="text-[10px] text-slate-500">Draft custom letter</p>
          </div>
        </Link>
      </div>

      {/* My Resumes */}
      <div className="flex items-center justify-between mb-5">
        <h2 className="text-lg font-semibold text-white">My resumes</h2>
        <Link to="/resumes" className="text-sm text-accent-light hover:text-white transition-colors">
          See all →
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-5">
        {/* Resume Cards */}
        {resumes.map((resume) => (
          <Link
            key={resume.id}
            to={`/builder/${resume.id}`}
            className="glass-card p-5 hover:-translate-y-1 transition-all duration-300 hover:border-white/[0.12] group cursor-pointer relative"
          >
            {/* Delete Resume Button */}
            <button
              onClick={(e) => handleDelete(e, resume.id)}
              className="absolute top-4 right-4 p-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500/25 z-20"
              title="Delete Resume"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
            {/* Preview Thumbnail */}
            <div className="w-full h-36 rounded-lg bg-white/[0.04] border border-white/[0.06] mb-4 overflow-hidden group-hover:border-accent/30 transition-colors">
              <ResumeMiniPreview data={resume.data} template={resume.data?.template} thumbnail={resume.thumbnail} />
            </div>

            <div className="flex items-center justify-between mb-1">
              <h3 className="font-semibold text-white text-sm truncate pr-2">{resume.name || "Untitled Resume"}</h3>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full ${
                (resume.atsScore || 82) >= 80 ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/25" :
                (resume.atsScore || 82) >= 60 ? "bg-amber-500/10 text-amber-400 border border-amber-500/25" :
                "bg-red-500/10 text-red-400 border border-red-500/25"
              }`}>
                ATS: {resume.atsScore || 82}
              </span>
            </div>
            <p className="text-xs text-slate-500 mb-2">
              {resume.data?.template ? resume.data.template.charAt(0).toUpperCase() + resume.data.template.slice(1) : "Modern"} template · Edited {new Date(resume.lastEdited).toLocaleDateString()}
            </p>

            <AtsBar score={resume.atsScore || 82} />
          </Link>
        ))}

        {/* Create New Card */}
        <button
          onClick={() => setShowTemplateModal(true)}
          className="glass-card p-5 border-dashed border-white/[0.08] hover:border-accent/30 hover:-translate-y-1 transition-all duration-300 flex flex-col items-center justify-center min-h-[260px] group cursor-pointer text-center w-full"
        >
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] group-hover:bg-accent/10 flex items-center justify-center mb-3 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-6 h-6 text-slate-500 group-hover:text-accent-light transition-colors">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
          </div>
          <span className="text-sm text-slate-500 group-hover:text-slate-300 transition-colors font-medium">
            Create new resume
          </span>
        </button>

        {/* Create with AI Card */}
        <button
          onClick={() => setShowAiModal(true)}
          className="glass-card p-5 border-dashed border-white/[0.08] hover:border-violet-500/30 hover:-translate-y-1 transition-all duration-300 flex flex-col items-center justify-center min-h-[260px] group cursor-pointer text-center w-full"
        >
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] group-hover:bg-violet-500/10 flex items-center justify-center mb-3 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-6 h-6 text-slate-500 group-hover:text-violet-300 transition-colors">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 21l5.813-4.904m-1.428-9.411L12 3m0 0L9.615 4.685M12 3v13.5" />
            </svg>
          </div>
          <span className="text-sm text-slate-500 group-hover:text-slate-300 transition-colors font-medium">
            Create with AI
          </span>
        </button>
      </div>

      {/* My Cover Letters Section */}
      <div className="flex items-center justify-between mt-12 mb-5">
        <h2 className="text-lg font-semibold text-white">My cover letters</h2>
        <Link to="/cover-letter" className="text-sm text-accent-light hover:text-white transition-colors">
          Create Letter →
        </Link>
      </div>

      <div className="grid grid-cols-3 gap-5">
        {/* Cover Letter Cards */}
        {coverLetters.map((cl) => (
          <Link
            key={cl.id}
            to={`/cover-letter?id=${cl.id}`}
            className="glass-card p-5 hover:-translate-y-1 transition-all duration-300 hover:border-white/[0.12] group cursor-pointer relative"
          >
            {/* Delete Cover Letter Button */}
            <button
              onClick={(e) => handleDeleteCoverLetter(e, cl.id)}
              className="absolute top-4 right-4 p-1.5 rounded-lg bg-red-500/10 border border-red-500/20 text-red-400 opacity-0 group-hover:opacity-100 transition-all hover:bg-red-500/25 z-20"
              title="Delete Cover Letter"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
            {/* Preview Thumbnail */}
            <div className="w-full h-36 rounded-lg bg-white/[0.04] border border-white/[0.06] mb-4 flex flex-col justify-between p-4 group-hover:border-accent/30 transition-colors overflow-hidden relative">
              <span className="text-[9px] uppercase font-extrabold tracking-wider text-accent-light px-2 py-0.5 rounded-md bg-accent/10 border border-accent/20 w-fit">
                {cl.tone || "Professional"}
              </span>
              <p className="text-[11px] text-slate-400 italic line-clamp-3 leading-relaxed mt-2 select-none">
                {cl.content ? cl.content.slice(0, 150) + "..." : "Drafting in progress..."}
              </p>
            </div>

            <h3 className="font-semibold text-white text-sm mb-1 truncate">{cl.name || "Untitled Letter"}</h3>
            <p className="text-xs text-slate-500">
              {cl.companyName || "No Company"} · Edited {new Date(cl.lastEdited).toLocaleDateString()}
            </p>
          </Link>
        ))}

        {/* Create New Card */}
        <Link
          to="/cover-letter"
          className="glass-card p-5 border-dashed border-white/[0.08] hover:border-accent/30 hover:-translate-y-1 transition-all duration-300 flex flex-col items-center justify-center min-h-[260px] group cursor-pointer text-center w-full"
        >
          <div className="w-12 h-12 rounded-2xl bg-white/[0.04] group-hover:bg-accent/10 flex items-center justify-center mb-3 transition-colors">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="w-6 h-6 text-slate-500 group-hover:text-accent-light transition-colors">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
          </div>
          <span className="text-sm text-slate-500 group-hover:text-slate-300 transition-colors font-medium">
            Create new cover letter
          </span>
        </Link>
      </div>

      {/* Activity & Tip Section (Side by side in 3-column bento layout) */}
      <div className="grid lg:grid-cols-3 gap-6 mt-12">
        {/* Resume Strength Gauge */}
        <div className="glass-card p-6 shadow-xl relative overflow-hidden flex flex-col justify-between border-accent/20 bg-gradient-to-br from-accent/5 to-transparent">
          <div className="absolute top-[-20%] left-[-20%] w-32 h-32 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-cyan-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
              Resume Strength
            </h3>
            
            {/* SVG Progress Circle */}
            <div className="flex flex-col items-center justify-center my-4">
              <div className="relative w-28 h-28 flex items-center justify-center">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  {/* Background Circle */}
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="rgba(255,255,255,0.06)"
                    strokeWidth="8"
                    fill="transparent"
                  />
                  {/* Progress Circle with cyan/violet gradient */}
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    stroke="url(#ats-gauge-grad)"
                    strokeWidth="8"
                    fill="transparent"
                    strokeDasharray={251.2}
                    strokeDashoffset={251.2 - (251.2 * avgAts) / 100}
                    strokeLinecap="round"
                    className="transition-all duration-1000 ease-out"
                  />
                  <defs>
                    <linearGradient id="ats-gauge-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="100%" stopColor="#8b5cf6" />
                    </linearGradient>
                  </defs>
                </svg>
                {/* Center text */}
                <div className="absolute text-center">
                  <span className="text-2xl font-bold text-white">{avgAts}</span>
                  <span className="text-slate-500 text-[10px] block">Average</span>
                </div>
              </div>
            </div>
            
            {/* Recommendation message */}
            <p className="text-[11px] text-slate-400 text-center leading-relaxed mt-2 min-h-[32px]">
              {resumes.length === 0
                ? "Create a resume and check ATS to view insights."
                : avgAts >= 80
                ? "🎉 Your resumes are highly competitive and optimized!"
                : avgAts >= 60
                ? "📈 Good start! Improve formatting and add metrics to reach 85+."
                : "⚠️ Your ATS scores are low. Try adding missing sections or tailoring to job descriptions."}
            </p>
          </div>
          
          <div className="flex items-center justify-between mt-4 pt-4 border-t border-white/5 text-[10px] text-slate-500 font-medium">
            <span>Overall rating: {avgAts >= 80 ? "Excellent" : avgAts >= 60 ? "Good" : "Needs work"}</span>
            <span>{resumes.length} {resumes.length === 1 ? "Resume" : "Resumes"}</span>
          </div>
        </div>

        {/* Recent Activity Feed */}
        <div className="glass-card p-6 shadow-xl relative overflow-hidden flex flex-col justify-between">
          <div className="absolute top-0 right-0 w-32 h-32 bg-cyan-500/5 rounded-full blur-2xl pointer-events-none" />
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-cyan-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M13 10V3L4 14h7v7l9-11h-7z" />
              </svg>
              Recent Activity
            </h3>
            <div className="space-y-3 overflow-y-auto max-h-[160px] pr-1">
              {liveActivities.length > 0 ? liveActivities.map((act) => (
                <div key={act.id} className="flex items-start justify-between gap-3 p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.04] hover:border-white/[0.08] transition-all">
                  <p className="text-xs text-slate-300 font-medium leading-relaxed">{act.text}</p>
                  <span className="text-[10px] text-slate-500 shrink-0 font-medium">{act.time}</span>
                </div>
              )) : (
                <div className="flex items-center gap-3 p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                  <p className="text-xs text-slate-500 italic">No activity yet — create your first resume to get started.</p>
                </div>
              )}
            </div>
          </div>
          <div className="mt-4 pt-4 border-t border-white/5 flex justify-end">
            <span className="text-[10px] text-slate-500 font-medium">Synced & up-to-date</span>
          </div>
        </div>

        {/* Draftbot Mascot & Daily Tip */}
        <div className="glass-card p-6 shadow-xl relative overflow-hidden flex flex-col justify-between border-accent/20 bg-gradient-to-br from-accent/5 to-transparent">
          <div className="absolute top-[-20%] right-[-20%] w-32 h-32 bg-accent/10 rounded-full blur-2xl pointer-events-none" />
          <div>
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <svg className="w-4 h-4 text-accent" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.663 17h4.673M12 3v1m6.364 1.636l-.707.707M21 12h-1M4 12H3m3.343-5.657l-.707-.707m2.828 9.9a5 5 0 117.072 0l-.548.547A3.374 3.374 0 0014 18.469V19a2 2 0 11-4 0v-.531c0-.895-.356-1.754-.988-2.386l-.548-.547z" />
                </svg>
                Daily Tip from Draftbot
              </div>
              <button 
                onClick={handleNextTip}
                className="p-1 rounded-md text-slate-500 hover:text-accent-light hover:bg-white/[0.04] transition-all"
                title="Get another tip"
              >
                <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M16.023 9.348h4.992v-.001M2.985 19.644v-4.992m0 0h4.992m-4.993 0l3.181 3.183a8.25 8.25 0 0013.803-3.7M4.031 9.865a8.25 8.25 0 0113.803-3.7l3.181 3.182m0-4.991v4.99" />
                </svg>
              </button>
            </h3>
            <p className="text-xs text-slate-300 leading-relaxed italic mt-2 min-h-[60px]">
              "{dailyTip}"
            </p>
          </div>
          <div className="flex items-center gap-2 mt-4 pt-4 border-t border-white/5">
            <div className="w-8 h-8 rounded-full bg-accent/20 flex items-center justify-center text-accent-light shrink-0">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a5 5 0 0 1 5 5v2a1 1 0 0 1 1 1v6a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-6a1 1 0 0 1 1-1V7a5 5 0 0 1 5-5z M9 9h6 M9 13h.01 M15 13h.01" />
              </svg>
            </div>
            <div>
              <p className="text-[10px] font-bold text-white leading-none">Draftbot AI</p>
              <p className="text-[8px] text-slate-500 mt-0.5">Your virtual resume coach</p>
            </div>
          </div>
        </div>
      </div>
      </div>

      {/* Template Picker Modal */}
      {showTemplateModal && (
        <TemplatePickerModal
          onClose={() => setShowTemplateModal(false)}
          onSelect={(templateId) => {
            setShowTemplateModal(false);
            navigate(`/builder/new?template=${templateId}`);
          }}
        />
      )}

      {/* AI Initializer Modal */}
      {showAiModal && (
        <AiPromptModal
          onClose={() => setShowAiModal(false)}
          userEmail={userEmail}
          resumesKey={resumesKey}
        />
      )}
    </div>
  );
}

export default Dashboard;
