import { toNextJsHandler } from "better-auth/next-js";
import { auth, createServerAuth } from "@/server/auth/auth";
import { candidateEndpointAllowed, candidateOrigin, isCandidateRequest } from "@/server/auth/candidate";

// Mounts every Better Auth endpoint under /api/auth/*.
const origin = candidateOrigin(process.env);
const candidate = origin ? createServerAuth(origin, true) : undefined;
const canonical = origin ? new URL(process.env.BETTER_AUTH_URL!) : undefined;

export const { GET, POST } = toNextJsHandler(async (request: Request) => {
  if (origin && candidate && canonical) {
    if (isCandidateRequest(request, origin) && candidateEndpointAllowed(request, origin)) {
      return candidate.handler(request);
    }
    if (request.headers.get("host") !== canonical.host || new URL(request.url).origin === origin) {
      return Response.json({ code: "FORBIDDEN" }, { status: 403 });
    }
  }
  return auth.handler(request);
});

