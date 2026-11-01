import { useState } from "react";
import { useNavigate } from "react-router-dom";

function AiPromptModal({ onClose, userEmail, resumesKey }) {
  const navigate = useNavigate();
  const [prompt, setPrompt] = useState("");
  const [experienceLevel, setExperienceLevel] = useState("Mid");
  const [template, setTemplate] = useState("modern");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const templates = [
    { id: "modern", name: "Modern", desc: "Clean dual-column layout with tech accents" },
    { id: "minimalist", name: "Minimalist", desc: "Elegant serif design ideal for traditional fields" },
    { id: "executive", name: "Executive", desc: "Double-bordered, formal corporate styling" },
    { id: "creative", name: "Creative", desc: "Vibrant header with side details for creators" }
  ];

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!prompt.trim()) {
      setError("Please enter a target role or summary prompt.");
      return;
    }
    if (prompt.trim().length < 10) {
      setError("Please provide a more detailed prompt (at least 10 characters).");
      return;
    }

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/ai/generate-resume", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ prompt, experienceLevel, template })
      });

      if (!response.ok) {
        throw new Error("Failed to initialize resume with AI. Please try again.");
      }

      const { resumeData } = await response.json();
      if (!resumeData) {
        throw new Error("No resume data returned from server.");
      }

      // Create a new resume entry object
      const newId = "res-" + Date.now().toString();
      const savedResumes = JSON.parse(localStorage.getItem(resumesKey) || "[]");

      const newResumeObj = {
        id: newId,
        name: `AI: ${prompt.trim().slice(0, 25)}${prompt.trim().length > 25 ? "..." : ""}`,
        lastEdited: Date.now(),
        atsScore: 80, // Default baseline estimate
        data: resumeData
      };

      savedResumes.push(newResumeObj);
      localStorage.setItem(resumesKey, JSON.stringify(savedResumes));

      // Close modal and navigate to builder
      onClose();
      navigate(`/builder/${newId}`);
    } catch (err) {
      console.error(err);
      setError(err.message || "An unexpected error occurred.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 backdrop-blur-md p-4 overflow-y-auto animate-in fade-in duration-200">
      <div className="bg-[#0a1424] border border-white/10 rounded-2xl w-full max-w-xl p-6 shadow-2xl relative overflow-hidden flex flex-col my-8">
        {/* Background glows */}
        <div className="absolute top-0 right-0 w-32 h-32 bg-violet-600/10 rounded-full blur-2xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-32 h-32 bg-cyan-500/10 rounded-full blur-2xl pointer-events-none" />

        {/* Modal Header */}
        <div className="flex justify-between items-start mb-5 relative z-10">
          <div>
            <h2 className="text-xl font-bold text-white flex items-center gap-2">
              <span className="text-violet-400">✨</span>
              Create Resume with AI
            </h2>
            <p className="text-slate-400 text-xs mt-1">
              Initialize a high-fidelity, ATS-optimized resume draft instantly.
            </p>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-white bg-white/5 hover:bg-white/10 p-1.5 rounded-lg transition-colors"
          >
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        {/* Modal Form */}
        <form onSubmit={handleSubmit} className="space-y-5 relative z-10 text-left">
          {/* Prompt description */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Describe Your Target Role & Background
            </label>
            <textarea
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="e.g., Senior React Developer with 5 years of experience building scalable dashboards and micro-frontends..."
              className="w-full min-h-[100px] bg-[#070b14] border border-white/10 hover:border-white/20 focus:border-violet-500 focus:ring-1 focus:ring-violet-500/30 rounded-xl p-3 text-sm text-slate-100 placeholder-slate-500 focus:outline-none transition-all resize-none"
              disabled={loading}
            />
          </div>

          {/* Experience level selection */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Experience Level
            </label>
            <div className="grid grid-cols-3 gap-2">
              {["Entry", "Mid", "Senior"].map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setExperienceLevel(level)}
                  className={`py-2 px-3 rounded-xl border text-xs font-semibold tracking-wide transition-all ${
                    experienceLevel === level
                      ? "bg-violet-600/20 border-violet-500 text-violet-300 shadow-lg shadow-violet-500/10"
                      : "bg-[#070b14] border-white/5 text-slate-400 hover:border-white/10 hover:text-white"
                  }`}
                  disabled={loading}
                >
                  {level} Level
                </button>
              ))}
            </div>
          </div>

          {/* Template Choice */}
          <div>
            <label className="block text-xs font-bold text-slate-300 uppercase tracking-wider mb-2">
              Select Initial Template
            </label>
            <div className="grid grid-cols-2 gap-2">
              {templates.map((tpl) => (
                <button
                  key={tpl.id}
                  type="button"
                  onClick={() => setTemplate(tpl.id)}
                  className={`p-3 rounded-xl border text-left transition-all flex flex-col justify-between h-20 ${
                    template === tpl.id
                      ? "bg-cyan-500/15 border-cyan-500 text-cyan-300 shadow-lg shadow-cyan-500/10"
                      : "bg-[#070b14] border-white/5 text-slate-400 hover:border-white/10 hover:text-white"
                  }`}
                  disabled={loading}
                >
                  <span className="text-xs font-bold text-slate-100">{tpl.name}</span>
                  <span className="text-[10px] text-slate-500 line-clamp-2 leading-relaxed">{tpl.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {error && (
            <div className="text-xs font-semibold text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl p-3">
              ⚠️ {error}
            </div>
          )}

          {/* Buttons */}
          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 bg-white/5 hover:bg-white/10 border border-white/5 rounded-xl text-xs font-semibold text-slate-300 hover:text-white transition-all"
              disabled={loading}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-gradient-to-r from-violet-600 to-indigo-600 hover:from-violet-500 hover:to-indigo-500 text-white rounded-xl text-xs font-bold transition-all shadow-lg hover:shadow-violet-600/20 flex items-center justify-center gap-2 min-w-[140px] disabled:opacity-50 disabled:cursor-not-allowed"
              disabled={loading}
            >
              {loading ? (
                <>
                  <svg className="animate-spin h-3 w-3 text-white" viewBox="0 0 24 24" fill="none">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                  </svg>
                  Drafting Resume...
                </>
              ) : (
                <>
                  <span>✨</span>
                  Generate with AI
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default AiPromptModal;
