import { prisma } from "@/lib/prisma";
import { Prisma } from "@/src/generated/prisma/client";

/** The subject-term has been finalized; nothing may change any more. */
export class TermFinalizedError extends Error {
  constructor() {
    super("This term has been finalized and is read-only.");
    this.name = "TermFinalizedError";
  }
}

/** The subject-term row does not exist. */
export class NotFoundError extends Error {
  constructor(message = "That item could not be found.") {
    super(message);
    this.name = "NotFoundError";
  }
}

function isSerializationFailure(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2034"
  );
}

/**
 * Run a mutation under the finalization lock.
 *
 * The `finalizedAt` check and the write share one `Serializable` transaction,
 * so a concurrent `finalizeTerm` either commits before this check (and the
 * mutation is rejected) or loses the serialization conflict and retries. A
 * plain "reject if finalized, then write" cannot make that guarantee.
 */
export async function withWritableTerm<T>(
  subjectTermId: string,
  fn: (tx: Prisma.TransactionClient) => Promise<T>
): Promise<T> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const term = await tx.subjectTerm.findUnique({
            where: { id: subjectTermId },
            select: { finalizedAt: true }
          });

          if (!term) {
            throw new NotFoundError("That subject term could not be found.");
          }

          if (term.finalizedAt) {
            throw new TermFinalizedError();
          }

          return fn(tx);
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable }
      );
    } catch (error) {
      if (attempt === 0 && isSerializationFailure(error)) {
        continue;
      }

      throw error;
    }
  }

  throw new Error("Unreachable: withWritableTerm retry loop exhausted.");
}
