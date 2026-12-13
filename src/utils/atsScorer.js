// ATS Resume Scorer Utility — Calibrated Resume Worded / Enhancv / Jobscan criteria

const ACTION_VERBS = [
  "developed", "built", "optimized", "led", "designed", "implemented", "created",
  "engineered", "architected", "reduced", "increased", "improved", "managed",
  "coordinated", "executed", "delivered", "mentored", "streamlined", "structured",
  "integrated", "pioneered", "championed", "orchestrated", "facilitated", "authored",
  "spearheaded", "launched", "automated", "accelerated", "migrated", "refactored",
  "scaled", "deployed", "constructed", "analyzed", "evaluated", "formulated",
  "established", "resolved", "eliminated", "boosted", "enhanced", "revamped",
  "transformed", "modernized", "collaborated", "directed", "drove", "founded",
  "generated", "hardened", "initiated", "instituted", "maintained", "negotiated",
  "overhauled", "planned", "produced", "programmed", "published", "rebuilt",
  "redesigned", "reengineered", "secured", "shipped", "simplified", "solved",
  "standardized", "strengthened", "supervised", "trained", "tuned", "unified",
  "upgraded", "validated", "verified", "visualized", "wrote", "achieved",
  "benchmarked", "configured", "containerized", "crafted", "cut", "debugged",
  "diagnosed", "documented", "enabled", "expanded", "extracted", "finetuned",
  "fine-tuned", "forecasted", "modeled", "monitored", "parsed", "prototyped",
  "quantified", "researched", "tested", "tracked"
];

const WEAK_STARTERS = [
  "helped", "worked on", "assisted", "responsible for", "tasked with",
  "duties included", "involved in", "participated in", "handled", "dealt with",
  "was responsible", "tried to", "used to", "did"
];

const BUZZWORDS = [
  "hardworking", "hard-working", "team player", "go-getter", "synergy",
  "self-starter", "think outside the box", "guru", "ninja", "rockstar",
  "thought leader", "dynamic", "proactive", "detail oriented", "detail-oriented",
  "fast learner", "quick learner"
];

const STOPWORDS = [
  "the", "and", "a", "an", "to", "in", "for", "of", "with", "at", "by", "on", "or", "as",
  "is", "are", "was", "were", "that", "this", "these", "it", "its", "from", "using", "into",
  "various", "our", "their", "about", "also", "who", "which", "been", "have", "has", "had",
  "can", "will", "through", "across", "within", "between", "such", "more", "than"
];

const TECH_TYPOS = {
  "reactjs": "React",
  "nodejs": "Node.js",
  "javascript": "JavaScript",
  "typescript": "TypeScript",
  "postgresql": "PostgreSQL",
  "mongodb": "MongoDB",
  "html": "HTML",
  "css": "CSS",
  "github": "GitHub",
  "linkedin": "LinkedIn",
  "mysql": "MySQL",
  "aws": "AWS",
  "api": "API",
  "apis": "APIs",
  "pytorch": "PyTorch",
  "tensorflow": "TensorFlow",
  "graphql": "GraphQL",
  "fastapi": "FastAPI",
  "nextjs": "Next.js"
};

const SYNONYMS = {
  developed: ["engineered", "implemented", "crafted", "constructed", "executed"],
  built: ["created", "designed", "authored", "produced", "assembled"],
  optimized: ["refined", "streamlined", "enhanced", "maximized", "boosted"],
  led: ["managed", "guided", "directed", "spearheaded", "steered"],
  designed: ["architected", "pioneered", "blueprinted", "conceptualized"],
  implemented: ["deployed", "executed", "realized", "conducted"],
  data: ["information", "analytics", "metrics", "datasets", "records"],
  performance: ["efficiency", "throughput", "speed", "productivity", "output"],
  project: ["initiative", "venture", "undertaking", "assignment", "program"],
  system: ["infrastructure", "architecture", "platform", "framework", "network"],
  work: ["labor", "efforts", "contributions", "tasks", "responsibilities"],
  management: ["administration", "coordination", "supervision", "oversight"],
  process: ["workflow", "procedure", "methodology", "operation"]
};

function getSynonymsFor(word) {
  if (!word) return [];
  const lower = word.toLowerCase();
  return SYNONYMS[lower] || [];
}

/**
 * Accurate quantified-impact detector.
 * Strips calendar years (1990-2039) and tech version numbers (HTML5, React 19, GPT-4, 3D, etc.)
 * so only genuine business/engineering metrics count as quantified impact.
 */
export function hasQuantifiedImpact(text) {
  if (!text || typeof text !== "string") return false;

  const cleaned = text
    // Strip calendar years (e.g. 2022, 2024, 1999)
    .replace(/\b(?:19|20)\d{2}\b/g, " ")
    // Strip tech version names (e.g. HTML5, CSS3, ES6, React 19, Python 3.11, GPT-4, Llama 3, 3D, Web3, OAuth 2.0)
    .replace(
      /\b(?:html5|css3|es6|es5|web3|vue\s*\d+|angular\s*\d+|react\s*\d+|python\s*\d+(?:\.\d+)?|node\s*\d+|java\s*\d+|gpt-?\d+(?:\.\d+)?|llama-?\d+(?:\.\d+)?|bert-?\d*|vgg\d+|resnet-?\d+|yolo\s*v?\d+|http\/?\d(?:\.\d)?|tls\s*\d(?:\.\d)?|oauth\s*\d(?:\.\d)?|ipv[46]|2d|3d|4k|v\d+(?:\.\d+)*)\b/gi,
      " "
    );

  // 1. Percentages (e.g., 40%, 12.5%, 30 percent)
  if (/\d+(?:\.\d+)?\s*(?:%|percent\b)/i.test(cleaned)) return true;

  // 2. Currency / financial figures (e.g., $50k, $1.2M, ₹10L, €200, 500 USD)
  if (/[$€£₹]\s*\d+(?:[.,]\d+)?\s*[kmbKlL]?|\b\d+(?:[.,]\d+)?\s*(?:usd|eur|inr|dollars|million|billion|thousand)\b/i.test(cleaned)) {
    return true;
  }

  // 3. Multipliers (e.g., 2x, 3.5x, 10X)
  if (/\b\d+(?:\.\d+)?\s*x\b/i.test(cleaned)) return true;

  // 4. Measurable scale/volume/time/latency units
  if (
    /\b\d+(?:,\d{3})*(?:\.\d+)?\s*\+?\s*(?:k|m|b|users?|customers?|clients?|requests?|rps|qps|queries|records?|transactions?|endpoints?|apis?|microservices?|components?|pages?|screens?|teams?|engineers?|developers?|members?|interns?|students?|projects?|hours?|days?|weeks?|months?|years?|ms|milliseconds?|seconds?|sec|minutes?|mins?|mb|gb|tb|pipelines?|tests?|bugs?|issues?|tickets?|downloads?|views?|visitors?|subscribers?|models?|datasets?|papers?|citations?|deployments?|clusters?|nodes?|services?|servers?|features?|modules?|workflows?|points?|credits?)\b/i.test(
      cleaned
    )
  ) {
    return true;
  }

  // 5. Explicit quantitative phrasing ("by 15", "over 50", "up to 30", "top 5")
  if (/\b(?:by|over|under|nearly|approximately|around|up to|more than|less than|top|across|from)\s+\d+(?:,\d{3})*(?:\.\d+)?\b/i.test(cleaned)) {
    return true;
  }

  return false;
}

/**
 * Checks whether a bullet starts with a strong action verb.
 */
function startsWithStrongVerb(text) {
  if (!text) return false;
  const firstWord = text
    .trim()
    .replace(/^[\u2022\-*•]+\s*/, "")
    .split(/\s+/)[0]
    ?.toLowerCase()
    .replace(/[^a-z-]/g, "");
  return Boolean(firstWord && ACTION_VERBS.includes(firstWord));
}

/**
 * Checks whether a bullet starts with a weak/passive phrase.
 */
function startsWithWeakPhrase(text) {
  if (!text) return false;
  const lower = text.trim().replace(/^[\u2022\-*•]+\s*/, "").toLowerCase();
  return WEAK_STARTERS.some((w) => lower.startsWith(w + " ") || lower === w);
}

// Gathers text segments with metadata to execute granular, context-aware checking
function extractTextBlocks(resumeData) {
  const personal = resumeData.personal || {};
  const experiences = resumeData.experiences || [];
  const projects = resumeData.projects || [];

  const blocks = [];
  if (personal.summary && personal.summary.trim()) {
    blocks.push({
      type: "summary",
      text: personal.summary,
      label: "Professional Summary"
    });
  }

  experiences.forEach((exp, idx) => {
    const company = exp.company?.trim() || `Company #${idx + 1}`;
    // Support both exp.description and exp.summary (deduped if identical)
    const descText = exp.description?.trim() || "";
    const sumText = exp.summary?.trim() || "";
    if (descText) {
      blocks.push({
        type: "experience",
        text: descText,
        label: `${company} description`,
        expIndex: idx,
        isDescription: true
      });
    }
    if (sumText && sumText !== descText) {
      blocks.push({
        type: "experience",
        text: sumText,
        label: `${company} summary`,
        expIndex: idx,
        isDescription: true
      });
    }
    if (Array.isArray(exp.points)) {
      exp.points.forEach((pt, ptIdx) => {
        if (pt && pt.trim()) {
          blocks.push({
            type: "experience",
            text: pt,
            label: company,
            expIndex: idx,
            pointIndex: ptIdx
          });
        }
      });
    }
  });

  projects.forEach((proj, idx) => {
    const title = proj.title?.trim() || `Project #${idx + 1}`;
    const descText = proj.description?.trim() || "";
    const sumText = proj.summary?.trim() || "";
    if (descText) {
      blocks.push({
        type: "project",
        text: descText,
        label: `${title} description`,
        projectIndex: idx,
        isDescription: true
      });
    }
    if (sumText && sumText !== descText) {
      blocks.push({
        type: "project",
        text: sumText,
        label: `${title} summary`,
        projectIndex: idx,
        isDescription: true
      });
    }
    if (Array.isArray(proj.points)) {
      proj.points.forEach((pt, ptIdx) => {
        if (pt && pt.trim()) {
          blocks.push({
            type: "project",
            text: pt,
            label: title,
            projectIndex: idx,
            pointIndex: ptIdx
          });
        }
      });
    }
  });

  return blocks;
}

function isResumeEmpty(resumeData) {
  if (!resumeData) return true;

  const personal = resumeData.personal || {};
  const skills = resumeData.skills || [];
  const education = resumeData.education || {};
  const experiences = resumeData.experiences || [];
  const projects = resumeData.projects || [];

  const hasPersonal = !!(
    personal.fullName?.trim() ||
    personal.email?.trim() ||
    personal.phone?.trim() ||
    personal.location?.trim() ||
    personal.summary?.trim() ||
    personal.linkedin?.trim() ||
    personal.github?.trim() ||
    personal.portfolio?.trim()
  );
  const hasSkills = skills.length > 0;
  const hasEducation = !!(education.college?.trim() || education.degree?.trim());
  const hasExperiences =
    experiences.length > 0 &&
    experiences.some(
      (e) =>
        e.company?.trim() ||
        e.role?.trim() ||
        e.summary?.trim() ||
        e.description?.trim() ||
        (e.points && e.points.some((p) => p?.trim()))
    );
  const hasProjects =
    projects.length > 0 &&
    projects.some(
      (p) =>
        p.title?.trim() ||
        p.technologies?.trim() ||
        p.description?.trim() ||
        p.summary?.trim() ||
        (p.points && p.points.some((pt) => pt?.trim()))
    );

  return !hasPersonal && !hasSkills && !hasEducation && !hasExperiences && !hasProjects;
}

/**
 * Returns full transparent ATS score breakdown (0–100) for general resume quality:
 * - contentScore (40%): Quantified Impact, Action Verbs, Writing Hygiene, Spelling/Capitalization
 * - sectionsScore (30%): Personal, Summary, Skills, Education, Experience & Projects
 * - formattingScore (30%): Word Count, Font Size, Line Spacing, Social Links, Email/URL quality
 */
export function calculateAtsBreakdown(resumeData) {
  if (!resumeData || isResumeEmpty(resumeData)) {
    return {
      totalScore: 0,
      contentScore: 0,
      sectionsScore: 0,
      formattingScore: 0,
      metrics: {
        wordCount: 0,
        bulletCount: 0,
        quantifiedBulletCount: 0,
        strongVerbBulletCount: 0,
        weakVerbBulletCount: 0,
        pronounCount: 0,
        buzzwordCount: 0,
        repeatedWordsCount: 0,
        spellingErrorsCount: 0
      }
    };
  }

  const personal = resumeData.personal || {};
  const skills = resumeData.skills || [];
  const education = resumeData.education || {};
  const experiences = resumeData.experiences || [];
  const projects = resumeData.projects || [];

  const textBlocks = extractTextBlocks(resumeData);
  const bulletBlocks = textBlocks.filter((b) => b.type === "experience" || b.type === "project");

  // ─── 1. CONTENT & IMPACT SCORE (40% weight, 0-100 scale) ───

  // A. Quantifying Impact (40 pts) — 60%+ quantified bullets achieves full marks (Resume Worded standard)
  let quantifiedBulletCount = 0;
  let strongVerbBulletCount = 0;
  let weakVerbBulletCount = 0;

  bulletBlocks.forEach((block) => {
    if (hasQuantifiedImpact(block.text)) quantifiedBulletCount++;
    if (startsWithStrongVerb(block.text)) strongVerbBulletCount++;
    if (startsWithWeakPhrase(block.text)) weakVerbBulletCount++;
  });

  const bulletCount = bulletBlocks.length;
  let impactPoints = 0;
  let verbPoints = 0;

  if (bulletCount > 0) {
    const quantifiedRatio = quantifiedBulletCount / bulletCount;
    // Target: >= 60% of bullets quantified for full 40 pts
    impactPoints = Math.min(40, (quantifiedRatio / 0.6) * 40);

    const strongVerbRatio = strongVerbBulletCount / bulletCount;
    const weakPenalty = Math.min(10, weakVerbBulletCount * 4);
    // Target: >= 70% of bullets start with a strong action verb for full 25 pts
    verbPoints = Math.max(0, Math.min(25, (strongVerbRatio / 0.7) * 25) - weakPenalty);
  }

  // B. Writing Hygiene: Pronouns, Buzzwords, Repetition (20 pts)
  const wordCounts = {};
  let pronounCount = 0;
  let buzzwordCount = 0;
  const foundBuzzwords = new Set();

  textBlocks.forEach((block) => {
    const lower = block.text.toLowerCase();
    // First-person pronouns (ATS / professional style check)
    const pronounMatches = lower.match(/\b(?:i|me|my|myself|we|our|ours)\b/g);
    if (pronounMatches) pronounCount += pronounMatches.length;

    // Clichés / buzzwords
    BUZZWORDS.forEach((bw) => {
      if (lower.includes(bw) && !foundBuzzwords.has(bw)) {
        foundBuzzwords.add(bw);
        buzzwordCount++;
      }
    });

    // Repetition
    const words = lower.replace(/[^a-z\s-]/g, "").split(/\s+/);
    words.forEach((w) => {
      if (w.length < 4 || STOPWORDS.includes(w)) return;
      wordCounts[w] = (wordCounts[w] || 0) + 1;
    });
  });

  const repeatedWordsCount = Object.values(wordCounts).filter((c) => c >= 4).length;
  const hygieneDeduction = Math.min(
    20,
    repeatedWordsCount * 4 + Math.min(8, pronounCount * 2) + Math.min(8, buzzwordCount * 4)
  );
  const hygienePoints = Math.max(0, 20 - hygieneDeduction);

  // C. Spelling, Double-words & Tech Capitalization (15 pts)
  let spellingErrorsCount = 0;
  const checkedTech = new Set();
  textBlocks.forEach((block) => {
    if (block.text.includes("  ")) spellingErrorsCount++;
    const doubleWordRegex = /\b(\w+)\s+\1\b/gi;
    if (doubleWordRegex.test(block.text)) spellingErrorsCount++;

    const words = block.text.split(/[\s,./()]+/).filter(Boolean);
    words.forEach((w) => {
      const lower = w.toLowerCase();
      if (TECH_TYPOS[lower] && TECH_TYPOS[lower] !== w && !checkedTech.has(lower)) {
        spellingErrorsCount++;
        checkedTech.add(lower);
      }
    });
  });
  const spellingPoints = Math.max(0, 15 - Math.min(15, spellingErrorsCount * 5));

  const rawContentScore = Math.max(0, Math.min(100, impactPoints + verbPoints + hygienePoints + spellingPoints));

  // Scale content score by presence of actual text so empty/tiny drafts don't get inflated marks
  let wordCount = 0;
  textBlocks.forEach((b) => {
    wordCount += b.text.trim().split(/\s+/).filter(Boolean).length;
  });
  const totalBlocks = textBlocks.length;
  const contentCompleteness = Math.min(1.0, (totalBlocks / 6) * 0.5 + (wordCount / 250) * 0.5);
  const contentScore = Math.round(rawContentScore * contentCompleteness);

  // ─── 2. SECTIONS COMPLETENESS SCORE (30% weight, 0-100 scale) ───
  let sectionsCount = 0;
  const maxSections = 5;

  // Section 1: Personal details completeness
  let personalCount = 0;
  if (personal.fullName?.trim()) personalCount++;
  if (personal.email?.trim() && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(personal.email.trim())) personalCount++;
  if (personal.phone?.trim()) personalCount++;
  if (personal.location?.trim()) personalCount++;
  sectionsCount += personalCount / 4;

  // Section 2: Professional Summary completeness (120+ chars for full credit)
  if (personal.summary?.trim()) {
    sectionsCount += Math.min(1.0, personal.summary.trim().length / 120);
  }

  // Section 3: Skills completeness (8+ skills for full credit)
  if (skills.length > 0) {
    sectionsCount += Math.min(1.0, skills.length / 8);
  }

  // Section 4: Education completeness
  let eduCount = 0;
  if (education.college?.trim()) eduCount++;
  if (education.degree?.trim()) eduCount++;
  sectionsCount += eduCount / 2;

  // Section 5: Experience and Projects completeness
  const expCount = experiences.filter((e) => e.company?.trim() || e.role?.trim()).length;
  const projCount = projects.filter((p) => p.title?.trim()).length;
  sectionsCount += Math.min(1.0, expCount * 0.5 + projCount * 0.5);

  const sectionsScore = Math.round((sectionsCount / maxSections) * 100);

  // ─── 3. ATS FORMATTING & ESSENTIALS SCORE (30% weight, 0-100 scale) ───
  let essentialsCount = 0;
  const maxEssentials = 4;

  // Social Links
  let socialPoints = 0;
  if (personal.linkedin?.trim()) socialPoints += 0.5;
  if (personal.github?.trim() || personal.portfolio?.trim()) socialPoints += 0.5;
  essentialsCount += socialPoints;

  // Word Count Range (ideal 280 - 750 words for 1-page ATS resume)
  if (wordCount > 0) {
    if (wordCount >= 280 && wordCount <= 750) {
      essentialsCount += 1.0;
    } else if (wordCount < 280) {
      essentialsCount += wordCount / 280;
    } else {
      essentialsCount += Math.max(0.2, 1.0 - (wordCount - 750) / 750);
    }
  }

  // Layout parameters scaled by content presence to prevent free points on sparse resumes
  const layoutScale = Math.min(1.0, wordCount / 120);

  const fontSize = parseInt(resumeData.fontSettings?.size || "10", 10);
  if (fontSize >= 9 && fontSize <= 12) {
    essentialsCount += 1.0 * layoutScale;
  }

  const lineSpacing = resumeData.layoutSettings?.lineSpacing ?? 4;
  if (lineSpacing >= 2 && lineSpacing <= 8) {
    essentialsCount += 1.0 * layoutScale;
  }

  const formattingScore = Math.round((essentialsCount / maxEssentials) * 100);

  const totalScore = Math.min(
    100,
    Math.round(contentScore * 0.4 + sectionsScore * 0.3 + formattingScore * 0.3)
  );

  return {
    totalScore,
    contentScore,
    sectionsScore,
    formattingScore,
    metrics: {
      wordCount,
      bulletCount,
      quantifiedBulletCount,
      strongVerbBulletCount,
      weakVerbBulletCount,
      pronounCount,
      buzzwordCount,
      repeatedWordsCount,
      spellingErrorsCount
    }
  };
}

export function calculateAtsScore(resumeData) {
  return calculateAtsBreakdown(resumeData).totalScore;
}

export function getAtsSuggestions(resumeData) {
  if (!resumeData) return [];

  const personal = resumeData.personal || {};
  const skills = resumeData.skills || [];
  const education = resumeData.education || {};
  const experiences = resumeData.experiences || [];
  const projects = resumeData.projects || [];

  const suggestions = [];
  const textBlocks = extractTextBlocks(resumeData);
  const bulletBlocks = textBlocks.filter((b) => b.type === "experience" || b.type === "project");

  // ─── 1. CONTENT SUGGESTIONS ───

  // A. Quantifying Impact Check (using accurate metric detector)
  const nonQuantifiedBlocks = bulletBlocks.filter((block) => !hasQuantifiedImpact(block.text));

  if (nonQuantifiedBlocks.length > 0) {
    nonQuantifiedBlocks.slice(0, 2).forEach((block, idx) => {
      const truncated = block.text.length > 55 ? block.text.substring(0, 52) + "..." : block.text;
      suggestions.push({
        id: `quantify_impact_${idx}`,
        text: `Under "${block.label}", bullet lacks measurable impact: "${truncated}". Add a %, dollar value, multiplier (e.g. 2x), or scale metric.`,
        impact: "High",
        type: "Content",
        blockText: block.text,
        blockType: block.type,
        expIndex: block.expIndex,
        projectIndex: block.projectIndex,
        pointIndex: block.pointIndex,
        isDescription: block.isDescription
      });
    });
    if (nonQuantifiedBlocks.length > 2) {
      suggestions.push({
        id: "quantify_impact_more",
        text: `And ${nonQuantifiedBlocks.length - 2} other bullet point(s) lack quantifiable metrics. Aim for at least 60% of bullets to show measurable results.`,
        impact: "Medium",
        type: "Content"
      });
    }
  }

  // B. Weak / Passive Verb Check
  const weakBlocks = bulletBlocks.filter((b) => startsWithWeakPhrase(b.text));
  if (weakBlocks.length > 0) {
    const sample = weakBlocks[0].text.length > 50 ? weakBlocks[0].text.substring(0, 47) + "..." : weakBlocks[0].text;
    suggestions.push({
      id: "content_weak_verbs",
      text: `Found ${weakBlocks.length} bullet(s) starting with weak/passive phrasing (e.g. "${sample}"). Replace with strong action verbs like "Architected", "Optimized", or "Delivered".`,
      impact: "High",
      type: "Content"
    });
  }

  // C. Strong Action Verb Ratio
  const strongVerbCount = bulletBlocks.filter((b) => startsWithStrongVerb(b.text)).length;
  if (bulletBlocks.length >= 3 && strongVerbCount / bulletBlocks.length < 0.6) {
    suggestions.push({
      id: "ess_verbs_low",
      text: `Only ${strongVerbCount}/${bulletBlocks.length} bullets start with a strong action verb. Begin each bullet with an active past-tense verb (e.g. Engineered, Automated, Scaled).`,
      impact: "Medium",
      type: "Content"
    });
  }

  // D. First-Person Pronouns Check
  let pronounCount = 0;
  textBlocks.forEach((block) => {
    const matches = block.text.toLowerCase().match(/\b(?:i|me|my|myself|we|our|ours)\b/g);
    if (matches) pronounCount += matches.length;
  });
  if (pronounCount > 0) {
    suggestions.push({
      id: "content_pronouns",
      text: `Remove first-person pronouns ("I", "my", "we") found ${pronounCount} time(s). ATS-standard resumes use implied first-person phrasing.`,
      impact: "Medium",
      type: "Content"
    });
  }

  // E. Buzzwords / Clichés Check
  const foundBuzzwords = new Set();
  textBlocks.forEach((block) => {
    const lower = block.text.toLowerCase();
    BUZZWORDS.forEach((bw) => {
      if (lower.includes(bw)) foundBuzzwords.add(bw);
    });
  });
  if (foundBuzzwords.size > 0) {
    suggestions.push({
      id: "content_buzzwords",
      text: `Replace generic buzzwords (${Array.from(foundBuzzwords).slice(0, 3).map((b) => `"${b}"`).join(", ")}) with concrete skills or measurable outcomes.`,
      impact: "Low",
      type: "Content"
    });
  }

  // F. Repetition Check
  const wordCounts = {};
  textBlocks.forEach((block) => {
    const words = block.text.toLowerCase().replace(/[^a-z\s-]/g, "").split(/\s+/);
    words.forEach((w) => {
      if (w.length < 4 || STOPWORDS.includes(w)) return;
      wordCounts[w] = (wordCounts[w] || 0) + 1;
    });
  });

  const repeatedWords = Object.entries(wordCounts)
    .filter((entry) => entry[1] >= 4)
    .sort((a, b) => b[1] - a[1]);

  if (repeatedWords.length > 0) {
    repeatedWords.slice(0, 2).forEach(([word, count]) => {
      suggestions.push({
        id: `repetition_${word}`,
        text: `The word "${word}" is repeated ${count} times. Vary your vocabulary with synonyms (e.g. built, engineered, orchestrated).`,
        impact: "Low",
        type: "Content",
        word: word,
        synonyms: getSynonymsFor(word)
      });
    });
  }

  // G. Spelling, Capitalization & Typos Check
  const doubleWordTypos = [];
  const techCapitalTypos = [];
  let hasDoubleSpaces = false;

  textBlocks.forEach((block) => {
    if (block.text.includes("  ")) {
      hasDoubleSpaces = true;
    }
    const doubleWordRegex = /\b(\w+)\s+\1\b/gi;
    let match;
    while ((match = doubleWordRegex.exec(block.text)) !== null) {
      doubleWordTypos.push(`"${match[0]}"`);
    }

    const words = block.text.split(/[\s,./()]+/).filter(Boolean);
    words.forEach((w) => {
      const lower = w.toLowerCase();
      if (TECH_TYPOS[lower] && TECH_TYPOS[lower] !== w) {
        techCapitalTypos.push(`"${w}" (should be "${TECH_TYPOS[lower]}")`);
      }
    });
  });

  if (hasDoubleSpaces) {
    suggestions.push({
      id: "spelling_double_spaces",
      text: "Remove double spaces found in your descriptions to maintain clean spacing.",
      impact: "Low",
      type: "Content",
      fixType: "double_spaces"
    });
  }
  if (doubleWordTypos.length > 0) {
    suggestions.push({
      id: "spelling_double_words",
      text: `Remove duplicated adjacent words: ${Array.from(new Set(doubleWordTypos)).slice(0, 2).join(", ")}.`,
      impact: "High",
      type: "Content",
      fixType: "double_words"
    });
  }
  if (techCapitalTypos.length > 0) {
    const uniqueCapitalTypos = Array.from(new Set(techCapitalTypos));
    suggestions.push({
      id: "spelling_tech_capitalization",
      text: `Use standard capitalization: ${uniqueCapitalTypos.slice(0, 3).join(", ")}.`,
      impact: "Medium",
      type: "Content",
      fixType: "tech_capitalization",
      typos: uniqueCapitalTypos.map((t) => t.match(/"([^"]+)"/)?.[1] || t)
    });
  }

  // ─── 2. SECTIONS SUGGESTIONS ───
  if (!personal.fullName) {
    suggestions.push({
      id: "sec_name",
      text: "Essential Section missing: Your full name.",
      impact: "High",
      type: "Sections",
      targetStep: 0
    });
  }
  if (!personal.email) {
    suggestions.push({
      id: "sec_email",
      text: "Essential Section missing: A professional email address.",
      impact: "High",
      type: "Sections",
      targetStep: 0
    });
  } else {
    const unprofessionalKeywords = [
      "cool", "sexy", "gamer", "boy", "girl", "love", "king", "queen",
      "boss", "devil", "angel", "sweet", "hot", "cute", "magic", "rockstar", "ninja", "hacker"
    ];
    const lowerEmail = personal.email.toLowerCase();
    const hasUnprofessionalWord = unprofessionalKeywords.some((keyword) => lowerEmail.includes(keyword));
    if (hasUnprofessionalWord) {
      suggestions.push({
        id: "ess_email_professional",
        text: `Your email address "${personal.email}" contains informal/slang keywords. Use a clean, name-based email address.`,
        impact: "Medium",
        type: "ATS Essentials",
        targetStep: 0
      });
    }
  }
  if (!personal.phone || !personal.location) {
    suggestions.push({
      id: "sec_contact",
      text: "Essential Section incomplete: Add both phone number and location.",
      impact: "Medium",
      type: "Sections",
      targetStep: 0
    });
  }
  if (!personal.summary || personal.summary.trim().length < 50) {
    suggestions.push({
      id: "sec_summary",
      text: "Essential Section missing or too brief: Add a 2–3 sentence professional summary (50+ characters).",
      impact: "High",
      type: "Sections",
      targetStep: 0
    });
  }
  if (skills.length === 0) {
    suggestions.push({
      id: "sec_skills",
      text: "Essential Section missing: Technical skills keywords list.",
      impact: "High",
      type: "Sections",
      targetStep: 1
    });
  } else if (skills.length < 6) {
    suggestions.push({
      id: "sec_skills_low",
      text: `Skills section is brief (${skills.length} added). Add at least 6–8 relevant keywords for stronger ATS matching.`,
      impact: "Medium",
      type: "Sections",
      targetStep: 1
    });
  }
  if (!education.college || !education.degree) {
    suggestions.push({
      id: "sec_education",
      text: "Essential Section missing: College/Institution and degree.",
      impact: "High",
      type: "Sections",
      targetStep: 2
    });
  }
  if (experiences.length === 0 && projects.length === 0) {
    suggestions.push({
      id: "sec_experience",
      text: "Essential Section missing: Add Work Experience or Projects to demonstrate hands-on impact.",
      impact: "High",
      type: "Sections",
      targetStep: 3
    });
  }

  // ─── 3. ATS ESSENTIALS SUGGESTIONS ───
  if (!personal.linkedin) {
    suggestions.push({
      id: "ess_linkedin",
      text: "Include your LinkedIn URL in the header for quick recruiter profile review.",
      impact: "Medium",
      type: "ATS Essentials",
      targetStep: 0
    });
  }
  if (!personal.github && !personal.portfolio) {
    suggestions.push({
      id: "ess_portfolio",
      text: "Provide a GitHub or Portfolio URL to showcase project code and live samples.",
      impact: "Medium",
      type: "ATS Essentials",
      targetStep: 0
    });
  }

  const checkFullLink = (url, name) => {
    if (url && !url.startsWith("http://") && !url.startsWith("https://")) {
      suggestions.push({
        id: `ess_fulllink_${name.toLowerCase()}`,
        text: `Use a complete URL for your ${name} link (starting with https://) so ATS parsers recognize it.`,
        impact: "Low",
        type: "ATS Essentials",
        targetStep: 0
      });
    }
  };
  if (personal.linkedin) checkFullLink(personal.linkedin, "LinkedIn");
  if (personal.github) checkFullLink(personal.github, "GitHub");
  if (personal.portfolio) checkFullLink(personal.portfolio, "Portfolio");

  let wordCount = 0;
  textBlocks.forEach((b) => {
    wordCount += b.text.trim().split(/\s+/).filter(Boolean).length;
  });
  if (wordCount > 0 && wordCount < 280) {
    suggestions.push({
      id: "ess_wordcount_short",
      text: `Word count is low (${wordCount} words). Expand descriptions to 280–750 words to provide enough ATS keyword context.`,
      impact: "High",
      type: "ATS Essentials"
    });
  } else if (wordCount > 750) {
    suggestions.push({
      id: "ess_wordcount_long",
      text: `Word count is high (${wordCount} words). Condense bullet points to keep a crisp 1-page layout (<750 words).`,
      impact: "Medium",
      type: "ATS Essentials"
    });
  }

  const fontSize = parseInt(resumeData.fontSettings?.size || "10", 10);
  if (fontSize < 9 || fontSize > 12) {
    suggestions.push({
      id: "ess_fontsize",
      text: `Adjust font size settings (current: ${fontSize}pt). Standard ATS range is 9pt to 12pt.`,
      impact: "Low",
      type: "ATS Essentials"
    });
  }

  const lineSpacing = resumeData.layoutSettings?.lineSpacing ?? 4;
  if (lineSpacing < 2 || lineSpacing > 8) {
    suggestions.push({
      id: "ess_linespacing",
      text: `Line spacing is non-standard (${lineSpacing}px). Set between 2px and 8px.`,
      impact: "Low",
      type: "ATS Essentials"
    });
  }

  return suggestions;
}
