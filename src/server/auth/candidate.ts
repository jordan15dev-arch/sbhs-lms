/** Only a per-deployment runtime flag may select Vercel's immutable URL.
 * Never add the candidate to the production instance's trusted origins. */
export function candidateOrigin(env: Record<string, string | undefined>) {
  const host = env.VERCEL_URL;
  if (!env.BETTER_AUTH_URL || !URL.canParse(env.BETTER_AUTH_URL)) return undefined;
  const canonical = new URL(env.BETTER_AUTH_URL);
  if (
    canonical.protocol !== "https:" ||
    canonical.hostname === host ||
    env.SBHS_CANDIDATE_AUTH !== "enabled" ||
    env.VERCEL !== "1" ||
    env.VERCEL_ENV !== "production" ||
    env.BETTER_AUTH_TRUSTED_ORIGINS ||
    !host ||
    !/^[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.vercel\.app$/.test(host) ||
    host === env.VERCEL_BRANCH_URL ||
    host === env.VERCEL_PROJECT_PRODUCTION_URL
  ) return undefined;
  return `https://${host}`;
}

export function isCandidateRequest(request: Request, origin: string) {
  const url = new URL(request.url);
  // next start can reconstruct the URL with the internal listener address.
  // Never derive the public origin from forwarded headers or that address.
  return request.headers.get("host") === new URL(origin).host &&
    url.protocol === "https:" &&
    (url.origin === origin || url.hostname === "127.0.0.1" || url.hostname === "localhost");
}

// Candidate acceptance only needs existing verified accounts. Keep email,
// registration, OAuth, passkeys and account administration on the real site.
const endpoints = new Set([
  "GET /api/auth/ok", "GET /api/auth/get-session",
  "POST /api/auth/sign-in/email", "POST /api/auth/sign-in/username",
  "POST /api/auth/sign-out",
]);

export function candidateEndpointAllowed(request: Request, origin: string) {
  const supplied = request.headers.get("origin");
  return (supplied === origin || (request.method === "GET" && supplied === null)) &&
    endpoints.has(`${request.method} ${new URL(request.url).pathname}`);
}
