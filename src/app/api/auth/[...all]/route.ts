import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/server/auth/auth";

// Mounts every Better Auth endpoint under /api/auth/*.
export const { GET, POST } = toNextJsHandler(auth.handler);

