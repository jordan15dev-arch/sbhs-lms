// Seed sample subjects so the dashboard has real data to render.
//
// Idempotent: subjects are looked up by (teacher, title) and skipped when they
// already exist, so existing enrollments/lesson progress are never touched.
//
// Legacy data: subjects created before the Course → Subject rename (and before
// the junior-high curriculum retitling) are matched through `legacyTitles` and
// updated in place. Module/lesson rows are never deleted — LessonProgress
// cascades from them — so counts in the seed below deliberately match the
// legacy shapes (12 / 10 / 8 / 1 lessons) and lessons are rewritten
// positionally.
//
// Run: npx tsx scripts/seed.ts
// Optional: enroll a student and fake some progress so the dashboard shows
//           stats — npx tsx scripts/seed.ts student@example.com
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { prisma } from "../lib/prisma";

type SeedSubject = {
  title: string;
  description: string;
  published: boolean;
  /** Titles this subject may already exist under (pre-rename / pre-retitled). */
  legacyTitles?: string[];
  modules: { title: string; lessons: string[] }[];
};

const SUBJECTS: SeedSubject[] = [
  {
    title: "Mathematics",
    description:
      "Junior-high math: numbers, algebra, and geometry with plenty of worked examples.",
    published: true,
    // Was "Foundations of Algebra" — same 2×5 shape, so its 3 completed
    // lessons stay attached to Mathematics.
    legacyTitles: ["Foundations of Algebra"],
    modules: [
      {
        title: "Module 1 · Numbers",
        lessons: [
          "Integers",
          "Fractions and decimals",
          "Ratio and proportion",
          "Percentages",
          "Exponents"
        ]
      },
      {
        title: "Module 2 · Algebra",
        lessons: [
          "Variables and expressions",
          "Solving equations",
          "Inequalities",
          "Linear functions",
          "Geometry basics"
        ]
      }
    ]
  },
  {
    title: "Science",
    description:
      "Matter, energy, living systems, and earth science — with a lab focus.",
    published: true,
    // Was "Biology: Cells and Systems" — same 2×4 shape; its 1 completed
    // lesson stays attached to Science.
    legacyTitles: ["Biology: Cells and Systems"],
    modules: [
      {
        title: "Module 1 · Matter and energy",
        lessons: [
          "States of matter",
          "Elements and compounds",
          "Energy and heat",
          "Chemical reactions"
        ]
      },
      {
        title: "Module 2 · Living systems",
        lessons: [
          "Cells",
          "Human body systems",
          "Ecosystems",
          "Earth and space"
        ]
      }
    ]
  },
  {
    title: "English",
    description:
      "Reading comprehension, grammar, and writing across genres.",
    published: true,
    // Was "Introduction to Web Development" — same 3×4 shape; its 7
    // completed lessons stay attached to English.
    legacyTitles: ["Introduction to Web Development"],
    modules: [
      {
        title: "Module 1 · Reading",
        lessons: [
          "Comprehension strategies",
          "Main idea and details",
          "Context clues",
          "Literary genres"
        ]
      },
      {
        title: "Module 2 · Grammar",
        lessons: [
          "Parts of speech",
          "Sentence structure",
          "Punctuation",
          "Subject–verb agreement"
        ]
      },
      {
        title: "Module 3 · Writing",
        lessons: [
          "Paragraph writing",
          "Essay writing",
          "Research skills",
          "Speaking and presenting"
        ]
      }
    ]
  },
  {
    title: "Draft subject (unpublished)",
    description: "A subject the teacher hasn't published yet.",
    published: false,
    legacyTitles: ["Draft course (unpublished)"],
    modules: [{ title: "Module 1", lessons: ["Coming soon"] }]
  }
];

async function seedTeacher() {
  const email = "teacher@example.com";

  const existing = await prisma.user.findUnique({ where: { email } });

  if (existing) {
    return existing;
  }

  return prisma.user.create({
    data: {
      id: randomUUID(),
      name: "Demo Teacher",
      email,
      emailVerified: true
    }
  });
}

/**
 * Rewrite a legacy subject's modules/lessons to the new curriculum, position
 * by position. Existing rows are updated, missing ones created — never
 * deleted, because LessonProgress cascades from lessons.
 */
async function upgradeContent(subjectId: string, seed: SeedSubject) {
  const existingModules = await prisma.module.findMany({
    where: { subjectId },
    orderBy: { position: "asc" },
    include: { lessons: { orderBy: { position: "asc" } } }
  });

  for (const [index, moduleSeed] of seed.modules.entries()) {
    const position = index + 1;
    const moduleRow = existingModules[index];

    if (!moduleRow) {
      await prisma.module.create({
        data: {
          subjectId,
          title: moduleSeed.title,
          position,
          lessons: {
            create: moduleSeed.lessons.map((title, lessonIndex) => ({
              title,
              position: lessonIndex + 1,
              content: `# ${title}\n\nLesson content goes here.`
            }))
          }
        }
      });
      continue;
    }

    await prisma.module.update({
      where: { id: moduleRow.id },
      data: { title: moduleSeed.title }
    });

    for (const [lessonIndex, title] of moduleSeed.lessons.entries()) {
      const content = `# ${title}\n\nLesson content goes here.`;
      const lessonRow = moduleRow.lessons[lessonIndex];

      if (!lessonRow) {
        await prisma.lesson.create({
          data: {
            moduleId: moduleRow.id,
            title,
            position: lessonIndex + 1,
            content
          }
        });
      } else {
        await prisma.lesson.update({
          where: { id: lessonRow.id },
          data: { title, content }
        });
      }
    }

    // Lessons past the seed's list keep their old titles: deleting them
    // would cascade away LessonProgress rows. The seed's shapes match the
    // legacy ones, so this never happens in practice.
  }
}

async function seedSubject(teacherId: string, seed: SeedSubject) {
  const existing = await prisma.subject.findFirst({
    where: { teacherId, title: seed.title }
  });

  if (existing) {
    console.log(`exists:  ${seed.title}`);
    return existing;
  }

  const legacy = seed.legacyTitles?.length
    ? await prisma.subject.findFirst({
        where: { teacherId, title: { in: seed.legacyTitles } }
      })
    : null;

  if (legacy) {
    await prisma.subject.update({
      where: { id: legacy.id },
      data: {
        title: seed.title,
        description: seed.description,
        published: seed.published
      }
    });
    await upgradeContent(legacy.id, seed);
    console.log(`updated: ${seed.title} (was "${legacy.title}")`);
    return legacy;
  }

  const subject = await prisma.subject.create({
    data: {
      title: seed.title,
      description: seed.description,
      published: seed.published,
      teacherId,
      modules: {
        create: seed.modules.map((module, moduleIndex) => ({
          title: module.title,
          position: moduleIndex + 1,
          lessons: {
            create: module.lessons.map((title, lessonIndex) => ({
              title,
              position: lessonIndex + 1,
              content: `# ${title}\n\nLesson content goes here.`
            }))
          }
        }))
      }
    },
    include: {
      modules: { include: { lessons: true } }
    }
  });

  const lessons = subject.modules.reduce(
    (total, module) => total + module.lessons.length,
    0
  );
  console.log(`created: ${subject.title} (${lessons} lessons)`);

  return subject;
}

/**
 * Enroll a student and mark some lessons complete, with `completedAt`
 * spread across the last few days so the streak stat has something to show.
 */
async function seedStudentProgress(email: string) {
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
        orderBy: { position: "asc" },
        include: {
          lessons: { orderBy: { position: "asc" } }
        }
      }
    }
  });

  // Which subject → how many of its lessons are done, and how far back the
  // completions reach (in days), so different subjects show different bars.
  const plan = [
    { title: "English", completed: 7, spreadDays: 3 },
    { title: "Mathematics", completed: 3, spreadDays: 6 },
    { title: "Science", completed: 1, spreadDays: 1 }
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
      // Spread across `spreadDays` days ending today.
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
}

async function main() {
  const studentEmail = process.argv[2];

  const teacher = await seedTeacher();
  console.log(`teacher:  ${teacher.email} (${teacher.id})`);

  for (const seed of SUBJECTS) {
    await seedSubject(teacher.id, seed);
  }

  if (studentEmail) {
    await seedStudentProgress(studentEmail);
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
