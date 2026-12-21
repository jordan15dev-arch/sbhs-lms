// Seed Grade 10 subjects, three terms, and a Science 10 demo course.
//
// Idempotent: subjects are matched by title (then legacy title), modules by
// (subject, term, position), lessons by (module, position), assessments by
// their natural key, and submissions by (assessment, student). Nothing is
// ever deleted — LessonProgress and Submission cascade from their parents.
//
// Run: npx tsx prisma/seed.ts
// Optional: enroll a student and fake some progress —
//           npx tsx prisma/seed.ts student@example.com
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { prisma } from "@/server/db/prisma";

type SeedTerm = "PRELIM" | "MIDTERM" | "FINALS";

type SeedAssessment = {
  scope: "LESSON" | "MODULE" | "TERM";
  type: "ACTIVITY" | "QUIZ" | "ASSIGNMENT" | "EXAM";
  title: string;
  instructions?: string;
  /** Days from seed time; negative is past. */
  dueOffsetDays?: number;
  maxScore: number;
  /** Index of the lesson this assessment is attached to (LESSON scope). */
  lessonIndex?: number;
};

type SeedLesson = { title: string; content: string };

type SeedModule = {
  term: SeedTerm;
  title: string;
  lessons: SeedLesson[];
  assessments: SeedAssessment[];
};

type SeedSubject = {
  title: string;
  description: string;
  published: boolean;
  /** Titles this subject may already exist under (pre-rename / pre-retitled). */
  legacyTitles?: string[];
  modules: SeedModule[];
};

const SCIENCE_10: SeedModule[] = [
  {
    term: "PRELIM",
    title: "Module 1 · Scientific Method",
    lessons: [
      {
        title: "Observing and questioning",
        content:
          "# Observing and questioning\n\nScience starts with noticing something odd and asking why.\n\n- Observe carefully\n- Ask a testable question\n- Research what is already known"
      },
      {
        title: "Forming a hypothesis",
        content:
          "# Forming a hypothesis\n\nA hypothesis is a prediction you can actually test.\n\n> If plants get more light, then they will grow taller.\n\nA good hypothesis names the variable you change and the result you expect."
      },
      {
        title: "Experimenting and concluding",
        content:
          "# Experimenting and concluding\n\n1. Change one variable\n2. Measure the result\n3. Compare against the control\n4. State whether the data supports the hypothesis"
      }
    ],
    assessments: [
      {
        scope: "LESSON",
        type: "ACTIVITY",
        title: "Observation log",
        instructions: "Record three observations from around your home.",
        dueOffsetDays: -3,
        maxScore: 20,
        lessonIndex: 0
      },
      {
        scope: "LESSON",
        type: "QUIZ",
        title: "Hypothesis check",
        instructions: "Identify the variables in each statement.",
        dueOffsetDays: -1,
        maxScore: 10,
        lessonIndex: 1
      },
      {
        scope: "MODULE",
        type: "QUIZ",
        title: "Scientific method quiz",
        instructions: "Five questions on the steps of an experiment.",
        dueOffsetDays: 2,
        maxScore: 20
      }
    ]
  },
  {
    term: "PRELIM",
    title: "Module 2 · Matter",
    lessons: [
      {
        title: "States of matter",
        content:
          "# States of matter\n\nMatter is classified by how its particles behave.\n\n- Solids keep a fixed shape\n- Liquids take the shape of their container\n- Gases expand to fill their container"
      },
      {
        title: "Mixtures and solutions",
        content:
          "# Mixtures and solutions\n\nA solution dissolves a solute in a solvent.\n\n> Salt dissolved in water is a homogeneous mixture.\n\nSeparate mixtures by filtration, evaporation or chromatography."
      },
      {
        title: "Physical and chemical changes",
        content:
          "# Physical and chemical changes\n\nMelting is physical; burning is chemical.\n\nLook for a new substance: colour change, gas, or heat released."
      }
    ],
    assessments: [
      {
        scope: "MODULE",
        type: "ACTIVITY",
        title: "Matter sorting activity",
        instructions: "Classify twelve samples as solid, liquid or gas.",
        dueOffsetDays: -1,
        maxScore: 20
      },
      {
        scope: "LESSON",
        type: "ASSIGNMENT",
        title: "Matter investigation report",
        instructions:
          "Describe one physical and one chemical change you observed.",
        dueOffsetDays: 5,
        maxScore: 30,
        lessonIndex: 2
      }
    ]
  },
  {
    term: "PRELIM",
    title: "Module 3 · Energy",
    lessons: [
      {
        title: "Energy transfer",
        content:
          "# Energy transfer\n\nEnergy moves between objects.\n\n- Conduction through contact\n- Convection in fluids\n- Radiation across space"
      },
      {
        title: "Heat and temperature",
        content:
          "# Heat and temperature\n\nTemperature measures average kinetic energy; heat is energy in transit."
      }
    ],
    assessments: [
      {
        scope: "LESSON",
        type: "ACTIVITY",
        title: "Energy transfer sketch",
        instructions: "Sketch the energy transfers in a swinging pendulum.",
        dueOffsetDays: 2,
        maxScore: 20,
        lessonIndex: 0
      },
      {
        scope: "MODULE",
        type: "QUIZ",
        title: "Energy and heat quiz",
        instructions: "Conduction, convection and radiation.",
        dueOffsetDays: 5,
        maxScore: 20
      },
      {
        scope: "TERM",
        type: "EXAM",
        title: "Preliminary term examination",
        instructions: "Covers the scientific method, matter and energy.",
        dueOffsetDays: 7,
        maxScore: 100
      }
    ]
  },
  {
    term: "MIDTERM",
    title: "Module 1 · Living things",
    lessons: [
      {
        title: "Cells as the unit of life",
        content:
          "# Cells as the unit of life\n\nEvery living thing is built from cells.\n\n- Plant cells have a cell wall and chloroplasts\n- Animal cells have neither\n- Both carry DNA in the nucleus"
      },
      {
        title: "Photosynthesis and respiration",
        content:
          "# Photosynthesis and respiration\n\nPhotosynthesis stores energy; respiration releases it.\n\n> 6CO₂ + 6H₂O + light → C₆H₁₂O₆ + 6O₂"
      }
    ],
    assessments: [
      {
        scope: "LESSON",
        type: "QUIZ",
        title: "Cell parts quiz",
        instructions: "Label the parts of the diagram.",
        dueOffsetDays: -2,
        maxScore: 20,
        lessonIndex: 0
      },
      {
        scope: "MODULE",
        type: "ACTIVITY",
        title: "Organelle matching",
        instructions: "Match each organelle to its job.",
        dueOffsetDays: 4,
        maxScore: 20
      },
      {
        scope: "TERM",
        type: "EXAM",
        title: "Midterm examination",
        instructions: "Covers cells, photosynthesis and respiration.",
        dueOffsetDays: 9,
        maxScore: 100
      }
    ]
  },
  {
    term: "FINALS",
    title: "Module 1 · Earth and space",
    lessons: [
      {
        title: "Plate tectonics",
        content:
          "# Plate tectonics\n\nThe Earth's crust is broken into plates that move.\n\n- Convergent boundaries build mountains\n- Divergent boundaries open ridges\n- Transform boundaries slide past each other"
      },
      {
        title: "The solar system",
        content:
          "# The solar system\n\nEight planets orbit the Sun, grouped into rocky planets and gas giants."
      }
    ],
    assessments: [
      {
        scope: "LESSON",
        type: "ASSIGNMENT",
        title: "Plate boundary report",
        instructions: "Describe one example of each boundary type.",
        dueOffsetDays: 3,
        maxScore: 30,
        lessonIndex: 0
      },
      {
        scope: "TERM",
        type: "EXAM",
        title: "Finals term examination",
        instructions: "Covers plate tectonics and the solar system.",
        dueOffsetDays: 12,
        maxScore: 100
      }
    ]
  }
];

const SUBJECTS: SeedSubject[] = [
  {
    title: "English 10",
    description:
      "Reading comprehension, grammar, and writing across genres for Grade 10.",
    published: true,
    legacyTitles: ["English", "Introduction to Web Development"],
    modules: []
  },
  {
    title: "Filipino 10",
    description:
      "Bantasang Filipino: pagbawa, pagsulat at pananaliksik para sa Baitang 10.",
    published: true,
    modules: []
  },
  {
    title: "Mathematics 10",
    description:
      "Grade 10 mathematics: algebra, geometry, and statistics with worked examples.",
    published: true,
    legacyTitles: ["Mathematics", "Foundations of Algebra"],
    modules: []
  },
  {
    title: "Science 10",
    description:
      "Matter, energy, living systems and earth science with a lab focus.",
    published: true,
    legacyTitles: ["Science", "Biology: Cells and Systems"],
    modules: SCIENCE_10
  },
  {
    title: "Araling Panlipunan 10",
    description:
      "History, geography and civics of the Philippines for Grade 10.",
    published: true,
    modules: []
  },
  {
    title: "MAPEH 10",
    description:
      "Music, arts, physical education and health for Grade 10.",
    published: true,
    modules: []
  },
  {
    title: "TLE 10",
    description:
      "Technology and livelihood education: practical skills for Grade 10.",
    published: true,
    modules: []
  },
  {
    title: "Values Education 10",
    description:
      "Character formation and ethical decision-making for Grade 10.",
    published: true,
    modules: []
  }
];

async function seedTeacher() {
  const email = "teacher@example.com";
  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    const roles = (existing.role ?? "")
      .split(",")
      .map((value) => value.trim())
      .filter(Boolean);

    if (!roles.includes("teacher")) {
      await prisma.user.update({
        where: { id: existing.id },
        data: { role: [...roles, "teacher"].join(",") }
      });
      console.log(`role:    ${email} → teacher`);
    }

    return existing;
  }

  return prisma.user.create({
    data: {
      id: randomUUID(),
      name: "Demo Teacher",
      email,
      emailVerified: true,
      role: "teacher"
    }
  });
}

/** Create the three weight rows for a subject; never overwrite them. */
async function ensureSubjectTerms(subjectId: string) {
  for (const term of ["PRELIM", "MIDTERM", "FINALS"] as const) {
    await prisma.subjectTerm.upsert({
      where: { subjectId_term: { subjectId, term } },
      create: { subjectId, term },
      update: {}
    });
  }
}

async function upsertAssessment(input: {
  subjectTermId: string;
  moduleId: string | null;
  lessonId: string | null;
  /** Ordering within the parent (lesson, module or term). */
  position: number;
  seed: SeedAssessment;
}) {
  const { subjectTermId, moduleId, lessonId, position, seed } = input;

  // TERM exams match on (subjectTermId, scope); everything else also carries
  // its title so two assessments on the same lesson stay distinct rows.
  const where =
    seed.scope === "TERM"
      ? { subjectTermId, scope: "TERM" as const }
      : seed.scope === "MODULE"
        ? {
            subjectTermId,
            scope: "MODULE" as const,
            moduleId,
            lessonId: null,
            title: seed.title
          }
        : {
            subjectTermId,
            scope: "LESSON" as const,
            moduleId,
            lessonId,
            title: seed.title
          };

  const dueAt = seed.dueOffsetDays
    ? new Date(Date.now() + seed.dueOffsetDays * 24 * 60 * 60 * 1000)
    : null;

  const data = {
    type: seed.type,
    title: seed.title,
    instructions: seed.instructions ?? null,
    dueAt,
    maxScore: seed.maxScore,
    position
  };

  const existing = await prisma.assessment.findFirst({ where });

  if (existing) {
    await prisma.assessment.update({
      where: { id: existing.id },
      data
    });
    return;
  }

  await prisma.assessment.create({
    data: {
      subjectTermId,
      moduleId,
      lessonId,
      scope: seed.scope,
      ...data
    }
  });
}

/** Rewrite a subject's modules/lessons/assessments positionally. */
async function seedContent(subjectId: string, modules: SeedModule[]) {
  const terms = [...new Set(modules.map((module) => module.term))];

  for (const term of terms) {
    const subjectTerm = await prisma.subjectTerm.findUnique({
      where: { subjectId_term: { subjectId, term } }
    });

    if (!subjectTerm) {
      continue;
    }

    const ofTerm = modules.filter((module) => module.term === term);

    for (const [index, moduleSeed] of ofTerm.entries()) {
      const position = index + 1;

      let moduleRow = await prisma.module.findFirst({
        where: { subjectId, term, position }
      });

      if (!moduleRow) {
        moduleRow = await prisma.module.create({
          data: { subjectId, term, title: moduleSeed.title, position }
        });
      } else {
        await prisma.module.update({
          where: { id: moduleRow.id },
          data: { title: moduleSeed.title }
        });
      }

      for (const [lessonIndex, lessonSeed] of moduleSeed.lessons.entries()) {
        const lessonPosition = lessonIndex + 1;

        const lessonRow = await prisma.lesson.findFirst({
          where: { moduleId: moduleRow.id, position: lessonPosition }
        });

        if (!lessonRow) {
          await prisma.lesson.create({
            data: {
              moduleId: moduleRow.id,
              title: lessonSeed.title,
              position: lessonPosition,
              content: lessonSeed.content
            }
          });
        } else {
          await prisma.lesson.update({
            where: { id: lessonRow.id },
            data: { title: lessonSeed.title, content: lessonSeed.content }
          });
        }
      }

      // Positions are counted per parent so the display order is stable.
      const lessonCounts = new Map<number, number>();
      let moduleCount = 0;
      let termCount = 0;

      for (const assessmentSeed of moduleSeed.assessments) {
        let lessonId: string | null = null;
        let moduleId: string | null = null;
        let position: number;

        if (assessmentSeed.scope === "TERM") {
          termCount += 1;
          position = termCount;
        } else if (assessmentSeed.scope === "MODULE") {
          moduleId = moduleRow.id;
          moduleCount += 1;
          position = moduleCount;
        } else {
          moduleId = moduleRow.id;
          const lessonIndex = assessmentSeed.lessonIndex ?? 0;
          const lesson = await prisma.lesson.findFirst({
            where: {
              moduleId: moduleRow.id,
              position: lessonIndex + 1
            },
            select: { id: true }
          });
          lessonId = lesson?.id ?? null;

          if (!lessonId) {
            continue;
          }

          const next = (lessonCounts.get(lessonIndex) ?? 0) + 1;
          lessonCounts.set(lessonIndex, next);
          position = next;
        }

        await upsertAssessment({
          subjectTermId: subjectTerm.id,
          moduleId,
          lessonId,
          position,
          seed: assessmentSeed
        });
      }
    }
  }
}

async function seedSubject(teacherId: string, seed: SeedSubject) {
  let subject = await prisma.subject.findFirst({
    where: { teacherId, title: seed.title }
  });

  if (!subject && seed.legacyTitles?.length) {
    const legacy = await prisma.subject.findFirst({
      where: { teacherId, title: { in: seed.legacyTitles } }
    });

    if (legacy) {
      subject = await prisma.subject.update({
        where: { id: legacy.id },
        data: {
          title: seed.title,
          description: seed.description,
          published: seed.published
        }
      });
      console.log(`updated: ${seed.title} (was "${legacy.title}")`);
    }
  }

  if (!subject) {
    const definition = await prisma.subjectDefinition.findFirst({
      where: { title: seed.title, gradeLevel: { code: "GRADE_10" } }
    }) ?? await prisma.subjectDefinition.create({
      data: {
        title: seed.title,
        description: seed.description,
        gradeLevel: { connect: { code: "GRADE_10" } }
      }
    });
    subject = await prisma.subject.create({
      data: {
        title: seed.title,
        description: seed.description,
        published: seed.published,
        teacherId,
        subjectDefinitionId: definition.id
      }
    });
    console.log(`created: ${seed.title}`);
  } else {
    // Keep published/description current on every run.
    await prisma.subject.update({
      where: { id: subject.id },
      data: {
        description: seed.description,
        published: seed.published
      }
    });
    console.log(`exists:  ${seed.title}`);
  }

  await ensureSubjectTerms(subject.id);
  await seedContent(subject.id, seed.modules);

  return subject;
}

/** Enroll a student, finish some lessons, and seed Prelim submissions. */
async function seedStudentProgress(email: string, teacherId: string) {
  const student = await prisma.user.findUnique({ where: { email } });

  if (!student) {
    console.error(`No user with email "${email}" — sign up first.`);
    process.exit(1);
  }

  const subjects = await prisma.subject.findMany({
    where: { published: true },
    orderBy: { createdAt: "asc" },
    include: {
      modules: {
        orderBy: [{ term: "asc" }, { position: "asc" }],
        include: {
          lessons: { orderBy: { position: "asc" } }
        }
      }
    }
  });

  // Which subject → how many of its lessons are done, and how far back the
  // completions reach (in days), so different subjects show different bars.
  const plan = [
    { title: "English 10", completed: 7, spreadDays: 3 },
    { title: "Mathematics 10", completed: 3, spreadDays: 6 },
    { title: "Science 10", completed: 4, spreadDays: 1 }
  ];

  for (const step of plan) {
    const subject = subjects.find((row) => row.title === step.title);
    if (!subject) continue;

    const lessons = subject.modules.flatMap((module) => module.lessons);
    const done = lessons.slice(0, step.completed);
    if (done.length === 0) continue;

    const enrollment = await prisma.enrollment.upsert({
      where: {
        studentId_subjectId: {
          studentId: student.id,
          subjectId: subject.id
        }
      },
      create: { studentId: student.id, subjectId: subject.id },
      update: {}
    });

    const now = Date.now();

    for (const [index, lesson] of done.entries()) {
      const fraction = done.length === 1 ? 1 : index / (done.length - 1);
      const daysAgo = Math.round((1 - fraction) * step.spreadDays);
      const completedAt = new Date(now - daysAgo * 24 * 60 * 60 * 1000);

      await prisma.lessonProgress.upsert({
        where: {
          enrollmentId_lessonId: {
            enrollmentId: enrollment.id,
            lessonId: lesson.id
          }
        },
        create: {
          enrollmentId: enrollment.id,
          lessonId: lesson.id,
          completedAt
        },
        update: {}
      });
    }

    console.log(
      `progress: ${student.email} → ${subject.title} (${done.length}/${lessons.length})`
    );
  }

  // Grade two Prelim assessments and leave one submitted-but-ungraded so the
  // teacher dashboard and the student's provisional grade both have data.
  const science = subjects.find((row) => row.title === "Science 10");

  if (!science) {
    return;
  }

  await prisma.enrollment.upsert({
    where: {
      studentId_subjectId: {
        studentId: student.id,
        subjectId: science.id
      }
    },
    create: { studentId: student.id, subjectId: science.id },
    update: {}
  });

  const prelim = await prisma.subjectTerm.findUnique({
    where: { subjectId_term: { subjectId: science.id, term: "PRELIM" } }
  });

  if (!prelim) {
    return;
  }

  const now = new Date();

  const assessments = await prisma.assessment.findMany({
    where: {
      subjectTermId: prelim.id,
      scope: { not: "TERM" },
      dueAt: { not: null }
    },
    orderBy: [{ dueAt: "asc" }, { position: "asc" }]
  });

  const past = assessments.filter(
    (row) => row.dueAt !== null && row.dueAt < now
  );
  const future = assessments.filter(
    (row) => row.dueAt !== null && row.dueAt >= now
  );

  // Two past-due items are already graded; one future-due item is handed in
  // early so the teacher sees Pending grading and the student sees a score.
  const graded = past.slice(0, 2);
  const pending = future[0] ?? past[2];

  for (const [index, assessment] of graded.entries()) {
    const maxScore = Number(assessment.maxScore);
    const score =
      Math.round(maxScore * (index === 0 ? 0.9 : 0.8) * 100) / 100;

    await prisma.submission.upsert({
      where: {
        assessmentId_studentId: {
          assessmentId: assessment.id,
          studentId: student.id
        }
      },
      create: {
        assessmentId: assessment.id,
        studentId: student.id,
        content: `Submitted work for ${assessment.title}.`,
        status: "GRADED",
        submittedAt: new Date(Date.now() - 2 * 24 * 60 * 60 * 1000),
        score,
        feedback:
          index === 0
            ? "Clear observations. Watch the spelling in your conclusion."
            : "Good reasoning — next time name the variables explicitly.",
        gradedAt: new Date(Date.now() - 24 * 60 * 60 * 1000),
        gradedById: teacherId
      },
      update: {}
    });
  }

  if (pending) {
    await prisma.submission.upsert({
      where: {
        assessmentId_studentId: {
          assessmentId: pending.id,
          studentId: student.id
        }
      },
      create: {
        assessmentId: pending.id,
        studentId: student.id,
        content: `Submitted work for ${pending.title} — waiting for the teacher to grade.`,
        status: "SUBMITTED",
        submittedAt: new Date(Date.now() - 12 * 60 * 60 * 1000)
      },
      update: {}
    });
  }

  console.log(
    `submissions: ${student.email} → Science 10 Preliminary (${graded.length} graded, ${pending ? 1 : 0} pending)`
  );
}

async function main() {
  const studentEmail = process.argv[2];

  const teacher = await seedTeacher();
  console.log(`teacher:  ${teacher.email} (${teacher.id})`);

  for (const seed of SUBJECTS) {
    await seedSubject(teacher.id, seed);
  }

  if (studentEmail) {
    await seedStudentProgress(studentEmail, teacher.id);
  } else {
    console.log("tip:     pass a student email to seed enrollments too");
  }
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
