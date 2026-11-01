import { useState, useEffect } from "react";
import { Link } from "react-router-dom";

function SettingsPage() {
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;
  const coverLettersKey = `savedCoverLetters_${userEmail}`;
  const userName = localStorage.getItem("userName") || "Sri Aarush";

  // State configurations
  const [profileName, setProfileName] = useState(userName);
  const [targetTitle, setTargetTitle] = useState(() => {
    const saved = localStorage.getItem("default_target_title");
    if (saved) return saved;
    try {
      const resumes = JSON.parse(localStorage.getItem(resumesKey) || "[]");
      if (resumes.length > 0) return resumes[0].data?.personal?.title || "";
    } catch {}
    return "Software Engineer";
  });

  const [connectedGoogle, setConnectedGoogle] = useState(() => {
    const saved = localStorage.getItem("connected_google");
    return saved === null ? true : saved === "true";
  });
  const [connectedGithub, setConnectedGithub] = useState(() => {
    const saved = localStorage.getItem("connected_github");
    return saved === "true";
  });

  // App settings
  const [defaultTemplate, setDefaultTemplate] = useState(() => localStorage.getItem("default_template") || "modern");
  const [defaultFont, setDefaultFont] = useState(() => localStorage.getItem("default_font") || "inter");
  const [llmTone, setLlmTone] = useState(() => localStorage.getItem("default_llm_tone") || "professional");

  const [statusMsg, setStatusMsg] = useState("");

  const handleSaveSettings = () => {
    localStorage.setItem("userName", profileName);
    localStorage.setItem("default_target_title", targetTitle);
    localStorage.setItem("default_template", defaultTemplate);
    localStorage.setItem("default_font", defaultFont);
    localStorage.setItem("default_llm_tone", llmTone);
    localStorage.setItem("connected_google", connectedGoogle ? "true" : "false");
    localStorage.setItem("connected_github", connectedGithub ? "true" : "false");
    
    // Log activity
    try {
      const activityKey = `recentActivity_${userEmail}`;
      const saved = localStorage.getItem(activityKey);
      const list = saved ? JSON.parse(saved) : [];
      list.unshift({ id: Date.now(), text: "Updated profile preferences", time: "Just now" });
      localStorage.setItem(activityKey, JSON.stringify(list.slice(0, 10)));
    } catch {}

    setStatusMsg("✓ Settings successfully saved!");
    setTimeout(() => setStatusMsg(""), 3000);
  };

  // Export JSON data containing all saved assets
  const handleExportData = () => {
    try {
      const resumes = localStorage.getItem(resumesKey) || "[]";
      const coverLetters = localStorage.getItem(coverLettersKey) || "[]";
      
      const payload = {
        exportedAt: new Date().toISOString(),
        user: userEmail,
        resumes: JSON.parse(resumes),
        coverLetters: JSON.parse(coverLetters)
      };

      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `resumiq-backup-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);

      setStatusMsg("✓ JSON data export successfully generated and downloaded!");
      setTimeout(() => setStatusMsg(""), 3000);
    } catch (err) {
      console.error(err);
      alert("Failed to export data.");
    }
  };

  // Reset local storage
  const handleResetData = () => {
    if (window.confirm("WARNING: This will delete all saved resumes, cover letters, and activities. This action is irreversible. Proceed?")) {
      localStorage.removeItem(resumesKey);
      localStorage.removeItem(coverLettersKey);
      localStorage.removeItem(`recentActivity_${userEmail}`);
      localStorage.removeItem(`pdf_download_history_${userEmail}`);
      setStatusMsg("⚠ All local data reset successfully. Reloading...");
      setTimeout(() => {
        window.location.href = "/dashboard";
      }, 1500);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628] p-8 max-w-6xl mx-auto z-10">
      {/* Background patterns */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-5%] w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px] pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between mb-8 relative">
        <div>
          <h1 className="text-2xl font-bold text-white">Settings</h1>
          <p className="text-slate-400 text-sm mt-1">Profile defaults and application configuration</p>
        </div>
        <Link
          to="/dashboard"
          className="flex items-center gap-2 px-4 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white rounded-xl text-sm font-semibold transition-all duration-200"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Toast alert */}
      {statusMsg && (
        <div className="mb-6 p-3 bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-xs font-semibold rounded-xl animate-fade-in relative">
          {statusMsg}
        </div>
      )}

      {/* Bento Grid layout */}
      <div className="grid md:grid-cols-3 gap-6 relative">
        {/* Left Card: Profile & Auth Connections */}
        <div className="space-y-6 md:col-span-2">
          {/* Profile Details */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
              </svg>
              Profile Defaults
            </h3>

            <div className="grid md:grid-cols-2 gap-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Display Name
                </label>
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  className="w-full bg-white/[0.02] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none transition-all"
                />
              </div>
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default Target Title
                </label>
                <input
                  type="text"
                  value={targetTitle}
                  onChange={(e) => setTargetTitle(e.target.value)}
                  className="w-full bg-white/[0.02] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-4 py-2.5 text-xs text-white focus:outline-none transition-all"
                />
              </div>
            </div>
            <button
              onClick={handleSaveSettings}
              className="mt-5 px-5 py-2.5 bg-gradient-to-r from-accent to-accent-violet hover:shadow-lg transition-all rounded-xl text-xs font-bold uppercase tracking-wider text-white"
            >
              Save Profile Changes
            </button>
          </div>

          {/* Preferences */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9.594 3.94c.09-.542.56-.94 1.11-.94h2.593c.55 0 1.02.398 1.11.94l.213 1.281c.063.374.313.686.645.87.074.04.147.083.22.127.325.196.72.257 1.075.124l1.217-.456a1.125 1.125 0 0 1 1.37.49l1.296 2.247a1.125 1.125 0 0 1-.26 1.431l-1.003.827c-.293.241-.438.613-.43.992a7.723 7.723 0 0 1 0 .255c-.008.378.137.75.43.991l1.004.827c.424.35.534.955.26 1.43l-1.298 2.247a1.125 1.125 0 0 1-1.369.491l-1.217-.456c-.355-.133-.75-.072-1.076.124a6.47 6.47 0 0 1-.22.128c-.331.183-.581.495-.644.869l-.213 1.281c-.09.543-.56.94-1.11.94h-2.594c-.55 0-1.019-.398-1.11-.94l-.213-1.281c-.062-.374-.312-.686-.644-.87a6.52 6.52 0 0 1-.22-.127c-.325-.196-.72-.257-1.076-.124l-1.217.456a1.125 1.125 0 0 1-1.369-.49l-1.297-2.247a1.125 1.125 0 0 1 .26-1.431l1.004-.827c.292-.24.437-.613.43-.991a6.932 6.932 0 0 1 0-.255c.007-.38-.138-.751-.43-.992l-1.004-.827a1.125 1.125 0 0 1-.26-1.43l1.297-2.247a1.125 1.125 0 0 1 1.37-.491l1.216.456c.356.133.751.072 1.076-.124.072-.044.146-.086.22-.128.332-.183.582-.495.644-.869l.214-1.28ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
              </svg>
              App Preferences
            </h3>

            <div className="grid md:grid-cols-3 gap-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default Template
                </label>
                <select
                  value={defaultTemplate}
                  onChange={(e) => setDefaultTemplate(e.target.value)}
                  className="w-full bg-[#0d1829] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none cursor-pointer"
                >
                  <option value="modern">Modern</option>
                  <option value="executive">Executive</option>
                  <option value="minimalist">Minimalist</option>
                </select>
              </div>
              
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default Font Face
                </label>
                <select
                  value={defaultFont}
                  onChange={(e) => setDefaultFont(e.target.value)}
                  className="w-full bg-[#0d1829] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none cursor-pointer"
                >
                  <option value="inter">Inter (Sans-Serif)</option>
                  <option value="ebgaramond">EB Garamond (Serif)</option>
                  <option value="outfit">Outfit (Modern)</option>
                </select>
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Default AI Writing Tone
                </label>
                <select
                  value={llmTone}
                  onChange={(e) => setLlmTone(e.target.value)}
                  className="w-full bg-[#0d1829] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-3 py-2.5 text-xs text-white focus:outline-none cursor-pointer"
                >
                  <option value="professional">Professional</option>
                  <option value="friendly">Friendly</option>
                  <option value="bold">Bold & Confident</option>
                  <option value="concise">Concise & Direct</option>
                </select>
              </div>
            </div>
          </div>
        </div>

        {/* Right Column: Connection states and Data Management */}
        <div className="space-y-6">
          {/* OAuth Connections */}
          <div className="glass-card p-6">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-amber-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75m-3-7.036A11.959 11.959 0 0 1 3.598 6 11.99 11.99 0 0 0 3 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751A11.956 11.956 0 0 1 12 5.25v0Z" />
              </svg>
              Connected Accounts
            </h3>

            <div className="space-y-3">
              {/* Google */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                <div className="flex items-center gap-2.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span className="text-xs text-white font-medium">Google Auth</span>
                </div>
                <button
                  onClick={() => setConnectedGoogle(!connectedGoogle)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                    connectedGoogle
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20"
                      : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.08]"
                  }`}
                >
                  {connectedGoogle ? "Connected" : "Connect"}
                </button>
              </div>

              {/* GitHub */}
              <div className="flex items-center justify-between p-3 rounded-xl bg-white/[0.02] border border-white/[0.04]">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2 h-2 rounded-full ${connectedGithub ? "bg-emerald-500 animate-pulse" : "bg-slate-600"}`} />
                  <span className="text-xs text-white font-medium">GitHub Auth</span>
                </div>
                <button
                  onClick={() => setConnectedGithub(!connectedGithub)}
                  className={`px-3 py-1 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all ${
                    connectedGithub
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 hover:bg-emerald-500/20"
                      : "bg-white/[0.04] text-slate-400 border border-white/[0.08] hover:bg-white/[0.08]"
                  }`}
                >
                  {connectedGithub ? "Connected" : "Connect"}
                </button>
              </div>
            </div>
          </div>

          {/* Data Management */}
          <div className="glass-card p-6 border-red-500/20 bg-gradient-to-br from-red-500/5 to-transparent">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-red-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3Z" />
              </svg>
              Data Management
            </h3>

            <div className="space-y-3">
              <button
                onClick={handleExportData}
                className="w-full py-2.5 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white rounded-xl text-xs font-semibold transition-all duration-200"
              >
                Export JSON Data Backup
              </button>

              <button
                onClick={handleResetData}
                className="w-full py-2.5 bg-red-500/10 hover:bg-red-500/25 border border-red-500/25 text-red-400 rounded-xl text-xs font-bold uppercase tracking-wider transition-all"
              >
                Purge All Local Data
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export default SettingsPage;
