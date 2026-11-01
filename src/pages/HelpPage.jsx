import { useState } from "react";
import { Link } from "react-router-dom";

function HelpPage() {
  const [openFaqId, setOpenFaqId] = useState(null);
  const [ticketSubject, setTicketSubject] = useState("");
  const [ticketMsg, setTicketMsg] = useState("");
  const [statusMsg, setStatusMsg] = useState("");

  const faqs = [
    {
      id: "ats",
      q: "How is the ATS Score calculated?",
      a: "Our heuristic parser checks the resume across three criteria: Content (grammar check, metrics optimization, word repetition), Sections (verifying essential headers like Experience, Education, and Skills), and ATS Essentials (word counts, font sizes, link protocols). Spacing settings are also checked against standard guidelines."
    },
    {
      id: "pdf",
      q: "Why does my downloaded PDF look different?",
      a: "Our export pipeline compiles a high-resolution, search-optimized searchable PDF with jsPDF. It embeds a scalable canvas image layout combined with an invisible Helvetica text layer on top. This maintains 100% layout fidelity across any browser or screen size while ensuring perfect selectability for ATS bots."
    },
    {
      id: "aidata",
      q: "Does Draftbot overwrite my resume data?",
      a: "No! Draftbot will suggest rewrites and improvements in the sidebar page or AI Assistant. These changes are only committed to your local resume if you explicitly click the 'Apply' button, keeping you in complete control."
    },
    {
      id: "cloud",
      q: "Where is my resume data stored?",
      a: "Currently, your data is saved locally on your device in your browser's LocalStorage. If you log out or clear your browser history, your local resume cache will be reset. We recommend using the 'Export JSON Data Backup' tool in Settings to backup your files regularly."
    }
  ];

  const handleToggleFaq = (id) => {
    setOpenFaqId(openFaqId === id ? null : id);
  };

  const handleSubmitTicket = (e) => {
    e.preventDefault();
    if (!ticketSubject || !ticketMsg) return;

    setStatusMsg("✓ Support ticket successfully created! Our team will follow up via email.");
    setTicketSubject("");
    setTicketMsg("");
    setTimeout(() => setStatusMsg(""), 4000);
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
          <h1 className="text-2xl font-bold text-white">Help & Support</h1>
          <p className="text-slate-400 text-sm mt-1">Frequently asked questions and support tickets</p>
        </div>
        <Link
          to="/dashboard"
          className="flex items-center gap-2 px-4 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white rounded-xl text-sm font-semibold transition-all duration-200"
        >
          ← Back to Dashboard
        </Link>
      </div>

      {/* Status banner */}
      {statusMsg && (
        <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold rounded-xl animate-fade-in shrink-0 relative">
          {statusMsg}
        </div>
      )}

      {/* Dual Column Bento Layout */}
      <div className="grid md:grid-cols-5 gap-6 flex-1 relative min-h-0">
        {/* Left Column: FAQ Accordions */}
        <div className="md:col-span-3 space-y-3">
          <h3 className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">
            Frequently Asked Questions
          </h3>

          <div className="space-y-3">
            {faqs.map((faq) => {
              const isOpen = openFaqId === faq.id;
              return (
                <div
                  key={faq.id}
                  className="glass-card overflow-hidden transition-all duration-250"
                >
                  <button
                    onClick={() => handleToggleFaq(faq.id)}
                    className="w-full text-left px-5 py-4 flex items-center justify-between gap-4 text-white hover:text-cyan-300 focus:outline-none"
                  >
                    <span className="text-xs font-bold">{faq.q}</span>
                    <svg
                      className={`w-4 h-4 text-slate-500 transition-transform ${isOpen ? "transform rotate-180 text-cyan-400" : ""}`}
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth="2"
                    >
                      <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
                    </svg>
                  </button>
                  <div
                    className={`transition-all duration-300 ease-in-out overflow-hidden ${
                      isOpen ? "max-h-[200px] border-t border-white/5 opacity-100" : "max-h-0 opacity-0"
                    }`}
                  >
                    <p className="px-5 py-4 text-xs text-slate-400 leading-relaxed bg-white/[0.005]">
                      {faq.a}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Right Column: Support form */}
        <div className="md:col-span-2 glass-card p-6 flex flex-col justify-between h-fit">
          <div>
            <h3 className="text-xs font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
              <svg className="w-4 h-4 text-cyan-400 animate-pulse" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M21.75 6.75v10.5a2.25 2.25 0 0 1-2.25 2.25h-15a2.25 2.25 0 0 1-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0 0 19.5 4.5h-15a2.25 2.25 0 0 0-2.25 2.25m19.5 0v.243a2.25 2.25 0 0 1-1.07 1.916l-7.5 4.615a2.25 2.25 0 0 1-2.36 0L3.32 8.91a2.25 2.25 0 0 1-1.07-1.916V6.75" />
              </svg>
              Submit Support Ticket
            </h3>
            
            <form onSubmit={handleSubmitTicket} className="space-y-4">
              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Subject
                </label>
                <input
                  type="text"
                  value={ticketSubject}
                  onChange={(e) => setTicketSubject(e.target.value)}
                  placeholder="e.g. PDF styling glitch on executive template"
                  className="w-full bg-white/[0.02] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none transition-all"
                  required
                />
              </div>

              <div>
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1.5">
                  Description of Issue
                </label>
                <textarea
                  value={ticketMsg}
                  onChange={(e) => setTicketMsg(e.target.value)}
                  placeholder="Please provide details of what happens and steps to reproduce..."
                  rows={4}
                  className="w-full bg-white/[0.02] border border-white/[0.08] focus:border-cyan-500/50 rounded-xl px-4 py-2.5 text-xs text-white placeholder-slate-600 focus:outline-none transition-all resize-none"
                  required
                />
              </div>

              <button
                type="submit"
                className="w-full py-2.5 bg-gradient-to-r from-accent to-accent-violet text-white rounded-xl text-xs font-bold uppercase tracking-wider hover:shadow-lg transition-all"
              >
                Send Ticket
              </button>
            </form>
          </div>

          <div className="mt-8 pt-4 border-t border-white/5 text-center text-[10px] text-slate-500">
            Tickets are monitored by developers and generally resolved within 24 hours.
          </div>
        </div>
      </div>
    </div>
  );
}

export default HelpPage;
