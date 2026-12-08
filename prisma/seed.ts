import "dotenv/config";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../lib/generated/prisma/client";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
});

/** Email marker for everything the seed owns — cleanup only ever touches these. */
const SEED_SUFFIX = "@example.dev";
const SEED_NOTE_PREFIX = "seed:";

function futureSlot(daysFromNow: number, hourUtc: number): Date {
  const slot = new Date();
  slot.setUTCDate(slot.getUTCDate() + daysFromNow);
  slot.setUTCHours(hourUtc, 0, 0, 0);
  return slot;
}

function isoDate(daysFromNow: number): string {
  return futureSlot(daysFromNow, 12).toISOString().slice(0, 10);
}

async function main() {
  // Reset only rows the seed created in earlier runs (marked by SEED_SUFFIX /
  // SEED_NOTE_PREFIX). Real visitor data is never touched.
  await prisma.question.deleteMany({
    where: { booking: { visitor: { email: { endsWith: SEED_SUFFIX } } } },
  });
  await prisma.booking.deleteMany({
    where: { visitor: { email: { endsWith: SEED_SUFFIX } } },
  });
  await prisma.submission.deleteMany({
    where: { visitor: { email: { endsWith: SEED_SUFFIX } } },
  });
  await prisma.visitor.deleteMany({
    where: { email: { endsWith: SEED_SUFFIX } },
  });
  await prisma.blockedDay.deleteMany({
    where: { note: { startsWith: SEED_NOTE_PREFIX } },
  });

  // Visitor 1 exercises the booking flow: two bookings, with questions on one.
  const ada = await prisma.visitor.create({
    data: {
      name: "Ada Example",
      email: `ada${SEED_SUFFIX}`,
      bookings: {
        create: [
          {
            code: "SEED01",
            topic: "Portfolio review",
            company: "Example Labs",
            slot: futureSlot(3, 17),
            status: "confirmed",
            link: "https://meet.google.com/seed-demo-call",
            askedQuestions: {
              create: [
                { text: "Which project are you proudest of, and why?" },
                { text: "How did you measure impact on the analytics work?" },
              ],
            },
          },
          {
            code: "SEED02",
            topic: "Internship hunt",
            slot: futureSlot(8, 20),
            status: "requested",
            askedQuestions: {
              create: [{ text: "What do SCU recruiters look for first?" }],
            },
          },
        ],
      },
    },
  });

  // Visitor 2 exercises the contact flow: one new, one answered submission.
  const grace = await prisma.visitor.create({
    data: {
      name: "Grace Example",
      email: `grace${SEED_SUFFIX}`,
      submissions: {
        create: [
          {
            message:
              "Hi! I am a sophomore studying IS — could I ask about your path from ISBA into product roles?",
            status: "new",
          },
          {
            message:
              "The terminal theme is delightful. What stack is the site built on?",
            status: "responded",
          },
        ],
      },
    },
  });

  // Availability: one blocked day the scheduler will grey out.
  const blocked = await prisma.blockedDay.create({
    data: {
      date: isoDate(5),
      note: `${SEED_NOTE_PREFIX}conference travel`,
    },
  });

  const [bookings, questions, submissions, visitors, blockedDays] =
    await Promise.all([
      prisma.booking.count(),
      prisma.question.count(),
      prisma.submission.count(),
      prisma.visitor.count(),
      prisma.blockedDay.count(),
    ]);

  console.log("Seed complete.");
  console.log(
    `  visitors=${visitors} bookings=${bookings} questions=${questions} submissions=${submissions} blockedDays=${blockedDays}`,
  );
  console.log(
    `  ada=${ada.email} (2 bookings, 3 questions) grace=${grace.email} (2 submissions) blocked=${blocked.date}`,
  );
  console.log("  Re-running the seed resets these rows; real data is untouched.");
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
