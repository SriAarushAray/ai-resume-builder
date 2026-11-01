import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { calculateAtsScore } from "../utils/atsScorer";
import { TemplatePickerModal } from "./TemplatesPage";
import AiPromptModal from "../components/AiPromptModal";
import { reconcileCloudSync, syncResumeToFirestore, deleteResumeFromFirestore } from "../utils/firestoreSync";
import { ResumeMiniPreview } from "./Dashboard";

const renderTemplateThumbnail = (templateName) => {
  const norm = (templateName || "").toLowerCase();
  
  if (norm === "split" || norm === "two-column" || norm === "photo-sidebar") {
    return (
      <div className="w-full h-full flex relative bg-[#070d19] select-none">
        {/* Left sidebar block */}
        <div className="w-1/3 h-full bg-gradient-to-b from-cyan-500/10 to-violet-500/15 border-r border-white/5 p-2.5 flex flex-col gap-2 justify-start">
          <div className="w-5 h-5 rounded-full bg-cyan-400/25 shrink-0" />
          <div className="w-full h-1 bg-cyan-400/20 rounded-full" />
          <div className="w-4/5 h-1 bg-white/10 rounded-full" />
        </div>
        {/* Right content */}
        <div className="w-2/3 h-full p-2.5 flex flex-col gap-2 justify-start">
          <div className="w-3/4 h-2 bg-white/15 rounded-full" />
          <div className="w-1/2 h-1 bg-white/10 rounded-full" />
          <div className="h-px bg-white/5 w-full my-0.5" />
          <div className="space-y-1 w-full">
            <div className="w-full h-1 bg-white/5 rounded-full" />
            <div className="w-full h-1 bg-white/5 rounded-full" />
            <div className="w-5/6 h-1 bg-white/5 rounded-full" />
          </div>
        </div>
      </div>
    );
  }

  if (norm === "minimalist" || norm === "centered") {
    return (
      <div className="w-full h-full flex flex-col items-center justify-start p-3 bg-[#070d19] gap-2 select-none">
        <div className="w-1/2 h-2 bg-white/15 rounded-full" />
        <div className="w-1/3 h-1 bg-white/10 rounded-full" />
        <div className="w-2/3 h-px bg-white/5 my-0.5" />
        <div className="space-y-1 w-full flex flex-col items-center">
          <div className="w-5/6 h-1 bg-white/5 rounded-full" />
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-4/5 h-1 bg-white/5 rounded-full" />
        </div>
      </div>
    );
  }

  if (norm === "executive") {
    return (
      <div className="w-full h-full flex flex-col justify-start p-3 bg-[#070d19] gap-2.5 select-none">
        <div className="flex justify-between items-center w-full">
          <div className="w-1/2 h-2.5 bg-white/15 rounded-full" />
          <div className="w-6 h-4 rounded bg-violet-500/20 border border-violet-500/20" />
        </div>
        <div className="w-full h-px bg-violet-500/30" />
        <div className="space-y-1 w-full">
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-5/6 h-1 bg-white/5 rounded-full" />
        </div>
      </div>
    );
  }

  // Default: modern or standard
  return (
    <div className="w-full h-full flex flex-col justify-start p-3 bg-[#070d19] gap-2 select-none">
      <div className="w-2/3 h-2 bg-white/15 rounded-full" />
      <div className="w-1/3 h-1 bg-white/10 rounded-full" />
      <div className="h-px bg-white/5 w-full my-0.5" />
      <div className="grid grid-cols-2 gap-2.5 w-full">
        <div className="space-y-1">
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-4/5 h-1 bg-white/5 rounded-full" />
        </div>
        <div className="space-y-1">
          <div className="w-full h-1 bg-white/5 rounded-full" />
          <div className="w-4/5 h-1 bg-white/5 rounded-full" />
        </div>
      </div>
    </div>
  );
};

function ResumesPage() {
  const navigate = useNavigate();
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;

  const [showTemplateModal, setShowTemplateModal] = useState(false);
  const [showAiModal, setShowAiModal] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [templateFilter, setTemplateFilter] = useState("all");
  const [sortBy, setSortBy] = useState("lastEdited"); // lastEdited, name, atsScore
  
  // Modal states for renaming
  const [renamingId, setRenamingId] = useState(null);
  const [renamingName, setRenamingName] = useState("");

  // Menu states (tracks which resume card has its action menu open)
  const [activeMenuId, setActiveMenuId] = useState(null);

  // Click outside menu closer
  useEffect(() => {
    const handleOutsideClick = () => {
      if (activeMenuId !== null) {
        setActiveMenuId(null);
      }
    };
    window.addEventListener("click", handleOutsideClick);
    return () => window.removeEventListener("click", handleOutsideClick);
  }, [activeMenuId]);

  // Sync with Firestore on mount
  useEffect(() => {
    async function initSync() {
      await reconcileCloudSync(userEmail);
      try {
        const keys = Object.keys(localStorage);
        const resumeMap = {};
        keys.forEach(k => {
          if (k === "savedResumes" || k.startsWith("savedResumes_")) {
            const list = JSON.parse(localStorage.getItem(k) || "[]");
            if (Array.isArray(list)) {
              list.forEach(r => {
                if (r && r.id) {
                  const existing = resumeMap[r.id];
                  if (!existing || (r.lastEdited || 0) > (existing.lastEdited || 0)) {
                    resumeMap[r.id] = r;
                  }
                }
              });
            }
          }
        });
        setResumes(Object.values(resumeMap));
      } catch {}
    }
    initSync();
  }, [userEmail, resumesKey]);

  // Load resumes
  const [resumes, setResumes] = useState(() => {
    try {
      const keys = Object.keys(localStorage);
      const resumeMap = {};
      
      keys.forEach(k => {
        if (k === "savedResumes" || k.startsWith("savedResumes_")) {
          const list = JSON.parse(localStorage.getItem(k) || "[]");
          if (Array.isArray(list)) {
            list.forEach(r => {
              if (r && r.id) {
                const existing = resumeMap[r.id];
                if (!existing || (r.lastEdited || 0) > (existing.lastEdited || 0)) {
                  resumeMap[r.id] = r;
                }
              }
            });
          }
        }
      });
      return Object.values(resumeMap);
    } catch {
      return [];
    }
  });

  const handleDelete = (id) => {
    if (window.confirm("Are you sure you want to delete this resume?")) {
      const updated = resumes.filter(r => r.id !== id);
      setResumes(updated);
      
      Object.keys(localStorage).forEach(k => {
        if (k === "savedResumes" || k.startsWith("savedResumes_")) {
          try {
            const list = JSON.parse(localStorage.getItem(k) || "[]");
            if (Array.isArray(list)) {
              const filtered = list.filter(r => r.id !== id);
              localStorage.setItem(k, JSON.stringify(filtered));
            }
          } catch {}
        }
      });
      deleteResumeFromFirestore(userEmail, id);
      setActiveMenuId(null);
      window.dispatchEvent(new Event("resumesChanged"));
    }
  };

  const handleDuplicate = (resume) => {
    const now = Date.now();
    const newResume = {
      ...resume,
      id: `resume_${now}`,
      name: `${resume.name || "Untitled Resume"} (Copy)`,
      lastEdited: now
    };

    const updated = [newResume, ...resumes];
    setResumes(updated);
    localStorage.setItem(resumesKey, JSON.stringify(updated));
    syncResumeToFirestore(userEmail, newResume);
    setActiveMenuId(null);
    window.dispatchEvent(new Event("resumesChanged"));
  };

  const handleRename = () => {
    if (!renamingName.trim()) return;

    const updated = resumes.map(r => {
      if (r.id === renamingId) {
        return { ...r, name: renamingName, lastEdited: Date.now() };
      }
      return r;
    });

    setResumes(updated);
    localStorage.setItem(resumesKey, JSON.stringify(updated));
    
    const renamed = updated.find(r => r.id === renamingId);
    if (renamed) {
      syncResumeToFirestore(userEmail, renamed);
    }

    setRenamingId(null);
    setRenamingName("");
    setActiveMenuId(null);
    window.dispatchEvent(new Event("resumesChanged"));
  };

  // Filter and Sort resumes
  const processedResumes = resumes
    .filter(r => {
      const matchesSearch = (r.name || "").toLowerCase().includes(searchQuery.toLowerCase()) ||
                            (r.data?.personal?.fullName || "").toLowerCase().includes(searchQuery.toLowerCase());
      
      const templateType = r.data?.template || "modern";
      const matchesTemplate = templateFilter === "all" || templateType === templateFilter;
      
      return matchesSearch && matchesTemplate;
    })
    .sort((a, b) => {
      if (sortBy === "name") {
        return (a.name || "").localeCompare(b.name || "");
      }
      if (sortBy === "atsScore") {
        const scoreA = a.atsScore || calculateAtsScore(a.data || {});
        const scoreB = b.atsScore || calculateAtsScore(b.data || {});
        return scoreB - scoreA;
      }
      return (b.lastEdited || 0) - (a.lastEdited || 0);
    });

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628] text-slate-100 flex flex-col p-8">
      {/* Background elements */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.01)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.01)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-5%] w-[450px] h-[450px] bg-cyan-500/10 rounded-full blur-[130px] pointer-events-none" />

      <div className="relative z-10 max-w-6xl mx-auto w-full flex-1 flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between mb-8">
          <div>
            <h1 className="text-2xl font-bold text-white flex items-center gap-2">
              <svg className="w-6 h-6 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10" />
              </svg>
              My Resumes
            </h1>
            <p className="text-slate-400 text-sm mt-1">Manage, duplicate, and tailor your professional CVs.</p>
          </div>
          <button
            onClick={() => setShowTemplateModal(true)}
            className="flex items-center gap-2 px-5 py-2.5 bg-gradient-to-r from-accent to-accent-violet text-white rounded-xl text-sm font-semibold hover:shadow-lg hover:shadow-accent/20 transition-all duration-300 hover:-translate-y-0.5"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
            </svg>
            Create New
          </button>
        </div>

        {/* Search & Filter & Sort Bar */}
        <div className="glass-card p-4 mb-8 flex flex-col md:flex-row gap-4 items-center justify-between shadow-lg">
          {/* Search */}
          <div className="relative w-full md:w-80">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-500">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              placeholder="Search resumes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-[#0c1322] border border-white/[0.08] rounded-xl pl-10 pr-4 py-2 text-sm text-slate-200 focus:outline-none focus:border-accent transition-colors"
            />
          </div>

          {/* Filters */}
          <div className="flex flex-wrap gap-3 w-full md:w-auto items-center justify-end">
            {/* Template Filter */}
            <select
              value={templateFilter}
              onChange={(e) => setTemplateFilter(e.target.value)}
              className="bg-[#0c1322] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-accent transition-colors"
            >
              <option value="all">All Templates</option>
              <option value="modern">Modern</option>
              <option value="executive">Executive</option>
              <option value="minimalist">Minimalist</option>
              <option value="split">Split Sidebar</option>
            </select>

            {/* Sort */}
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="bg-[#0c1322] border border-white/[0.08] rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-accent transition-colors"
            >
              <option value="lastEdited">Last Edited</option>
              <option value="name">Name (A-Z)</option>
              <option value="atsScore">ATS Match Score</option>
            </select>
          </div>
        </div>

        {resumes.length > 0 && processedResumes.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center py-20 text-center glass-card border-dashed border-white/10">
            <svg className="w-16 h-16 text-slate-600 mb-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="1" d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
            <h3 className="text-lg font-semibold text-slate-300 mb-1">No resumes match</h3>
            <p className="text-slate-500 text-sm max-w-xs mb-6">Try clearing your filters or create a new resume from scratch.</p>
            <button
              onClick={() => {
                setSearchQuery("");
                setTemplateFilter("all");
              }}
              className="px-4 py-2 bg-white/5 border border-white/10 hover:bg-white/10 text-white rounded-xl text-xs font-semibold transition-all"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {/* Create New Card */}
            <div
              onClick={() => setShowTemplateModal(true)}
              className="glass-card border-dashed border-white/10 hover:border-accent/30 hover:bg-white/[0.03] transition-all duration-300 group cursor-pointer flex flex-col items-center justify-center p-6 text-center min-h-[300px]"
            >
              <div className="w-12 h-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center text-slate-400 group-hover:text-accent group-hover:border-accent/30 group-hover:scale-105 transition-all mb-3">
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4.5v15m7.5-7.5h-15" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-white mb-1">Create New Resume</h3>
              <p className="text-[11px] text-slate-500 max-w-[180px]">Select a template and build a tailored CV from scratch.</p>
            </div>

            {/* Create with AI Card */}
            <div
              onClick={() => setShowAiModal(true)}
              className="glass-card border-dashed border-white/10 hover:border-violet-500/30 hover:bg-white/[0.03] transition-all duration-300 group cursor-pointer flex flex-col items-center justify-center p-6 text-center min-h-[300px]"
            >
              <div className="w-12 h-12 rounded-full bg-white/[0.03] border border-white/10 flex items-center justify-center text-slate-400 group-hover:text-violet-400 group-hover:border-violet-500/30 group-hover:scale-105 transition-all mb-3">
                <svg className="w-6 h-6 text-violet-400" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904L9 21l5.813-4.904m-1.428-9.411L12 3m0 0L9.615 4.685M12 3v13.5" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 12l2 2-2 2m-8.5-5.5L12 12l-1.5 1.5" />
                </svg>
              </div>
              <h3 className="text-sm font-bold text-white mb-1">Create with AI</h3>
              <p className="text-[11px] text-slate-500 max-w-[180px]">Kickstart a premium, tailored CV instantly using AI prompts.</p>
            </div>

            {processedResumes.map((resume) => {
              const scoreVal = resume.atsScore || calculateAtsScore(resume.data || {});
              const jobTitleTag = resume.data?.personal?.title || "General Target";
              const templateName = resume.data?.template || "modern";

              return (
                <div
                  key={resume.id}
                  className="glass-card p-5 hover:-translate-y-1 transition-all duration-300 hover:border-white/[0.12] group relative flex flex-col justify-between"
                >
                  <div>
                    {/* Header: Title Tag & Action menu */}
                    <div className="flex items-start justify-between mb-4">
                      {/* Job title tag */}
                      <span className="text-[9px] uppercase font-extrabold tracking-wider text-accent-light px-2 py-0.5 rounded bg-accent/10 border border-accent/20 truncate max-w-[150px]">
                        {jobTitleTag}
                      </span>

                      {/* Menu */}
                      <div className="relative">
                        <button
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setActiveMenuId(activeMenuId === resume.id ? null : resume.id);
                          }}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                          title="Actions Menu"
                        >
                          <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                            <path d="M12 8a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm0 6a2 2 0 1 1 0-4 2 2 0 0 1 0 4z" />
                          </svg>
                        </button>

                        {activeMenuId === resume.id && (
                          <div className="absolute right-0 mt-1.5 w-36 bg-[#0e1626] border border-white/10 rounded-xl shadow-2xl z-30 py-1 overflow-hidden animate-in fade-in slide-in-from-top-1 duration-150">
                            <button
                              onClick={() => {
                                setRenamingId(resume.id);
                                setRenamingName(resume.name || "Untitled Resume");
                              }}
                              className="w-full text-left px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 flex items-center gap-2"
                            >
                              ✏️ Rename
                            </button>
                            <button
                              onClick={() => handleDuplicate(resume)}
                              className="w-full text-left px-4 py-2 text-xs font-semibold text-slate-300 hover:text-white hover:bg-white/5 flex items-center gap-2"
                            >
                              📋 Duplicate
                            </button>
                            <button
                              onClick={() => handleDelete(resume.id)}
                              className="w-full text-left px-4 py-2 text-xs font-semibold text-red-400 hover:text-red-300 hover:bg-red-500/10 border-t border-white/5 flex items-center gap-2"
                            >
                              🗑️ Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Thumbnail representation */}
                    <Link to={`/builder/${resume.id}`}>
                      <div className="w-full h-36 rounded-lg border border-white/[0.06] mb-4 overflow-hidden group-hover:border-accent/30 transition-colors">
                        <ResumeMiniPreview data={resume.data} template={templateName} thumbnail={resume.thumbnail} />
                      </div>
                    </Link>

                    {/* Meta info */}
                    <div className="flex items-start justify-between mb-1.5">
                      <Link to={`/builder/${resume.id}`} className="hover:text-accent-light transition-colors min-w-0 flex-1">
                        <h3 className="font-semibold text-white text-sm truncate pr-2">{resume.name || "Untitled Resume"}</h3>
                      </Link>
                      <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 ${
                        scoreVal >= 80 ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/25" :
                        scoreVal >= 60 ? "bg-amber-500/10 text-amber-400 border border-amber-500/25" :
                        "bg-red-500/10 text-red-400 border border-red-500/25"
                      }`}>
                        Score: {scoreVal}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500 mb-3 capitalize">
                      {templateName} template · Edited {new Date(resume.lastEdited).toLocaleDateString()}
                    </p>
                  </div>

                  {/* Actions footer */}
                  <div className="flex gap-2.5 pt-3 border-t border-white/5 mt-2">
                    <Link
                      to={`/builder/${resume.id}`}
                      className="flex-1 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-white text-[11px] font-bold text-center transition-all flex items-center justify-center gap-1.5"
                    >
                      ✏️ Edit
                    </Link>
                    <button
                      onClick={() => navigate(`/builder/${resume.id}?download=true`)}
                      className="flex-1 py-2 rounded-xl bg-gradient-to-r from-accent to-accent-violet hover:shadow-md hover:shadow-accent/20 text-white text-[11px] font-bold transition-all flex items-center justify-center gap-1.5"
                    >
                      📥 Quick PDF
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Rename Modal Dialog */}
      {renamingId && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="glass-card w-full max-w-sm p-6 shadow-2xl border border-white/10">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-4 border-b border-white/5 pb-2">Rename Resume</h3>
            <div className="space-y-4">
              <input
                type="text"
                value={renamingName}
                onChange={(e) => setRenamingName(e.target.value)}
                className="w-full bg-[#0c1322] border border-white/10 rounded-xl px-4 py-2.5 text-sm text-white focus:outline-none focus:border-accent transition-colors"
                placeholder="New name..."
              />
              <div className="flex gap-3 justify-end">
                <button
                  onClick={() => setRenamingId(null)}
                  className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/5 text-slate-400 text-xs font-bold transition-all"
                >
                  Cancel
                </button>
                <button
                  onClick={handleRename}
                  className="px-4 py-2 rounded-xl bg-gradient-to-r from-accent to-accent-violet text-white text-xs font-bold transition-all"
                >
                  Rename
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Template picker */}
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

export default ResumesPage;
