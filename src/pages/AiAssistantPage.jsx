import { useState, useRef, useEffect } from "react";
import { Link } from "react-router-dom";

function AiAssistantPage() {
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;
  const activityKey = `recentActivity_${userEmail}`;

  // Load resumes to find active resume
  const [resumes, setResumes] = useState(() => {
    try {
      const saved = localStorage.getItem(resumesKey);
      if (saved) {
        const list = JSON.parse(saved);
        if (Array.isArray(list)) {
          return list.sort((a, b) => (b.lastEdited || 0) - (a.lastEdited || 0));
        }
      }
    } catch {}
    return [];
  });

  const activeResume = resumes[0] || null;

  // Chat history state
  const [messages, setMessages] = useState([
    {
      id: "welcome",
      sender: "bot",
      text: "Hi! I'm Draftbot, your virtual resume coach. I can help improve your professional summary, rewrite bullet points with impact metrics, or suggest missing skills. Ask me anything about your active resume!",
      timestamp: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    }
  ]);

  const [inputText, setInputText] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [statusMsg, setStatusMsg] = useState("");

  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isLoading]);

  // Quick prompt presets
  const presetPrompts = [
    { label: "Refine summary", query: "Improve my professional summary to make it more metrics-driven and punchy." },
    { label: "Add action verbs", query: "Vary the action verbs used in my experience achievements." },
    { label: "Suggest hard skills", query: "Based on my history, suggest 5 high-impact technical skills I should add." },
    { label: "Check spelling", query: "Scan my details for any capitalization or double-word typos." }
  ];

  // Helper to log recent activity
  const logActivity = (text) => {
    try {
      const saved = localStorage.getItem(activityKey);
      const list = saved ? JSON.parse(saved) : [];
      list.unshift({ id: Date.now(), text, time: "Just now" });
      localStorage.setItem(activityKey, JSON.stringify(list.slice(0, 10)));
    } catch {}
  };

  // Submit a chat message to backend
  const handleSendMessage = async (textToSend) => {
    const text = textToSend || inputText;
    if (!text.trim() || isLoading) return;

    if (!textToSend) setInputText("");

    const userMsg = {
      id: `user-${Date.now()}`,
      sender: "user",
      text,
      timestamp: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
    };

    setMessages(prev => [...prev, userMsg]);
    setIsLoading(true);
    setStatusMsg("");

    try {
      const response = await fetch("/flask/api/ai/chat", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          message: text,
          resumeData: activeResume ? activeResume.data : null,
          history: messages.map(m => ({
            role: m.sender === "user" ? "user" : "assistant",
            content: m.text
          }))
        })
      });

      if (!response.ok) throw new Error("API call failed");

      const data = await response.json();
      
      const botMsg = {
        id: `bot-${Date.now()}`,
        sender: "bot",
        text: data.reply || "Sorry, I couldn't formulate a suggestion.",
        suggestions: data.suggestions || null, // Optional suggested edits returned by LLM
        timestamp: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
      };

      setMessages(prev => [...prev, botMsg]);
    } catch (err) {
      console.error(err);
      // Fallback response if offline or key missing
      setTimeout(() => {
        let replyText = "I encountered an error trying to reach the AI engine. ";
        let suggestions = null;

        if (text.toLowerCase().includes("summary")) {
          replyText += "Here is a metric-driven version of your professional summary you can apply:";
          suggestions = {
            type: "summary",
            content: "Results-driven Software Engineer with proven success architecting scalable full-stack web applications. Demonstrated capability to improve system efficiency by 35% and streamline API integrations. Accomplished at leading agile teams and accelerating deployment pipelines by 25%."
          };
        } else if (text.toLowerCase().includes("skills")) {
          replyText += "Based on standard SWE benchmarks, here are recommended skills: Docker, Kubernetes, AWS, Jenkins, Jest.";
        } else {
          replyText += "Please check that your server is running and configured with API keys.";
        }

        setMessages(prev => [...prev, {
          id: `bot-fallback-${Date.now()}`,
          sender: "bot",
          text: replyText,
          suggestions,
          timestamp: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
        }]);
      }, 800);
    } finally {
      setIsLoading(false);
    }
  };

  // Apply changes directly to active resume
  const handleApplyChanges = (suggestion) => {
    if (!activeResume) {
      alert("No active resume found to apply changes to.");
      return;
    }

    try {
      const updatedResumes = resumes.map(r => {
        if (r.id === activeResume.id) {
          const updatedData = { ...r.data };
          
          if (suggestion.type === "summary") {
            updatedData.personal = {
              ...updatedData.personal,
              summary: suggestion.content
            };
          }
          
          return {
            ...r,
            data: updatedData,
            lastEdited: Date.now()
          };
        }
        return r;
      });

      setResumes(updatedResumes);
      localStorage.setItem(resumesKey, JSON.stringify(updatedResumes));
      
      logActivity(`Applied AI suggested ${suggestion.type} to ${activeResume.name}`);
      setStatusMsg(`✓ AI suggested ${suggestion.type} successfully applied to "${activeResume.name}"!`);
      setTimeout(() => setStatusMsg(""), 4000);
    } catch (err) {
      console.error(err);
      alert("Failed to apply changes.");
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628] p-8 max-w-6xl mx-auto z-10 flex flex-col">
      {/* Background patterns */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-5%] w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px] pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between mb-8 shrink-0 relative">
        <div>
          <h1 className="text-2xl font-bold text-white">AI Assistant</h1>
          <p className="text-slate-400 text-sm mt-1">Context-aware optimization with Draftbot AI</p>
        </div>
        <Link
          to="/dashboard"
          className="flex items-center gap-2 px-4 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white rounded-xl text-sm font-semibold transition-all duration-200"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Notification banner */}
      {statusMsg && (
        <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold rounded-xl animate-fade-in shrink-0 relative">
          {statusMsg}
        </div>
      )}

      {/* Dual Pane Layout */}
      <div className="grid md:grid-cols-4 gap-6 flex-1 min-h-0 relative">
        {/* Left Pane: Context Panel */}
        <div className="md:col-span-1 flex flex-col gap-4">
          {/* Active Resume Context Card */}
          <div className="glass-card p-5">
            <h4 className="text-xs font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2 mb-3">
              Active Resume Context
            </h4>
            {activeResume ? (
              <div className="space-y-2.5">
                <div>
                  <span className="text-[10px] text-slate-500 block">Resume Target:</span>
                  <span className="text-xs font-semibold text-white truncate block">{activeResume.name}</span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Job Title:</span>
                  <span className="text-xs font-semibold text-cyan-400 truncate block">
                    {activeResume.data?.personal?.title || "No title specified"}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] text-slate-500 block">Template:</span>
                  <span className="text-xs font-semibold text-slate-300 uppercase block text-[10px]">
                    {activeResume.data?.template || "modern"}
                  </span>
                </div>
                <Link
                  to={`/builder/${activeResume.id}`}
                  className="mt-3 block text-center w-full py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-xs font-semibold text-white rounded-xl transition-all"
                >
                  Edit in Builder
                </Link>
              </div>
            ) : (
              <div className="text-center py-4">
                <p className="text-xs text-slate-500">No active resumes found.</p>
                <Link
                  to="/templates"
                  className="mt-2 inline-block text-xs font-bold text-accent hover:underline"
                >
                  Create one first →
                </Link>
              </div>
            )}
          </div>

          {/* Quick Preset Prompts */}
          <div className="glass-card p-5 flex-1 flex flex-col justify-between">
            <div>
              <h4 className="text-xs font-bold text-white uppercase tracking-wider border-b border-white/5 pb-2 mb-3">
                Preset Quick Prompts
              </h4>
              <p className="text-[10px] text-slate-500 mb-3 leading-relaxed">
                Click a prompt preset below to ask Draftbot to review your active resume structure:
              </p>
              <div className="space-y-2">
                {presetPrompts.map((preset, idx) => (
                  <button
                    key={idx}
                    onClick={() => handleSendMessage(preset.query)}
                    className="w-full text-left p-2.5 rounded-xl bg-white/[0.02] border border-white/[0.04] hover:bg-white/[0.05] hover:border-white/[0.08] text-[11px] text-slate-300 font-medium hover:text-white transition-all block truncate"
                  >
                    ✨ {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <div className="text-[10px] text-slate-600 leading-normal border-t border-white/5 pt-3 mt-4">
              Draftbot incorporates details of your resume data automatically in each query.
            </div>
          </div>
        </div>

        {/* Right Pane: Chat Interface */}
        <div className="md:col-span-3 glass-card flex flex-col h-[520px] overflow-hidden">
          {/* Chat Header */}
          <div className="px-5 py-4 bg-[#0a1120] border-b border-white/[0.06] flex items-center justify-between shrink-0">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 rounded-full bg-accent/20 flex items-center justify-center text-accent-light">
                <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 2a5 5 0 0 1 5 5v2a1 1 0 0 1 1 1v6a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3v-6a1 1 0 0 1 1-1V7a5 5 0 0 1 5-5z M9 9h6 M9 13h.01 M15 13h.01" />
                </svg>
              </div>
              <div>
                <span className="text-sm font-bold text-white leading-none block">Draftbot AI Coach</span>
                <span className="text-[10px] text-emerald-400 mt-0.5 block flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-ping" /> Online and ready
                </span>
              </div>
            </div>
            <button
              onClick={() => {
                if (window.confirm("Are you sure you want to clear chat history?")) {
                  setMessages([
                    {
                      id: "welcome",
                      sender: "bot",
                      text: "Hi! I'm Draftbot, your virtual resume coach. Ask me anything about your active resume!",
                      timestamp: new Date().toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })
                    }
                  ]);
                }
              }}
              className="p-1 text-slate-500 hover:text-red-400 rounded-lg hover:bg-red-500/10 transition-all text-xs"
              title="Clear chat"
            >
              Clear Chat
            </button>
          </div>

          {/* Chat Bubbles Feed */}
          <div className="flex-1 overflow-y-auto p-5 space-y-4 min-h-0 bg-white/[0.01]">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-3 max-w-[85%] ${m.sender === "user" ? "ml-auto flex-row-reverse" : ""}`}
              >
                {/* Mascot Icon */}
                {m.sender === "bot" && (
                  <div className="w-7 h-7 rounded-full bg-accent/10 border border-accent/20 flex-shrink-0 flex items-center justify-center text-accent-light text-xs font-extrabold select-none">
                    D
                  </div>
                )}
                {m.sender === "user" && (
                  <div className="w-7 h-7 rounded-full bg-amber-500/10 border border-amber-500/20 flex-shrink-0 flex items-center justify-center text-amber-400 text-xs font-extrabold select-none">
                    U
                  </div>
                )}
                <div className="space-y-1">
                  <div
                    className={`p-3.5 rounded-2xl text-xs leading-relaxed whitespace-pre-wrap ${
                      m.sender === "user"
                        ? "bg-gradient-to-r from-accent to-accent-violet text-white rounded-tr-none"
                        : "bg-white/[0.03] border border-white/[0.05] text-slate-200 rounded-tl-none shadow-md"
                    }`}
                  >
                    {m.text}

                    {/* SUGGESTION / DIRECT APPLY CONTAINER */}
                    {m.suggestions && (
                      <div className="mt-3 p-3 rounded-xl bg-white/[0.04] border border-white/[0.08] space-y-2">
                        <span className="text-[9px] uppercase font-bold tracking-wider text-cyan-400 block">
                          AI Suggested Edit ({m.suggestions.type})
                        </span>
                        <p className="text-[11px] italic text-slate-300 leading-normal">
                          "{m.suggestions.content}"
                        </p>
                        <button
                          onClick={() => handleApplyChanges(m.suggestions)}
                          className="w-full mt-2 py-1.5 bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-500/30 text-cyan-300 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-all"
                        >
                          Apply to Active Resume
                        </button>
                      </div>
                    )}
                  </div>
                  <span className={`text-[8px] text-slate-500 block ${m.sender === "user" ? "text-right" : ""}`}>
                    {m.timestamp}
                  </span>
                </div>
              </div>
            ))}

            {/* Chat loading indicator */}
            {isLoading && (
              <div className="flex gap-3 max-w-[85%]">
                <div className="w-7 h-7 rounded-full bg-accent/10 border border-accent/20 flex-shrink-0 flex items-center justify-center text-accent-light text-xs font-extrabold animate-pulse">
                  ...
                </div>
                <div className="p-3.5 rounded-2xl bg-white/[0.03] border border-white/[0.05] text-slate-400 text-xs shadow-md rounded-tl-none flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce" />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce [animation-delay:0.2s]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-slate-500 animate-bounce [animation-delay:0.4s]" />
                  <span className="ml-1 italic text-[11px]">Draftbot is thinking...</span>
                </div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {/* Chat Input Area */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="p-4 bg-[#0a1120] border-t border-white/[0.06] flex gap-3 shrink-0"
          >
            <input
              type="text"
              value={inputText}
              onChange={(e) => setInputText(e.target.value)}
              placeholder={activeResume ? "Ask Draftbot to rewrite bullets or check stats..." : "Please create a resume first..."}
              className="flex-1 bg-white/[0.02] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none transition-all"
              disabled={isLoading || !activeResume}
            />
            <button
              type="submit"
              disabled={isLoading || !inputText.trim() || !activeResume}
              className="px-5 py-2.5 bg-gradient-to-r from-accent to-accent-violet disabled:from-slate-800 disabled:to-slate-800 disabled:text-slate-600 text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:shadow-lg transition-all"
            >
              Send
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export default AiAssistantPage;
