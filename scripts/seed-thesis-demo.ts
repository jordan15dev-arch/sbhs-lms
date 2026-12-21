// Thesis demonstration dataset seed (Grade 10, Junior High workflow).
//
// Creates ONE admin, ONE approved teacher, and FIVE approved students with
// distinct progress scenarios across Mathematics 10, Science 10, and
// English 10 (18 modules x 3 terms, six CurriculumSlot components per
// module, one TERM examination per term). Completion and examination
// eligibility are earned through ordinary LessonProgress/Submission rows
// and verified against src/lib/lms/curriculum.ts rules
// (curriculumProgress + examEligibility) — no eligibility flags are faked.
// Teacher/enrollment approvals run through reviewAccess so AuditEvent
// history matches the app's authorization rules, and repeat executions
// never rewrite existing assessment deadlines or progress/submissions.
//
// SAFETY
// - Dry-run is the default. Writes require --execute.
// - Credentials come only from a private file (DEMO_CREDENTIALS_FILE or
//   --credentials=<path>) that must live OUTSIDE this repository. Generated
//   passwords are never committed and never printed by this script.
// - Loopback/demo/test databases may be seeded with --execute. Any other
//   target (e.g. db.prisma.io production) additionally requires
//   --production AND env SBHS_DEMO_SEED_CONFIRM=YES-PRODUCTION.
// - Idempotent and preserve-first: re-runs upsert demo entities by natural
//   key and never overwrite existing progress/submissions or non-demo rows.
//   Subjects are matched by (title, demo teacher) only; an existing subject
//   owned by another teacher is never modified or re-flagged.
//
// Usage:
//   DEMO_CREDENTIALS_FILE=<private file outside repo> npx tsx scripts/seed-thesis-demo.ts            (dry-run)
//   DEMO_CREDENTIALS_FILE=<private file> DATABASE_URL=<disposable> npx tsx scripts/seed-thesis-demo.ts --execute
//   DEMO_CREDENTIALS_FILE=<private file> DATABASE_URL=<disposable> npx tsx scripts/seed-thesis-demo.ts --verify-only
import "dotenv/config";

import { randomUUID } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { hashPassword } from "better-auth/crypto";

import { reviewAccess } from "@/lib/lms/access-review";
import { assertNotStarted, CurriculumError, curriculumProgress, examEligibility } from "@/lib/lms/curriculum";
import { prisma } from "@/server/db/prisma";

type TermKey = "PRELIM" | "MIDTERM" | "FINALS";
type CredAccount = {
  role: "admin" | "teacher" | "student";
  name: string;
  email: string;
  username: string;
  password: string;
  scenario?: string;
};

const TERMS: TermKey[] = ["PRELIM", "MIDTERM", "FINALS"];
const DEMO_EMAIL_SUFFIX = "@thesis-demo.sbhslms.online";
const NOW = new Date();
const DAY = 24 * 60 * 60 * 1000;
const daysFromNow = (d: number) => new Date(NOW.getTime() + d * DAY);

// ---------------------------------------------------------------------------
// Demo curriculum content (fictional sample material, Grade 10 level).
// ---------------------------------------------------------------------------

type SubjectDef = {
  key: string;
  title: string;
  description: string;
  flavor: string;
  topics: Record<TermKey, string[]>;
};

const SUBJECTS: SubjectDef[] = [
  {
    key: "MATH",
    title: "Mathematics 10",
    description:
      "Grade 10 mathematics: algebra, variation, geometry, trigonometry, and statistics with worked examples. Thesis demonstration subject.",
    flavor: "In mathematics, every claim must be justified by a definition, a postulate, or a previous result.",
    topics: {
      PRELIM: [
        "Number Patterns and Sequences", "Polynomials", "Polynomial Identities and Factoring",
        "Quadratic Equations", "Quadratic Inequalities", "Quadratic Functions",
        "Rational Expressions", "Rational Equations and Inequalities", "Radical Expressions",
        "Systems of Linear Equations", "Systems of Inequalities", "Linear Equations in Two Variables",
        "Functions and Relations", "Direct and Inverse Variation", "Joint and Combined Variation",
        "Similarity and Triangle Congruence", "Angle Theorems and Parallel Lines", "Reading Graphs Critically",
      ],
      MIDTERM: [
        "Trigonometric Ratios", "Angles of Elevation and Depression", "Bearings and Navigation",
        "The Law of Sines", "The Law of Cosines", "Vectors in the Plane",
        "Distance Formula in Coordinates", "Midpoint of a Segment", "Equations of Circles",
        "Lines and Circles", "Permutations", "Combinations",
        "Probability of Simple Events", "Compound Events", "Measures of Central Tendency",
        "Measures of Dispersion", "Sampling Methods", "Interpreting Statistical Reports",
      ],
      FINALS: [
        "Systems of Nonlinear Equations", "Polynomial Functions and Their Graphs", "Exponential Relations",
        "Arithmetic Sequences and Series", "Geometric Sequences and Series", "Introduction to Mathematical Induction",
        "Conic Sections: The Parabola", "Conic Sections: The Ellipse", "Conic Sections: The Hyperbola",
        "Logic and Conditional Statements", "Postulates and Theorems", "Proving Triangle Congruence",
        "Quadrilaterals", "Polygons and Angle Sums", "Circles: Arcs and Angles",
        "Surface Area of Solids", "Volume of Solids", "Transformational Geometry",
      ],
    },
  },
  {
    key: "SCIENCE",
    title: "Science 10",
    description:
      "Grade 10 science: matter, energy, living systems, Earth science, and scientific inquiry with a laboratory focus. Thesis demonstration subject.",
    flavor: "In science, claims must survive observation, measurement, and a fair test against a control.",
    topics: {
      PRELIM: [
        "Scientific Method and Laboratory Safety", "Matter: States and Changes", "Mixtures and Solutions",
        "Atoms and the Periodic Table", "Ionic Bonding", "Covalent Bonding",
        "Chemical Reactions and Balancing Equations", "Acids, Bases, and Salts", "Energy Forms and Transfer",
        "Heat and Temperature", "Sound Waves", "Light: Reflection",
        "Refraction and Lenses", "Electricity and Circuits", "Magnetism and Electromagnetism",
        "Waves in Everyday Life", "Earth's Layers and Plate Tectonics", "Weather and Climate Patterns",
      ],
      MIDTERM: [
        "Cells: Structure and Function", "Cell Division", "Photosynthesis",
        "Cellular Respiration", "Ecosystems and Food Webs", "Biodiversity and Adaptation",
        "Reproduction in Plants", "Human Body Systems Overview", "The Circulatory System",
        "The Respiratory System", "The Nervous System", "The Endocrine System",
        "The Digestive System", "Skeletal and Muscular Systems", "Heredity and Traits",
        "DNA and Replication", "Mendelian Genetics", "Biotechnology Basics",
      ],
      FINALS: [
        "Earth History and Geological Time", "Fossils and Evidence for Evolution", "Natural Selection",
        "Speciation", "Motion in Coordinates", "Newton's Laws in Daily Life",
        "Momentum and Impulse", "Work, Energy, and Power", "Simple Machines",
        "Fluid Pressure", "Renewable Energy Sources", "Nonrenewable Resources",
        "Climate Change Mitigation", "Waste Management and Recycling", "Water Conservation",
        "Air Quality and Pollution", "Disaster Preparedness", "Science and Society Project",
      ],
    },
  },
  {
    key: "ENGLISH",
    title: "English 10",
    description:
      "Grade 10 English: reading comprehension, grammar in context, writing across genres, and research skills. Thesis demonstration subject.",
    flavor: "In English, a strong claim needs textual evidence, precise language, and a clear structure.",
    topics: {
      PRELIM: [
        "Reading Strategies and Comprehension", "Philippine Literature: Short Stories", "Author's Purpose and Tone",
        "Clauses and Sentence Structure", "Subject-Verb Agreement", "Verb Tenses in Context",
        "Modals and Conditionals", "Active and Passive Voice", "Parallelism and Coordination",
        "Vocabulary in Context", "Note-Taking and Summarizing", "Paraphrasing and Quoting",
        "Editorial Writing", "Speech Writing Basics", "Formal Letters",
        "Listening to Announcements", "Interpreting Infographics", "Portfolio Review and Reflection",
      ],
      MIDTERM: [
        "World Literature: Short Fiction", "Poetry and Figurative Language", "Drama and One-Act Plays",
        "Persuasive Essays", "Arguments and Evidence", "Fallacies to Avoid",
        "Technical Writing Basics", "Business Correspondence", "Résumé and Application Letters",
        "Job Interview Skills", "Broadcast Media Literacy", "Responsible Social Media Posting",
        "Research Questions and Sources", "Evaluating Online Sources", "Describing Charts and Graphs",
        "Oral Reporting Skills", "Debate Fundamentals", "Midyear Portfolio Review",
      ],
      FINALS: [
        "Philippine Literature: Poetry", "Novels and Long Fiction (Excerpts)", "Mythology Across Cultures",
        "Introduction to Literary Criticism", "Comparative Reading", "Academic Writing",
        "Research Paper Structure", "Abstracts and Citations", "Reviews and Critiques",
        "Technical Reports", "Multimedia Presentations", "Storytelling and Narrative Writing",
        "Spoken Poetry Performance", "Campaign Speeches", "Advocacy Writing",
        "Community Literacy Projects", "Portfolio Exhibition", "Year-End Reflection and Showcase",
      ],
    },
  },
];

const SCORE_PCT = [92, 85, 78, 95, 88, 81, 90, 84, 76, 93, 87, 82, 79, 91, 86, 89, 83, 94];

function lessonContent(kind: string, subject: SubjectDef, topic: string): string {
  if (kind === "LEARNING_MATERIAL") {
    return `# ${topic}\n\n${subject.flavor}\n\n## Key ideas\n\n- Define the central terms in your own words and give one example heard in class.\n- Work through the guided example slowly; annotate each step with the rule you used.\n- Note the most common mistake learners make in this topic and how to avoid it.\n\n**Try it:** complete the short practice set in your notebook before moving on.`;
  }
  if (kind === "ANALYSIS_APPLICATION") {
    return `# ${topic} — Analysis and Application\n\nApply the ideas from this module to a realistic situation.\n\n1. Read the scenario carefully and underline the given information.\n2. Decide which concept or procedure fits, and state why.\n3. Solve step by step, checking units and signs as you go.\n4. Interpret your answer: does it make sense in the scenario?\n\n**Common trap:** rushing to compute before identifying what is asked. Slow down and plan first.`;
  }
  return `# ${topic} — Generalization\n\nSummarize this module in your own words.\n\n- What are the three most important ideas?\n- How is this topic connected to the previous modules?\n- Where might you use this outside the classroom?\n\nWrite a five-sentence synthesis in your notebook. Be ready to share one insight with a partner.`;
}

function activityInstructions(topic: string): string {
  return `Complete the ${topic} activity in class or at home, following your teacher's instructions. Show your work and explain your reasoning briefly.`;
}
function quizInstructions(topic: string): string {
  return `Answer the ${topic} evaluation quiz honestly and independently. 5-10 items, closed book unless your teacher says otherwise.`;
}
function assignmentInstructions(topic: string): string {
  return `Submit your ${topic} assignment on or before the deadline. Include your name, section, and a short reflection (3-5 sentences) at the end.`;
}
function submissionContent(title: string): string {
  return `Submitted work for "${title}". I answered each item in order, showed my steps, and checked my work before submitting.`;
}
function gradedFeedback(index: number): string {
  const notes = [
    "Clear and complete work. Keep showing your steps just like this.",
    "Good reasoning. Next time state your givens explicitly before solving.",
    "Strong effort. Watch sign errors in the final step.",
    "Well organized. A short conclusion sentence would strengthen this further.",
    "Accurate and neat. Try to add one real-world example next time.",
  ];
  return notes[index % notes.length];
}

// ---------------------------------------------------------------------------
// Safety guards and credential loading.
// ---------------------------------------------------------------------------

function parseArgs() {
  const args = process.argv.slice(2);
  const get = (prefix: string) => args.find((a) => a.startsWith(prefix))?.slice(prefix.length);
  return {
    execute: args.includes("--execute") || args.includes("--production"),
    production: args.includes("--production"),
    verifyOnly: args.includes("--verify-only"),
    credentialsPath: get("--credentials=") ?? process.env.DEMO_CREDENTIALS_FILE,
  };
}

function describeTarget(raw: string) {
  const url = new URL(raw);
  const isLoopback = ["localhost", "127.0.0.1", "::1"].includes(url.hostname);
  const disposableName = /(demo|test|local|phase5)/i.test(url.pathname);
  return {
    host: url.hostname,
    port: url.port || "(default)",
    database: url.pathname.replace(/^\//, ""),
    disposable: isLoopback || disposableName,
  };
}

function loadCredentials(pathArg: string | undefined): CredAccount[] {
  if (!pathArg) {
    console.error("Refusing: set DEMO_CREDENTIALS_FILE (or --credentials=<path>) to a private file OUTSIDE the repository.");
    process.exit(2);
  }
  const resolved = resolve(pathArg);
  const repoRoot = resolve(process.cwd());
  if (resolved === repoRoot || resolved.startsWith(repoRoot + "\\") || resolved.startsWith(repoRoot + "/")) {
    console.error(`Refusing: credentials file must live outside the repository (got ${resolved}).`);
    process.exit(2);
  }
  if (!existsSync(resolved)) {
    console.error(`Refusing: credentials file not found: ${resolved}`);
    process.exit(2);
  }
  let parsed: { accounts?: CredAccount[] };
  try {
    parsed = JSON.parse(readFileSync(resolved, "utf8"));
  } catch {
    console.error("Refusing: credentials file is not valid JSON.");
    process.exit(2);
  }
  const accounts = parsed.accounts ?? [];
  const roles = accounts.map((a) => a.role);
  const valid =
    accounts.length === 7 &&
    roles.filter((r) => r === "admin").length === 1 &&
    roles.filter((r) => r === "teacher").length === 1 &&
    roles.filter((r) => r === "student").length === 5 &&
    accounts.every(
      (a) =>
        a.email.endsWith(DEMO_EMAIL_SUFFIX) &&
        typeof a.password === "string" &&
        a.password.length >= 12 &&
        a.username.length > 0 &&
        a.name.length > 0,
    );
  if (!valid) {
    console.error("Refusing: credentials file must contain exactly 1 admin, 1 teacher, 5 students, demo-domain emails, passwords >= 12 chars.");
    process.exit(2);
  }
  return accounts;
}

// ---------------------------------------------------------------------------
// Seeding helpers (all upserts; existing progress/submissions preserved).
// ---------------------------------------------------------------------------

async function upsertDemoUser(acct: CredAccount) {
  const user = await prisma.user.upsert({
    where: { email: acct.email },
    create: {
      id: randomUUID(),
      name: acct.name,
      email: acct.email,
      username: acct.username,
      emailVerified: true,
      role: acct.role,
      // Teachers start PENDING and are approved through reviewAccess below
      // (audited), exactly like a self-service teacher request. Re-runs
      // never touch teacherReview here, so an existing decision stands.
      teacherReview: acct.role === "teacher" ? "PENDING" : null,
    },
    update: {
      name: acct.name,
      username: acct.username,
      emailVerified: true,
      role: acct.role,
    },
  });
  const passwordHash = await hashPassword(acct.password);
  const credential = await prisma.account.findFirst({
    where: { userId: user.id, providerId: "credential" },
  });
  if (credential) {
    await prisma.account.update({ where: { id: credential.id }, data: { password: passwordHash } });
  } else {
    await prisma.account.create({
      data: { id: randomUUID(), accountId: user.id, providerId: "credential", userId: user.id, password: passwordHash },
    });
  }
  return user;
}

async function ensureDemoSubject(teacherId: string, def: SubjectDef) {
  const grade = await prisma.gradeLevel.findUniqueOrThrow({ where: { code: "GRADE_10" } });
  const definition = await prisma.subjectDefinition.findFirst({
    where: { title: def.title, gradeLevelId: grade.id },
  }) ?? await prisma.subjectDefinition.create({
    data: { title: def.title, description: def.description, gradeLevelId: grade.id },
  });
  const existing = await prisma.subject.findFirst({ where: { title: def.title, teacherId } });
  if (existing) {
    return prisma.subject.update({
      where: { id: existing.id },
      data: { description: def.description, published: true, juniorHighWorkflow: true, subjectDefinitionId: definition.id },
    });
  }
  return prisma.subject.create({
    data: {
      title: def.title,
      description: def.description,
      published: true,
      juniorHighWorkflow: true,
      teacherId,
      subjectDefinitionId: definition.id,
    },
  });
}

const EXAM_PLAN: Record<TermKey, { dueDays: number; acceptDays: number; opensAt: Date | null }> = {
  PRELIM: { dueDays: 14, acceptDays: 21, opensAt: daysFromNow(-2) },
  MIDTERM: { dueDays: 45, acceptDays: 52, opensAt: null },
  FINALS: { dueDays: 75, acceptDays: 82, opensAt: daysFromNow(30) },
};

async function ensureDemoTerm(subjectId: string, term: TermKey) {
  const row = await prisma.subjectTerm.upsert({
    where: { subjectId_term: { subjectId, term } },
    create: {
      subjectId,
      term,
      curriculumReadyAt: NOW,
      examOpensAt: EXAM_PLAN[term].opensAt,
    },
    update: {},
  });
  // Demo-owned term created earlier without confirmation (e.g. backfill):
  // confirm it the same way the teacher "confirm" curriculum action would,
  // provided no student exam work exists yet.
  if (!row.curriculumReadyAt) {
    const started = await prisma.submission.findFirst({
      where: { assessment: { subjectTermId: row.id, scope: "TERM" } },
      select: { id: true },
    });
    if (!started) {
      return prisma.subjectTerm.update({ where: { id: row.id }, data: { curriculumReadyAt: NOW } });
    }
  }
  return row;
}

async function ensureLesson(moduleId: string, position: number, title: string, content: string) {
  const existing = await prisma.lesson.findFirst({ where: { moduleId, position } });
  if (existing) {
    return prisma.lesson.update({ where: { id: existing.id }, data: { title, content } });
  }
  return prisma.lesson.create({ data: { moduleId, position, title, content } });
}

async function ensureModuleAssessment(input: {
  subjectTermId: string; moduleId: string; type: "ACTIVITY" | "QUIZ" | "ASSIGNMENT";
  title: string; instructions: string; maxScore: number; position: number; dueAt: Date;
}) {
  const where = {
    subjectTermId: input.subjectTermId, moduleId: input.moduleId,
    scope: "MODULE" as const, type: input.type, title: input.title,
  };
  const existing = await prisma.assessment.findFirst({ where });
  // Create-only: repeat executions must never shift deadlines or rewrite
  // content that presenters/teachers may have adjusted in the app.
  if (existing) return existing;
  const data = {
    instructions: input.instructions, maxScore: input.maxScore,
    position: input.position, dueAt: input.dueAt, acceptUntil: null,
  };
  return prisma.assessment.create({ data: { ...where, lessonId: null, ...data } });
}

async function ensureTermExam(subjectTermId: string, term: TermKey, subjectTitle: string) {
  const title = `${subjectTitle} — ${term === "PRELIM" ? "Preliminary" : term === "MIDTERM" ? "Midterm" : "Finals"} Examination`;
  const data = {
    title,
    instructions: `This is the ${term} term examination for ${subjectTitle}. Answer all items independently. Show your work where applicable and submit before the deadline.`,
    maxScore: 100,
    position: 1,
    dueAt: daysFromNow(EXAM_PLAN[term].dueDays),
    acceptUntil: daysFromNow(EXAM_PLAN[term].acceptDays),
  };
  const existing = await prisma.assessment.findFirst({
    where: { subjectTermId, scope: "TERM", type: "EXAM" },
  });
  // Create-only (same preservation rule as module assessments).
  if (existing) return existing;
  return prisma.assessment.create({
    data: { subjectTermId, moduleId: null, lessonId: null, scope: "TERM", type: "EXAM", ...data },
  });
}

async function ensureSlot(input: {
  moduleId: string; kind: "TERM_ACTIVITY" | "LEARNING_MATERIAL" | "ANALYSIS_APPLICATION" | "GENERALIZATION" | "EVALUATION" | "ASSIGNMENT";
  lessonId?: string; assessmentId?: string; assessmentType?: "ACTIVITY" | "QUIZ" | "ASSIGNMENT";
}) {
  const data = {
    published: true,
    required: true,
    lessonId: input.lessonId ?? null,
    assessmentId: input.assessmentId ?? null,
    assessmentType: input.assessmentType ?? null,
  };
  return prisma.curriculumSlot.upsert({
    where: { moduleId_kind: { moduleId: input.moduleId, kind: input.kind } },
    create: { moduleId: input.moduleId, kind: input.kind, ...data },
    update: data,
  });
}

async function seedSubjectContent(subjectId: string, def: SubjectDef) {
  for (const term of TERMS) {
    const subjectTerm = await ensureDemoTerm(subjectId, term);
    await ensureTermExam(subjectTerm.id, term, def.title);
    const topics = def.topics[term];
    for (let i = 0; i < 18; i++) {
      const position = i + 1;
      const topic = topics[i];
      const module = await prisma.module.upsert({
        where: { subjectId_term_position: { subjectId, term, position } },
        create: { subjectId, term, position, title: `Module ${position} · ${topic}` },
        update: { title: `Module ${position} · ${topic}` },
      });
      const lm = await ensureLesson(module.id, 1, topic, lessonContent("LEARNING_MATERIAL", def, topic));
      const aa = await ensureLesson(module.id, 2, `${topic} — Analysis and Application`, lessonContent("ANALYSIS_APPLICATION", def, topic));
      const gen = await ensureLesson(module.id, 3, `${topic} — Generalization`, lessonContent("GENERALIZATION", def, topic));
      const dueBase = daysFromNow(-10 + position); // staggered through the term window
      const activity = await ensureModuleAssessment({
        subjectTermId: subjectTerm.id, moduleId: module.id, type: "ACTIVITY",
        title: `${topic} — Term Activity`, instructions: activityInstructions(topic),
        maxScore: 20, position: 1, dueAt: dueBase,
      });
      const quiz = await ensureModuleAssessment({
        subjectTermId: subjectTerm.id, moduleId: module.id, type: "QUIZ",
        title: `${topic} — Evaluation Quiz`, instructions: quizInstructions(topic),
        maxScore: 20, position: 2, dueAt: new Date(dueBase.getTime() + DAY),
      });
      const assignment = await ensureModuleAssessment({
        subjectTermId: subjectTerm.id, moduleId: module.id, type: "ASSIGNMENT",
        title: `${topic} — Assignment`, instructions: assignmentInstructions(topic),
        maxScore: 30, position: 3, dueAt: new Date(dueBase.getTime() + 3 * DAY),
      });
      await ensureSlot({ moduleId: module.id, kind: "TERM_ACTIVITY", assessmentId: activity.id, assessmentType: "ACTIVITY" });
      await ensureSlot({ moduleId: module.id, kind: "LEARNING_MATERIAL", lessonId: lm.id });
      await ensureSlot({ moduleId: module.id, kind: "ANALYSIS_APPLICATION", lessonId: aa.id });
      await ensureSlot({ moduleId: module.id, kind: "GENERALIZATION", lessonId: gen.id });
      await ensureSlot({ moduleId: module.id, kind: "EVALUATION", assessmentId: quiz.id, assessmentType: "QUIZ" });
      await ensureSlot({ moduleId: module.id, kind: "ASSIGNMENT", assessmentId: assignment.id, assessmentType: "ASSIGNMENT" });
    }
    console.log(`  ${def.title} ${term}: 18 modules ready`);
  }
}

// ---------------------------------------------------------------------------
// Student scenarios (Mathematics PRELIM unless noted). Earned via ordinary
// LessonProgress / Submission rows; see curriculum.ts completion rules.
// ---------------------------------------------------------------------------

type Ctx = {
  teacherId: string;
  subjects: Record<string, string>; // key -> subjectId
  students: { id: string; email: string }[]; // S1..S5 in credentials-file order
};

async function moduleWithSlots(subjectId: string, term: TermKey, position: number) {
  const module = await prisma.module.findUniqueOrThrow({
    where: { subjectId_term_position: { subjectId, term, position } },
    include: { components: { orderBy: { kind: "asc" } } },
  });
  return module;
}

async function completeModuleFully(ctx: Ctx, studentId: string, enrollmentId: string, subjectId: string, term: TermKey, position: number, graded: boolean) {
  const module = await moduleWithSlots(subjectId, term, position);
  const stamp = daysFromNow(-(20 - position));
  for (const slot of module.components) {
    if (slot.lessonId) {
      await prisma.lessonProgress.upsert({
        where: { enrollmentId_lessonId: { enrollmentId, lessonId: slot.lessonId } },
        create: { enrollmentId, lessonId: slot.lessonId, completedAt: stamp },
        update: {},
      });
    } else if (slot.assessmentId) {
      const assessment = await prisma.assessment.findUniqueOrThrow({ where: { id: slot.assessmentId } });
      const pct = SCORE_PCT[(position * 3 + Number(assessment.position)) % SCORE_PCT.length];
      const score = Math.round(Number(assessment.maxScore) * pct) / 100;
      await prisma.submission.upsert({
        where: { assessmentId_studentId: { assessmentId: assessment.id, studentId } },
        create: {
          assessmentId: assessment.id,
          studentId,
          content: submissionContent(assessment.title),
          status: graded ? "GRADED" : "SUBMITTED",
          submittedAt: stamp,
          score: graded ? score : null,
          feedback: graded ? gradedFeedback(position + Number(assessment.position)) : null,
          gradedAt: graded ? new Date(stamp.getTime() + DAY) : null,
          gradedById: graded ? ctx.teacherId : null,
        },
        update: {},
      });
    }
  }
}

async function completeModuleLessonsOnly(enrollmentId: string, subjectId: string, term: TermKey, position: number) {
  const module = await moduleWithSlots(subjectId, term, position);
  const stamp = daysFromNow(-(20 - position));
  for (const slot of module.components) {
    if (slot.lessonId) {
      await prisma.lessonProgress.upsert({
        where: { enrollmentId_lessonId: { enrollmentId, lessonId: slot.lessonId } },
        create: { enrollmentId, lessonId: slot.lessonId, completedAt: stamp },
        update: {},
      });
    }
  }
}

async function submitExam(ctx: Ctx, studentId: string, subjectId: string, term: TermKey, graded: boolean) {
  const subjectTerm = await prisma.subjectTerm.findUniqueOrThrow({ where: { subjectId_term: { subjectId, term } } });
  const exam = await prisma.assessment.findFirstOrThrow({ where: { subjectTermId: subjectTerm.id, scope: "TERM", type: "EXAM" } });
  await prisma.submission.upsert({
    where: { assessmentId_studentId: { assessmentId: exam.id, studentId } },
    create: {
      assessmentId: exam.id,
      studentId,
      content: graded
        ? "Final examination answers (demo): I have answered every item, showing my solutions and checking each computation."
        : "Final examination answers (demo): submitted for grading. Thank you for checking my work.",
      status: graded ? "GRADED" : "SUBMITTED",
      submittedAt: daysFromNow(graded ? -2 : 0),
      score: graded ? 87 : null,
      feedback: graded ? "Excellent exam performance. Your solutions are complete and clearly explained; keep this standard in the midterm." : null,
      gradedAt: graded ? daysFromNow(-1) : null,
      gradedById: graded ? ctx.teacherId : null,
    },
    update: {},
  });
}

async function seedScenarios(ctx: Ctx) {
  const math = ctx.subjects.MATH;
  const science = ctx.subjects.SCIENCE;
  const [s1, s2, s3, s4, s5] = ctx.students;
  const enrollmentOf = async (studentId: string, subjectId: string) =>
    prisma.enrollment.findUniqueOrThrow({ where: { studentId_subjectId: { studentId, subjectId } } });

  void s1; // S1: enrollments only, no progress anywhere.

  // S2: Mathematics PRELIM modules 1-2 complete (graded), module 3 lessons
  // only -> 15/108, examination locked. Science PRELIM module 1 complete.
  {
    const eMath = await enrollmentOf(s2.id, math);
    for (const p of [1, 2]) await completeModuleFully(ctx, s2.id, eMath.id, math, "PRELIM", p, true);
    await completeModuleLessonsOnly(eMath.id, math, "PRELIM", 3);
    const eSci = await enrollmentOf(s2.id, science);
    await completeModuleFully(ctx, s2.id, eSci.id, science, "PRELIM", 1, true);
  }

  // S3: Mathematics PRELIM fully complete (108/108), examination NOT started.
  // Science PRELIM modules 1-6 complete for dashboard variety.
  {
    const eMath = await enrollmentOf(s3.id, math);
    for (let p = 1; p <= 18; p++) await completeModuleFully(ctx, s3.id, eMath.id, math, "PRELIM", p, true);
    const eSci = await enrollmentOf(s3.id, science);
    for (let p = 1; p <= 6; p++) await completeModuleFully(ctx, s3.id, eSci.id, science, "PRELIM", p, true);
  }

  // S4: all required complete + examination submitted, awaiting grading.
  {
    const eMath = await enrollmentOf(s4.id, math);
    for (let p = 1; p <= 18; p++) await completeModuleFully(ctx, s4.id, eMath.id, math, "PRELIM", p, true);
    await submitExam(ctx, s4.id, math, "PRELIM", false);
  }

  // S5: all required complete + examination graded 87/100 with feedback.
  // Extra graded progress in Science PRELIM 1-9 and MIDTERM module 1.
  {
    const eMath = await enrollmentOf(s5.id, math);
    for (let p = 1; p <= 18; p++) await completeModuleFully(ctx, s5.id, eMath.id, math, "PRELIM", p, true);
    await submitExam(ctx, s5.id, math, "PRELIM", true);
    const eSci = await enrollmentOf(s5.id, science);
    for (let p = 1; p <= 9; p++) await completeModuleFully(ctx, s5.id, eSci.id, science, "PRELIM", p, true);
    await completeModuleFully(ctx, s5.id, eSci.id, science, "MIDTERM", 1, true);
  }

  // Examination-start lock, mirroring submission-write.ts: the first
  // turned-in examination stamps SubjectTerm.examStartedAt (once, never
  // overwritten), which freezes curriculum/schedule configuration.
  const mathTerm = await prisma.subjectTerm.findUniqueOrThrow({
    where: { subjectId_term: { subjectId: math, term: "PRELIM" } },
  });
  const mathExam = await prisma.assessment.findFirstOrThrow({
    where: { subjectTermId: mathTerm.id, scope: "TERM", type: "EXAM" },
  });
  const firstTurnedIn = await prisma.submission.findFirst({
    where: { assessmentId: mathExam.id, status: { not: "IN_PROGRESS" } },
    orderBy: { submittedAt: "asc" },
    select: { submittedAt: true },
  });
  if (firstTurnedIn?.submittedAt) {
    await prisma.subjectTerm.updateMany({
      where: { id: mathTerm.id, examStartedAt: null },
      data: { examStartedAt: firstTurnedIn.submittedAt },
    });
  }
}

// ---------------------------------------------------------------------------
// Verification (read-only): asserts scenarios via the authoritative rules.
// ---------------------------------------------------------------------------

async function verify(accounts: CredAccount[]) {
  const tx = prisma as unknown as Parameters<typeof curriculumProgress>[0];
  const checks: { label: string; pass: boolean; detail: string }[] = [];
  const check = (label: string, pass: boolean, detail: string) => checks.push({ label, pass, detail });

  const teacher = await prisma.user.findUnique({ where: { email: accounts.find((a) => a.role === "teacher")!.email } });
  const students = accounts.filter((a) => a.role === "student");
  const subjects: Record<string, string> = {};
  for (const def of SUBJECTS) {
    const subject = await prisma.subject.findFirst({ where: { title: def.title, teacherId: teacher!.id } });
    check(`${def.title} exists (demo teacher, JH workflow)`, !!subject && subject.juniorHighWorkflow && subject.published, subject ? `id=${subject.id}` : "missing");
    if (!subject) continue;
    subjects[def.key] = subject.id;
    const moduleCount = await prisma.module.count({ where: { subjectId: subject.id } });
    check(`${def.title} has 54 modules (18 x 3 terms)`, moduleCount === 54, `count=${moduleCount}`);
    for (const term of TERMS) {
      const st = await prisma.subjectTerm.findUnique({ where: { subjectId_term: { subjectId: subject.id, term } } });
      const progress = await curriculumProgress(tx, st!.id);
      check(`${def.title} ${term} configured, 108 required`, progress.configured && progress.required === 108, `configured=${progress.configured} required=${progress.required} ready=${!!st!.curriculumReadyAt}`);
      const exams = await prisma.assessment.count({ where: { subjectTermId: st!.id, scope: "TERM", type: "EXAM" } });
      check(`${def.title} ${term} has one TERM examination`, exams === 1, `exams=${exams}`);
    }
  }

  const mathTerm = await prisma.subjectTerm.findUniqueOrThrow({ where: { subjectId_term: { subjectId: subjects.MATH, term: "PRELIM" } } });
  const mathExam = await prisma.assessment.findFirstOrThrow({ where: { subjectTermId: mathTerm.id, scope: "TERM", type: "EXAM" } });
  const expected: Record<string, { completed: number; label: string }> = {
    0: { completed: 0, label: "S1 new student" },
    1: { completed: 15, label: "S2 partial" },
    2: { completed: 108, label: "S3 eligible, not started" },
    3: { completed: 108, label: "S4 exam submitted" },
    4: { completed: 108, label: "S5 exam graded" },
  };
  for (const [i, student] of students.entries()) {
    const user = await prisma.user.findUnique({ where: { email: student.email } });
    const enrollment = await prisma.enrollment.findUnique({
      where: { studentId_subjectId: { studentId: user!.id, subjectId: subjects.MATH } },
    });
    const progress = await curriculumProgress(tx, mathTerm.id, { id: enrollment!.id, studentId: user!.id });
    check(`${expected[i].label}: Math PRELIM completed=${expected[i].completed}/108`, progress.completed === expected[i].completed, `completed=${progress.completed} configured=${progress.configured}`);
    const examSubmission = await prisma.submission.findUnique({
      where: { assessmentId_studentId: { assessmentId: mathExam.id, studentId: user!.id } },
    });
    const confirmed = !!examSubmission && examSubmission.status !== "IN_PROGRESS";
    const elig = await examEligibility(tx, mathExam, { id: enrollment!.id, studentId: user!.id }, confirmed, new Date());
    if (i === 0 || i === 1) {
      check(`${expected[i].label}: examination locked with reason`, !!elig?.reason && elig.reason.startsWith("Complete the required components"), elig?.reason ?? "no reason");
    } else if (i === 2) {
      check(`${expected[i].label}: eligible (Ready to start)`, elig?.reason === null && elig.statusLabel === "Ready to start", `${elig?.statusLabel} / ${elig?.reason}`);
      check(`${expected[i].label}: no exam submission yet`, examSubmission === null, examSubmission ? examSubmission.status : "none");
    } else if (i === 3) {
      check(`${expected[i].label}: exam SUBMITTED ungraded`, examSubmission?.status === "SUBMITTED" && examSubmission.score === null, `${examSubmission?.status} score=${examSubmission?.score}`);
      check(`${expected[i].label}: confirmed-attempt reason`, elig?.reason === "Your confirmed attempt has been used.", elig?.reason ?? "");
    } else {
      check(`${expected[i].label}: exam GRADED 87 with feedback`, examSubmission?.status === "GRADED" && Number(examSubmission.score) === 87 && !!examSubmission.feedback && examSubmission.gradedById === teacher!.id, `${examSubmission?.status} score=${examSubmission?.score}`);
      check(`${expected[i].label}: confirmed-attempt reason`, elig?.reason === "Your confirmed attempt has been used.", elig?.reason ?? "");
    }
  }
  const demoStudentIds = (await Promise.all(students.map((s) => prisma.user.findUnique({ where: { email: s.email }, select: { id: true } })))).map((u) => u!.id);
  const enrollmentCount = await prisma.enrollment.count({ where: { studentId: { in: demoStudentIds }, reviewStatus: "APPROVED" } });
  check("All 5 students APPROVED-enrolled in all 3 subjects (15 rows)", enrollmentCount === 15, `count=${enrollmentCount}`);

  // Audited approvals: exactly one TEACHER_APPROVED and 15
  // ENROLLMENT_APPROVED events, all by the demo administrator.
  const adminUser = await prisma.user.findUnique({ where: { email: accounts.find((a) => a.role === "admin")!.email } });
  const teacherAudits = await prisma.auditEvent.count({
    where: { action: "TEACHER_APPROVED", targetId: teacher!.id, actorId: adminUser!.id },
  });
  check("Audit: TEACHER_APPROVED recorded once by demo admin", teacherAudits === 1, `count=${teacherAudits}`);
  const enrollmentAudits = await prisma.auditEvent.findMany({
    where: { action: "ENROLLMENT_APPROVED", actorId: adminUser!.id },
    select: { targetId: true },
  });
  check(
    "Audit: ENROLLMENT_APPROVED x15 covering 5 students",
    enrollmentAudits.length === 15 && new Set(enrollmentAudits.map((a) => a.targetId)).size === 5,
    `count=${enrollmentAudits.length} targets=${new Set(enrollmentAudits.map((a) => a.targetId)).size}`,
  );

  // Examination-start lock: examStartedAt stamped from the first turned-in
  // exam (Bea) and curriculum configuration frozen via assertNotStarted.
  const bea = await prisma.user.findUniqueOrThrow({ where: { email: students[4].email } });
  const beaExam = await prisma.submission.findUnique({
    where: { assessmentId_studentId: { assessmentId: mathExam.id, studentId: bea.id } },
  });
  check(
    "Math PRELIM examStartedAt preserved (<= first turned-in exam)",
    !!mathTerm.examStartedAt && !!beaExam?.submittedAt && mathTerm.examStartedAt <= beaExam.submittedAt,
    `examStartedAt=${mathTerm.examStartedAt?.toISOString()}`,
  );
  let locked = false;
  try {
    await assertNotStarted(tx, mathTerm.id);
  } catch (error) {
    locked = error instanceof CurriculumError;
  }
  check("Math PRELIM curriculum locked after exam start (assertNotStarted throws)", locked, `locked=${locked}`);

  let failed = 0;
  for (const c of checks) {
    console.log(`${c.pass ? "PASS" : "FAIL"}  ${c.label} — ${c.detail}`);
    if (!c.pass) failed++;
  }
  console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
  return failed === 0;
}

// ---------------------------------------------------------------------------

async function fingerprint() {
  const [users, subjects, demoUsers] = await Promise.all([
    prisma.user.count(),
    prisma.subject.count(),
    prisma.user.count({ where: { email: { endsWith: DEMO_EMAIL_SUFFIX } } }),
  ]);
  return { users, subjects, demoUsers };
}

async function main() {
  const opts = parseArgs();
  const rawUrl = process.env.DATABASE_URL;
  if (!rawUrl) {
    console.error("DATABASE_URL is not set — refusing to guess a database.");
    process.exit(2);
  }
  const target = describeTarget(rawUrl);
  const accounts = loadCredentials(opts.credentialsPath);
  const students = accounts.filter((a) => a.role === "student");
  const teacherAcct = accounts.find((a) => a.role === "teacher")!;
  const adminAcct = accounts.find((a) => a.role === "admin")!;

  if (opts.execute && !target.disposable) {
    const confirmedEnv = process.env.SBHS_DEMO_SEED_CONFIRM === "YES-PRODUCTION";
    if (!opts.production || !confirmedEnv) {
      console.error(
        `Refusing production-class target ${target.host}/${target.database} for --execute.\n` +
          "Required: --production flag AND env SBHS_DEMO_SEED_CONFIRM=YES-PRODUCTION (plus owner approval). No writes were made.",
      );
      process.exit(2);
    }
  }

  const mode = opts.verifyOnly ? "VERIFY (read-only)" : opts.execute ? "EXECUTE" : "DRY-RUN (no writes)";
  console.log(`Thesis demo seed — mode: ${mode}`);
  console.log(`Target: host=${target.host} port=${target.port} database=${target.database} class=${target.disposable ? "disposable" : "PRODUCTION-class"}`);
  const before = await fingerprint().catch(() => null);
  if (before) console.log(`Current counts: users=${before.users} subjects=${before.subjects} demoUsers=${before.demoUsers}`);

  if (!opts.execute && !opts.verifyOnly) {
    console.log("\nPlanned writes (idempotent upserts; existing rows preserved):");
    console.log(`- Users: admin ${adminAcct.email}; teacher ${teacherAcct.email} (APPROVED); 5 students ${students.map((s) => s.email).join(", ")}`);
    for (const def of SUBJECTS) {
      console.log(`- Subject ${def.title}: 3 terms x 18 modules x 6 slots (3 lessons + 3 assessments), 1 TERM exam/term, curriculumReadyAt set`);
    }
    console.log("- Enrollments: 5 students x 3 subjects APPROVED via audited reviewAccess (15 rows + TEACHER_APPROVED audit)");
    console.log("- Scenarios in Mathematics PRELIM: S1 0/108, S2 15/108, S3 108/108 eligible, S4 exam SUBMITTED, S5 exam GRADED 87");
    console.log("\nDry-run complete. Re-run with --execute (and production confirmations for non-disposable targets) to write.");
    return;
  }

  if (opts.verifyOnly) {
    const ok = await verify(accounts);
    process.exitCode = ok ? 0 : 1;
    return;
  }

  console.log("\nSeeding accounts...");
  const admin = await upsertDemoUser(adminAcct);
  const teacher = await upsertDemoUser(teacherAcct);
  const studentUsers = [];
  for (const acct of students) studentUsers.push(await upsertDemoUser(acct));

  // Audited approvals through the app's own access-review transaction
  // (AuditEvent TEACHER_APPROVED / ENROLLMENT_APPROVED with the demo admin
  // as reviewer). Already-approved rows are left untouched on re-runs.
  if (teacher.teacherReview !== "APPROVED") {
    await reviewAccess(prisma, admin.id, {
      kind: "teacher", id: teacher.id, expected: teacher.teacherReview,
      decision: "APPROVED", reason: null,
    });
    console.log(`audit: TEACHER_APPROVED ${teacher.email} by ${admin.email}`);
  }

  console.log("Seeding subjects and curriculum...");
  const subjectIds: Record<string, string> = {};
  for (const def of SUBJECTS) {
    const subject = await ensureDemoSubject(teacher.id, def);
    subjectIds[def.key] = subject.id;
    await seedSubjectContent(subject.id, def);
  }

  console.log("Seeding enrollments (audited approvals)...");
  for (const student of studentUsers) {
    for (const key of Object.keys(subjectIds)) {
      const enrollment = await prisma.enrollment.upsert({
        where: { studentId_subjectId: { studentId: student.id, subjectId: subjectIds[key] } },
        create: { studentId: student.id, subjectId: subjectIds[key], reviewStatus: "PENDING" },
        update: {},
      });
      if (enrollment.reviewStatus !== "APPROVED") {
        await reviewAccess(prisma, admin.id, {
          kind: "enrollment", id: enrollment.id, expected: "PENDING",
          decision: "APPROVED", reason: null,
        });
      }
    }
  }
  console.log("audit: ENROLLMENT_APPROVED x15 by demo admin (skipped where already approved)");

  console.log("Seeding student scenarios...");
  await seedScenarios({
    teacherId: teacher.id,
    subjects: subjectIds,
    students: studentUsers.map((u) => ({ id: u.id, email: u.email })),
  });

  const after = await fingerprint();
  console.log(`Done. Counts now: users=${after.users} subjects=${after.subjects} demoUsers=${after.demoUsers}`);
  console.log("Verify with: --verify-only (same credentials file and DATABASE_URL).");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
