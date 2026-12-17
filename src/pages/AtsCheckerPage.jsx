import { useState, useMemo } from "react";
import { Link } from "react-router-dom";
import { calculateAtsScore, calculateAtsBreakdown, getAtsSuggestions } from "../utils/atsScorer";
import { extractTextFromPdf, parseResumeText } from "../utils/pdfParser";
import { deleteResumeFromFirestore } from "../utils/firestoreSync";

function AtsCheckerPage() {
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;

  const [resumes, setResumes] = useState(() => {
    try {
      const keys = Object.keys(localStorage);
      const resumeMap = {};
      keys.forEach((k) => {
        if (k === "savedResumes" || k.startsWith("savedResumes_")) {
          const list = JSON.parse(localStorage.getItem(k) || "[]");
          if (Array.isArray(list)) {
            list.forEach((r) => {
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
      return Object.values(resumeMap).sort((a, b) => (b.lastEdited || 0) - (a.lastEdited || 0));
    } catch {
      return [];
    }
  });

  const [selectedId, setSelectedId] = useState(() => resumes[0]?.id || null);
  const [targetJd, setTargetJd] = useState("");
  const [showUploader, setShowUploader] = useState(() => resumes.length === 0);
  const [isParsing, setIsParsing] = useState(false);
  const [parseStep, setParseStep] = useState(0);
  const [dragActive, setDragActive] = useState(false);
  const [targetTitle, setTargetTitle] = useState("");
  const [onetData, setOnetData] = useState(null);
  const [isScanningEmsi, setIsScanningEmsi] = useState(false);
  const [scanError, setScanError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);

  const removeResumeFromStorage = (resumeId) => {
    try {
      Object.keys(localStorage).forEach((k) => {
        if (k === "savedResumes" || k.startsWith("savedResumes_")) {
          const list = JSON.parse(localStorage.getItem(k) || "[]");
          if (Array.isArray(list)) {
            const filtered = list.filter((item) => item && item.id !== resumeId);
            if (filtered.length !== list.length) {
              localStorage.setItem(k, JSON.stringify(filtered));
            }
          }
        }
      });
    } catch (err) {
      console.error("Failed to remove resume from localStorage:", err);
    }
    deleteResumeFromFirestore(userEmail, resumeId);
  };

  const handleDeleteResume = (e, resumeId) => {
    e.stopPropagation();
    removeResumeFromStorage(resumeId);
    setConfirmDeleteId(null);

    setResumes((prev) => {
      const updated = prev.filter((r) => r.id !== resumeId);
      if (selectedId === resumeId) {
        const nextId = updated[0]?.id || null;
        setSelectedId(nextId);
        setOnetData(null);
        setScanError("");
        if (!nextId) setShowUploader(true);
      }
      return updated;
    });
  };

  const PARSE_STEPS = [
    { title: "Analyzing PDF Document", desc: "Reading text vectors and identifying sections..." },
    { title: "Extracting Profile Data", desc: "Parsing contact details, email, and education history..." },
    { title: "Mapping Work Timeline", desc: "Compiling job roles, responsibilities, and performance metrics..." },
    { title: "Synthesizing Competencies", desc: "Categorizing skill keywords and generating A4 workspace..." }
  ];

  const handleFileDrop = (e) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      triggerParser(e.dataTransfer.files[0]);
    }
  };

  const handleFileSelect = (e) => {
    if (e.target.files && e.target.files[0]) {
      triggerParser(e.target.files[0]);
    }
  };

  const triggerParser = async (file) => {
    if (!file) return;

    // Secure file upload validation: enforce PDF extension/MIME, 5MB limit, and %PDF- magic bytes
    const MAX_PDF_BYTES = 5 * 1024 * 1024;
    const isPdfType = file.type === "application/pdf" || file.name?.toLowerCase().endsWith(".pdf");
    if (!isPdfType) {
      alert("Only PDF files (.pdf) are supported.");
      return;
    }
    if (file.size > MAX_PDF_BYTES) {
      alert("File exceeds the 5MB maximum size limit.");
      return;
    }
    try {
      const headerSlice = await file.slice(0, 5).text();
      if (!headerSlice.startsWith("%PDF-")) {
        alert("The selected file is not a valid PDF document.");
        return;
      }
    } catch {
      alert("Could not validate the uploaded PDF file.");
      return;
    }

    setIsParsing(true);
    setParseStep(0);

    const interval = setInterval(() => {
      setParseStep((prev) => {
        if (prev < PARSE_STEPS.length - 1) {
          return prev + 1;
        } else {
          return prev;
        }
      });
    }, 800);

    try {
      const rawText = await extractTextFromPdf(file);
      const parsedData = parseResumeText(rawText);

      await new Promise((resolve) => setTimeout(resolve, 3200));
      clearInterval(interval);

      const parsedName = parsedData.personal.fullName || "Uploaded Resume";
      const newResumeId = "parsed-" + Date.now().toString();
      
      const atsScore = calculateAtsScore(parsedData);

      const parsedResumeObject = {
        id: newResumeId,
        name: `${parsedName} (Parsed)`,
        lastEdited: Date.now(),
        atsScore: atsScore,
        data: parsedData
      };

      const currentList = JSON.parse(localStorage.getItem(resumesKey) || "[]");
      currentList.push(parsedResumeObject);
      localStorage.setItem(resumesKey, JSON.stringify(currentList));

      setResumes((prev) => [parsedResumeObject, ...prev]);
      setSelectedId(newResumeId);
      setShowUploader(false);
      setIsParsing(false);
    } catch (err) {
      console.error("PDF Parsing failed:", err);
      clearInterval(interval);
      setIsParsing(false);
      alert(`Failed to parse the PDF file: ${err.message || err.toString()}\n\nPlease ensure it is a text-based PDF and try again.`);
    }
  };

  const handleEmsiScan = async () => {
    if (!selectedResume || (!targetTitle.trim() && !targetJd.trim())) return;
    setIsScanningEmsi(true);
    setScanError("");
    try {
      // Serialize ALL resume data to text for SkillNER + Semantic Embedding analysis
      const personal = selectedResume.data?.personal || {};
      const skills = Array.isArray(selectedResume.data?.skills) ? selectedResume.data.skills : [];

      const experiences = Array.isArray(selectedResume.data?.experiences)
        ? selectedResume.data.experiences.map(e =>
            `${e.company || ""} ${e.role || ""} ${e.summary || ""} ${e.description || ""} ${(e.points || []).join(" ")}`
          ).join("\n")
        : "";

      const projects = Array.isArray(selectedResume.data?.projects)
        ? selectedResume.data.projects.map(p =>
            `${p.title || ""} ${p.technologies || ""} ${p.description || ""} ${p.summary || ""} ${(p.points || []).join(" ")}`
          ).join("\n")
        : "";

      // Include publications — deep learning papers, research, etc.
      const publications = Array.isArray(selectedResume.data?.publications)
        ? selectedResume.data.publications.map(p =>
            typeof p === "string" ? p : `${p.title || ""} ${p.journal || ""} ${p.description || ""} ${p.authors || ""}`
          ).join("\n")
        : "";

      // Include achievements, certificates, responsibilities
      const achievements = Array.isArray(selectedResume.data?.achievements)
        ? selectedResume.data.achievements.map(a =>
            typeof a === "string" ? a : `${a.title || ""} ${a.description || ""} ${a.desc || ""}`
          ).join("\n")
        : "";

      const certificates = Array.isArray(selectedResume.data?.certificates)
        ? selectedResume.data.certificates.map(c =>
            typeof c === "string" ? c : `${c.name || ""} ${c.title || ""} ${c.issuer || ""} ${c.description || ""}`
          ).join("\n")
        : "";

      const responsibilities = Array.isArray(selectedResume.data?.responsibilities)
        ? selectedResume.data.responsibilities.map(r =>
            typeof r === "string" ? r : `${r.role || ""} ${r.desc || ""} ${r.description || ""}`
          ).join("\n")
        : "";

      const resumeText = [
        personal.fullName || "",
        personal.title || "",
        personal.summary || "",
        skills.length > 0 ? `Skills: ${skills.join(", ")}` : "",
        experiences,
        projects,
        publications ? `Publications: ${publications}` : "",
        achievements ? `Achievements: ${achievements}` : "",
        certificates ? `Certificates: ${certificates}` : "",
        responsibilities ? `Responsibilities: ${responsibilities}` : "",
      ].filter(Boolean).join("\n").trim();

      const qualityBreakdown = calculateAtsBreakdown(selectedResume.data);

      // Call Flask via Vite proxy (/flask → http://localhost:5001)
      const response = await fetch("/flask/api/ats/parse-score", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          resume_text: resumeText,
          target_job_title: targetTitle.trim(),
          skills_array: skills,
          job_description: targetJd.trim(),
          publications: selectedResume.data?.publications || [],
          projects: selectedResume.data?.projects || [],
          experiences: selectedResume.data?.experiences || [],
          local_quality: {
            contentScore: qualityBreakdown.contentScore,
            sectionsScore: qualityBreakdown.sectionsScore,
            formattingScore: qualityBreakdown.formattingScore,
          },
        })
      });

      if (response.ok) {
        const result = await response.json();
        setOnetData({
          score: result.score,
          mode: result.mode || "role_benchmark",
          occupationName: result.occupationName || result.detectedRole || targetTitle || "Target Role",
          matchedSkills: result.matchedSkills || [],
          missingSkills: result.missingSkills || [],
          requiredMatched: result.requiredMatched || [],
          requiredMissing: result.requiredMissing || [],
          preferredMatched: result.preferredMatched || [],
          preferredMissing: result.preferredMissing || [],
          weightedBreakdown: result.weightedBreakdown || [],
          scoreBreakdown: result.scoreBreakdown || {},
          weights: result.weights || {},
          jdExtracted: !!result.jdExtracted,
          jdSource: result.jdSource || "benchmark",
          embeddingUsed: result.embeddingUsed || "tfidf",
        });
      } else {
        const errText = await response.text();
        console.error("Flask ATS endpoint error:", response.status, errText);
        setScanError("ATS backend returned an error. Make sure the Python server is running on port 5001.");
      }
    } catch (err) {
      console.error("Hybrid ATS scan failed (is the Python server running on port 5001?):", err);
      setScanError("Could not reach the Python ATS server on port 5001. Start python_server/app.py and try again.");
    } finally {
      setIsScanningEmsi(false);
    }
  };

  const renderParser = (centered = false) => {
    return (
      <div className={`glass-card p-8 flex flex-col items-center justify-center text-center relative overflow-hidden transition-all duration-300 ${
        centered ? "max-w-xl mx-auto py-20" : "w-full py-16"
      }`}>
        <style>{`
          .laser-line-ats {
            height: 3px;
            background: linear-gradient(90deg, transparent, #10b981, #06b6d4, #10b981, transparent);
            box-shadow: 0 0 15px rgba(16, 185, 129, 0.8);
            animation: laser-scan-ats 3s ease-in-out infinite;
          }
          @keyframes laser-scan-ats {
            0% { top: 0%; opacity: 0.8; }
            50% { top: 100%; opacity: 0.8; }
            100% { top: 0%; opacity: 0.8; }
          }
        `}</style>
        
        <div className="relative w-20 h-24 bg-slate-950/80 border border-white/10 rounded-lg overflow-hidden shadow-2xl p-2 flex flex-col gap-1.5 animate-pulse mb-6">
          <div className="laser-line-ats absolute top-0 left-0 w-full z-20 pointer-events-none"></div>
          <div className="h-2 w-1/2 bg-white/15 rounded"></div>
          <div className="h-1.5 w-full bg-white/5 rounded"></div>
          <div className="h-1.5 w-5/6 bg-white/5 rounded"></div>
          <div className="h-1.5 w-2/3 bg-white/5 rounded"></div>
          <div className="h-px bg-white/5 my-0.5"></div>
          <div className="h-1.5 w-4/5 bg-emerald-500/10 rounded"></div>
          <div className="h-1.5 w-full bg-white/5 rounded"></div>
        </div>

        <div className="space-y-1.5 select-none mb-6">
          <h3 className="text-sm font-bold text-white">{PARSE_STEPS[parseStep].title}</h3>
          <p className="text-[10px] text-slate-400 max-w-[240px] mx-auto leading-relaxed">{PARSE_STEPS[parseStep].desc}</p>
        </div>

        <div className="w-48 h-1.5 bg-[#050b18] rounded-full overflow-hidden border border-white/5 select-none">
          <div 
            className="h-full bg-gradient-to-r from-emerald-400 to-cyan-500 transition-all duration-1000 ease-out"
            style={{ width: `${((parseStep + 1) / PARSE_STEPS.length) * 100}%` }}
          />
        </div>
      </div>
    );
  };

  const renderUploader = (centered = false) => {
    return (
      <div className={`glass-card p-8 flex flex-col items-center justify-center text-center relative overflow-hidden transition-all duration-300 ${
        centered ? "max-w-xl mx-auto py-16" : "w-full py-12"
      }`}>
        <style>{`
          .laser-line-ats {
            height: 3px;
            background: linear-gradient(90deg, transparent, #10b981, #06b6d4, #10b981, transparent);
            box-shadow: 0 0 15px rgba(16, 185, 129, 0.8);
            animation: laser-scan-ats 3s ease-in-out infinite;
          }
          @keyframes laser-scan-ats {
            0% { top: 0%; opacity: 0.8; }
            50% { top: 100%; opacity: 0.8; }
            100% { top: 0%; opacity: 0.8; }
          }
        `}</style>
        <div className="absolute top-4 left-1/4 w-[160px] h-[40px] bg-gradient-to-b from-white/10 to-transparent rounded-full blur-sm pointer-events-none"></div>

        <div className="mb-6 select-none max-w-sm">
          <h3 className="text-lg font-bold text-white">Upload External Resume</h3>
          <p className="text-slate-400 text-xs mt-1 leading-relaxed">
            Drag and drop your existing resume PDF here. Our parser will extract the text, analyze ATS compliance, and score it instantly.
          </p>
        </div>

        <div
          onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleFileDrop}
          className={`relative w-[220px] h-[220px] rounded-full border-2 border-dashed flex flex-col items-center justify-center text-center cursor-pointer transition-all ${
            dragActive 
              ? "border-emerald-400 bg-emerald-950/10 shadow-[0_0_25px_rgba(16,185,129,0.1)] scale-[0.98]" 
              : "border-white/15 bg-white/[0.01] hover:border-emerald-500/30 hover:bg-white/[0.02]"
          }`}
        >
          <input
            type="file"
            id="pdf-upload-ats"
            accept=".pdf"
            onChange={handleFileSelect}
            className="hidden"
          />
          
          <label htmlFor="pdf-upload-ats" className="w-full h-full flex flex-col items-center justify-center cursor-pointer p-4 z-10 select-none">
            <div className="w-10 h-10 rounded-full bg-emerald-950/20 border border-emerald-500/10 flex items-center justify-center text-emerald-400 mb-2">
              <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
            </div>
            <div>
              <p className="text-xs font-bold text-white">Drag & drop PDF here</p>
              <p className="text-[10px] text-slate-500 mt-0.5">or click to browse device</p>
            </div>
            <div className="text-[8px] font-bold text-slate-500 bg-slate-900 border border-white/5 px-2 py-0.5 rounded uppercase tracking-wider mt-3">
              PDF (Max 5MB)
            </div>
          </label>
        </div>

        {centered && resumes.length === 0 && (
          <div className="mt-8 pt-6 border-t border-white/5 w-full flex flex-col items-center gap-2">
            <p className="text-[10px] text-slate-500">Don't have a resume PDF?</p>
            <Link
              to="/dashboard"
              className="px-5 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white rounded-xl text-xs font-semibold hover:shadow-lg hover:shadow-indigo-500/20 hover:-translate-y-0.5 transition-all"
            >
              Build Resume From Scratch
            </Link>
          </div>
        )}
      </div>
    );
  };

  const selectedResume = useMemo(
    () => resumes.find((r) => r.id === selectedId) || null,
    [resumes, selectedId]
  );

  const localBreakdown = useMemo(
    () => (selectedResume?.data ? calculateAtsBreakdown(selectedResume.data) : null),
    [selectedResume]
  );

  const score = localBreakdown ? localBreakdown.totalScore : null;

  const suggestions = useMemo(
    () => (selectedResume?.data ? getAtsSuggestions(selectedResume.data) : []),
    [selectedResume]
  );

  const mergedSuggestions = useMemo(() => {
    const base = [...suggestions];
    if (onetData) {
      const reqMissing = onetData.requiredMissing || [];
      const prefMissing = onetData.preferredMissing || [];

      if (prefMissing.length > 0) {
        prefMissing.forEach((sk, idx) => {
          base.unshift({
            id: `pref_missing_${idx}`,
            text: `Preferred skill "${sk}" appears in the target job description. Adding it (if accurate) will strengthen your match.`,
            impact: "Medium",
            type: "Preferred Skill"
          });
        });
      }

      if (reqMissing.length > 0) {
        reqMissing.forEach((sk, idx) => {
          base.unshift({
            id: `req_missing_${idx}`,
            text: onetData.jdExtracted
              ? `Required skill "${sk}" from the job description is missing from your resume.`
              : `Industry benchmark indicates "${sk}" is a core skill for ${onetData.occupationName}, but it's currently missing.`,
            impact: "High",
            type: onetData.jdExtracted ? "Required Skill" : "Role Gap"
          });
        });
      } else if (onetData.missingSkills?.length > 0 && prefMissing.length === 0) {
        onetData.missingSkills.forEach((sk, idx) => {
          base.unshift({
            id: `onet_missing_${idx}`,
            text: `Key skill "${sk}" is missing for ${onetData.occupationName}.`,
            impact: "High",
            type: "Role Gap"
          });
        });
      }
    }
    return base;
  }, [suggestions, onetData]);

  const activeScore = onetData ? onetData.score : score;
  const isEmsiActive = !!onetData;

  const scoreColor =
    activeScore === null
      ? "text-slate-400"
      : activeScore >= 80
      ? isEmsiActive ? "text-violet-400" : "text-emerald-400"
      : activeScore >= 60
      ? isEmsiActive ? "text-indigo-400" : "text-amber-400"
      : "text-rose-400";

  const ringColor =
    activeScore === null
      ? "text-slate-600"
      : activeScore >= 80
      ? isEmsiActive ? "text-violet-500" : "text-emerald-500"
      : activeScore >= 60
      ? isEmsiActive ? "text-indigo-500" : "text-amber-500"
      : "text-rose-500";

  const scoreBg =
    activeScore === null
      ? "from-slate-800/40 to-slate-700/20"
      : activeScore >= 80
      ? isEmsiActive ? "from-violet-900/30 to-violet-800/10" : "from-emerald-900/30 to-emerald-800/10"
      : activeScore >= 60
      ? isEmsiActive ? "from-indigo-900/30 to-indigo-800/10" : "from-amber-900/30 to-amber-800/10"
      : "from-rose-900/30 to-rose-800/10";

  const scoreLabel =
    activeScore === null
      ? "No Resume Selected"
      : activeScore >= 80
      ? isEmsiActive ? "Excellent Skills Match! 🎯" : "Excellent – ATS Ready 🎉"
      : activeScore >= 60
      ? isEmsiActive ? "Moderate Skills Match ⚡" : "Good – Minor Gaps Found ⚡"
      : isEmsiActive ? "Low Skills Match – Upskilling Recommended ⚠️" : "Needs Work – Low Match ⚠️";

  const highImpact = mergedSuggestions.filter((s) => s.impact === "High");
  const mediumImpact = mergedSuggestions.filter((s) => s.impact === "Medium");
  const lowImpact = mergedSuggestions.filter((s) => s.impact === "Low");

  const circumference = 2 * Math.PI * 40;
  const dashOffset = activeScore !== null ? circumference - (activeScore / 100) * circumference : circumference;

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628]">
      {/* Background Grid */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />

      {/* Ambient glows */}
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/8 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[10%] left-[-5%] w-[400px] h-[400px] bg-emerald-500/8 rounded-full blur-[120px] pointer-events-none" />

      <div className="relative z-10 p-8 max-w-6xl mx-auto">
        {/* Page Header */}
        <div className="mb-8">
          <div className="flex items-center gap-3 mb-2">
            <div className="w-9 h-9 rounded-xl bg-emerald-500/15 border border-emerald-500/20 flex items-center justify-center">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" className="w-5 h-5 text-emerald-400">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
            </div>
            <h1 className="text-2xl font-bold text-white">ATS Checker</h1>
          </div>
          <p className="text-slate-400 text-sm max-w-lg">
            Analyze any of your saved resumes against our heuristic ATS engine. See your score, understand weaknesses, and jump straight to fixing them.
          </p>
        </div>

        {isParsing ? (
          renderParser(resumes.length === 0)
        ) : resumes.length === 0 ? (
          renderUploader(true)
        ) : (
          <div className="grid grid-cols-[280px_1fr] gap-6 items-start">
            {/* LEFT — Resume Picker */}
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between mb-1">
                <h2 className="text-xs font-bold uppercase tracking-widest text-slate-500">Select Resume</h2>
              </div>
              
              <button
                onClick={() => {
                  setSelectedId(null);
                  setShowUploader(true);
                }}
                className={`w-full text-left px-4 py-3 rounded-2xl border transition-all duration-200 ${
                  showUploader
                    ? "bg-emerald-950/20 border-emerald-500/30 text-emerald-400 shadow-lg"
                    : "bg-white/[0.02] border-dashed border-white/[0.08] hover:bg-white/[0.04] hover:border-emerald-500/20 text-slate-400"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center border transition-colors ${
                    showUploader ? "bg-emerald-500/15 border-emerald-500/30 text-emerald-400" : "bg-white/[0.04] border-white/[0.08] text-slate-500"
                  }`}>
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v6m3-3H9m12 0a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                  </div>
                  <div>
                    <p className="text-xs font-bold leading-tight">Upload New Resume</p>
                    <p className="text-[10px] text-slate-500 mt-0.5">Parse external PDF file</p>
                  </div>
                </div>
              </button>

              {resumes.map((r) => {
                const rScore = r.data ? calculateAtsScore(r.data) : r.atsScore || null;
                const rColor =
                  rScore === null ? "text-slate-500" :
                  rScore >= 80 ? "text-emerald-400" :
                  rScore >= 60 ? "text-amber-400" :
                  "text-rose-400";
                const isConfirming = confirmDeleteId === r.id;

                return (
                  <div
                    key={r.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => {
                      setSelectedId(r.id);
                      setShowUploader(false);
                      setOnetData(null);
                      setScanError("");
                      setConfirmDeleteId(null);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setSelectedId(r.id);
                        setShowUploader(false);
                        setOnetData(null);
                        setScanError("");
                        setConfirmDeleteId(null);
                      }
                    }}
                    className={`group w-full text-left px-4 py-3.5 rounded-2xl border transition-all duration-200 cursor-pointer ${
                      !showUploader && selectedId === r.id
                        ? "bg-white/[0.08] border-white/[0.15] shadow-lg"
                        : "bg-white/[0.03] border-white/[0.06] hover:bg-white/[0.06] hover:border-white/[0.10]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-white truncate">{r.name || "Untitled Resume"}</p>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          Edited {r.lastEdited ? new Date(r.lastEdited).toLocaleDateString() : "–"}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <span className={`text-sm font-extrabold ${rColor}`}>
                          {rScore !== null ? `${rScore}` : "–"}
                        </span>

                        {isConfirming ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={(e) => handleDeleteResume(e, r.id)}
                              className="px-2 py-0.5 text-[10px] font-bold rounded-md bg-rose-500/20 border border-rose-500/40 text-rose-300 hover:bg-rose-500/30 transition-colors"
                              title="Confirm delete"
                            >
                              Delete
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setConfirmDeleteId(null);
                              }}
                              className="px-1.5 py-0.5 text-[10px] font-semibold rounded-md bg-white/[0.06] text-slate-400 hover:text-white transition-colors"
                              title="Cancel"
                            >
                              ✕
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteId(r.id);
                            }}
                            className="p-1 rounded-lg text-slate-500 opacity-60 group-hover:opacity-100 hover:text-rose-400 hover:bg-rose-500/10 transition-all"
                            title="Delete resume"
                            aria-label={`Delete ${r.name || "Untitled Resume"}`}
                          >
                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="w-3.5 h-3.5">
                              <path strokeLinecap="round" strokeLinejoin="round" d="m14.74 9-.346 9m-4.788 0L9.26 9m9.968-3.21c.342.052.682.107 1.022.166m-1.022-.165L18.16 19.673a2.25 2.25 0 0 1-2.244 2.077H8.084a2.25 2.25 0 0 1-2.244-2.077L4.772 5.79m14.456 0a48.108 48.108 0 0 0-3.478-.397m-12 .562c.34-.059.68-.114 1.022-.165m0 0a48.11 48.11 0 0 1 3.478-.397m7.5 0v-.916c0-1.18-.91-2.164-2.09-2.201a51.964 51.964 0 0 0-3.32 0c-1.18.037-2.09 1.022-2.09 2.201v.916m7.5 0a48.667 48.667 0 0 0-7.5 0" />
                            </svg>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Score mini-bar */}
                    <div className="mt-2.5 h-1 bg-white/[0.06] rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-700 ${
                          rScore >= 80 ? "bg-emerald-500" : rScore >= 60 ? "bg-amber-500" : "bg-rose-500"
                        }`}
                        style={{ width: `${rScore || 0}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            {/* RIGHT — Analysis Panel */}
            <div className="flex flex-col gap-5">
              {showUploader ? (
                renderUploader(false)
              ) : selectedResume ? (
                <>
                  {/* Job Specification Input Area */}
                  <div className="glass-card p-5 shadow-xl relative overflow-hidden flex flex-col gap-4">
                    <div className="flex items-center justify-between border-b border-white/5 pb-2">
                      <h3 className="text-xs font-bold text-white uppercase tracking-wider">Target Job Parameters</h3>
                      {(targetJd || targetTitle) && (
                        <button
                          onClick={() => {
                            setTargetJd("");
                            setTargetTitle("");
                            setOnetData(null);
                          }}
                          className="text-[10px] text-rose-400 hover:text-rose-350 font-bold"
                        >
                          Reset Parameters
                        </button>
                      )}
                    </div>
                    
                    <div className="grid md:grid-cols-2 gap-4">
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Job Title</label>
                        <input
                          type="text"
                          placeholder="e.g. Frontend Engineer"
                          value={targetTitle}
                          onChange={(e) => setTargetTitle(e.target.value)}
                          className="w-full bg-[#0c1220]/60 border border-white/10 rounded-xl p-2.5 text-xs text-white placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-colors"
                        />
                      </div>
                      
                      <div className="space-y-1">
                        <label className="block text-[10px] font-bold text-slate-400 uppercase tracking-wider">Target Job Description (Optional)</label>
                        <textarea
                          placeholder="Paste JD requirements to audit matching keywords..."
                          value={targetJd}
                          onChange={(e) => setTargetJd(e.target.value)}
                          rows={1}
                          className="w-full bg-[#0c1220]/60 border border-white/10 rounded-xl p-2.5 text-xs text-slate-300 placeholder-slate-600 focus:outline-none focus:border-cyan-500 transition-colors resize-none leading-relaxed font-sans"
                        />
                      </div>
                    </div>

                    <button
                      onClick={handleEmsiScan}
                      disabled={isScanningEmsi || (!targetTitle.trim() && !targetJd.trim())}
                      className={`w-full py-2.5 rounded-xl font-bold transition-all text-xs flex items-center justify-center gap-1.5 ${
                        isScanningEmsi
                          ? "bg-slate-800 text-slate-500 cursor-wait"
                          : !targetTitle.trim() && !targetJd.trim()
                          ? "bg-white/5 border border-white/10 text-slate-500 cursor-not-allowed"
                          : "bg-gradient-to-r from-emerald-400 to-cyan-500 hover:from-emerald-300 hover:to-cyan-400 text-black font-extrabold shadow-[0_0_15px_rgba(16,185,129,0.15)] active:scale-95 cursor-pointer"
                      }`}
                    >
                      {isScanningEmsi ? (
                        <>
                          <svg className="animate-spin h-4 w-4 text-emerald-400" viewBox="0 0 24 24" fill="none">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          Running Hybrid ATS Audit...
                        </>
                      ) : (
                        <>
                          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m21 21-5.197-5.197m0 0A7.5 7.5 0 1 0 5.196 5.196a7.5 7.5 0 0 0 10.607 10.607Z" />
                          </svg>
                          {targetJd.trim() ? "Run Full JD + Semantic ATS Scan" : "Run Role Benchmark ATS Scan"}
                        </>
                      )}
                    </button>

                    {scanError && (
                      <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/20 rounded-xl px-3 py-2">
                        {scanError}
                      </p>
                    )}
                  </div>

                  {/* Score Gauge Card */}
                  <div className={`rounded-3xl border border-white/[0.08] bg-gradient-to-br ${scoreBg} p-6`}>
                    <div className="flex items-center gap-8">
                      {/* Circular gauge */}
                      <div className="flex flex-wrap gap-6 shrink-0">
                        <div className="relative w-36 h-36">
                          <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                            <circle cx="50" cy="50" r="40" fill="transparent" stroke="rgba(255,255,255,0.06)" strokeWidth="8" />
                            <circle
                              cx="50" cy="50" r="40" fill="transparent"
                              className={`${ringColor} transition-all duration-1000 ease-out`}
                              stroke="currentColor" strokeWidth="8" strokeLinecap="round"
                              strokeDasharray={circumference} strokeDashoffset={dashOffset}
                            />
                          </svg>
                          <div className="absolute inset-0 flex flex-col items-center justify-center">
                            <span className={`text-3xl font-black ${scoreColor}`}>
                              {activeScore !== null ? `${activeScore}%` : "–"}
                            </span>
                            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest mt-0.5">
                              {isEmsiActive ? (onetData.jdExtracted ? "JD Hybrid" : "Role Match") : "General ATS"}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Score summary text */}
                      <div className="flex-1">
                        <h3 className={`text-xl font-bold mb-1 ${scoreColor}`}>{scoreLabel}</h3>
                        <p className="text-sm text-slate-400 leading-relaxed mb-4">
                          {isEmsiActive
                            ? `Unified ATS score of ${activeScore}% for ${onetData.occupationName}, combining ${onetData.jdExtracted ? "JD required/preferred skills" : "industry benchmark skills"}, semantic alignment (${onetData.embeddingUsed === "gemini" ? "Gemini Embeddings" : "TF-IDF"}), content impact, and ATS formatting.`
                            : activeScore >= 80
                            ? "Your resume is well-optimized for ATS. Strong use of metrics, action verbs, and structure. Paste a target job title or JD above to run a role-specific match."
                            : activeScore >= 60
                            ? "Good base! Resolving the targeted improvements below will push your score into the 'Excellent' range."
                            : "Your resume needs attention. Resolve the high-impact issues in the checklist below to significantly boost your score."}
                        </p>
                        <Link
                          to={`/builder/${selectedResume.id}`}
                          className="inline-flex items-center gap-2 px-4 py-2 bg-white/[0.08] hover:bg-white/[0.13] border border-white/[0.1] rounded-xl text-sm font-semibold text-white transition-all hover:-translate-y-0.5"
                        >
                          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                            <path strokeLinecap="round" strokeLinejoin="round" d="m16.862 4.487 1.687-1.688a1.875 1.875 0 1 1 2.652 2.652L10.582 16.07a4.5 4.5 0 0 1-1.897 1.13L6 18l.8-2.685a4.5 4.5 0 0 1 1.13-1.897l8.932-8.931Zm0 0L19.5 7.125" />
                          </svg>
                          Edit Resume to Improve
                        </Link>
                      </div>
                    </div>

                    {/* Live Calibrated Score Breakdown */}
                    <div className={`mt-5 pt-4 border-t border-white/[0.06] grid gap-3 ${isEmsiActive ? "grid-cols-2 md:grid-cols-4" : "grid-cols-3"}`}>
                      {(isEmsiActive
                        ? [
                            {
                              label: "Skills & Keywords",
                              value: Math.round(onetData.scoreBreakdown?.skillsMatch ?? 0),
                              weight: onetData.weights?.skillsMatch ?? 40,
                              hint: onetData.jdExtracted ? "Required (2x) & Preferred (1x)" : "Industry benchmark postings"
                            },
                            {
                              label: "Semantic Match",
                              value: Math.round(onetData.scoreBreakdown?.semanticAlignment ?? 0),
                              weight: onetData.weights?.semanticAlignment ?? 20,
                              hint: "Experience & domain alignment"
                            },
                            {
                              label: "Content & Impact",
                              value: Math.round(onetData.scoreBreakdown?.contentImpact ?? 0),
                              weight: onetData.weights?.contentImpact ?? 25,
                              hint: "Metrics, action verbs, clarity"
                            },
                            {
                              label: "Structure & Format",
                              value: Math.round(onetData.scoreBreakdown?.structureFormat ?? 0),
                              weight: onetData.weights?.structureFormat ?? 15,
                              hint: "Sections, length, readability"
                            },
                          ]
                        : [
                            {
                              label: "Content & Impact",
                              value: localBreakdown?.contentScore ?? 0,
                              weight: 40,
                              hint: "Real metrics, action verbs, clarity"
                            },
                            {
                              label: "Section Completeness",
                              value: localBreakdown?.sectionsScore ?? 0,
                              weight: 30,
                              hint: "Contact, summary, skills, edu, exp"
                            },
                            {
                              label: "ATS Formatting",
                              value: localBreakdown?.formattingScore ?? 0,
                              weight: 30,
                              hint: "Word count, font, spacing, links"
                            },
                          ]
                      ).map((cat) => {
                        const barColor =
                          cat.value >= 80 ? "bg-emerald-500" : cat.value >= 60 ? "bg-amber-500" : "bg-rose-500";
                        const txtColor =
                          cat.value >= 80 ? "text-emerald-400" : cat.value >= 60 ? "text-amber-400" : "text-rose-400";
                        return (
                          <div key={cat.label} className="bg-white/[0.03] rounded-xl p-3 border border-white/[0.06] text-left">
                            <div className="flex items-center justify-between gap-1 mb-1">
                              <p className="text-[10px] font-bold text-slate-300 uppercase tracking-wider truncate">{cat.label}</p>
                              <span className={`text-xs font-extrabold ${txtColor}`}>{cat.value}%</span>
                            </div>
                            <div className="w-full h-1.5 bg-white/[0.06] rounded-full overflow-hidden mb-1.5">
                              <div className={`h-full rounded-full transition-all duration-700 ${barColor}`} style={{ width: `${cat.value}%` }} />
                            </div>
                            <p className="text-[10px] text-slate-500 leading-snug">{cat.hint}</p>
                            <p className="text-[9px] font-semibold text-slate-400 mt-1">Weight: {cat.weight}%</p>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Skills Alignment Breakdown */}
                  {onetData && (() => {
                    const maxImportance = Math.max(...(onetData.weightedBreakdown?.map(item => item.importance) || [1]));
                    return (
                      <div className="rounded-3xl border border-white/[0.08] bg-white/[0.02] p-6 space-y-4">
                        <div className="flex items-center justify-between border-b border-white/5 pb-3">
                          <div>
                            <h3 className="text-sm font-bold text-white">
                              {onetData.jdExtracted ? "Job Description Skills Breakdown" : "Industry Skills Alignment Breakdown"}
                            </h3>
                            <p className="text-[11px] text-slate-400 mt-0.5">
                              Target role: <span className="text-violet-400 font-semibold">{onetData.occupationName}</span>
                              {" · "}
                              <span className="text-emerald-400 font-semibold">{onetData.matchedSkills.length} matched</span>
                              {" / "}
                              <span className="text-rose-400 font-semibold">{onetData.missingSkills.length} missing</span>
                            </p>
                          </div>
                          <span className="text-xs font-semibold px-2.5 py-0.5 bg-violet-500/10 text-violet-400 rounded-full border border-violet-500/20">
                            {onetData.jdExtracted ? "JD Extracted (Required 2x)" : "Benchmark Weights"}
                          </span>
                        </div>

                        <div className="grid md:grid-cols-2 gap-3">
                          {onetData.weightedBreakdown?.map((item, idx) => (
                            <div key={idx} className="p-3 bg-white/[0.02] border border-white/[0.06] rounded-xl flex items-center justify-between gap-3">
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-xs font-semibold text-slate-200 truncate">{item.name}</span>
                                  <span className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wide ${
                                    item.tier === "Required"
                                      ? "bg-violet-500/15 text-violet-300"
                                      : item.tier === "Preferred"
                                      ? "bg-amber-500/10 text-amber-300"
                                      : item.tier === "Soft Skill"
                                      ? "bg-cyan-500/10 text-cyan-300"
                                      : "text-slate-500"
                                  }`}>
                                    {item.tier && item.tier !== "Benchmark"
                                      ? item.tier
                                      : `Demand: ${item.importance.toLocaleString()}`}
                                  </span>
                                </div>
                                <div className="w-full h-1 bg-white/[0.05] rounded-full mt-2 overflow-hidden">
                                  <div
                                    className={`h-full rounded-full transition-all duration-500 ${item.matched ? "bg-emerald-400" : "bg-rose-500/50"}`}
                                    style={{ width: `${(item.importance / maxImportance) * 100}%` }}
                                  />
                                </div>
                              </div>
                              <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 uppercase tracking-wide ${
                                item.matched
                                  ? "bg-emerald-500/10 border-emerald-500/20 text-emerald-400"
                                  : "bg-rose-500/10 border-rose-500/20 text-rose-400"
                              }`}>
                                {item.matched ? "Matched" : "Missing"}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    );
                  })()}

                  {/* Suggestions Checklist */}
                  {mergedSuggestions.length === 0 ? (
                    <div className="rounded-3xl border border-emerald-500/20 bg-emerald-900/10 p-6 flex items-center gap-4">
                      <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 flex items-center justify-center shrink-0">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-6 h-6 text-emerald-400">
                          <path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
                        </svg>
                      </div>
                      <div>
                        <h3 className="font-bold text-emerald-300 text-sm mb-0.5">All checks passed!</h3>
                        <p className="text-sm text-emerald-500/70">Zero critical gaps found. Your resume is fully ATS optimized.</p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-3xl border border-white/[0.08] bg-white/[0.02] p-6">
                      <div className="flex items-center justify-between mb-4">
                        <h3 className="text-sm font-bold text-white">
                          Optimization Checklist
                          <span className="ml-2 text-[11px] font-semibold text-slate-400 normal-case">({mergedSuggestions.length} issues)</span>
                        </h3>
                        <div className="flex items-center gap-2 text-[11px] font-semibold">
                          {highImpact.length > 0 && <span className="px-2 py-0.5 bg-rose-500/15 text-rose-400 border border-rose-500/20 rounded-full">{highImpact.length} High</span>}
                          {mediumImpact.length > 0 && <span className="px-2 py-0.5 bg-amber-500/15 text-amber-400 border border-amber-500/20 rounded-full">{mediumImpact.length} Medium</span>}
                          {lowImpact.length > 0 && <span className="px-2 py-0.5 bg-blue-500/15 text-blue-400 border border-blue-500/20 rounded-full">{lowImpact.length} Low</span>}
                        </div>
                      </div>

                      {/* Group by impact */}
                      {[
                        { label: "High Impact", items: highImpact, color: "bg-rose-500/10 border-rose-500/20 text-rose-400", dot: "bg-rose-500" },
                        { label: "Medium Impact", items: mediumImpact, color: "bg-amber-500/10 border-amber-500/20 text-amber-400", dot: "bg-amber-500" },
                        { label: "Low Impact", items: lowImpact, color: "bg-blue-500/10 border-blue-500/20 text-blue-400", dot: "bg-blue-500" },
                      ].map((group) =>
                        group.items.length > 0 ? (
                          <div key={group.label} className="mb-4 last:mb-0">
                            <p className="text-[10px] font-extrabold uppercase tracking-widest text-slate-600 mb-2">{group.label}</p>
                            <div className="space-y-2">
                              {group.items.map((s) => (
                                <div
                                  key={s.id}
                                  className="flex items-start gap-3 p-3 rounded-xl bg-white/[0.03] border border-white/[0.06] hover:bg-white/[0.05] hover:border-white/[0.10] transition-all"
                                >
                                  <div className={`w-2 h-2 rounded-full mt-1.5 shrink-0 ${group.dot}`} />
                                  <p className="text-sm text-slate-300 leading-relaxed flex-1">{s.text}</p>
                                  <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 uppercase tracking-wide ${
                                    s.type === "JD Gaps"
                                      ? "bg-cyan-500/15 border-cyan-500/20 text-cyan-400"
                                      : group.color
                                  }`}>
                                    {s.type}
                                  </span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : null
                      )}

                      <Link
                        to={`/builder/${selectedResume.id}`}
                        className="mt-4 w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-gradient-to-r from-indigo-600 to-violet-600 text-white rounded-xl text-sm font-semibold hover:shadow-lg hover:shadow-indigo-500/20 hover:-translate-y-0.5 transition-all"
                      >
                        Fix Issues in Builder →
                      </Link>
                    </div>
                  )}
                </>
              ) : (
                <div className="flex items-center justify-center h-64 text-slate-600 text-sm">
                  Select a resume from the left to see its ATS analysis.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Lightcast Attribution Footer */}
        <div className="mt-16 pt-6 border-t border-white/5 flex flex-col md:flex-row items-center justify-between gap-4 text-[10px] text-slate-500">
          <p>© {new Date().getFullYear()} Resumiq. All rights reserved.</p>
          <p className="max-w-md text-center md:text-right leading-normal">
            Skills benchmarks and occupational taxonomy data are powered by the Lightcast API and local fallback profiles.
          </p>
        </div>

      </div>
    </div>
  );
}

export default AtsCheckerPage;
