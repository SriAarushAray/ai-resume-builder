import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import axios from "axios";

import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load environment variables from the server folder's .env and fallback to root .env
dotenv.config({ path: path.resolve(__dirname, ".env") });
dotenv.config({ path: path.resolve(__dirname, "..", ".env") });

const app = express();
const PORT = process.env.PORT || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:5173";

// Hide Express fingerprint header
app.disable("x-powered-by");
app.set("trust proxy", 1);

// Security response headers
app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  next();
});

// Configure CORS so React frontend can talk to Express safely
const allowedOrigins = FRONTEND_URL.split(",").map((u) => u.trim()).filter(Boolean);
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error("Not allowed by CORS"));
  },
  credentials: true
}));

// Cap JSON body size to prevent oversized payload abuse
app.use(express.json({ limit: "256kb" }));

// Lightweight per-IP sliding-window rate limiter (protects AI & OAuth endpoints)
function createRateLimiter({ windowMs, max, message }) {
  const hits = new Map();
  return (req, res, next) => {
    const ip = req.ip || req.socket?.remoteAddress || "unknown";
    const now = Date.now();
    const record = hits.get(ip);
    if (!record || now > record.resetAt) {
      hits.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    record.count += 1;
    if (record.count > max) {
      const retryAfter = Math.max(1, Math.ceil((record.resetAt - now) / 1000));
      res.setHeader("Retry-After", String(retryAfter));
      return res.status(429).json({ error: message || "Too many requests. Please try again shortly." });
    }
    return next();
  };
}

app.use("/api/ai", createRateLimiter({ windowMs: 60 * 1000, max: 30, message: "AI rate limit exceeded (30 requests/min). Please wait a moment." }));
app.use("/api/auth", createRateLimiter({ windowMs: 60 * 1000, max: 20, message: "Too many authentication attempts. Please wait a minute." }));

// Health check endpoint for Render & production smoke tests
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", service: "resumiq-express-api", timestamp: new Date().toISOString() });
});

// Print setup info on start
const hasGitHubKeys = !!(process.env.GITHUB_CLIENT_ID && process.env.GITHUB_CLIENT_SECRET);
const hasLinkedInKeys = !!(process.env.LINKEDIN_CLIENT_ID && process.env.LINKEDIN_CLIENT_SECRET);
const hasClaudeKey = !!(process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY);
const hasGeminiKey = !!process.env.GEMINI_API_KEY;
const hasOpenAIKey = !!process.env.OPENAI_API_KEY;

const aiProvider = hasClaudeKey 
  ? "Claude (claude-3-5-sonnet)" 
  : hasGeminiKey 
  ? "Gemini (gemini-2.5-flash)" 
  : hasOpenAIKey 
  ? "OpenAI (gpt-4o-mini)" 
  : "LOCAL FALLBACK (no API key)";

console.log("--------------------------------------------------");
console.log(`Resumiq Backend: GitHub OAuth configuration: ${hasGitHubKeys ? "ACTIVE" : "FALLBACK (MOCK)"}`);
console.log(`Resumiq Backend: LinkedIn OAuth configuration: ${hasLinkedInKeys ? "ACTIVE" : "FALLBACK (MOCK)"}`);
console.log(`Resumiq Backend: AI Provider: ${aiProvider}`);
console.log("--------------------------------------------------");

// Clean punctuation helper to fix "., successfully" or duplicate periods/commas in AI outputs
function cleanAIPunctuation(text) {
  if (typeof text !== "string") return text;
  return text
    // Replace period followed by comma (e.g. ".,") with a clean comma and space
    .replace(/\.+\s*,+/g, ", ")
    // Replace comma followed by period (e.g. ",.") with a clean period and space
    .replace(/,+\s*\.+/g, ". ")
    // Replace duplicate spaces
    .replace(/\s+/g, " ")
    .trim();
}

function cleanObjectPunctuation(obj) {
  if (typeof obj === "string") {
    return cleanAIPunctuation(obj);
  }
  if (Array.isArray(obj)) {
    return obj.map(cleanObjectPunctuation);
  }
  if (obj !== null && typeof obj === "object") {
    const cleaned = {};
    for (const key in obj) {
      cleaned[key] = cleanObjectPunctuation(obj[key]);
    }
    return cleaned;
  }
  return obj;
}

// ─── Global AI Punctuation Sanitizer Middleware ───
// Intercepts all res.json() calls and deep-cleans punctuation artifacts
app.use((req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body) => {
    try {
      const cleaned = cleanObjectPunctuation(body);
      return originalJson(cleaned);
    } catch {
      return originalJson(body);
    }
  };
  next();
});

// ==========================================
// 1. GITHUB OAUTH ENDPOINTS
// ==========================================

// React popup opens this route to initiate the sign-in
app.get("/api/auth/github", (req, res) => {
  if (hasGitHubKeys) {
    const githubAuthUrl = `https://github.com/login/oauth/authorize?client_id=${process.env.GITHUB_CLIENT_ID}&redirect_uri=${process.env.GITHUB_REDIRECT_URI}&scope=read:user,repo`;
    console.log("Backend: Redirecting user to real GitHub OAuth page...");
    res.redirect(githubAuthUrl);
  } else {
    console.log("Backend: No GitHub keys found. Redirecting to simulated callback...");
    // Simulate the callback by sending the user straight to our callback endpoint with a mock code
    res.redirect("/api/auth/github/callback?code=mock_github_code");
  }
});

// GitHub redirects the user back here with an authorization code
app.get("/api/auth/github/callback", async (req, res) => {
  const { code } = req.query;
  console.log(`Backend: Received GitHub OAuth callback code: ${code}`);

  let userData = {
    name: "Sri Aarush Aray",
    email: "sriaarush@github.com",
    avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=Aarush"
  };

  let repositories = [
    { name: "ai-resume-builder", description: "Vite + React interactive resume builder with ATS scan animations.", language: "JavaScript" },
    { name: "telemetry-websockets", description: "Express + WS application collecting CPU statistics.", language: "Node.js" }
  ];

  if (hasGitHubKeys && code !== "mock_github_code") {
    try {
      // Step A: Exchange the code for an access token
      const tokenResponse = await axios.post("https://github.com/login/oauth/access_token", {
        client_id: process.env.GITHUB_CLIENT_ID,
        client_secret: process.env.GITHUB_CLIENT_SECRET,
        code: code
      }, {
        headers: { Accept: "application/json" }
      });

      const accessToken = tokenResponse.data.access_token;

      // Step B: Use access token to fetch user profile details
      const userResponse = await axios.get("https://api.github.com/user", {
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      // Step C: Fetch user's public repositories
      const reposResponse = await axios.get("https://api.github.com/user/repos?sort=updated&per_page=5", {
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      userData = {
        name: userResponse.data.name || userResponse.data.login,
        email: userResponse.data.email || `${userResponse.data.login}@github.com`,
        avatar: userResponse.data.avatar_url,
        location: userResponse.data.location || "",
        bio: userResponse.data.bio || ""
      };

      repositories = reposResponse.data.map(repo => ({
        name: repo.name,
        description: repo.description || "No description provided.",
        language: repo.language || "Markdown"
      }));

      console.log(`Backend: Successfully fetched real profile data for GitHub user: ${userData.name}`);
    } catch (err) {
      console.error("Backend: Error calling GitHub API, falling back to mock:", err.message);
    }
  }

  const isMock = (code === "mock_github_code");

  // Build the developer-styled resume payload
  const resumePayload = {
    personal: {
      fullName: userData.name,
      email: userData.email,
      phone: isMock ? "+91 98765 43210" : "",
      location: isMock ? "Bangalore, India" : (userData.location || ""),
      summary: isMock
        ? "Full Stack Engineer and active GitHub developer. Specialized in building modern web interfaces, optimizing Javascript codebases, and automating workflows."
        : (userData.bio || "")
    },
    skills: isMock
      ? ["React", "Node.js", "Express", "Git", "TypeScript", ...repositories.map(r => r.language)]
      : [...new Set(repositories.map(r => r.language).filter(Boolean))],
    education: {
      college: isMock ? "Indian Institute of Technology" : "",
      degree: isMock ? "B.Tech" : "",
      year: isMock ? "2024" : "",
      gpa: isMock ? "9.2/10" : ""
    },
    experiences: isMock ? [
      {
        company: "GitHub OpenSource Foundations",
        role: "Repository Contributor",
        year: "Jun 2023 - Present",
        summary: "Actively maintained repositories and reviewed incoming patches, optimizing bundle distributions.",
        points: [
          "Contributed features and documentation to various Javascript frameworks.",
          "Wrote automation scripts to streamline package tests and build checks."
        ]
      }
    ] : [],
    projects: repositories.slice(0, 3).map(repo => ({
      title: repo.name,
      technologies: repo.language || "Markdown",
      points: [
        repo.description || "Project built on GitHub.",
        isMock ? "Constructed testing coverage suites, ensuring clean deployment logs." : "Developed and maintained codebase using Git."
      ]
    })),
    achievements: isMock ? [
      { title: "GitHub Code Vault Contributor", desc: "Recognized for public open-source contributions." }
    ] : [],
    certificates: isMock ? [
      { title: "GitHub Certified Developer", issuer: "GitHub Inc. (2024)" }
    ] : [],
    publications: [],
    responsibilities: isMock ? [
      { role: "Developer Advocate", desc: "Maintained repository issues and mentored junior contributors." }
    ] : []
  };

  // Return HTML that executes postMessage to transfer user data back to the React window, then closes
  res.send(`
    <html>
      <body>
        <p>Signing in... Please wait.</p>
        <script>
          window.opener.postMessage({
            type: "OAUTH_SUCCESS",
            importType: "GITHUB",
            user: ${JSON.stringify(userData)},
            resume: ${JSON.stringify(resumePayload)}
          }, ${JSON.stringify(FRONTEND_URL.split(",")[0].trim())});
          window.close();
        </script>
      </body>
    </html>
  `);
});

// ==========================================
// 2. LINKEDIN OAUTH ENDPOINTS
// ==========================================

// React popup opens this route to initiate LinkedIn sign-in
app.get("/api/auth/linkedin", (req, res) => {
  if (hasLinkedInKeys) {
    const linkedinAuthUrl = `https://www.linkedin.com/oauth/v2/authorization?response_type=code&client_id=${process.env.LINKEDIN_CLIENT_ID}&redirect_uri=${process.env.LINKEDIN_REDIRECT_URI}&scope=openid%20profile%20email`;
    console.log("Backend: Redirecting user to real LinkedIn OAuth page...");
    res.redirect(linkedinAuthUrl);
  } else {
    console.log("Backend: No LinkedIn keys found. Redirecting to simulated callback...");
    res.redirect("/api/auth/linkedin/callback?code=mock_linkedin_code");
  }
});

// LinkedIn redirects user here
app.get("/api/auth/linkedin/callback", async (req, res) => {
  const { code } = req.query;
  console.log(`Backend: Received LinkedIn OAuth callback code: ${code}`);

  let userData = {
    name: "Sri Aarush Aray",
    email: "sriaarush.aray@linkedin.com",
    avatar: "https://api.dicebear.com/7.x/adventurer/svg?seed=Aarush"
  };

  if (hasLinkedInKeys && code !== "mock_linkedin_code") {
    try {
      // Step A: Exchange the code for an access token
      const tokenResponse = await axios.post("https://www.linkedin.com/oauth/v2/accessToken", null, {
        params: {
          grant_type: "authorization_code",
          code: code,
          redirect_uri: process.env.LINKEDIN_REDIRECT_URI,
          client_id: process.env.LINKEDIN_CLIENT_ID,
          client_secret: process.env.LINKEDIN_CLIENT_SECRET
        },
        headers: { "Content-Type": "application/x-www-form-urlencoded" }
      });

      const accessToken = tokenResponse.data.access_token;

      // Step B: Fetch user profile & email in one step using the OpenID userinfo endpoint
      const userInfoResponse = await axios.get("https://api.linkedin.com/v2/userinfo", {
        headers: { Authorization: `Bearer ${accessToken}` }
      });

      userData = {
        name: userInfoResponse.data.name || `${userInfoResponse.data.given_name} ${userInfoResponse.data.family_name}`,
        email: userInfoResponse.data.email,
        avatar: userInfoResponse.data.picture || "https://api.dicebear.com/7.x/adventurer/svg?seed=Aarush"
      };

      console.log(`Backend: Successfully fetched real profile data for LinkedIn user: ${userData.name}`);
    } catch (err) {
      console.error("Backend: Error calling LinkedIn API, falling back to mock:", err.message);
    }
  }

  const isMock = (code === "mock_linkedin_code");

  // Build the professional-styled resume payload
  const resumePayload = {
    personal: {
      fullName: userData.name,
      email: userData.email,
      phone: isMock ? "+91 98765 43210" : "",
      location: isMock ? "Bangalore, India" : "",
      summary: isMock 
        ? "Senior Software Architect and UI Engineer with a history of leading developer sprints, designing highly modular state trees, and optimizing page load speeds."
        : ""
    },
    skills: isMock 
      ? ["React", "TypeScript", "Redux", "Node.js", "Webpack", "UI Systems", "Agile Sprints", "Team Leadership", "System Design"]
      : [],
    education: {
      college: isMock ? "Indian Institute of Technology" : "",
      degree: isMock ? "B.Tech" : "",
      year: isMock ? "2024" : "",
      gpa: isMock ? "9.2/10" : ""
    },
    experiences: isMock ? [
      {
        company: "InnovateTech Solutions",
        role: "Senior Frontend Engineer Intern",
        year: "May 2023 - Present",
        summary: "Architected modular analytics interfaces in React, cutting dashboard rendering latency by 34%.",
        points: [
          "Architected dashboard widgets using React, optimizing rendering paths.",
          "Coached a team of 4 junior developers to ship design modules on schedule."
        ]
      },
      {
        company: "Launchpad Labs",
        role: "Software Developer Intern",
        year: "Dec 2022 - Apr 2023",
        summary: "Coded backend REST routes, optimizing throughput using indexed database keys.",
        points: [
          "Developed backend REST routes, optimizing database response metrics.",
          "Created responsive components using Tailwind CSS, boosting user retention rates."
        ]
      }
    ] : [],
    projects: isMock ? [
      {
        title: "Enterprise Component Library",
        technologies: "React, Webpack, Tailwind CSS",
        points: [
          "Designed central utility components, accelerating interface deployment schedules."
        ]
      }
    ] : [],
    achievements: isMock ? [
      { title: "LinkedIn Spotlight Engineer", desc: "Recognized for community UI contributions." }
    ] : [],
    certificates: isMock ? [
      { title: "LinkedIn Certified Architect", issuer: "LinkedIn (2024)" }
    ] : [],
    publications: [],
    responsibilities: isMock ? [
      { role: "Scrum Master", desc: "Coordinated weekly standups and sprint planning tasks." }
    ] : []
  };

  res.send(`
    <html>
      <body>
        <p>Signing in... Please wait.</p>
        <script>
          window.opener.postMessage({
            type: "OAUTH_SUCCESS",
            importType: "LINKEDIN",
            user: ${JSON.stringify(userData)},
            resume: ${JSON.stringify(resumePayload)}
          }, ${JSON.stringify(FRONTEND_URL.split(",")[0].trim())});
          window.close();
        </script>
      </body>
    </html>
  `);
});


// ==========================================
// 3. AI SKILLS GROUPING ENDPOINT
// ==========================================
app.post("/api/ai/group-skills", async (req, res) => {
  const { skills } = req.body;
  if (!Array.isArray(skills) || skills.length === 0) {
    return res.status(400).json({ error: "Skills array is required." });
  }

  const geminiKey = process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if (geminiKey) {
    try {
      console.log("Backend AI: Fetching skills categorization and suggestions from Gemini API...");
      const prompt = `Analyze the following list of skills: ${JSON.stringify(skills)}.
Perform two tasks and output the result as a raw JSON object with exactly two fields:
1. "grouped": An array of objects. Each object must have a "category" (string, e.g. Languages, Web & Frameworks, Developer Tools) and "items" (array of strings).
2. "suggested": An array of 5-8 highly relevant, missing skills that would complement the existing list.
Do not include any markdown wrapper or explanation, just the raw JSON.`;

      const response = await axios.post(
        `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
        {
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            responseMimeType: "application/json"
          }
        },
        { headers: { "Content-Type": "application/json" } }
      );

      const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
      const parsed = JSON.parse(responseText.trim());
      console.log("Backend AI: Gemini processed successfully.");
      return res.json({
        grouped: parsed.grouped || [],
        suggested: parsed.suggested || []
      });
    } catch (err) {
      console.error("Backend AI: Gemini call failed, falling back to rule-based:", err.message);
    }
  } else if (openaiKey) {
    try {
      console.log("Backend AI: Fetching skills categorization and suggestions from OpenAI API...");
      const prompt = `Analyze the following list of skills: ${JSON.stringify(skills)}.
Perform two tasks and output the result as a raw JSON object with exactly two fields:
1. "grouped": An array of objects. Each object must have a "category" (string, e.g. Languages, Web & Frameworks, Developer Tools) and "items" (array of strings).
2. "suggested": An array of 5-8 highly relevant, missing skills that would complement the existing list.
Do not include any markdown wrapper or explanation, just the raw JSON.`;

      const response = await axios.post(
        "https://api.openai.com/v1/chat/completions",
        {
          model: "gpt-4o-mini",
          messages: [{ role: "user", content: prompt }],
          response_format: { type: "json_object" }
        },
        { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
      );

      const resText = response.data?.choices?.[0]?.message?.content;
      const parsed = JSON.parse(resText.trim());
      console.log("Backend AI: OpenAI processed successfully.");
      return res.json({
        grouped: parsed.grouped || [],
        suggested: parsed.suggested || []
      });
    } catch (err) {
      console.error("Backend AI: OpenAI call failed, falling back to rule-based:", err.message);
    }
  }

  // Local Rule-Based Fallback Grouping & Suggestions (No API key or API failure)
  console.log("Backend AI: No API keys present or API failed. Using rule-based fallback...");
  const categories = {
    "Languages": ["javascript", "typescript", "python", "java", "c++", "c", "go", "rust", "c#", "php", "ruby", "sql", "html", "css", "c/c++"],
    "Web & Frameworks": ["react", "react.js", "node.js", "node", "express", "express.js", "angular", "vue", "next.js", "tailwind", "tailwind css", "bootstrap", "sass", "websockets", "graphql", "flask", "django", "spring boot", "web & frameworks", "rest apis", "jwt", "razorpay"],
    "Developer Tools": ["git", "github", "docker", "kubernetes", "aws", "azure", "gcp", "google cloud platform", "linux", "jenkins", "jira", "vs code", "pycharm", "jupyter", "postman", "webpack", "firebase", "developer tools"],
    "Databases": ["postgresql", "mongodb", "mysql", "redis", "sqlite", "oracle", "mariadb", "databases", "dbms", "database management systems"],
    "Machine Learning": ["machine learning", "deep learning", "numpy", "pandas", "matplotlib", "scikit-learn", "scikit-learn", "cnn", "transfer learning", "resnet", "densenet", "mobilenet", "vgg16"]
  };

  const grouped = [];
  const assigned = new Set();

  for (const [catName, list] of Object.entries(categories)) {
    const items = [];
    for (const skill of skills) {
      if (list.includes(skill.toLowerCase())) {
        items.push(skill);
        assigned.add(skill);
      }
    }
    if (items.length > 0) {
      grouped.push({ category: catName, items });
    }
  }

  const otherItems = skills.filter(s => !assigned.has(s));
  if (otherItems.length > 0) {
    grouped.push({ category: "Other Skills", items: otherItems });
  }

  // Local static suggestions based on current skills
  const allSuggested = [];
  const lowercaseSkills = skills.map(s => s.toLowerCase());
  
  if (lowercaseSkills.includes("react") && !lowercaseSkills.includes("typescript")) {
    allSuggested.push("TypeScript");
  }
  if (lowercaseSkills.includes("react") && !lowercaseSkills.includes("redux")) {
    allSuggested.push("Redux");
  }
  if (lowercaseSkills.includes("javascript") && !lowercaseSkills.includes("html")) {
    allSuggested.push("HTML");
  }
  if (lowercaseSkills.includes("javascript") && !lowercaseSkills.includes("css")) {
    allSuggested.push("CSS");
  }
  if (lowercaseSkills.includes("python") && !lowercaseSkills.includes("numpy")) {
    allSuggested.push("NumPy");
  }
  if (lowercaseSkills.includes("python") && !lowercaseSkills.includes("pandas")) {
    allSuggested.push("Pandas");
  }
  if (lowercaseSkills.includes("node.js") && !lowercaseSkills.includes("express")) {
    allSuggested.push("Express");
  }
  if (lowercaseSkills.includes("docker") && !lowercaseSkills.includes("kubernetes")) {
    allSuggested.push("Kubernetes");
  }
  if (lowercaseSkills.includes("sql") && !lowercaseSkills.includes("postgresql")) {
    allSuggested.push("PostgreSQL");
  }
  if (lowercaseSkills.includes("git") && !lowercaseSkills.includes("github")) {
    allSuggested.push("GitHub");
  }

  const generalSuggestions = ["Data Structures", "Algorithms", "Software Engineering"];
  for (const s of generalSuggestions) {
    if (allSuggested.length < 5 && !lowercaseSkills.includes(s.toLowerCase())) {
      allSuggested.push(s);
    }
  }

  console.log("Backend AI: Rule-based categorisation completed.");
  return res.json({ grouped, suggested: allSuggested });
});

// ==========================================
// 3.5. AI SKILLS SUGGESTER ENDPOINT
// ==========================================
app.post("/api/ai/suggest-skills", async (req, res) => {
  try {
    const { experiences, projects, currentSkills } = req.body;
    
    const curSkills = Array.isArray(currentSkills) ? currentSkills : [];
    const curSkillsLower = curSkills.map(s => s.toLowerCase());

    const claudeKey = process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const systemPrompt = `Analyze the following work experience, project descriptions, and current skills list of a candidate:
Experiences: ${JSON.stringify(experiences || [])}
Projects: ${JSON.stringify(projects || [])}
Current Skills: ${JSON.stringify(curSkills)}

Based on this background, suggest 8-12 highly relevant, complementary technical skills, tools, or libraries that are missing from their current skills.
Return ONLY a raw JSON array of strings (e.g. ["Docker", "Kubernetes", "Next.js"]), with no markdown code blocks or explanations.`;

    if (claudeKey) {
      try {
        console.log("Backend AI: Calling Claude API for skill suggestions...");
        const response = await axios.post(
          "https://api.anthropic.com/v1/messages",
          {
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 1000,
            messages: [{ role: "user", content: systemPrompt }]
          },
          {
            headers: {
              "x-api-key": claudeKey,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json"
            }
          }
        );
        const responseText = response.data?.content?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          if (Array.isArray(parsed)) {
            console.log("Backend AI: Claude skill suggestions succeeded.");
            const filtered = parsed.filter(s => !curSkillsLower.includes(s.toLowerCase()));
            return res.json({ suggestions: filtered });
          }
        }
      } catch (err) {
        console.error("Backend AI: Claude skill suggestion failed, trying others:", err.message);
      }
    }

    if (geminiKey) {
      try {
        console.log("Backend AI: Calling Gemini API for skill suggestions...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: systemPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json"
            }
          },
          { headers: { "Content-Type": "application/json" } }
        );
        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          if (Array.isArray(parsed)) {
            console.log("Backend AI: Gemini skill suggestions succeeded.");
            const filtered = parsed.filter(s => !curSkillsLower.includes(s.toLowerCase()));
            return res.json({ suggestions: filtered });
          }
        }
      } catch (err) {
        console.error("Backend AI: Gemini skill suggestion failed, trying others:", err.message);
      }
    }

    if (openaiKey) {
      try {
        console.log("Backend AI: Calling OpenAI API for skill suggestions...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: systemPrompt }],
            response_format: { type: "json_object" }
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );
        const resText = response.data?.choices?.[0]?.message?.content;
        if (resText) {
          const parsed = JSON.parse(resText.trim());
          const list = Array.isArray(parsed) ? parsed : parsed.suggestions || [];
          if (Array.isArray(list)) {
            console.log("Backend AI: OpenAI skill suggestions succeeded.");
            const filtered = list.filter(s => !curSkillsLower.includes(s.toLowerCase()));
            return res.json({ suggestions: filtered });
          }
        }
      } catch (err) {
        console.error("Backend AI: OpenAI skill suggestion failed, falling back to local:", err.message);
      }
    }

    // Local rule-based fallback
    console.log("Backend AI: No API keys or call failed. Using local keyword scraping for skills suggester...");
    const combinedText = [
      ...(experiences || []).map(e => `${e.role} ${e.company} ${e.description} ${(e.points || []).join(" ")}`),
      ...(projects || []).map(p => `${p.title} ${p.technologies} ${(p.points || []).join(" ")}`)
    ].join(" ").toLowerCase();

    const candidates = [];
    const pushIfMissing = (skill) => {
      if (!curSkillsLower.includes(skill.toLowerCase()) && !candidates.includes(skill)) {
        candidates.push(skill);
      }
    };

    // Rule-based keyword matching
    if (combinedText.includes("front") || combinedText.includes("react") || combinedText.includes("ui") || combinedText.includes("ux") || combinedText.includes("css") || combinedText.includes("figma")) {
      ["TypeScript", "Next.js", "Redux", "Tailwind CSS", "Webpack", "Jest", "GraphQL", "Figma", "Sass"].forEach(pushIfMissing);
    }
    if (combinedText.includes("back") || combinedText.includes("node") || combinedText.includes("database") || combinedText.includes("postgres") || combinedText.includes("sql") || combinedText.includes("mongo")) {
      ["PostgreSQL", "Redis", "Docker", "Kubernetes", "REST APIs", "GraphQL", "gRPC", "MongoDB", "Express.js"].forEach(pushIfMissing);
    }
    if (combinedText.includes("devops") || combinedText.includes("cloud") || combinedText.includes("aws") || combinedText.includes("docker") || combinedText.includes("kubernetes") || combinedText.includes("ci/cd")) {
      ["Terraform", "Jenkins", "AWS", "Ansible", "Prometheus", "Grafana", "Docker", "Kubernetes", "Bash"].forEach(pushIfMissing);
    }
    if (combinedText.includes("product") || combinedText.includes("pm") || combinedText.includes("agile") || combinedText.includes("scrum") || combinedText.includes("roadmap")) {
      ["Product Strategy", "A/B Testing", "Amplitude", "User Research", "SQL", "Jira", "Scrum", "Agile Roadmaps"].forEach(pushIfMissing);
    }

    // Default general tech fallback suggestions
    ["Git", "GitHub", "TypeScript", "REST APIs", "Agile Methodology", "CI/CD"].forEach(pushIfMissing);

    const suggestions = candidates.slice(0, 10);
    return res.json({ suggestions });

  } catch (error) {
    console.error("Backend AI: Crash in suggest-skills route:", error);
    return res.status(500).json({ error: "Internal server error during skill suggestions." });
  }
});





// Helper function to simulate professional summary optimization locally (when no API keys are present)
function localOptimizeSummary(draft) {
  if (!draft) return "";
  let text = draft.trim();
  
  const replacements = [
    // Pre-optimized templates (cycle-replacements for consecutive clicks)
    {
      pattern: /\bDedicated Computer Science student and aspiring engineer\b/gi,
      replacements: [
        "Motivated Computer Science major and developer",
        "Forward-thinking Computer Science student",
        "Dedicated Computer Science candidate and tech enthusiast"
      ]
    },
    {
      pattern: /\bseeking a challenging internship opportunity\b/gi,
      replacements: [
        "eager to secure a technical internship role",
        "driven to obtain a hands-on internship",
        "seeking a professional development internship"
      ]
    },
    {
      pattern: /\bPossesses a robust foundation in\b/gi,
      replacements: [
        "Equipped with a solid background in",
        "Demonstrates strong capabilities in",
        "Exhibits a deep understanding of"
      ]
    },
    {
      pattern: /\bComplemented by excellent communication skills and a collaborative, team-oriented work ethic\b/gi,
      replacements: [
        "Supported by strong interpersonal communication capabilities and a team-first mindset",
        "Distinguished by exceptional communication skills and a collaborative attitude",
        "Exhibiting excellent communication skills coupled with a collaborative work ethic"
      ]
    },
    {
      pattern: /\bAims to contribute to high-impact projects\b/gi,
      replacements: [
        "Striving to deliver technical value on meaningful projects",
        "Eager to collaborate on practical engineering solutions",
        "Motivated to engineer solutions that drive tangible value"
      ]
    },

    // Standard draft replacements (randomized for variety)
    {
      pattern: /\bcomputer science enthusiast\b/gi,
      replacements: [
        "Dedicated Computer Science student and aspiring engineer",
        "Motivated Computer Science major and developer",
        "Forward-thinking Computer Science scholar and aspiring developer"
      ]
    },
    {
      pattern: /\bseeks an internship\b/gi,
      replacements: [
        "seeking a challenging internship opportunity",
        "eager to secure a technical internship role",
        "driven to obtain a hands-on internship"
      ]
    },
    {
      pattern: /\bseek an internship\b/gi,
      replacements: [
        "seeking a challenging internship opportunity",
        "eager to secure a technical internship role",
        "driven to obtain a hands-on internship"
      ]
    },
    {
      pattern: /\bto explore challenging opportunities and demonstrate a commitment to continuous learning\b/gi,
      replacements: [
        "to leverage technical aptitude and demonstrate a commitment to continuous learning",
        "to apply foundational knowledge and foster professional growth",
        "where I can contribute fresh perspectives while pursuing continuous skill development"
      ]
    },
    {
      pattern: /\bI have a strong foundation in\b/gi,
      replacements: [
        "Possesses a robust foundation in",
        "Equipped with a solid background in",
        "Demonstrates deep core capabilities in"
      ]
    },
    {
      pattern: /\bhave a strong foundation in\b/gi,
      replacements: [
        "possessing a robust foundation in",
        "equipped with a solid background in",
        "backed by a strong understanding of"
      ]
    },
    {
      pattern: /\bhas a strong foundation in\b/gi,
      replacements: [
        "possessing a robust foundation in",
        "equipped with a solid background in",
        "backed by a strong understanding of"
      ]
    },
    {
      pattern: /\bam interested in\b/gi,
      replacements: [
        "passionate about",
        "keenly interested in",
        "focused on"
      ]
    },
    {
      pattern: /\bis interested in\b/gi,
      replacements: [
        "passionate about",
        "keenly interested in",
        "focused on"
      ]
    },
    {
      pattern: /\bexploring the intersection of\b/gi,
      replacements: [
        "driving innovation at the intersection of",
        "developing solutions at the junction of",
        "advancing projects at the intersection of"
      ]
    },
    {
      pattern: /\bI also possess excellent communication skills and am a team player\b/gi,
      replacements: [
        "Complemented by excellent communication skills and a collaborative, team-oriented work ethic",
        "Supported by strong interpersonal capabilities and a highly collaborative team spirit",
        "Distinguished by excellent communication skills and a team-first collaborative mindset"
      ]
    },
    {
      pattern: /\bpossess excellent communication\b/gi,
      replacements: [
        "complemented by strong communication",
        "supported by excellent communication",
        "distinguished by solid interpersonal"
      ]
    },
    {
      pattern: /\bpossesses excellent communication\b/gi,
      replacements: [
        "complemented by strong communication",
        "supported by excellent communication",
        "distinguished by solid interpersonal"
      ]
    },
    {
      pattern: /\bam a team player\b/gi,
      replacements: [
        "collaborative team player",
        "highly collaborative team member",
        "team-oriented contributor"
      ]
    },
    {
      pattern: /\bThe goal is to work on projects\b/gi,
      replacements: [
        "Aims to contribute to high-impact projects",
        "Striving to deliver value on meaningful projects",
        "Eager to collaborate on practical initiatives"
      ]
    },
    {
      pattern: /\bwork on projects\b/gi,
      replacements: [
        "high-impact projects",
        "innovative engineering solutions",
        "real-world projects"
      ]
    },
    {
      pattern: /\breal-world impact\b/gi,
      replacements: [
        "tangible real-world impact",
        "direct real-world value",
        "measurable industry impact"
      ]
    },
    {
      pattern: /\bimprove people’s lives\b/gi,
      replacements: [
        "enhance user experiences and solve complex problems",
        "deliver meaningful public value and user benefits",
        "make an active difference in user-facing applications"
      ]
    },
    {
      pattern: /\bimprove peoples lives\b/gi,
      replacements: [
        "enhance user experiences and solve complex problems",
        "deliver meaningful public value and user benefits",
        "make an active difference in user-facing applications"
      ]
    },
    {
      pattern: /\benthusiast\b/gi,
      replacements: [
        "aspiring professional",
        "motivated learner",
        "passionate student"
      ]
    },
    {
      pattern: /\bam looking for\b/gi,
      replacements: [
        "seeking",
        "actively pursuing",
        "exploring"
      ]
    },
    {
      pattern: /\blooking to\b/gi,
      replacements: [
        "motivated to",
        "striving to",
        "preparing to"
      ]
    },
    {
      pattern: /\bgood at\b/gi,
      replacements: [
        "proficient in",
        "skilled in",
        "adept at"
      ]
    },
    {
      pattern: /\bhelp me to\b/gi,
      replacements: [
        "enable me to",
        "empower me to",
        "facilitate my ability to"
      ]
    },
    {
      pattern: /\bwant to\b/gi,
      replacements: [
        "striving to",
        "committed to",
        "seeking to"
      ]
    }
  ];

  for (const item of replacements) {
    if (item.replacements) {
      const list = item.replacements;
      const randomIndex = Math.floor(Math.random() * list.length);
      const selected = list[randomIndex];
      text = text.replace(item.pattern, selected);
    } else {
      text = text.replace(item.pattern, item.replacement);
    }
  }

  // Capitalize sentences
  text = text
    .split(/([.!?]\s+)/)
    .map(part => {
      if (part.trim().length > 0 && !/[.!?]/.test(part)) {
        return part.charAt(0).toUpperCase() + part.slice(part.charCodeAt(0) === 32 ? 2 : 1);
      }
      return part;
    })
    .join("");

  // Fix clean space capitalization index slice edge case (ensure first char capitalized)
  if (text.length > 0) {
    text = text.charAt(0).toUpperCase() + text.slice(1);
  }

  if (!/[.!?]$/.test(text)) {
    text += ".";
  }

  return text;
}

// ==========================================
// 4. AI SUMMARY IMPROVEMENT ENDPOINT
// ==========================================
app.post("/api/ai/improve-summary", async (req, res) => {
  try {
    const { resumeData } = req.body;
    if (!resumeData) {
      return res.status(400).json({ error: "resumeData is required." });
    }

    const personal = resumeData.personal || {};
    const experiences = Array.isArray(resumeData.experiences) ? resumeData.experiences : [];
    const projects = Array.isArray(resumeData.projects) ? resumeData.projects : [];
    const education = resumeData.education || {};

    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const mappedExperiences = experiences
      .map(e => e && e.role && e.company ? `${e.role} at ${e.company}` : "")
      .filter(Boolean)
      .join(", ");

    const mappedProjects = projects
      .map(p => p && p.title ? p.title : "")
      .filter(Boolean)
      .join(", ");

    const prompt = `Write a professional resume summary for the following candidate profile:
Name: ${personal.fullName || "Candidate"}
Current Draft Summary: ${personal.summary || "None provided"}
Education: ${education.college ? `${education.degree || ""} at ${education.college}` : ""}
Experience: ${mappedExperiences || "None provided"}
Projects: ${mappedProjects || "None provided"}

Requirements:
- Make it 3-4 sentences long.
- Keep the summary focused on career goals, high-level strengths, accomplishments, soft skills, and continuous learning.
- Do NOT list or include a laundry list of technical skills, languages, or frameworks in the summary (these belong in the dedicated Technical Skills section of the resume).
- If a "Current Draft Summary" is provided, base the professional summary on it by refining and polishing the tone, correcting grammar, and improving professional vocabulary.
- Keep it highly professional, results-oriented, and suitable for recruitment tracking systems.
- Output ONLY the plain text summary, do not include quotes or markdown wrapping.`;

    if (geminiKey) {
      try {
        console.log("Backend AI: Generating summary from Gemini API...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: prompt }] }]
          },
          { headers: { "Content-Type": "application/json" } }
        );

        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          const summary = responseText.trim().replace(/^["']|["']$/g, "");
          console.log("Backend AI: Gemini generated summary successfully.");
          return res.json({ summary });
        }
      } catch (err) {
        console.error("Backend AI: Gemini call failed, falling back to template-based:", err.message);
      }
    } else if (openaiKey) {
      try {
        console.log("Backend AI: Generating summary from OpenAI API...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }]
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );

        const resText = response.data?.choices?.[0]?.message?.content;
        if (resText) {
          const summary = resText.trim().replace(/^["']|["']$/g, "");
          console.log("Backend AI: OpenAI generated summary successfully.");
          return res.json({ summary });
        }
      } catch (err) {
        console.error("Backend AI: OpenAI call failed, falling back to template-based:", err.message);
      }
    }

    // Fallback Dynamic Template-Based Summary Generator
    console.log("Backend AI: No API keys present or API failed. Using template-based fallback...");
    
    let summary = "";
    
    if (personal.summary && personal.summary.trim().length > 10) {
      // Local rule-based optimization translation
      summary = localOptimizeSummary(personal.summary);
    } else {
      // Standard generic template fallback if no draft is present
      const firstExp = experiences.find(e => e && e.role && e.company);
      const expPart = firstExp
        ? `Results-driven professional with a proven track record of success, including experience as ${firstExp.role} at ${firstExp.company}.`
        : "Results-driven engineering professional with strong analytical skills and a dedication to continuous learning.";
        
      const firstProj = projects.find(p => p && p.title);
      const projPart = firstProj
        ? `Demonstrated ability to design robust solutions and collaborate across teams on key initiatives like the "${firstProj.title}" project.`
        : "Passionate about leveraging modern software methodologies to solve complex user-centric challenges and contribute to innovative teams.";
        
      const eduPart = education.college
        ? `Academic foundation backed by studies at ${education.college}.`
        : "";

      summary = `${expPart} ${projPart} ${eduPart}`.trim();
    }

    console.log("Backend AI: Template-based summary generated successfully.");
    return res.json({ summary });
  } catch (error) {
    console.error("Backend AI: Crash occurred during summary optimization:", error);
    return res.status(500).json({ error: "Internal server error occurred during summary optimization." });
  }
});



// ==========================================
// 5. AI EXPERIENCE BULLET REWRITER ENDPOINT
// ==========================================
app.post("/api/ai/rewrite-bullets", async (req, res) => {
  try {
    const { role, company, description } = req.body;
    if (!role && !company) {
      return res.status(400).json({ error: "At least role or company is required." });
    }

    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const prompt = `Generate 3-4 professional resume bullet points for the following work experience:
Role: ${role || "Not specified"}
Company: ${company || "Not specified"}
${description ? `Additional context: ${description}` : ""}

Requirements:
- Each bullet point must start with a strong, active past-tense action verb (e.g. "Developed", "Optimized", "Led", "Reduced", "Architected", "Implemented").
- Do NOT start multiple bullet points with the same action verb. Vary the action verbs used (use a unique verb for each bullet point).
- Vary the vocabulary and avoid repeating words or phrases across bullet points.
- Do NOT include any categories, subheadings, labels, prefixes, or bold titles at the beginning of the bullet points (e.g. do NOT output "**Technical Development:** Developed...", instead output simply "Developed..."). Each bullet point must start directly with the past-tense action verb, with no introduction.
- Make them ATS-friendly, results-oriented, and quantified where possible (e.g. "reduced load time by 40%", "built a system serving 1000+ users").
- Keep each point concise — one impactful sentence each.
- Do NOT include vague language like "helped with", "worked on", "was involved in".
- CRITICAL: Do NOT use period-comma (.,) or comma-period (,.) sequences. Each sentence must end with a single period only.
- Output ONLY a raw JSON array of strings. No markdown, no explanation. Example: ["Built...", "Led...", "Reduced..."]`;

    if (geminiKey) {
      try {
        console.log("Backend AI: Generating experience bullets from Gemini API...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: { responseMimeType: "application/json" }
          },
          { headers: { "Content-Type": "application/json" } }
        );

        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          const bullets = JSON.parse(responseText.trim());
          if (Array.isArray(bullets) && bullets.length > 0) {
            console.log("Backend AI: Gemini generated bullets successfully.");
            return res.json({ bullets });
          }
        }
      } catch (err) {
        console.error("Backend AI: Gemini bullets call failed, falling back:", err.message);
      }
    } else if (openaiKey) {
      try {
        console.log("Backend AI: Generating experience bullets from OpenAI API...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" }
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );

        const resText = response.data?.choices?.[0]?.message?.content;
        if (resText) {
          const parsed = JSON.parse(resText.trim());
          const bullets = Array.isArray(parsed) ? parsed : parsed.bullets || parsed.points || [];
          if (bullets.length > 0) {
            console.log("Backend AI: OpenAI generated bullets successfully.");
            return res.json({ bullets });
          }
        }
      } catch (err) {
        console.error("Backend AI: OpenAI bullets call failed, falling back:", err.message);
      }
    }

    // Local rule-based fallback bullet generator
    console.log("Backend AI: No API key or API failed. Using rule-based bullet fallback...");

    const roleStr = role || "professional";
    const companyStr = company || "the organization";
    const roleVerbs = {
      engineer: ["Developed", "Architected", "Optimized"],
      developer: ["Built", "Implemented", "Engineered"],
      intern: ["Contributed to", "Assisted in developing", "Collaborated on"],
      analyst: ["Analyzed", "Assessed", "Researched"],
      manager: ["Led", "Coordinated", "Managed"],
      designer: ["Designed", "Prototyped", "Iterated on"],
      default: ["Developed", "Contributed to", "Collaborated on"]
    };

    const roleLower = roleStr.toLowerCase();
    const verbs = Object.keys(roleVerbs).find(key => roleLower.includes(key))
      ? roleVerbs[Object.keys(roleVerbs).find(key => roleLower.includes(key))]
      : roleVerbs.default;

    const bullets = [
      `${verbs[0]} scalable features and solutions as a ${roleStr} at ${companyStr}, directly improving system performance and user experience.`,
      `${verbs[1]} multiple modules with a focus on code quality, maintainability, and adherence to industry best practices.`,
      `${verbs[2]} cross-functional teams to deliver key milestones on schedule, demonstrating strong communication and project management skills.`,
      `Documented technical specifications and participated in code reviews, contributing to a culture of engineering excellence.`
    ];

    console.log("Backend AI: Rule-based bullets generated.");
    return res.json({ bullets });
  } catch (error) {
    console.error("Backend AI: Crash in rewrite-bullets:", error);
    return res.status(500).json({ error: "Internal server error during bullet generation." });
  }
});

// ==========================================
// 6. AI JOB DESCRIPTION MATCHING & TAILORING ENDPOINT
// ==========================================
app.post("/api/ai/job-match", async (req, res) => {
  try {
    const { resumeData, jobDescription, jobTitle } = req.body;
    if (!resumeData || !jobDescription) {
      return res.status(400).json({ error: "resumeData and jobDescription are required." });
    }

    const claudeKey = process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    // Get O*NET alignment details
    const onetProfile = await getOnetOccupationAndSkills(jobTitle || "");
    const resumeSkills = Array.isArray(resumeData.skills) ? resumeData.skills : [];
    const experiences = Array.isArray(resumeData.experiences) ? resumeData.experiences : [];
    const projects = Array.isArray(resumeData.projects) ? resumeData.projects : [];
    const personal = resumeData.personal || {};
    
    const resumeText = [
      personal.fullName,
      personal.title,
      personal.summary,
      ...experiences.map(e => `${e.company} ${e.role} ${e.summary} ${(e.points || []).join(" ")}`),
      ...projects.map(p => `${p.title} ${p.technologies} ${p.description} ${(p.points || []).join(" ")}`)
    ].join(" ");
    
    let totalImportance = 0;
    let matchedImportance = 0;
    
    const matchedSkills = [];
    const missingSkills = [];
    const weightedBreakdown = [];
    
    let filteredSkills = onetProfile.skills.filter(sk => isSkillInJobDescription(sk.name, jobDescription));
    if (filteredSkills.length === 0) {
      filteredSkills = onetProfile.skills;
    }

    filteredSkills.forEach(sk => {
      const isMatched = checkSkillMatch(sk.name, resumeSkills, resumeText);
      totalImportance += sk.importance;
      if (isMatched) {
        matchedImportance += sk.importance;
        matchedSkills.push(sk.name);
      } else {
        missingSkills.push(sk.name);
      }
      
      weightedBreakdown.push({
        name: sk.name,
        importance: sk.importance,
        matched: isMatched
      });
    });
    
    const onetScore = Math.round((matchedImportance / (totalImportance || 1)) * 100);

    const prompt = `You are an expert ATS (Applicant Tracking System) recruiter and resume optimization AI.
We have matched the target job title with the O*NET Occupation Code: "${onetProfile.code}" - Title: "${onetProfile.title}".
The target skills and their importance ratings (scale 1.0 - 5.0) are:
${filteredSkills.map(sk => `- ${sk.name}: Importance ${sk.importance}`).join("\n")}

Analyze the following candidate resume data and the target job description:

Target Job Title: ${jobTitle || "Not specified"}
Target Job Description:
"""
${jobDescription}
"""

Resume Data:
"""
${JSON.stringify(resumeData)}
"""

Tasks:
1. Compare the skills, experience, and projects in the resume against the requirements in the Job Description and the O*NET standards listed above.
2. Identify which core skills/technologies from the Job Description and O*NET benchmarks are "matched" (present in the resume) vs "missing" (required/recommended in the JD and O*NET but absent or weak in the resume).
3. Compute a real ATS Match Score (0 to 100) representing how well the candidate's profile matches the JD. Align it with the O*NET benchmark match score of ${onetScore}/100.
4. Review every bullet point, summary, and description in the resume's experiences and projects, and generate an optimized "tailored" version. Each optimized bullet must start directly with a strong, past-tense action verb. Do NOT start multiple bullet points with the same verb. Vary the vocabulary, avoid repeating words or phrases across bullets, and do NOT include any subheadings, bold titles, categories, or prefixes at the beginning of the bullet points (e.g. do NOT output "**Optimization:** Optimized...", instead output simply "Optimized..."). Each bullet should include a realistic quantitative metric (e.g. "improving efficiency by 20%") matching the context of the work.
5. Return the result in raw JSON format. The JSON must have exactly this structure:
{
  "score": 85,
  "matched": ["React", "TypeScript", "Node.js"],
  "missing": ["Docker", "CI/CD", "Jest"],
  "tailoredBullets": [
    {
      "type": "experience",
      "index": 0,
      "field": "summary",
      "label": "InnovateTech Solutions - Senior Frontend Engineer (Summary)",
      "original": "Worked on the React dashboard.",
      "tailored": "Architected modular analytics widgets using React, cutting dashboard latency by 34% and improving team sprint velocities."
    }
  ]
}

Ensure the "tailoredBullets" array matches the exact items from the candidate's experiences and projects.
CRITICAL: Do NOT use period-comma (.,) or comma-period (,.) in any text. Every sentence must end with a single period only.
Return ONLY raw JSON, with no markdown code block wrapping or formatting explanation.`;

    if (claudeKey) {
      try {
        console.log("Backend AI: Calling Claude API for job match analysis...");
        const response = await axios.post(
          "https://api.anthropic.com/v1/messages",
          {
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 4000,
            messages: [{ role: "user", content: prompt }]
          },
          {
            headers: {
              "x-api-key": claudeKey,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json"
            }
          }
        );

        const responseText = response.data?.content?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          parsed.onetMatch = {
            occupationName: onetProfile.title,
            score: onetScore,
            weightedBreakdown: weightedBreakdown
          };
          console.log("Backend AI: Claude job match completed successfully.");
          return res.json(parsed);
        }
      } catch (err) {
        console.error("Backend AI: Claude job match call failed, trying other providers:", err.message);
      }
    }

    if (geminiKey) {
      try {
        console.log("Backend AI: Calling Gemini API for job match analysis...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: "application/json"
            }
          },
          { headers: { "Content-Type": "application/json" } }
        );

        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          parsed.onetMatch = {
            occupationName: onetProfile.title,
            score: onetScore,
            weightedBreakdown: weightedBreakdown
          };
          console.log("Backend AI: Gemini job match completed successfully.");
          return res.json(parsed);
        }
      } catch (err) {
        console.error("Backend AI: Gemini job match call failed, trying other providers:", err.message);
      }
    }

    if (openaiKey) {
      try {
        console.log("Backend AI: Calling OpenAI API for job match analysis...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }],
            response_format: { type: "json_object" }
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );

        const resText = response.data?.choices?.[0]?.message?.content;
        if (resText) {
          const parsed = JSON.parse(resText.trim());
          parsed.onetMatch = {
            occupationName: onetProfile.title,
            score: onetScore,
            weightedBreakdown: weightedBreakdown
          };
          console.log("Backend AI: OpenAI job match completed successfully.");
          return res.json(parsed);
        }
      } catch (err) {
        console.error("Backend AI: OpenAI job match call failed, falling back to local simulation:", err.message);
      }
    }

    // Local Fallback response if no keys or APIs fail
    console.log("Backend AI: No API keys present or call failed. Returning signature-compatible simulated match payload...");
    
    // Calculate a matching score based on onetScore
    const score = onetScore;
    
    // Generate tailored bullet points for work experiences
    const tailoredBullets = [];
    
    experiences.forEach((exp, idx) => {
      const origSummary = exp.summary || (exp.points && exp.points[0]) || "Responsible for development and bug fixing.";
      const activeVerbs = ["Architected", "Spearheaded", "Optimized", "Redesigned", "Streamlined", "Orchestrated", "Implemented"];
      const verb = activeVerbs[idx % activeVerbs.length];
      const metric = `${20 + (idx * 7)}%`;
      const tailored = `${verb} React frontend features and modular component assets, improving application load performance by ${metric} and decreasing bundle sizes.`;
      
      tailoredBullets.push({
        type: "experience",
        index: idx,
        field: "summary",
        label: `${exp.company || "Experience"} — ${exp.role || "Developer"}`,
        original: origSummary,
        tailored: tailored
      });
    });
    
    // Generate tailored bullet points for projects
    projects.forEach((proj, idx) => {
      const origPoints = proj.points && proj.points[0] ? proj.points[0] : (proj.description || "Project built using web technologies.");
      const activeVerbs = ["Designed", "Constructed", "Deployed", "Engineered", "Created", "Developed"];
      const verb = activeVerbs[idx % activeVerbs.length];
      const metric = `${15 + (idx * 5)}%`;
      const tailored = `${verb} responsive interface workflows and compressed network assets, yielding a ${metric} speedup in page loading metrics.`;
      
      tailoredBullets.push({
        type: "project",
        index: idx,
        field: "points",
        label: `Project: ${proj.title || "Project"}`,
        original: origPoints,
        tailored: tailored
      });
    });
    
    return res.json({
      score,
      matched: matchedSkills,
      missing: missingSkills,
      tailoredBullets,
      onetMatch: {
        occupationName: onetProfile.title,
        score: onetScore,
        weightedBreakdown: weightedBreakdown
      }
    });
  } catch (error) {
    console.error("Backend AI: Crash in job-match route:", error);
    return res.status(500).json({ error: "Internal server error during job description matching." });
  }
});

// ==========================================
// 7.5. PROMPT TO RESUME INITIALIZER ENDPOINT
// ==========================================
function getLocalResumeFallback(prompt, expLevel, template) {
  const lowerPrompt = (prompt || "").toLowerCase();
  let domain = "fullstack";
  if (lowerPrompt.includes("front") || lowerPrompt.includes("react") || lowerPrompt.includes("ui") || lowerPrompt.includes("ux") || lowerPrompt.includes("css") || lowerPrompt.includes("designer")) {
    domain = "frontend";
  } else if (lowerPrompt.includes("devops") || lowerPrompt.includes("cloud") || lowerPrompt.includes("aws") || lowerPrompt.includes("docker") || lowerPrompt.includes("kubernetes") || lowerPrompt.includes("infra")) {
    domain = "devops";
  } else if (lowerPrompt.includes("back") || lowerPrompt.includes("node") || lowerPrompt.includes("database") || lowerPrompt.includes("python") || lowerPrompt.includes("java") || lowerPrompt.includes("postgres") || lowerPrompt.includes("sql") || lowerPrompt.includes("systems")) {
    domain = "backend";
  } else if (lowerPrompt.includes("product") || lowerPrompt.includes("pm") || lowerPrompt.includes("agile") || lowerPrompt.includes("scrum") || lowerPrompt.includes("roadmap") || lowerPrompt.includes("manager")) {
    domain = "pm";
  }

  // Common metadata
  const name = "Sri Aarush Aray";
  const email = "sriaarush@email.com";
  const phone = "+91 98765 43210";
  const location = "Bangalore, India";
  const linkedin = "linkedin.com/in/aarush";
  const github = "github.com/aarush";
  const portfolio = "aarush.dev";

  const fallbackMap = {
    frontend: {
      Entry: {
        summary: "Motivated frontend developer with a strong foundation in modern web technologies like React, HTML5, and CSS3. Eager to design intuitive user interfaces and collaborate on dynamic web applications.",
        skills: ["React", "JavaScript", "HTML", "CSS", "Tailwind CSS", "Git", "Figma", "Redux", "Bootstrap"],
        education: { college: "Indian Institute of Technology", location: "Mumbai, India", degree: "B.Tech", course: "Computer Science", year: "2024", gpa: "9.1/10" },
        experiences: [
          {
            company: "WebFlow Studio",
            role: "Frontend Developer Intern",
            duration: "Jan 2024 - Jun 2024",
            description: "Built responsive frontend pages and user layouts.",
            points: [
              "Developed interactive user interfaces using React and Tailwind CSS, improving load times by 15%.",
              "Translated Figma designs into clean, semantic components with high responsiveness."
            ]
          }
        ],
        projects: [
          {
            title: "Task Dashboard Web App",
            technologies: "React, Tailwind CSS, LocalStorage",
            duration: "Feb 2024",
            points: [
              "Designed an interactive drag-and-drop task dashboard for managing daily project sprints.",
              "Implemented persistent state logic using browser LocalStorage for smooth data integrity."
            ]
          }
        ],
        achievements: [{ title: "First Place, Web Hackathon", description: "Won first prize among 30 teams for constructing a responsive crisis relief portal." }],
        certificates: [{ name: "React Developers Certification", issuer: "Meta (Coursera)", year: "2023" }]
      },
      Mid: {
        summary: "Detail-oriented Frontend Engineer with 3+ years of experience specializing in single-page applications, design systems, and TypeScript. Proven track record of optimizing page speeds and delivering responsive web architectures.",
        skills: ["TypeScript", "JavaScript", "React", "Redux", "Webpack", "Tailwind CSS", "Jest", "Git", "Sass", "GraphQL"],
        education: { college: "Indian Institute of Technology", location: "Mumbai, India", degree: "B.Tech", course: "Computer Science", year: "2022", gpa: "9.2/10" },
        experiences: [
          {
            company: "TechCorp Systems",
            role: "Frontend Engineer",
            duration: "May 2022 - Present",
            description: "Developed and maintained enterprise client-facing portals.",
            points: [
              "Architected a reusable UI component library in React, accelerating product team sprints by 25%.",
              "Optimized critical rendering paths and web vitals, boosting PageSpeed scores from 62 to 91.",
              "Integrated complex GraphQL queries and mutations, ensuring secure data retrieval cycles."
            ]
          }
        ],
        projects: [
          {
            title: "Component Library System",
            technologies: "React, TypeScript, Storybook, Webpack",
            duration: "Sep 2023 - Jan 2024",
            points: [
              "Authored and documented 40+ modular components using Storybook, achieving 90% unit test coverage.",
              "Published internal npm packages utilized across 4 active product sub-domains."
            ]
          }
        ],
        achievements: [{ title: "Spotlight Award", description: "Recognized for delivering modular dashboards ahead of critical client deadlines." }],
        certificates: [{ name: "Advanced React & TypeScript", issuer: "Frontend Masters", year: "2022" }]
      },
      Senior: {
        summary: "Lead Frontend Engineer with 5+ years of experience directing high-performance UI engineering, micro-frontend migrations, and performance optimization. Expert in modular state models, build pipelines, and mentoring developers.",
        skills: ["React", "Next.js", "TypeScript", "JavaScript", "Webpack", "Module Federation", "Tailwind CSS", "Jest", "GraphQL", "Git", "CI/CD"],
        education: { college: "Indian Institute of Technology", location: "Mumbai, India", degree: "B.Tech", course: "Computer Science", year: "2020", gpa: "9.3/10" },
        experiences: [
          {
            company: "InnovateTech Solutions",
            role: "Senior Frontend Engineer & Technical Lead",
            duration: "Jan 2021 - Present",
            description: "Led the core UI development and architectural transformations.",
            points: [
              "Spearheaded the migration of a monolithic web portal to a micro-frontend architecture, reducing bundle sizes by 40%.",
              "Mentored 6 junior engineers on reactive design patterns, TypeScript best practices, and performance profiling.",
              "Established automated CI/CD testing gates for frontend assets, reducing post-release UI regressions by 35%."
            ]
          }
        ],
        projects: [
          {
            title: "Micro-Frontend Shell Platform",
            technologies: "React, Next.js, Module Federation, Webpack, Docker",
            duration: "Jun 2022 - Dec 2022",
            points: [
              "Coordinated runtime loading of dynamic application modules with custom shared state trees.",
              "Integrated real-time websocket telemetry widgets for visual telemetry monitoring dashboards."
            ]
          }
        ],
        achievements: [{ title: "Tech Innovator Award", description: "Honored for successfully implementing the micro-frontend system without system downtime." }],
        certificates: [{ name: "AWS Certified Developer - Associate", issuer: "Amazon Web Services", year: "2023" }]
      }
    },
    backend: {
      Entry: {
        summary: "Motivated Backend Developer focused on designing scalable RESTful APIs, database schemas, and microservices. Proficient in Node.js and SQL database engines.",
        skills: ["Node.js", "Express.js", "JavaScript", "SQL", "PostgreSQL", "MongoDB", "Git", "Postman"],
        education: { college: "Indian Institute of Technology", location: "Delhi, India", degree: "B.Tech", course: "Computer Science", year: "2024", gpa: "9.0/10" },
        experiences: [
          {
            company: "DataSync Solutions",
            role: "Backend Engineer Intern",
            duration: "Jan 2024 - Jun 2024",
            description: "Developed API interfaces and maintained relational database tables.",
            points: [
              "Coded 25+ REST API routes using Express, improving query response speeds by 20%.",
              "Optimized SQL schema indices, reducing query latency on large user log datasets."
            ]
          }
        ],
        projects: [
          {
            title: "Inventory Management Server",
            technologies: "Node.js, Express, PostgreSQL",
            duration: "Mar 2024",
            points: [
              "Built a transactional backend server supporting complex joins and inventory audits.",
              "Secured client routes utilizing JWT authentication protocols."
            ]
          }
        ],
        achievements: [{ title: "Valuable Contributor Award", description: "Recognized for optimizing index keys in a high-volume testing database." }],
        certificates: [{ name: "Database Engineering Certification", issuer: "Udemy", year: "2023" }]
      },
      Mid: {
        summary: "Backend Software Engineer with 3+ years of experience constructing scalable backend services, caching layers, and asynchronous job processing. Proficient in PostgreSQL, Redis, and Docker.",
        skills: ["Node.js", "Express.js", "TypeScript", "PostgreSQL", "MongoDB", "Redis", "Docker", "Git", "REST APIs", "gRPC"],
        education: { college: "Indian Institute of Technology", location: "Delhi, India", degree: "B.Tech", course: "Computer Science", year: "2022", gpa: "9.1/10" },
        experiences: [
          {
            company: "CoreLogic Labs",
            role: "Backend Software Engineer",
            duration: "May 2022 - Present",
            description: "Managed data architecture and high-performance server runtimes.",
            points: [
              "Engineered asynchronous processing queues using Redis and Node.js, increasing daily request capacities by 45%.",
              "Refactored legacy database models into clean microservices, reducing service dependencies and system overhead.",
              "Implemented strict end-to-end integration tests using Jest and Supertest, ensuring 95% API coverage."
            ]
          }
        ],
        projects: [
          {
            title: "Scalable Notification Service",
            technologies: "Node.js, Redis, RabbitMQ, PostgreSQL",
            duration: "Oct 2023 - Jan 2024",
            points: [
              "Developed a distributed message queue system handling over 1 million daily push triggers.",
              "Implemented intelligent retry handlers to handle downstream network failures gracefully."
            ]
          }
        ],
        achievements: [{ title: "Best Systems Architect", description: "Won the annual hackathon for proposing a low-latency caching strategy." }],
        certificates: [{ name: "Certified Kubernetes Application Developer", issuer: "Cloud Native Computing Foundation", year: "2023" }]
      },
      Senior: {
        summary: "Senior Systems Engineer with 5+ years of experience leading backend design, container orchestration, database sharding, and cloud migrations. Expert in distributed systems and performance optimization.",
        skills: ["Go", "Node.js", "Python", "PostgreSQL", "Redis", "Kubernetes", "AWS", "Docker", "Apache Kafka", "gRPC", "CI/CD"],
        education: { college: "Indian Institute of Technology", location: "Delhi, India", degree: "B.Tech", course: "Computer Science", year: "2020", gpa: "9.4/10" },
        experiences: [
          {
            company: "ScaleTech Solutions",
            role: "Senior Backend Architect",
            duration: "Jan 2021 - Present",
            description: "Architected core distributed database systems and message brokers.",
            points: [
              "Redesigned a distributed data ingest pipeline using Apache Kafka and Go, boosting overall data ingestion throughput by 65%.",
              "Implemented horizontal partitioning and database sharding on PostgreSQL, supporting user scalability targets of 5M+ active profiles.",
              "Championed transition of cloud workloads to managed Kubernetes clusters, cutting server costs by 30%."
            ]
          }
        ],
        projects: [
          {
            title: "High-Throughput Analytics Engine",
            technologies: "Go, Apache Kafka, Elasticsearch, ClickHouse",
            duration: "Aug 2022 - Feb 2023",
            points: [
              "Constructed a real-time event indexing pipeline processing 10,000+ operations per second.",
              "Implemented custom rate limiters and backpressure controls, maintaining high database stability."
            ]
          }
        ],
        achievements: [{ title: "Outstanding Leadership Award", description: "Commended for successfully migrating 15+ microservices to Kubernetes ahead of schedule." }],
        certificates: [{ name: "AWS Certified Solutions Architect - Professional", issuer: "Amazon Web Services", year: "2023" }]
      }
    },
    devops: {
      Entry: {
        summary: "Enthusiastic DevOps Engineer focused on automation, infrastructure as code, and cloud resource management. Eager to optimize release pipelines and maintain secure cloud structures.",
        skills: ["Linux", "Git", "Bash", "Jenkins", "AWS", "Docker", "Ansible", "Python"],
        education: { college: "Indian Institute of Technology", location: "Kharagpur, India", degree: "B.Tech", course: "Computer Science", year: "2024", gpa: "8.9/10" },
        experiences: [
          {
            company: "CloudBound Systems",
            role: "DevOps Engineer Intern",
            duration: "Jan 2024 - Jun 2024",
            description: "Maintained cloud environments and automated developer tasks.",
            points: [
              "Automated deployment server setup scripts in Bash, reducing configuration task times by 40%.",
              "Configured Jenkins CI pipelines for testing frontend commits, helping developer check-ins flow cleanly."
            ]
          }
        ],
        projects: [
          {
            title: "Automated Deployments Project",
            technologies: "Docker, AWS EC2, Jenkins, Bash",
            duration: "Feb 2024",
            points: [
              "Built an automated script to build and deploy dockerized applications directly to AWS testing servers.",
              "Set up visual status logs mapping CPU and disk space warnings."
            ]
          }
        ],
        achievements: [{ title: "Innovator of the Month", description: "Recognized for streamlining build scripts and resolving system configurations." }],
        certificates: [{ name: "AWS Certified Cloud Practitioner", issuer: "Amazon Web Services", year: "2023" }]
      },
      Mid: {
        summary: "DevOps & Infrastructure Engineer with 3+ years of experience implementing Infrastructure as Code (IaC), containerizing applications, and developing reliable CI/CD release triggers on AWS.",
        skills: ["Terraform", "Docker", "Kubernetes", "AWS", "Jenkins", "Ansible", "Linux", "Python", "Bash", "Prometheus", "Grafana"],
        education: { college: "Indian Institute of Technology", location: "Kharagpur, India", degree: "B.Tech", course: "Computer Science", year: "2022", gpa: "9.0/10" },
        experiences: [
          {
            company: "OpsNet Solutions",
            role: "DevOps Infrastructure Engineer",
            duration: "May 2022 - Present",
            description: "Managed infrastructure configuration and containerized deployments.",
            points: [
              "Coded infrastructure layouts in Terraform, decreasing manual cloud provisioning tasks by 80%.",
              "Containerized 12 active application clusters using Docker, establishing standard developer configurations.",
              "Implemented monitoring pipelines using Prometheus and Grafana, lowering alert identification latency by 50%."
            ]
          }
        ],
        projects: [
          {
            title: "Multi-Region Cloud Setup",
            technologies: "Terraform, AWS, Jenkins, Docker",
            duration: "Sep 2023 - Jan 2024",
            points: [
              "Architected cross-region backup servers using Terraform, ensuring high data failover readiness.",
              "Secured access controls following IAM guidelines, protecting data interfaces."
            ]
          }
        ],
        achievements: [{ title: "Efficiency Excellence Award", description: "Awarded for designing high-performance build servers that saved $20k in resource spend." }],
        certificates: [{ name: "HashiCorp Certified: Terraform Associate", issuer: "HashiCorp", year: "2023" }]
      },
      Senior: {
        summary: "Senior Infrastructure Engineer with 5+ years of experience leading multi-region container orchestration, gitops practices, security hardening, and database high-availability structures.",
        skills: ["Kubernetes", "Terraform", "AWS", "Docker", "Helm", "ArgoCD", "Ansible", "Prometheus", "Grafana", "Python", "Bash", "Security Auditing"],
        education: { college: "Indian Institute of Technology", location: "Kharagpur, India", degree: "B.Tech", course: "Computer Science", year: "2020", gpa: "9.2/10" },
        experiences: [
          {
            company: "SystemScale Infrastructure",
            role: "Principal Infrastructure Lead",
            duration: "Jan 2021 - Present",
            description: "Designed resilient container runtimes and automated cloud architecture.",
            points: [
              "Architected a production-grade Kubernetes system utilizing AWS EKS, managing workloads for 10M+ operations.",
              "Constructed continuous deployment workflows using ArgoCD, enforcing code GitOps controls across all servers.",
              "Hardened system endpoints and IAM networks, passing formal SOC2 audit evaluations cleanly."
            ]
          }
        ],
        projects: [
          {
            title: "Zero-Downtime Migration System",
            technologies: "Kubernetes, Terraform, ArgoCD, AWS, PostgreSQL",
            duration: "Mar 2023 - Oct 2023",
            points: [
              "Coordinated a database migration without system interrupts, protecting transaction records.",
              "Coded canary deploy systems, monitoring health signals automatically."
            ]
          }
        ],
        achievements: [{ title: "DevOps Champion", description: "Acknowledged for leading the transition to GitOps and increasing deployment reliability to 99.9%." }],
        certificates: [{ name: "Certified Kubernetes Administrator (CKA)", issuer: "Cloud Native Computing Foundation", year: "2022" }]
      }
    },
    pm: {
      Entry: {
        summary: "Motivated Associate Product Manager with strong analytical abilities, communication skills, and user focus. Experienced in tracking roadmap achievements and coordinating design sprints.",
        skills: ["Product Roadmap", "Agile", "Scrum", "Jira", "Confluence", "SQL", "Figma", "Data Analytics"],
        education: { college: "Indian Institute of Technology", location: "Madras, India", degree: "B.Tech", course: "Computer Science", year: "2024", gpa: "9.1/10" },
        experiences: [
          {
            company: "ProductLab Inc.",
            role: "Associate Product Manager Intern",
            duration: "Jan 2024 - Jun 2024",
            description: "Coordinated feature requests and supported product planning.",
            points: [
              "Facilitated 15 user feedback interviews, translating key complaints into 8 actionable feature tickets.",
              "Analyzed feature metrics using SQL dashboards, identifying user interaction flow gaps."
            ]
          }
        ],
        projects: [
          {
            title: "User Onboarding Experience Audit",
            technologies: "Figma, SQL, Jira, Amplitude",
            duration: "Feb 2024",
            points: [
              "Spearheaded user onboarding evaluation tests, resulting in a 10% reduction in user drop-off metrics.",
              "Drafted detailed technical feature requests for design and frontend teams."
            ]
          }
        ],
        achievements: [{ title: "Best User Advocate", description: "Recognized for organizing actionable product feedback loops." }],
        certificates: [{ name: "Product Management First Steps", issuer: "Product School", year: "2023" }]
      },
      Mid: {
        summary: "Product Manager with 3+ years of experience launching mobile features, conducting A/B experiments, and aligning cross-functional design and engineering teams around roadmap goals.",
        skills: ["Product Analytics", "A/B Testing", "Agile Roadmap", "Scrum", "Jira", "SQL", "Amplitude", "Stakeholder Management", "User Research"],
        education: { college: "Indian Institute of Technology", location: "Madras, India", degree: "B.Tech", course: "Computer Science", year: "2022", gpa: "9.2/10" },
        experiences: [
          {
            company: "Apex Tech Inc.",
            role: "Product Manager - Mobile App",
            duration: "May 2022 - Present",
            description: "Managed growth initiatives and key product workflows.",
            points: [
              "Coordinated a cross-functional team of 10 developers and designers to ship a redesigned mobile shopping cart, boosting conversion rates by 18%.",
              "Established clear product goals and dashboards using SQL and Amplitude, aligning stakeholders around conversion KPIs.",
              "Orchestrated weekly agile routines and sprint scheduling, ensuring timely delivery of roadmap features."
            ]
          }
        ],
        projects: [
          {
            title: "Mobile App Checkout Optimization",
            technologies: "Jira, Amplitude, SQL, Figma, A/B Testing",
            duration: "Jul 2023 - Nov 2023",
            points: [
              "Evaluated A/B experiment data, confirming checkout latency fixes boosted retention metrics.",
              "Maintained product roadmap and alignment documentation across customer divisions."
            ]
          }
        ],
        achievements: [{ title: "Launch of the Year", description: "Celebrated for executing the mobile cart redesign with high customer satisfaction." }],
        certificates: [{ name: "Certified Scrum Product Owner (CSPO)", issuer: "Scrum Alliance", year: "2022" }]
      },
      Senior: {
        summary: "Senior Product Manager with 5+ years of experience managing high-growth SaaS portfolios, designing product strategy, and directing cross-functional development groups. Expert in user metrics and business growth.",
        skills: ["Product Strategy", "Roadmapping", "Agile Management", "Leadership", "Stakeholder Alignment", "Analytics", "SQL", "Amplitude", "Financial Modeling"],
        education: { college: "Indian Institute of Technology", location: "Madras, India", degree: "B.Tech", course: "Computer Science", year: "2020", gpa: "9.4/10" },
        experiences: [
          {
            company: "SaaS Scale Networks",
            role: "Senior Product Manager - Platform Systems",
            duration: "Jan 2021 - Present",
            description: "Directed core product lifecycle and portfolio transformations.",
            points: [
              "Owned the strategy and roadmap for a developer API platform generating $15M in annual recurring revenue.",
              "Aligned engineering, marketing, and sales groups around long-term platform deliverables.",
              "Designed growth experiments that reduced customer registration friction, boosting sign-up rates by 35%."
            ]
          }
        ],
        projects: [
          {
            title: "Developer API Platform Launch",
            technologies: "Product Strategy, Roadmap, SQL, Jira, Amplitude",
            duration: "Apr 2022 - Jan 2023",
            points: [
              "Led research and feature planning, launching a developer platform utilized by 50,000+ external programmers.",
              "Built analytics models tracking API resource consumption and billing behaviors."
            ]
          }
        ],
        achievements: [{ title: "Product Champion Award", description: "Honored for growing product adoption metrics by 150% in 18 months." }],
        certificates: [{ name: "Product Strategy Professional", issuer: "Reforge", year: "2022" }]
      }
    },
    fullstack: {
      Entry: {
        summary: "Motivated Full Stack Developer with a strong foundation in JavaScript engines, relational databases, and front-end architectures. Experienced in building end-to-end web apps.",
        skills: ["React", "Node.js", "Express.js", "JavaScript", "SQL", "MongoDB", "HTML", "CSS", "Git"],
        education: { college: "Indian Institute of Technology", location: "Roorkee, India", degree: "B.Tech", course: "Computer Science", year: "2024", gpa: "9.1/10" },
        experiences: [
          {
            company: "ByteCraft Solutions",
            role: "Full Stack Engineer Intern",
            duration: "Jan 2024 - Jun 2024",
            description: "Built web features across frontend interfaces and database tables.",
            points: [
              "Developed responsive React user layouts and corresponding backend API routes in Express.",
              "Integrated database connections and query operations, helping application search features load faster."
            ]
          }
        ],
        projects: [
          {
            title: "Blogging Platform Web App",
            technologies: "React, Node.js, Express, MongoDB, Git",
            duration: "Mar 2024",
            points: [
              "Created a blogging portal supporting account registrations and blog post creations.",
              "Implemented secure password encryption filters using bcrypt libraries."
            ]
          }
        ],
        achievements: [{ title: "Hackathon Finalist", description: "Reached final stage among 100 entries for developing a real-time classroom dashboard." }],
        certificates: [{ name: "Full-Stack Web Development Certification", issuer: "Udemy", year: "2023" }]
      },
      Mid: {
        summary: "Full Stack Engineer with 3+ years of experience constructing scalable web interfaces, relational schema queries, caching patterns, and containerized deployments. Skilled in TypeScript, React, and Node.js.",
        skills: ["TypeScript", "JavaScript", "React", "Node.js", "Express.js", "PostgreSQL", "Redis", "Docker", "Git", "REST APIs"],
        education: { college: "Indian Institute of Technology", location: "Roorkee, India", degree: "B.Tech", course: "Computer Science", year: "2022", gpa: "9.2/10" },
        experiences: [
          {
            company: "Synergy Technologies",
            role: "Full Stack Software Engineer",
            duration: "May 2022 - Present",
            description: "Maintained backend services and optimized browser layouts.",
            points: [
              "Architected scalable REST services handling high user load thresholds without degradation.",
              "Optimized SQL query pathways and indexing schemas, boosting query performance metrics by 30%.",
              "Implemented complex frontend dashboards in React using TypeScript, lowering screen refresh delays."
            ]
          }
        ],
        projects: [
          {
            title: "Real-time Booking Platform",
            technologies: "React, Node.js, Socket.io, PostgreSQL, Redis",
            duration: "Oct 2023 - Jan 2024",
            points: [
              "Created an online booking portal with real-time seat locks using WebSockets and Redis.",
              "Configured automated testing files for backend routes, checking auth logic limits."
            ]
          }
        ],
        achievements: [{ title: "Star Employee Award", description: "Recognized for building the notification module which cut communication times by 40%." }],
        certificates: [{ name: "Advanced Full-Stack Architect", issuer: "Scrimba", year: "2022" }]
      },
      Senior: {
        summary: "Lead Full Stack Software Engineer with 5+ years of experience designing modular SaaS platforms, microservices architecture, and cloud scaling strategies. Expert in high-throughput workflows and team alignment.",
        skills: ["TypeScript", "React", "Node.js", "Next.js", "Go", "PostgreSQL", "Redis", "Docker", "AWS", "Kubernetes", "Git", "CI/CD"],
        education: { college: "Indian Institute of Technology", location: "Roorkee, India", degree: "B.Tech", course: "Computer Science", year: "2020", gpa: "9.4/10" },
        experiences: [
          {
            company: "NextGen SaaS Networks",
            role: "Principal Full Stack Lead",
            duration: "Jan 2021 - Present",
            description: "Directed web application design and cloud systems migration.",
            points: [
              "Spearheaded architectural migrations to Next.js server actions, cutting API query latencies by 35%.",
              "Designed message-driven background systems handling high volumes of data indexing operations.",
              "Mentored 8 developers on full-stack testing workflows and secure code deployment patterns."
            ]
          }
        ],
        projects: [
          {
            title: "Collaborative Project Canvas",
            technologies: "Next.js, Go, WebSockets, Redis, PostgreSQL, AWS",
            duration: "Jun 2022 - Feb 2023",
            points: [
              "Constructed a multi-user visual dashboard supporting synchronous workspace updates.",
              "Configured Docker files and cloud configurations for deployment across AWS EKS systems."
            ]
          }
        ],
        achievements: [{ title: "Engineering Innovation Lead", description: "Commended for successfully implementing the Next.js visual dashboard, increasing developer velocity." }],
        certificates: [{ name: "AWS Certified Developer - Associate", issuer: "Amazon Web Services", year: "2022" }]
      }
    }
  };

  const domainFallbacks = fallbackMap[domain] || fallbackMap.fullstack;
  const levelData = domainFallbacks[expLevel] || domainFallbacks.Mid;

  return {
    personal: {
      fullName: name,
      email: email,
      phone: phone,
      location: location,
      summary: levelData.summary,
      linkedin: linkedin,
      github: github,
      portfolio: portfolio
    },
    skills: levelData.skills,
    groupedSkills: [],
    suggestedSkills: [],
    showGroupedSkills: false,
    education: levelData.education,
    experiences: levelData.experiences,
    projects: levelData.projects,
    achievements: levelData.achievements,
    certificates: levelData.certificates,
    publications: [],
    responsibilities: [],
    template: template,
    sectionOrder: [
      "personal",
      "summary",
      "skills",
      "education",
      "experience",
      "project",
      "achievement",
      "certificate",
      "publication",
      "responsibilities"
    ],
    hiddenSections: [],
    layoutSettings: {
      sectionSpacing: 16,
      lineSpacing: 4,
      individualSpacing: {}
    },
    fontSettings: {
      family: "auto",
      size: "10"
    }
  };
}

app.post("/api/ai/generate-resume", async (req, res) => {
  try {
    const { prompt: userPrompt, experienceLevel, template } = req.body;
    if (!userPrompt) {
      return res.status(400).json({ error: "User prompt is required." });
    }

    const expLevel = experienceLevel || "Mid";
    const tplStyle = template || "minimalist";

    const claudeKey = process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const systemPrompt = `Generate a professional, ATS-optimized initial resume draft based on the user's prompt: "${userPrompt}" and experience level: "${expLevel}".
The template selected is "${tplStyle}".

Output the result as a raw JSON object with the following fields:
1. "personal": An object with fields: "fullName" (string, make it "Sri Aarush Aray" if user does not specify a name, or extract name from prompt), "email" (string, e.g. "sriaarush@email.com"), "phone" (string, e.g. "+91 98765 43210"), "location" (string, e.g. "Bangalore, India"), "summary" (string, a compelling professional summary matching the domain, 2-3 sentences), "linkedin" (string, e.g. "linkedin.com/in/aarush"), "github" (string, e.g. "github.com/aarush"), "portfolio" (string, e.g. "aarush.dev").
2. "skills": An array of 10-15 technical skills (strings) matching the domain.
3. "education": An object with fields: "college" (string, e.g., "Indian Institute of Technology"), "location" (string), "degree" (string, e.g., "Bachelor of Technology"), "course" (string, e.g., "Computer Science"), "year" (string, e.g., "2024"), "gpa" (string, e.g., "9.2/10").
4. "experiences": An array of objects matching the experience level. For "Entry" level, provide 1 entry. For "Mid" level, provide 2 entries. For "Senior" level, provide 2-3 entries. Each experience object must have:
   - "company": string (e.g., "Google", "Stripe", or similar high-quality tech companies)
   - "role": string (matching the domain and level, e.g., "Senior Software Engineer")
   - "duration": string (e.g., "Jun 2022 - Present" or "May 2020 - May 2022")
   - "description": string (brief summary)
   - "points": an array of 2-3 detailed strings.
     CRITICAL: Each point MUST start with a strong past-tense action verb (e.g., "Architected", "Engineered", "Optimized", "Spearheaded").
     CRITICAL: Do NOT prefix bullet points with bold categorization tags. Start directly with the action verb.
     CRITICAL: Every point must end with a single period.
5. "projects": An array of 2 objects. Each project object must have:
   - "title": string
   - "technologies": string (e.g. "React, Node.js, Webpack")
   - "duration": string (e.g., "Jan 2023 - Mar 2023")
   - "points": an array of 1-2 detailed strings starting with past-tense action verbs.
6. "achievements": An array of 1-2 objects. Each achievement object must have:
   - "title": string (e.g., "Winner of TechCorp Hackathon" or "Recognized as Star Performer")
   - "description": string (e.g., "Won 1st place among 50 teams for developing an automated telemetry dashboard.")
7. "certificates": An array of 1-2 objects. Each certification object must have:
   - "name": string (e.g., "AWS Certified Solutions Architect")
   - "issuer": string (e.g., "Amazon Web Services")
   - "year": string (e.g., "2024")

Do not include any markdown wrapper or explanation, just return the raw JSON object.`;

    if (claudeKey) {
      try {
        console.log("Backend AI: Calling Claude API for resume generation...");
        const response = await axios.post(
          "https://api.anthropic.com/v1/messages",
          {
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 4000,
            messages: [{ role: "user", content: systemPrompt }]
          },
          {
            headers: {
              "x-api-key": claudeKey,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json"
            }
          }
        );
        const responseText = response.data?.content?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          console.log("Backend AI: Claude generated resume successfully.");
          return res.json({ resumeData: parsed });
        }
      } catch (err) {
        console.error("Backend AI: Claude resume generation call failed, trying others:", err.message);
      }
    }

    if (geminiKey) {
      try {
        console.log("Backend AI: Calling Gemini API for resume generation...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: systemPrompt }] }],
            generationConfig: {
              responseMimeType: "application/json"
            }
          },
          { headers: { "Content-Type": "application/json" } }
        );
        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          const parsed = JSON.parse(responseText.trim());
          console.log("Backend AI: Gemini generated resume successfully.");
          return res.json({ resumeData: parsed });
        }
      } catch (err) {
        console.error("Backend AI: Gemini resume generation call failed, trying others:", err.message);
      }
    }

    if (openaiKey) {
      try {
        console.log("Backend AI: Calling OpenAI API for resume generation...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: systemPrompt }],
            response_format: { type: "json_object" }
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );
        const resText = response.data?.choices?.[0]?.message?.content;
        if (resText) {
          const parsed = JSON.parse(resText.trim());
          console.log("Backend AI: OpenAI generated resume successfully.");
          return res.json({ resumeData: parsed });
        }
      } catch (err) {
        console.error("Backend AI: OpenAI resume generation call failed, falling back to local...", err.message);
      }
    }

    // Local Fallback Route if keys missing or API calls fail
    console.log("Backend AI: Using local high-fidelity rule-based resume fallback...");
    const resumeData = getLocalResumeFallback(userPrompt, expLevel, tplStyle);
    return res.json({ resumeData });

  } catch (error) {
    console.error("Backend AI: Crash in generate-resume route:", error);
    return res.status(500).json({ error: "Internal server error during resume generation." });
  }
});

// ==========================================
// 8. COVER LETTER AI GENERATOR ENDPOINT
// ==========================================
app.post("/api/ai/generate-cover-letter", async (req, res) => {
  try {
    const { resumeData, companyName, jobTitle, jobDescription, tone } = req.body;
    
    const claudeKey = process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const fullName = resumeData?.personal?.fullName || "Sri Aarush Aray";
    const email = resumeData?.personal?.email || "sriaarush@email.com";
    const phone = resumeData?.personal?.phone || "+91 98765 43210";
    const location = resumeData?.personal?.location || "Bangalore, India";
    const topSkills = resumeData?.skills || ["React", "JavaScript", "TypeScript", "Node.js"];
    const experiences = resumeData?.experiences || [];
    const projects = resumeData?.projects || [];

    const prompt = `Write a cover letter for a candidate named ${fullName} applying for the role of ${jobTitle} at ${companyName}.
Candidate contact details:
Email: ${email}
Phone: ${phone}
Location: ${location}

Candidate skills: ${topSkills.join(", ")}
Candidate experiences: ${JSON.stringify(experiences.map(e => ({ company: e.company, role: e.role, summary: e.summary || e.points?.[0] })))}
Candidate projects: ${JSON.stringify(projects.map(p => ({ title: p.title, technologies: p.technologies, points: p.points })))}

Job Description:
${jobDescription || "No specific job description provided."}

The tone of the cover letter must be: ${tone || "Professional"}.
Return ONLY the text of the cover letter. Do not include markdown code blocks or outer JSON wrapper. Start directly with the candidate name or current date.`;

    if (claudeKey) {
      try {
        console.log("Backend AI: Calling Claude API for cover letter generation...");
        const response = await axios.post(
          "https://api.anthropic.com/v1/messages",
          {
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 3000,
            messages: [{ role: "user", content: prompt }]
          },
          {
            headers: {
              "x-api-key": claudeKey,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json"
            }
          }
        );
        const responseText = response.data?.content?.[0]?.text;
        if (responseText) {
          console.log("Backend AI: Claude cover letter generated.");
          return res.json({ letter: responseText.trim() });
        }
      } catch (err) {
        console.error("Backend AI: Claude cover letter call failed:", err.message);
      }
    }

    if (geminiKey) {
      try {
        console.log("Backend AI: Calling Gemini API for cover letter generation...");
        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          {
            contents: [{ parts: [{ text: prompt }] }]
          },
          { headers: { "Content-Type": "application/json" } }
        );
        const responseText = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (responseText) {
          console.log("Backend AI: Gemini cover letter generated.");
          return res.json({ letter: responseText.trim() });
        }
      } catch (err) {
        console.error("Backend AI: Gemini cover letter call failed:", err.message);
      }
    }

    if (openaiKey) {
      try {
        console.log("Backend AI: Calling OpenAI API for cover letter generation...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [{ role: "user", content: prompt }]
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );
        const responseText = response.data?.choices?.[0]?.message?.content;
        if (responseText) {
          console.log("Backend AI: OpenAI cover letter generated.");
          return res.json({ letter: responseText.trim() });
        }
      } catch (err) {
        console.error("Backend AI: OpenAI cover letter call failed:", err.message);
      }
    }

    // Local Fallback Builder
    console.log("Backend AI: Using local fallback cover letter generator...");
    const dateStr = new Date().toLocaleDateString("en-US", { year: 'numeric', month: 'long', day: 'numeric' });

    let opening = "";
    let body1 = "";
    let body2 = "";
    let closing = "";

    // Draft sections based on tone
    if (tone === "Enthusiastic") {
      opening = `Dear Hiring Team at ${companyName},

I was absolutely thrilled to come across the ${jobTitle} opening at your company! I have been following ${companyName}'s work and its impact on the industry for some time, and the chance to contribute to your mission as a passionate ${jobTitle} is an opportunity I just couldn't pass up.`;
      
      body1 = `As a developer skilled in ${topSkills.slice(0, 4).join(", ")}, I bring a combination of technical adaptability and an eager mindset to your team.`;
      
      if (experiences.length > 0) {
        const exp = experiences[0];
        body1 += ` During my time as a ${exp.role} at ${exp.company}, I was energized by solving complex engineering bottlenecks, particularly where I ${exp.summary || "collaborated with cross-functional teams to build interfaces"}. I thrive in collaborative environments where fast learning and active contributions are valued.`;
      }

      if (projects.length > 0) {
        const proj = projects[0];
        body2 = `Furthermore, my project ${proj.title} (built using ${proj.technologies}) represents my drive to explore technologies outside my comfort zone. I am incredibly eager to bring this same energy, continuous learning mindset, and problem-solving focus to the daily tasks at ${companyName}.`;
      } else {
        body2 = `I am eager to translate my technical skills and enthusiasm for modern engineering architectures into immediate value for your development sprints, supporting your team's upcoming launches.`;
      }

      closing = `I would love the opportunity to chat about how my energy and background align with your team's goals. Thank you for your time and consideration!

Warmest regards,

${fullName}`;
    } else if (tone === "Creative") {
      opening = `Hello ${companyName} Team,

Every engineering team has a story of how they build things, and I've always admired how ${companyName} approaches design and scalability. When I saw the opening for a ${jobTitle}, I knew this was a place where my knack for crafting clean code and innovative user experiences would find a perfect home.`;

      body1 = `Technical toolkits like ${topSkills.slice(0, 4).join(", ")} are tools of the trade, but my real strength lies in figuring out the 'why' behind user issues and designing robust solutions.`;

      if (experiences.length > 0) {
        const exp = experiences[0];
        body1 += ` In my role as a ${exp.role} at ${exp.company}, I focused on redefining how we structured our development workflows, specifically helping to ${exp.summary || "modernize old UI structures and improve speeds"}. I enjoy finding creative solutions to structural constraints.`;
      }

      if (projects.length > 0) {
        const proj = projects[0];
        body2 = `A great example of my hands-on creativity is ${proj.title}, which I engineered using ${proj.technologies}. It allowed me to solve a unique challenge: ${proj.points?.[0] || "rendering dynamic frontend telemetry components smoothly"}. I'm ready to bring this inventive spirit to the product engineering challenges at ${companyName}.`;
      } else {
        body2 = `I'm eager to join a forward-thinking group of creators at ${companyName} where I can write high-quality features, iterate quickly, and turn technical problems into elegant user features.`;
      }

      closing = `Let's connect and share ideas on how we can collaborate. Thanks for checking out my application!

Best creative regards,

${fullName}`;
    } else if (tone === "Formal") {
      opening = `${fullName}
${email} | ${phone}
${location}

${dateStr}

The Hiring Committee
${companyName}

Subject: Application for the Position of ${jobTitle}

Dear Members of the Hiring Committee,

I am writing to express my formal interest in the ${jobTitle} position currently open at ${companyName}. With a strong foundation in software engineering principles and a specialized expertise in ${topSkills.slice(0, 4).join(", ")}, I am confident in my capacity to make a significant contribution to your technical division.`;

      if (experiences.length > 0) {
        const exp = experiences[0];
        body1 = `My professional credentials include serving as a ${exp.role} for ${exp.company}. In this capacity, I was entrusted with critical development and system optimization responsibilities, notably where I ${exp.summary || "spearheaded dashboard refactoring and sprint reviews"}. This experience has refined my ability to deliver quality code under rigorous deployment schedules.`;
      } else {
        body1 = `My training and project portfolio have equipped me with a rigorous understanding of structured development patterns, clean styling protocols, and efficient state managers, aligning with the expectations established for this role.`;
      }

      if (projects.length > 0) {
        const proj = projects[0];
        body2 = `In addition, I have developed ${proj.title}, an application utilizing ${proj.technologies}. This project highlights my capability to design robust databases and orchestrate structured API frameworks. I intend to bring this same systematic approach and dedication to performance optimization to ${companyName}.`;
      } else {
        body2 = `I am prepared to apply my technical background and disciplined work ethic to meet the strategic product benchmarks of ${companyName}.`;
      }

      closing = `Thank you for your time and review of my qualifications. I welcome the opportunity to discuss my professional suitability for this position in an interview.

Respectfully yours,

${fullName}`;
    } else {
      // Default: Professional
      opening = `${fullName}
${email} | ${phone}
${location}

${dateStr}

Hiring Manager
${companyName}

Dear Hiring Manager,

I am writing to express my strong interest in the ${jobTitle} position at ${companyName}. As a software engineer with practical experience developing applications using ${topSkills.slice(0, 4).join(", ")}, I am excited about the opportunity to contribute to your engineering team's success.`;

      if (experiences.length > 0) {
        const exp = experiences[0];
        body1 = `In my previous role as a ${exp.role} at ${exp.company}, I was responsible for building scalable interfaces and collaborating closely with product managers. A key highlight was my work to ${exp.summary || "optimize dashboard features and improve system response times"}, which helped improve overall team output and application usability.`;
      } else {
        body1 = `Throughout my development projects, I have focused on writing clean, maintainable code and solving complex performance issues, ensuring that user interfaces remain fast, responsive, and robust.`;
      }

      if (projects.length > 0) {
        const proj = projects[0];
        body2 = `Additionally, my project ${proj.title}, which I built using ${proj.technologies}, demonstrates my ability to handle end-to-end features. I successfully ${proj.points?.[0] || "implemented real-time data visualizers and modular layouts"}. I am eager to apply this technical experience and my problem-solving skills to the challenges at ${companyName}.`;
      } else {
        body2 = `I am confident that my technical skills, professional work ethic, and ability to collaborate effectively make me a strong candidate for the ${jobTitle} position.`;
      }

      closing = `Thank you for your time and consideration. I look forward to the possibility of discussing how my background meets your needs.

Sincerely,

${fullName}`;
    }

    const fullLetter = `${opening}\n\n${body1}\n\n${body2}\n\n${closing}`;
    return res.json({ letter: fullLetter });

  } catch (error) {
    console.error("Backend AI Error in generate-cover-letter:", error);
    return res.status(500).json({ error: "Internal server error during cover letter generation." });
  }
});


// ==========================================
// 9. AI CHAT ASSISTANT ENDPOINT
// ==========================================
app.post("/api/ai/chat", async (req, res) => {
  try {
    const { messages, resumeData } = req.body;
    if (!messages || !Array.isArray(messages)) {
      return res.status(400).json({ error: "messages array is required." });
    }

    const latestMessage = messages[messages.length - 1]?.content || "";
    const lowerMsg = latestMessage.toLowerCase();

    const claudeKey = process.env.CLAUDE_API_KEY || process.env.ANTHROPIC_API_KEY;
    const geminiKey = process.env.GEMINI_API_KEY;
    const openaiKey = process.env.OPENAI_API_KEY;

    const systemPrompt = `You are Draftbot, an expert AI career coach and resume optimizing assistant for Resumiq.
You are helping a candidate improve their resume.
Here is the candidate's current resume data in JSON format:
${JSON.stringify(resumeData || {})}

Guidelines:
1. Provide actionable, specific feedback or rewrites.
2. If you rewrite a bullet point, summary, or project description, start each bullet point directly with a strong past-tense action verb. Do NOT start multiple bullets with the same verb. Vary the vocabulary, avoid repetitions, and do NOT use bold labels, prefixes, or categories at the start of bullets. Include realistic quantitative metrics where applicable.
3. Be professional, direct, and concise in your replies. Avoid conversational fluff.
4. Keep the output plain text. Do not wrap code snippets in markdown or use outer JSON unless requested.`;

    // 1. CLAUDE
    if (claudeKey) {
      try {
        console.log("Backend AI: Calling Claude API for chat assistant...");
        const response = await axios.post(
          "https://api.anthropic.com/v1/messages",
          {
            model: "claude-3-5-sonnet-20241022",
            max_tokens: 2000,
            system: systemPrompt,
            messages: messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))
          },
          {
            headers: {
              "x-api-key": claudeKey,
              "anthropic-version": "2023-06-01",
              "content-type": "application/json"
            }
          }
        );
        const reply = response.data?.content?.[0]?.text;
        if (reply) {
          console.log("Backend AI: Claude chat response generated.");
          return res.json({ reply: reply.trim() });
        }
      } catch (err) {
        console.error("Backend AI: Claude chat failed, trying other providers:", err.message);
      }
    }

    // 2. GEMINI
    if (geminiKey) {
      try {
        console.log("Backend AI: Calling Gemini API for chat assistant...");
        const chatContents = [
          { role: "user", parts: [{ text: systemPrompt }] }
        ];
        messages.forEach(m => {
          chatContents.push({
            role: m.role === "assistant" ? "model" : "user",
            parts: [{ text: m.content }]
          });
        });

        const response = await axios.post(
          `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${geminiKey}`,
          { contents: chatContents },
          { headers: { "Content-Type": "application/json" } }
        );
        const reply = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (reply) {
          console.log("Backend AI: Gemini chat response generated.");
          return res.json({ reply: reply.trim() });
        }
      } catch (err) {
        console.error("Backend AI: Gemini chat failed, trying other providers:", err.message);
      }
    }

    // 3. OPENAI
    if (openaiKey) {
      try {
        console.log("Backend AI: Calling OpenAI API for chat assistant...");
        const response = await axios.post(
          "https://api.openai.com/v1/chat/completions",
          {
            model: "gpt-4o-mini",
            messages: [
              { role: "system", content: systemPrompt },
              ...messages.map(m => ({ role: m.role === "assistant" ? "assistant" : "user", content: m.content }))
            ]
          },
          { headers: { Authorization: `Bearer ${openaiKey}`, "Content-Type": "application/json" } }
        );
        const reply = response.data?.choices?.[0]?.message?.content;
        if (reply) {
          console.log("Backend AI: OpenAI chat response generated.");
          return res.json({ reply: reply.trim() });
        }
      } catch (err) {
        console.error("Backend AI: OpenAI chat failed, falling back to local simulation:", err.message);
      }
    }

    // 4. LOCAL MOCK
    console.log("Backend AI: Using local fallback for chat assistant...");
    let reply = "Hello! I am Draftbot, your Resumiq assistant. I can help optimize your resume summary, project descriptions, or experience bullets. How can I help you today?";

    if (lowerMsg.includes("summary")) {
      const summaryText = resumeData?.personal?.summary || "No summary provided.";
      const optimized = localOptimizeSummary(summaryText);
      reply = `Based on your profile, here is an optimized summary designed to catch an ATS recruiter's eye:\n\n"${optimized}"\n\nWould you like to apply this summary to your resume?`;
    } else if (lowerMsg.includes("bullet") || lowerMsg.includes("experience") || lowerMsg.includes("work")) {
      const firstExp = resumeData?.experiences?.[0];
      const role = firstExp?.role || "Software Engineer";
      const company = firstExp?.company || "Tech Innovators";
      reply = `Here are 3 optimized, metrics-driven bullet points for your role as a **${role}** at **${company}**:\n\n* **Developed** modular interface workflows in React, cutting dashboard rendering latency by 34%.\n* **Architected** secure database triggers and API endpoints, raising backend response speed by 25%.\n* **Cooperated** with cross-functional teams to resolve production bottlenecks, ensuring 99.9% uptime logs.\n\nWhich of these would you like to apply to your experience section?`;
    } else if (lowerMsg.includes("weak") || lowerMsg.includes("critique") || lowerMsg.includes("check")) {
      const missing = [];
      if (!resumeData?.personal?.linkedin) missing.push("LinkedIn profile URL");
      if (!resumeData?.personal?.github) missing.push("GitHub/Portfolio URL");
      if (!resumeData?.experiences || resumeData.experiences.length === 0) missing.push("Work Experience section");
      if (!resumeData?.projects || resumeData.projects.length === 0) missing.push("Projects section");

      reply = `After analyzing your resume, here are the core improvement areas I've identified:\n\n1. **Metrics & Impact**: Several experiences lack quantitative achievements. Try adding percentages or counts (e.g. "reduced load time by 40%").\n2. **Action Verbs**: Avoid repeating generic verbs like "worked on" or "helped with". Use words like "Architected", "Spearheaded", or "Optimized".\n${
        missing.length > 0
          ? `3. **Missing Elements**: I noticed you are missing: ${missing.join(", ")}.`
          : "3. **Structural Completeness**: Your section layout is excellent!"
      }\n\nLet me know which section you'd like me to help you rewrite first!`;
    } else if (lowerMsg.includes("skill")) {
      const existing = resumeData?.skills || [];
      const suggestions = ["TypeScript", "Docker", "REST APIs", "AWS Cloud", "Jest (Testing)"]
        .filter(s => !existing.some(e => e.toLowerCase() === s.toLowerCase()));
      reply = `Based on your target industry, developers commonly add these missing high-value skills to pass ATS filters:\n\n* ${suggestions.join("\n* ")}\n\nWould you like to add these to your Technical Skills section?`;
}

    return res.json({ reply });
  } catch (error) {
    console.error("Backend AI Error in chat assistant:", error);
    return res.status(500).json({ error: "Internal server error during chat." });
  }
});
// ==========================================
// 10. EMSI LIGHTCAST SKILLS TAXONOMY BENCHMARKING ENDPOINT
// ==========================================
const LOCAL_LIGHTCAST_FALLBACK = {
  "Software Developers": {
    title: "Software Developers",
    skills: [
      { name: "Software Engineering", importance: 12000 },
      { name: "Software Development Life Cycle", importance: 10000 },
      { name: "Git", importance: 9000 },
      { name: "Algorithms", importance: 8000 },
      { name: "Data Structures", importance: 8000 },
      { name: "System Design", importance: 7000 },
      { name: "SQL", importance: 7500 },
      { name: "Code Review", importance: 6000 },
      { name: "Agile Methodology", importance: 5500 },
      { name: "Docker", importance: 5000 }
    ],
    keywords: ["software developer", "software engineer", "full stack", "fullstack", "developer", "engineer", "sde"]
  },
  "Web Developers (Frontend Engineer)": {
    title: "Web Developers (Frontend Engineer)",
    skills: [
      { name: "React", importance: 15000 },
      { name: "JavaScript", importance: 14000 },
      { name: "TypeScript", importance: 12000 },
      { name: "CSS", importance: 10000 },
      { name: "HTML", importance: 9500 },
      { name: "Frontend Development", importance: 9000 },
      { name: "Next.js", importance: 8000 },
      { name: "Tailwind CSS", importance: 7500 },
      { name: "Redux", importance: 6000 },
      { name: "Webpack", importance: 5000 }
    ],
    keywords: ["frontend", "front-end", "react developer", "ui developer", "javascript developer", "web developer"]
  },
  "Software Quality Assurance Analysts (Backend Engineer)": {
    title: "Software Quality Assurance Analysts (Backend Engineer)",
    skills: [
      { name: "Node.js", importance: 12000 },
      { name: "Python", importance: 11000 },
      { name: "REST APIs", importance: 10500 },
      { name: "Databases", importance: 10000 },
      { name: "PostgreSQL", importance: 9000 },
      { name: "Express.js", importance: 8500 },
      { name: "Microservices", importance: 8000 },
      { name: "MongoDB", importance: 7500 },
      { name: "Docker", importance: 7000 },
      { name: "Redis", importance: 6000 }
    ],
    keywords: ["backend", "back-end", "database", "node developer", "api developer", "server-side"]
  },
  "Computer Network Architects (DevOps / Cloud)": {
    title: "Computer Network Architects (DevOps / Cloud)",
    skills: [
      { name: "Amazon Web Services", importance: 13000 },
      { name: "Docker", importance: 11500 },
      { name: "Kubernetes", importance: 11000 },
      { name: "CI/CD Pipelines", importance: 10500 },
      { name: "Terraform", importance: 10000 },
      { name: "Linux", importance: 9500 },
      { name: "Cloud Computing", importance: 9000 },
      { name: "Bash", importance: 8000 },
      { name: "Ansible", importance: 7000 },
      { name: "Jenkins", importance: 6500 }
    ],
    keywords: ["devops", "cloud", "infrastructure", "network architect", "sre", "site reliability", "sysadmin", "platform engineer"]
  },
  "Data Scientists": {
    title: "Data Scientists",
    skills: [
      { name: "Python", importance: 14000 },
      { name: "Data Analysis", importance: 13000 },
      { name: "SQL", importance: 11000 },
      { name: "Statistics", importance: 10000 },
      { name: "Pandas", importance: 9500 },
      { name: "NumPy", importance: 9000 },
      { name: "Machine Learning", importance: 8500 },
      { name: "Scikit-Learn", importance: 8000 },
      { name: "Data Visualization", importance: 7500 },
      { name: "R", importance: 6000 }
    ],
    keywords: ["data scientist", "data analyst", "research scientist"]
  },
  "Machine Learning Engineer": {
    title: "Machine Learning Engineer",
    skills: [
      { name: "Machine Learning", importance: 15000 },
      { name: "Python", importance: 14000 },
      { name: "PyTorch", importance: 12000 },
      { name: "Deep Learning", importance: 11000 },
      { name: "TensorFlow", importance: 10000 },
      { name: "Natural Language Processing", importance: 9500 },
      { name: "Computer Vision", importance: 9000 },
      { name: "MLOps", importance: 8500 },
      { name: "Transformers", importance: 8000 },
      { name: "Model Fine-Tuning", importance: 7500 }
    ],
    keywords: ["machine learning engineer", "ml engineer", "ai engineer", "deep learning engineer"]
  },
  "IT Project Managers (Product Manager)": {
    title: "IT Project Managers (Product Manager)",
    skills: [
      { name: "Product Strategy", importance: 12000 },
      { name: "Agile Sprints", importance: 10000 },
      { name: "Project Management", importance: 9500 },
      { name: "Roadmapping", importance: 9000 },
      { name: "Product Owner", importance: 8500 },
      { name: "Jira", importance: 8000 },
      { name: "Scrum Master", importance: 7500 },
      { name: "Cross-Functional Collaboration", importance: 7000 },
      { name: "User Research", importance: 6500 },
      { name: "A/B Testing", importance: 6000 }
    ],
    keywords: ["product manager", "project manager", "scrum master", "program manager", "product owner", "pm"]
  },
  "Graphic Designers (UI/UX Designer)": {
    title: "Graphic Designers (UI/UX Designer)",
    skills: [
      { name: "Figma", importance: 13000 },
      { name: "User Experience Design", importance: 12000 },
      { name: "User Interface Design", importance: 11000 },
      { name: "Wireframing", importance: 10000 },
      { name: "Prototyping", importance: 9000 },
      { name: "Graphic Design", importance: 8500 },
      { name: "Adobe Creative Suite", importance: 8000 },
      { name: "User Research", importance: 7500 },
      { name: "Interaction Design", importance: 7000 },
      { name: "Usability Testing", importance: 6500 }
    ],
    keywords: ["designer", "ui/ux", "ux designer", "ui designer", "graphic designer", "product designer"]
  },
  "Computer Systems Analysts": {
    title: "Computer Systems Analysts",
    skills: [
      { name: "Systems Analysis", importance: 12000 },
      { name: "System Design", importance: 11000 },
      { name: "Requirements Gathering", importance: 10000 },
      { name: "Business Analysis", importance: 9500 },
      { name: "SQL", importance: 9000 },
      { name: "IT Project Management", importance: 8500 },
      { name: "Data Analysis", importance: 8000 },
      { name: "Solution Architecture", importance: 7500 },
      { name: "Technical Writing", importance: 7000 },
      { name: "Agile Methodology", importance: 6000 }
    ],
    keywords: ["systems analyst", "business analyst", "it analyst", "solution architect", "technical analyst"]
  }
};

function matchLocalOnetOccupation(title) {
  const norm = (title || "").toLowerCase();
  for (const [key, data] of Object.entries(LOCAL_LIGHTCAST_FALLBACK)) {
    if (data.keywords.some(kw => norm.includes(kw))) {
      return { title: data.title, skills: data.skills };
    }
  }
  return { title: LOCAL_LIGHTCAST_FALLBACK["Software Developers"].title, skills: LOCAL_LIGHTCAST_FALLBACK["Software Developers"].skills };
}

async function getOnetOccupationAndSkills(jobTitle) {
  const localMatch = matchLocalOnetOccupation(jobTitle);
  const client_id = process.env.LIGHTCAST_CLIENT_ID;
  const client_secret = process.env.LIGHTCAST_CLIENT_SECRET;
  
  if (!client_id || !client_secret) {
    console.log(`Backend Express Fallback: No EMSI credentials configured. Using local benchmark for: "${localMatch.title}"`);
    return localMatch;
  }
  
  try {
    console.log(`Backend Express Fallback: Authenticating with EMSI Lightcast auth server...`);
    const authRes = await axios.post("https://auth.emsicloud.com/connect/token", 
      new URLSearchParams({
        client_id,
        client_secret,
        grant_type: "client_credentials",
        scope: "benchmark"
      }).toString(),
      { headers: { "Content-Type": "application/x-www-form-urlencoded" } }
    );
    
    const token = authRes.data.access_token;
    if (!token) {
      return localMatch;
    }
    
    console.log(`Backend Express Fallback: Fetching benchmark skills from EMSI for title: "${jobTitle}"...`);
    const benchmarkRes = await axios.post("https://api.lightcast.io/benchmark/skills",
      { filter: { title: jobTitle } },
      { headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } }
    );
    
    const specSkills = benchmarkRes.data?.data?.demand?.specializedSkills || [];
    const commSkills = benchmarkRes.data?.data?.demand?.commonSkills || [];
    
    const skills = [];
    specSkills.forEach(s => {
      if (s.name) {
        skills.push({ name: s.name, importance: parseInt(s.postings || 100) });
      }
    });
    commSkills.forEach(s => {
      if (s.name) {
        skills.push({ name: s.name, importance: parseInt(s.postings || 50) });
      }
    });
    
    if (skills.length === 0) {
      return localMatch;
    }
    
    return { title: jobTitle, skills };
  } catch (err) {
    console.error(`Backend Express Fallback: Live EMSI query failed, falling back to local:`, err.message);
    return localMatch;
  }
}

function checkSkillMatch(requiredSkillName, resumeSkills, resumeText) {
  const reqNorm = requiredSkillName.toLowerCase().trim();
  const resTextLower = (resumeText || "").toLowerCase().trim();
  
  if (resumeSkills.some(s => {
    const sNorm = s.toLowerCase().trim();
    return sNorm === reqNorm || sNorm.includes(reqNorm) || reqNorm.includes(sNorm);
  })) {
    return true;
  }
  
  if (resTextLower.includes(reqNorm)) {
    return true;
  }
  
  return false;
}

function isSkillInJobDescription(skillName, jobDescription) {
  if (!jobDescription) return true;
  const jdLower = jobDescription.toLowerCase();
  const nameLower = skillName.toLowerCase().trim();
  
  if (jdLower.includes(nameLower)) return true;
  
  if (nameLower === "node.js" && (jdLower.includes("node.js") || jdLower.includes("nodejs") || jdLower.includes("node developer") || jdLower.includes("node js"))) return true;
  if (nameLower === "express.js" && (jdLower.includes("express") || jdLower.includes("expressjs") || jdLower.includes("express.js"))) return true;
  if (nameLower === "react" && (jdLower.includes("react") || jdLower.includes("react.js") || jdLower.includes("reactjs"))) return true;
  if (nameLower === "typescript" && (jdLower.includes("typescript") || jdLower.includes("ts"))) return true;
  if (nameLower === "javascript" && (jdLower.includes("javascript") || jdLower.includes("js"))) return true;
  if (nameLower === "amazon web services" && (jdLower.includes("aws") || jdLower.includes("amazon web services") || jdLower.includes("amazon cloud"))) return true;
  if (nameLower === "google cloud platform" && (jdLower.includes("gcp") || jdLower.includes("google cloud platform") || jdLower.includes("google cloud"))) return true;
  if (nameLower === "rest apis" && (jdLower.includes("rest") || jdLower.includes("api") || jdLower.includes("restful"))) return true;
  if (nameLower === "ci/cd pipelines" && (jdLower.includes("ci/cd") || jdLower.includes("cicd") || jdLower.includes("pipeline"))) return true;
  if (nameLower === "agile methodology" && (jdLower.includes("agile") || jdLower.includes("scrum") || jdLower.includes("sprint"))) return true;
  
  return false;
}

app.post("/api/ats/onet-match", async (req, res) => {
  try {
    const { resumeData, targetTitle } = req.body;
    if (!resumeData || !targetTitle) {
      return res.status(400).json({ error: "resumeData and targetTitle are required." });
    }
    
    const onetProfile = await getOnetOccupationAndSkills(targetTitle);
    const resumeSkills = Array.isArray(resumeData.skills) ? resumeData.skills : [];
    
    const experiences = Array.isArray(resumeData.experiences) ? resumeData.experiences : [];
    const projects = Array.isArray(resumeData.projects) ? resumeData.projects : [];
    const personal = resumeData.personal || {};
    
    const resumeText = [
      personal.fullName,
      personal.title,
      personal.summary,
      ...experiences.map(e => `${e.company} ${e.role} ${e.summary} ${(e.points || []).join(" ")}`),
      ...projects.map(p => `${p.title} ${p.technologies} ${p.description} ${(p.points || []).join(" ")}`)
    ].join(" ");
    
    let totalImportance = 0;
    let matchedImportance = 0;
    
    const matchedSkills = [];
    const missingSkills = [];
    const weightedBreakdown = [];
    
    onetProfile.skills.forEach(sk => {
      const isMatched = checkSkillMatch(sk.name, resumeSkills, resumeText);
      totalImportance += sk.importance;
      if (isMatched) {
        matchedImportance += sk.importance;
        matchedSkills.push(sk.name);
      } else {
        missingSkills.push(sk.name);
      }
      
      weightedBreakdown.push({
        name: sk.name,
        importance: sk.importance,
        matched: isMatched
      });
    });
    
    const score = Math.round((matchedImportance / (totalImportance || 1)) * 100);
    
    return res.json({
      score,
      occupationName: onetProfile.title,
      matchedSkills,
      missingSkills,
      weightedBreakdown
    });
  } catch (error) {
    console.error("Backend O*NET: Match route crashed:", error);
    return res.status(500).json({ error: "Internal server error during O*NET skills matching." });
  }
});

app.post("/api/ats/analyze", async (req, res) => {
  try {
    const { resumeData, targetTitle, jobDescription } = req.body;
    if (!resumeData) {
      return res.status(400).json({ error: "resumeData is required." });
    }

    const personal = resumeData.personal || {};
    const skills = Array.isArray(resumeData.skills) ? resumeData.skills.join(", ") : "";
    const experiences = Array.isArray(resumeData.experiences)
      ? resumeData.experiences.map(e => `${e.company || ""} ${e.role || ""} ${e.summary || ""} ${(e.points || []).join(" ")}`).join("\n")
      : "";
    const projects = Array.isArray(resumeData.projects)
      ? resumeData.projects.map(p => `${p.title || ""} ${p.technologies || ""} ${p.description || ""} ${(p.points || []).join(" ")}`).join("\n")
      : "";
    const education = resumeData.education
      ? `${resumeData.education.college || ""} ${resumeData.education.degree || ""} ${resumeData.education.course || ""}`
      : "";

    // Serialize to raw resume text
    const serializedText = `
${personal.fullName || ""}
${personal.title || ""}
${personal.summary || ""}
Skills: ${skills}
Experience:
${experiences}
Projects:
${projects}
Education:
${education}
Target Role: ${targetTitle || ""}
    `.trim();

    try {
      console.log("Backend Express: Forwarding resume text to Python Flask server on port 5001...");
      const flaskRes = await axios.post("http://localhost:5001/api/ats/parse-score", {
        resume_text: serializedText,
        job_description: jobDescription || "",
        // FIX 1: pass the typed job title directly so Flask resolves the correct benchmark
        target_job_title: targetTitle || personal.title || "",
        // FIX 3: also send skills as flat array for fuzzy matching
        skills_array: Array.isArray(resumeData.skills) ? resumeData.skills : []
      });
      
      console.log("Backend Express: Received deterministic score from Python Flask server.");
      return res.json(flaskRes.data);
    } catch (err) {
      console.error("Backend Express: Python Flask server connection failed. Running Express fallback matcher...", err.message);
      
      // Fallback: use Node's own getOnetOccupationAndSkills logic to compute overlap
      const onetProfile = await getOnetOccupationAndSkills(targetTitle || personal.title || "");
      const resumeSkills = Array.isArray(resumeData.skills) ? resumeData.skills : [];
      
      const resumeTextForFallback = serializedText;
      let totalImportance = 0;
      let matchedImportance = 0;
      
      const matchedSkills = [];
      const missingSkills = [];
      const weightedBreakdown = [];
      
      let filteredSkills = onetProfile.skills.filter(sk => isSkillInJobDescription(sk.name, jobDescription));
      if (filteredSkills.length === 0) {
        filteredSkills = onetProfile.skills;
      }
      
      filteredSkills.forEach(sk => {
        const isMatched = checkSkillMatch(sk.name, resumeSkills, resumeTextForFallback);
        totalImportance += sk.importance;
        if (isMatched) {
          matchedImportance += sk.importance;
          matchedSkills.push(sk.name);
        } else {
          missingSkills.push(sk.name);
        }
        
        weightedBreakdown.push({
          name: sk.name,
          importance: sk.importance,
          matched: isMatched
        });
      });
      
      const score = Math.round((matchedImportance / (totalImportance || 1)) * 100);
      
      return res.json({
        score,
        occupationName: onetProfile.title,
        matchedSkills,
        missingSkills,
        weightedBreakdown,
        fallbackActive: true
      });
    }
  } catch (error) {
    console.error("Backend Express: Crash in /api/ats/analyze:", error);
    return res.status(500).json({ error: "Internal server error during resume analysis." });
  }
});

// Global error handler — prevents stack trace leaks in production
app.use((err, req, res, next) => {
  if (err && err.type === "entity.too.large") {
    return res.status(413).json({ error: "Request payload too large (max 256KB)." });
  }
  if (err && err.message === "Not allowed by CORS") {
    return res.status(403).json({ error: "Origin not allowed by CORS policy." });
  }
  console.error("Express unhandled error:", err?.message || err);
  return res.status(err?.status || 500).json({ error: "Internal server error." });
});

// Start listening for web requests
app.listen(PORT, () => {
  console.log(`Backend server successfully running on port ${PORT}`);
});

