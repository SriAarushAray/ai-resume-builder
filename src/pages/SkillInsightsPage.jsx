import { useState, useMemo } from "react";
import { Link } from "react-router-dom";

// Standards for role skills
const ROLE_STANDARDS = {
  frontend: {
    title: "Frontend Developer",
    core: ["JavaScript", "HTML", "CSS", "React", "TypeScript"],
    advanced: ["Next.js", "Redux / State Management", "Tailwind CSS", "Jest / Unit Testing", "Webpack / Vite"],
    roadmap: [
      { step: "1. Advanced JavaScript & TS", desc: "Master asynchronous code, scopes, and TypeScript types interfaces." },
      { step: "2. Build Optimization Tools", desc: "Learn asset bundling, tree-shaking in Webpack, and dev servers in Vite." },
      { step: "3. Component Unit Testing", desc: "Integrate Jest and React Testing Library to write functional UI test suites." },
      { step: "4. Deployment & Vitals", desc: "Configure Vercel CD pipelines and optimize Core Web Vitals (LCP, FID)." }
    ]
  },
  backend: {
    title: "Backend Developer",
    core: ["Node.js", "Express", "SQL", "MongoDB", "RESTful APIs"],
    advanced: ["PostgreSQL", "Docker", "Redis Caching", "GraphQL", "Microservices Architecture"],
    roadmap: [
      { step: "1. Relational Databases", desc: "Master advanced SQL indexing, ACID transactions, and query optimizations." },
      { step: "2. Containerization", desc: "Learn Dockerfile structures, container building, and compose multi-container deployments." },
      { step: "3. Caching & Performance", desc: "Integrate Redis memory storage for API endpoints cache controls." },
      { step: "4. Security & DevOps", desc: "Implement OAuth2, JWT authorization, and GitHub Actions CI pipelines." }
    ]
  },
  fullstack: {
    title: "Fullstack Engineer",
    core: ["React", "Node.js", "JavaScript", "SQL", "RESTful APIs"],
    advanced: ["TypeScript", "Docker", "PostgreSQL", "GraphQL", "AWS / Cloud Infrastructure"],
    roadmap: [
      { step: "1. TypeScript Integration", desc: "Bind end-to-end type safety from React views to backend APIs." },
      { step: "2. Container Infrastructure", desc: "Structure services in Docker and orchestrate containers." },
      { step: "3. GraphQL API Design", desc: "Design queries and mutations resolving complex relational tables." },
      { step: "4. Cloud Deployments", desc: "Deploy MERN stacks to AWS EC2, configuring S3 buckets and RDS DBs." }
    ]
  },
  devops: {
    title: "DevOps Engineer",
    core: ["Linux", "Git", "Docker", "Bash Scripting", "AWS"],
    advanced: ["Kubernetes", "Terraform / IaC", "Jenkins / GitHub Actions", "Nginx / Load Balancing", "Prometheus / Monitoring"],
    roadmap: [
      { step: "1. Advanced Bash & Systems", desc: "Write scripting triggers, automate user permissions, and optimize Linux kernel properties." },
      { step: "2. Infrastructure as Code", desc: "Master Terraform files to provision AWS resources (VPC, EC2, SG) declarations." },
      { step: "3. Kubernetes Orchestration", desc: "Manage pods, deployments, services, ingress routing, and config maps." },
      { step: "4. CI/CD automation", desc: "Configure automated testing pipelines and telemetry metrics triggers." }
    ]
  }
};

function SkillInsightsPage() {
  const userEmail = localStorage.getItem("userEmail") || "anonymous";
  const resumesKey = `savedResumes_${userEmail}`;
  const activityKey = `recentActivity_${userEmail}`;

  // Load resumes
  const [resumes, setResumes] = useState(() => {
    try {
      const saved = localStorage.getItem(resumesKey);
      if (saved) return JSON.parse(saved);
    } catch {}
    return [];
  });

  const activeResume = resumes[0] || null;

  // Selected target role state
  const [selectedRole, setSelectedRole] = useState(() => {
    if (activeResume?.data?.personal?.title) {
      const title = activeResume.data.personal.title.toLowerCase();
      if (title.includes("frontend")) return "frontend";
      if (title.includes("backend")) return "backend";
      if (title.includes("devops") || title.includes("infra")) return "devops";
      return "fullstack";
    }
    return "fullstack";
  });

  const [statusMsg, setStatusMsg] = useState("");
  const [auditMode, setAuditMode] = useState("role"); // "role" or "job"

  // Load job match results
  const [jobMatch, setJobMatch] = useState(() => {
    try {
      const saved = localStorage.getItem(`jobMatchResult_${userEmail}`);
      if (saved) return JSON.parse(saved);
    } catch {}
    return null;
  });

  const roleConfig = ROLE_STANDARDS[selectedRole] || ROLE_STANDARDS.fullstack;

  // Extract user skills list
  const userSkills = useMemo(() => {
    if (activeResume && Array.isArray(activeResume.data?.skills)) {
      return activeResume.data.skills;
    }
    return ["React", "JavaScript", "HTML", "CSS", "Node.js", "Express", "SQL"];
  }, [activeResume]);

  // Compute matched and missing skills
  const skillsAnalysis = useMemo(() => {
    if (auditMode === "job") {
      if (jobMatch) {
        return {
          matched: jobMatch.matched || [],
          missing: jobMatch.missing || []
        };
      }
      return { matched: [], missing: [] };
    }

    const allRequired = [...roleConfig.core, ...roleConfig.advanced];
    const matched = [];
    const missing = [];

    const normalizedUserSkills = userSkills.map(s => s.toLowerCase().replace(/[^a-z0-9]/g, ""));

    allRequired.forEach(skill => {
      const normalizedSkill = skill.toLowerCase().replace(/[^a-z0-9]/g, "");
      // Check if user has it
      if (normalizedUserSkills.some(us => us.includes(normalizedSkill) || normalizedSkill.includes(us))) {
        matched.push(skill);
      } else {
        missing.push(skill);
      }
    });

    return { matched, missing };
  }, [userSkills, roleConfig, auditMode, jobMatch]);

  // Map user skills to category groups to draw the SVG Bar Chart
  const skillCategories = useMemo(() => {
    const categories = {
      "Frontend UI": 0,
      "Backend Logic": 0,
      "Languages": 0,
      "Others / DevOps": 0
    };

    userSkills.forEach(skill => {
      const s = skill.toLowerCase();
      if (s.includes("react") || s.includes("html") || s.includes("css") || s.includes("tailwind") || s.includes("sass") || s.includes("nextjs") || s.includes("redux") || s.includes("design") || s.includes("frontend")) {
        categories["Frontend UI"]++;
      } else if (s.includes("node") || s.includes("express") || s.includes("sql") || s.includes("mongo") || s.includes("api") || s.includes("graphql") || s.includes("caching") || s.includes("backend") || s.includes("postgres")) {
        categories["Backend Logic"]++;
      } else if (s.includes("js") || s.includes("javascript") || s.includes("ts") || s.includes("typescript") || s.includes("python") || s.includes("java") || s.includes("cpp") || s.includes("golang") || s.includes("bash")) {
        categories["Languages"]++;
      } else {
        categories["Others / DevOps"]++;
      }
    });

    return Object.entries(categories).map(([name, count]) => ({ name, count }));
  }, [userSkills]);

  // Generate tailored timeline roadmap dynamically based on missing keywords or role benchmark
  const learningRoadmap = useMemo(() => {
    if (auditMode === "job" && jobMatch) {
      const missing = jobMatch.missing || [];
      if (missing.length > 0) {
        const steps = [];
        // Step 1: Target the first 1-2 missing skills
        const firstBatch = missing.slice(0, 2).join(" & ");
        steps.push({
          step: `1. Core Integration: ${firstBatch}`,
          desc: `Focus on mastering the fundamentals of ${firstBatch}. Build simple exercises to learn its syntax, primary API, and configuration settings.`
        });
        
        // Step 2: Target the next 1-2 missing skills if they exist
        if (missing.length > 2) {
          const secondBatch = missing.slice(2, 4).join(" & ");
          steps.push({
            step: `2. Next Stack Gaps: ${secondBatch}`,
            desc: `Develop deep understanding of ${secondBatch}. Integrate them into a local sandbox environment alongside your core toolkit.`
          });
        } else {
          steps.push({
            step: `2. Hands-on Project Sandbox`,
            desc: "Create a standalone showcase application or API endpoints applying your newly added skills to demonstrate actual competence."
          });
        }
        
        // Step 3: Integrate and deploy
        steps.push({
          step: `3. Resume Enrichment`,
          desc: `Add the skills to your Resume experience sections with metrics showing how you applied them (e.g. 'Utilized ${missing[0]} to improve latency by 20%').`
        });
        
        // Step 4: Verification
        steps.push({
          step: "4. Re-run Optimization Checks",
          desc: "Upload the updated resume to the AI Job Tailoring analyzer to verify that your keyword coverage matches recruiters specifications."
        });

        return steps;
      } else {
        // No missing keywords
        return [
          {
            step: "1. Highlight Achievements",
            desc: "Add specific quantitative metrics (e.g., speed increases, user counts, budget savings) to the experience sections utilizing these core matched skills."
          },
          {
            step: "2. Formulate STAR Scenarios",
            desc: "Prepare behavioral interview responses using the Situation, Task, Action, Result framework for each primary technology stack skill."
          },
          {
            step: "3. Align Public Profiles",
            desc: "Ensure your LinkedIn header, skills matrix, and pinned GitHub repositories prominently showcase these verified competencies."
          },
          {
            step: "4. Submit Application",
            desc: "Apply to the target position with this highly optimized draft. Track responses and adapt bullet details for follow-up outreach."
          }
        ];
      }
    }

    return roleConfig.roadmap;
  }, [auditMode, jobMatch, roleConfig]);

  // Helper to log recent activity
  const logActivity = (text) => {
    try {
      const saved = localStorage.getItem(activityKey);
      const list = saved ? JSON.parse(saved) : [];
      list.unshift({ id: Date.now(), text, time: "Just now" });
      localStorage.setItem(activityKey, JSON.stringify(list.slice(0, 10)));
    } catch {}
  };

  // Add missing skill directly to active resume
  const handleAddSkill = (skill) => {
    if (!activeResume) {
      alert("Please create a resume first to add skills.");
      return;
    }

    try {
      const updatedResumes = resumes.map(r => {
        if (r.id === activeResume.id) {
          const skillsList = Array.isArray(r.data.skills) ? [...r.data.skills] : [];
          if (!skillsList.includes(skill)) {
            skillsList.push(skill);
          }
          
          return {
            ...r,
            data: {
              ...r.data,
              skills: skillsList
            },
            lastEdited: Date.now()
          };
        }
        return r;
      });

      setResumes(updatedResumes);
      localStorage.setItem(resumesKey, JSON.stringify(updatedResumes));

      // If in job mode or jobMatch is present, update the job match cache as well
      if (jobMatch) {
        const updatedMatched = [...(jobMatch.matched || [])];
        if (!updatedMatched.includes(skill)) {
          updatedMatched.push(skill);
        }
        const updatedMissing = (jobMatch.missing || []).filter(s => s !== skill);
        const total = updatedMatched.length + updatedMissing.length;
        const newScore = total > 0 ? Math.round((updatedMatched.length / total) * 100) : 100;
        
        const updatedJobMatch = {
          ...jobMatch,
          matched: updatedMatched,
          missing: updatedMissing,
          score: newScore
        };
        setJobMatch(updatedJobMatch);
        localStorage.setItem(`jobMatchResult_${userEmail}`, JSON.stringify(updatedJobMatch));
      }

      logActivity(`Added skill "${skill}" to resume "${activeResume.name}"`);
      setStatusMsg(`✓ Skill "${skill}" added successfully to your active resume!`);
      setTimeout(() => setStatusMsg(""), 3000);
    } catch (err) {
      console.error(err);
      alert("Failed to add skill.");
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-gradient-to-b from-[#070b14] to-[#0a1628] p-8 max-w-6xl mx-auto z-10 flex flex-col">
      {/* Background patterns */}
      <div className="absolute inset-0 bg-[linear-gradient(to_right,rgba(255,255,255,0.012)_1px,transparent_1px),linear-gradient(to_bottom,rgba(255,255,255,0.012)_1px,transparent_1px)] bg-[size:36px_36px] pointer-events-none" />
      <div className="absolute top-[-10%] right-[-10%] w-[500px] h-[500px] bg-violet-600/10 rounded-full blur-[130px] pointer-events-none" />
      <div className="absolute bottom-[20%] left-[-5%] w-[500px] h-[500px] bg-cyan-500/10 rounded-full blur-[130px] pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between mb-8 shrink-0 relative flex-wrap gap-4">
        <div>
          <h1 className="text-2xl font-bold text-white">Skill Insights</h1>
          <p className="text-slate-400 text-sm mt-1">Acquire recommendations, audit gaps, and view roadmap targets</p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {/* Audit Mode Switcher */}
          <div className="flex bg-white/[0.02] border border-white/[0.06] p-0.5 rounded-xl">
            <button
              onClick={() => setAuditMode("role")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
                auditMode === "role"
                  ? "bg-white/[0.06] text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Role Benchmark
            </button>
            <button
              onClick={() => setAuditMode("job")}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-200 ${
                auditMode === "job"
                  ? "bg-white/[0.06] text-white shadow-sm"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Job Description Audit
            </button>
          </div>

          {/* Target Role Selector or Score Badge */}
          {auditMode === "role" ? (
            <div className="flex items-center gap-2 bg-[#0d1829] border border-white/[0.08] px-3 py-1.5 rounded-xl">
              <span className="text-[10px] text-slate-500 font-bold uppercase tracking-wider">Target:</span>
              <select
                value={selectedRole}
                onChange={(e) => setSelectedRole(e.target.value)}
                className="bg-transparent text-xs text-white font-semibold focus:outline-none cursor-pointer"
              >
                <option value="frontend" className="bg-[#0a1120] text-white">Frontend Dev</option>
                <option value="backend" className="bg-[#0a1120] text-white">Backend Dev</option>
                <option value="fullstack" className="bg-[#0a1120] text-white">Fullstack Eng</option>
                <option value="devops" className="bg-[#0a1120] text-white">DevOps Eng</option>
              </select>
            </div>
          ) : jobMatch ? (
            <div className="flex items-center gap-2 bg-gradient-to-r from-cyan-500/10 to-violet-500/10 border border-cyan-500/20 px-3 py-1.5 rounded-xl">
              <span className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider">Match Score:</span>
              <span className="text-xs text-white font-bold">{jobMatch.score || 0}%</span>
            </div>
          ) : null}

          <Link
            to="/dashboard"
            className="flex items-center gap-2 px-4 py-2 bg-white/[0.04] hover:bg-white/[0.08] border border-white/[0.08] text-slate-300 hover:text-white rounded-xl text-sm font-semibold transition-all duration-200"
          >
            ← Back
          </Link>
        </div>
      </div>

      {/* Toast Alert */}
      {statusMsg && (
        <div className="mb-4 p-3 bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-xs font-semibold rounded-xl animate-fade-in shrink-0 relative">
          {statusMsg}
        </div>
      )}

      {/* Main Content Area */}
      {auditMode === "job" && !jobMatch ? (
        <div className="flex-1 flex flex-col items-center justify-center p-12 text-center glass-card border-dashed border-white/10 max-w-xl mx-auto my-12 shadow-2xl relative overflow-hidden">
          <div className="absolute -top-10 -right-10 w-40 h-40 bg-violet-600/10 rounded-full blur-2xl" />
          <div className="absolute -bottom-10 -left-10 w-40 h-40 bg-cyan-600/10 rounded-full blur-2xl" />
          
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-cyan-400 to-violet-500 p-0.5 flex items-center justify-center mb-6 shadow-lg shadow-cyan-500/10">
            <div className="w-full h-full bg-[#070b14] rounded-[14px] flex items-center justify-center">
              <svg className="w-8 h-8 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
                <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m3.75 9v6m3-3H9m1.5-12H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
              </svg>
            </div>
          </div>
          
          <h2 className="text-xl font-bold text-white mb-2">No Job Description Analysis Found</h2>
          <p className="text-slate-400 text-sm max-w-sm mb-8 leading-relaxed">
            You haven't analyzed your resume against a job description yet. Use our AI Job Tailoring tool to identify skills gaps and optimize your bullet points.
          </p>
          
          <Link
            to="/job-match"
            className="px-6 py-2.5 bg-gradient-to-r from-cyan-500 to-violet-600 hover:from-cyan-400 hover:to-violet-500 text-white rounded-xl text-sm font-semibold transition-all duration-300 shadow-lg shadow-cyan-500/20 hover:scale-[1.02]"
          >
            Open AI Job Tailoring
          </Link>
        </div>
      ) : (
        /* Main Grid */
        <div className="grid md:grid-cols-5 gap-6 relative">
          {/* Left Column: Skill Categories & Gap Auditing */}
          <div className="md:col-span-3 space-y-6">
            {/* Custom SVG Bar Chart */}
            <div className="glass-card p-6">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center gap-2">
                <svg className="w-4 h-4 text-cyan-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z" />
                  <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z" />
                </svg>
                My Skills Category Distribution
              </h3>

              {/* Custom SVG Bar Chart */}
              <div className="w-full h-[150px] mt-4">
                <svg className="w-full h-full" viewBox="0 0 400 150">
                  {/* Grid guidelines */}
                  <line x1="120" y1="10" x2="380" y2="10" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
                  <line x1="120" y1="45" x2="380" y2="45" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
                  <line x1="120" y1="80" x2="380" y2="80" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />
                  <line x1="120" y1="115" x2="380" y2="115" stroke="rgba(255,255,255,0.03)" strokeWidth="1" />

                  <defs>
                    <linearGradient id="bar-gradient-cyan" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#22d3ee" />
                      <stop offset="100%" stopColor="#0891b2" />
                    </linearGradient>
                  </defs>

                  {skillCategories.map((cat, idx) => {
                    const maxCount = Math.max(1, Math.max(...skillCategories.map(c => c.count)));
                    // Draw horizontal bars
                    const y = 10 + idx * 35;
                    const barWidth = Math.max(10, (cat.count / maxCount) * 230);
                    
                    return (
                      <g key={idx}>
                        {/* Name label */}
                        <text x="10" y={y + 12} fill="#94a3b8" className="text-[10px] font-bold">
                          {cat.name}
                        </text>
                        {/* Bar Background */}
                        <rect x="120" y={y} width="240" height="15" rx="4" fill="rgba(255,255,255,0.02)" />
                        {/* Active Bar */}
                        <rect
                          x="120"
                          y={y}
                          width={barWidth}
                          height="15"
                          rx="4"
                          fill="url(#bar-gradient-cyan)"
                          className="transition-all duration-1000 ease-out"
                        />
                        {/* Count value */}
                        <text x={120 + barWidth + 10} y={y + 12} fill="#fff" className="text-[10px] font-bold">
                          {cat.count}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            </div>

            {/* Gaps auditing */}
            <div className="glass-card p-6">
              <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-4 flex items-center justify-between">
                <span>{auditMode === "job" ? "Job Description Audit" : "Role Skills Audit"}</span>
                <span className="text-[10px] text-cyan-400 uppercase tracking-wider bg-cyan-500/10 px-2.5 py-0.5 rounded-full border border-cyan-500/20 font-bold max-w-[200px] truncate" title={auditMode === "job" ? (jobMatch?.jobTitle || "Target Role") : roleConfig.title}>
                  {auditMode === "job" ? (jobMatch?.jobTitle || "Target Role") : roleConfig.title}
                </span>
              </h3>
              
              <div className="grid md:grid-cols-2 gap-6">
                {/* Matched skills list */}
                <div>
                  <span className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider block mb-3">
                    ✓ Matched in Resume ({skillsAnalysis.matched.length})
                  </span>
                  {skillsAnalysis.matched.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {skillsAnalysis.matched.map((sk, idx) => (
                        <span key={idx} className="text-[10px] font-semibold px-2.5 py-1 rounded-xl bg-emerald-500/10 text-emerald-400 border border-emerald-500/25 flex items-center gap-1.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" /> {sk}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-500 italic">No matched skills for this profile yet.</p>
                  )}
                </div>

                {/* Missing skills list */}
                <div>
                  <span className="text-[10px] text-rose-400 font-bold uppercase tracking-wider block mb-3">
                    ⚠ Missing Skills Gaps ({skillsAnalysis.missing.length})
                  </span>
                  {skillsAnalysis.missing.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5">
                      {skillsAnalysis.missing.map((sk, idx) => (
                        <button
                          key={idx}
                          onClick={() => handleAddSkill(sk)}
                          className="text-[10px] font-semibold px-2.5 py-1 rounded-xl bg-rose-500/10 text-rose-400 border border-rose-500/20 hover:border-rose-500/40 hover:bg-rose-500/20 transition-all flex items-center gap-1.5 group"
                          title="Add this skill to your active resume"
                        >
                          <span className="w-1.5 h-1.5 rounded-full bg-rose-500" /> {sk}
                          <span className="text-[8px] bg-rose-500/20 text-rose-300 px-1 rounded-md opacity-0 group-hover:opacity-100 transition-opacity">
                            + Add
                          </span>
                        </button>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-emerald-400 italic">✓ Outstanding work! You cover all required skills for this target.</p>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Right Column: Visual Learning Roadmap */}
          <div className="md:col-span-2 glass-card p-6">
            <h3 className="text-sm font-bold text-white uppercase tracking-wider border-b border-white/5 pb-3 mb-5 flex items-center gap-2">
              <svg className="w-4 h-4 text-violet-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8m-3-12.5a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z" />
              </svg>
              Learning Roadmap
            </h3>

            <p className="text-xs text-slate-500 mb-5 leading-relaxed">
              Follow this recommended timeline schedule to bridge your outstanding gaps and qualify for standard recruiters audits:
            </p>

            {/* Vertical Timeline */}
            <div className="space-y-6 relative pl-6 before:absolute before:left-[7px] before:top-2 before:bottom-2 before:w-[2px] before:bg-white/[0.06]">
              {learningRoadmap.map((step, idx) => (
                <div key={idx} className="relative">
                  {/* Circular indicator bullet */}
                  <div className="absolute left-[-24px] top-1 w-3.5 h-3.5 rounded-full border-2 border-accent bg-[#070b14] flex items-center justify-center">
                    <div className="w-1.5 h-1.5 rounded-full bg-cyan-400 animate-pulse" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-white leading-none mb-1.5">
                      {step.step}
                    </h4>
                    <p className="text-[11px] text-slate-400 leading-relaxed">
                      {step.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-8 pt-4 border-t border-white/5 text-center">
              <span className="text-[10px] text-slate-600 font-bold block mb-1">RECOMMENDED FREE RESOURCES:</span>
              <span className="text-[9px] text-accent-light bg-accent/10 px-2 py-0.5 rounded-md font-semibold inline-block">
                Roadmap.sh · MDN Docs · freeCodeCamp
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default SkillInsightsPage;
