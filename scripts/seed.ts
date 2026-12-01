// Seed sample courses so the dashboard has real data to render.
//
// Idempotent: courses are looked up by (teacher, title) and skipped when they
// already exist, so existing enrollments/lesson progress are never touched.
//
// Run: npx tsx scripts/seed.ts
// Optional: enroll a student and fake some progress so the dashboard shows
//           stats — npx tsx scripts/seed.ts student@example.com
import "dotenv/config";

import { randomUUID } from "node:crypto";

import { prisma } from "../lib/prisma";

type SeedCourse = {
  title: string;
  description: string;
  modules: { title: string; lessons: string[] }[];
};

const COURSES: SeedCourse[] = [
  {
    title: "Introduction to Web Development",
    description:
      "HTML, CSS, and the basics of how the web fits together — from your first page to styling it properly.",
    modules: [
      {
        title: "Module 1 · The Web",
        lessons: [
          "How the web works",
          "Your first HTML page",
          "Structuring content",
          "Links and navigation"
        ]
      },
      {
        title: "Module 2 · Styling",
        lessons: [
          "CSS selectors",
          "The box model",
          "Layout with flexbox",
          "Responsive basics"
        ]
      },
      {
        title: "Module 3 · JavaScript",
        lessons: [
          "Variables and types",
          "Functions",
          "The DOM",
          "Events"
        ]
      }
    ]
  },
  {
    title: "Foundations of Algebra",
    description:
      "Variables, equations, and graphs — the building blocks for everything that comes after.",
    modules: [
      {
        title: "Module 1 · Expressions",
        lessons: [
          "What are variables",
          "Simplifying expressions",
          "Order of operations",
          "Like terms",
          "Expanding brackets"
        ]
      },
      {
        title: "Module 2 · Equations",
        lessons: [
          "One-step equations",
          "Two-step equations",
          "Equations with variables on both sides",
          "Word problems",
          "Checking your solution"
        ]
      }
    ]
  },
  {
    title: "Biology: Cells and Systems",
    description:
      "The cell as the unit of life, and how specialised cells combine into working systems.",
    modules: [
      {
        title: "Module 1 · The Cell",
        lessons: [
          "Cell theory",
          "Plant vs animal cells",
          "Inside the nucleus",
          "Transport across membranes"
        ]
      },
      {
        title: "Module 2 · Systems",
        lessons: [
          "Tissues and organs",
          "The digestive system",
          "Gas exchange",
          "Coordination"
        ]
      }
    ]
  }
];

// Not published — must NOT appear in the student's browse list.
const DRAFT: SeedCourse = {
  title: "Draft course (unpublished)",
  description: "A course the teacher hasn't published yet.",
  modules: [
    {
      title: "Module 1",
      lessons: ["Coming soon"]
    }
  ]
};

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

async function seedCourse(teacherId: string, seed: SeedCourse, published: boolean) {
  const existing = await prisma.course.findFirst({
    where: { teacherId, title: seed.title }
  });

  if (existing) {
    console.log(`exists:  ${seed.title}`);
    return existing;
  }

  const course = await prisma.course.create({
    data: {
      title: seed.title,
      description: seed.description,
      published,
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

  const lessons = course.modules.reduce(
    (total, module) => total + module.lessons.length,
    0
  );
  console.log(`created: ${course.title} (${lessons} lessons)`);

  return course;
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

  const courses = await prisma.course.findMany({
    where: { published: true },
    include: {
      modules: {
        orderBy: { position: "asc" },
        include: {
          lessons: { orderBy: { position: "asc" } }
        }
      }
    }
  });

  // Which course → how many of its lessons are done, and how far back the
  // completions reach (in days), so different courses show different bars.
  const plan = [
    { courseIndex: 0, completed: 7, spreadDays: 3 },
    { courseIndex: 1, completed: 3, spreadDays: 6 },
    { courseIndex: 2, completed: 1, spreadDays: 1 }
  ];

  for (const step of plan) {
    const course = courses[step.courseIndex];
    if (!course) continue;

    const lessons = course.modules.flatMap((module) => module.lessons);
    const done = lessons.slice(0, step.completed);
    if (done.length === 0) continue;

    const enrollment = await prisma.enrollment.upsert({
      where: {
        studentId_courseId: { studentId: student.id, courseId: course.id }
      },
      create: { studentId: student.id, courseId: course.id },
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
      `progress: ${student.email} → ${course.title} (${done.length}/${lessons.length})`
    );
  }
}

async function main() {
  const studentEmail = process.argv[2];

  const teacher = await seedTeacher();
  console.log(`teacher:  ${teacher.email} (${teacher.id})`);

  await seedCourse(teacher.id, COURSES[0], true);
  await seedCourse(teacher.id, COURSES[1], true);
  await seedCourse(teacher.id, COURSES[2], true);
  await seedCourse(teacher.id, DRAFT, false);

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
