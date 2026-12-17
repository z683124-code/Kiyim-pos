/**
 * Edge-compatible Demo Read-Only & Vercel environment guards.
 * Must NOT import Node-only modules (fs, path, node:sqlite) so middleware.ts can use it.
 */

export function isDemoReadOnly(): boolean {
  return process.env.DEMO_READ_ONLY === "true";
}

export function isVercelEnvironment(): boolean {
  return process.env.VERCEL === "1" || process.env.VERCEL === "true";
}

export const DEMO_ALLOWED_MUTATION_PATHS = [
  "/api/auth/login",
  "/api/auth/logout",
  "/api/auth/admin-unlock",
  "/api/auth/admin-heartbeat",
  "/api/auth/refresh",
];

export function isAllowedInDemoReadOnly(method: string, pathname: string): boolean {
  const m = method.toUpperCase();
  if (m === "GET" || m === "HEAD" || m === "OPTIONS") {
    return true;
  }
  return DEMO_ALLOWED_MUTATION_PATHS.some(
    (allowed) => pathname === allowed || pathname.startsWith(allowed + "/")
  );
}
