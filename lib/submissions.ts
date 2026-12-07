import { prisma, isPrismaError } from "@/lib/prisma";
import { Prisma } from "@/lib/generated/prisma/client";

export type SubmissionStatus = "new" | "responded";

// A contact-form message. Who sent it comes from the related Visitor row,
// never copied onto the submission.
export type Submission = {
  id: string;
  message: string;
  status: SubmissionStatus;
  submittedAt: string;
  visitor: {
    id: string;
    name: string;
    email: string;
  };
};

// What the contact form collects. name/email create or update the Visitor.
export type SubmissionInput = {
  name: string;
  email: string;
  message: string;
};

// What public listings may show: the message and triage state, but never
// who sent it.
export type PublicSubmission = {
  message: string;
  status: SubmissionStatus;
  submittedAt: string;
};

const submissionInclude = {
  visitor: true,
} satisfies Prisma.SubmissionInclude;

type SubmissionRow = Prisma.SubmissionGetPayload<{
  include: { visitor: true };
}>;

function toSubmission(row: SubmissionRow): Submission {
  return {
    id: row.id,
    message: row.message,
    status: row.status,
    submittedAt: row.createdAt.toISOString(),
    visitor: {
      id: row.visitor.id,
      name: row.visitor.name,
      email: row.visitor.email,
    },
  };
}

export async function readSubmissions(): Promise<Submission[]> {
  const rows = await prisma.submission.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    include: submissionInclude,
  });
  return rows.map(toSubmission);
}

export async function readPublicSubmissions(): Promise<PublicSubmission[]> {
  const rows = await prisma.submission.findMany({
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { message: true, status: true, createdAt: true },
  });
  return rows.map((row) => ({
    message: row.message,
    status: row.status,
    submittedAt: row.createdAt.toISOString(),
  }));
}

export async function appendSubmission(
  input: SubmissionInput,
): Promise<Submission> {
  const row = await prisma.$transaction(async (tx) => {
    // One visitor per email; keep their name up to date.
    const visitor = await tx.visitor.upsert({
      where: { email: input.email.toLowerCase() },
      create: { email: input.email.toLowerCase(), name: input.name },
      update: { name: input.name },
    });

    return tx.submission.create({
      data: {
        message: input.message,
        visitorId: visitor.id,
      },
      include: submissionInclude,
    });
  });
  return toSubmission(row);
}

export async function updateSubmission(
  id: string,
  patch: Partial<Pick<Submission, "status">>,
): Promise<Submission | undefined> {
  try {
    const row = await prisma.submission.update({
      where: { id },
      data: {
        ...(patch.status !== undefined ? { status: patch.status } : {}),
      },
      include: submissionInclude,
    });
    return toSubmission(row);
  } catch (error) {
    if (isPrismaError(error, "P2025")) return undefined;
    throw error;
  }
}

export async function deleteSubmission(id: string): Promise<boolean> {
  try {
    await prisma.submission.delete({ where: { id } });
    return true;
  } catch (error) {
    if (isPrismaError(error, "P2025")) return false;
    throw error;
  }
}
