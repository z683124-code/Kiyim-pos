import { NextRequest, NextResponse } from "next/server";
import { isDemoReadOnly, isAllowedInDemoReadOnly } from "@/lib/demo-guard";

const isProd = process.env.NODE_ENV === "production";

export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (isProd) {
      throw new Error("CRITICAL: JWT_SECRET environment variable is missing in production!");
    }
    return "kiyim-pos-secure-jwt-secret-2026-development-only";
  }
  return secret;
}

// Web Crypto API based Edge-compatible JWT verification
async function verifyJwtEdge(
  token: string,
  secret: string
): Promise<{ _id: string; role: string; [key: string]: any } | null> {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const [headerB64, payloadB64, signatureB64] = parts;

    // 1. Signature verification via HMAC-SHA256
    const encoder = new TextEncoder();
    const data = encoder.encode(`${headerB64}.${payloadB64}`);

    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(secret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );

    const sigStr = signatureB64.replace(/-/g, "+").replace(/_/g, "/");
    const paddedSig = sigStr.padEnd(sigStr.length + ((4 - (sigStr.length % 4)) % 4), "=");
    const sigBytes = Uint8Array.from(atob(paddedSig), (c) => c.charCodeAt(0));

    const isValid = await crypto.subtle.verify("HMAC", key, sigBytes, data);
    if (!isValid) return null;

    // 2. Decode payload
    const payloadStr = payloadB64.replace(/-/g, "+").replace(/_/g, "/");
    const paddedPayload = payloadStr.padEnd(payloadStr.length + ((4 - (payloadStr.length % 4)) % 4), "=");
    const decodedBytes = Uint8Array.from(atob(paddedPayload), (c) => c.charCodeAt(0));
    const jsonStr = new TextDecoder().decode(decodedBytes);
    const payload = JSON.parse(jsonStr);

    // 3. Check expiration
    if (payload.exp && Date.now() >= payload.exp * 1000) {
      return null;
    }

    return payload;
  } catch (err) {
    return null;
  }
}

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;

  // Server-side Demo Read-Only Guard for all mutating API routes
  if (pathname.startsWith("/api/")) {
    if (isDemoReadOnly() && !isAllowedInDemoReadOnly(req.method, pathname)) {
      return NextResponse.json(
        {
          success: false,
          demoReadOnly: true,
          error: "Demo rejimida ma'lumotlarni o'zgartirish yoki o'chirish taqiqlangan (Read-Only)",
        },
        { status: 403 }
      );
    }
    return NextResponse.next();
  }

  // Protected paths check
  const isAdminPath = pathname.startsWith("/admin");
  const isCashierPath = pathname.startsWith("/cashier");
  const isReceiverPath = pathname.startsWith("/receiver");

  if (!isAdminPath && !isCashierPath && !isReceiverPath) {
    return NextResponse.next();
  }

  // Read access token cookie
  const token =
    req.cookies.get("kiyim_pos_token")?.value ||
    req.cookies.get("kiyim_pos_session")?.value;

  // 1. If no token, redirect to login page immediately before serving HTML
  if (!token) {
    const loginUrl = new URL("/", req.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl, 307);
  }

  // 2. Verify token
  let jwtSecret: string;
  try {
    jwtSecret = getJwtSecret();
  } catch (err: any) {
    console.error("Middleware critical security error:", err.message);
    return new NextResponse("Server Configuration Error", { status: 500 });
  }

  const payload = await verifyJwtEdge(token, jwtSecret);
  if (!payload || !payload._id || !payload.role) {
    const loginUrl = new URL("/", req.url);
    loginUrl.searchParams.set("error", "session_expired");
    const response = NextResponse.redirect(loginUrl, 307);
    // Clear invalid cookies
    response.cookies.delete("kiyim_pos_token");
    response.cookies.delete("kiyim_pos_session");
    return response;
  }

  // Security: Block any unapproved pending user from accessing POS panels
  if (payload.isPendingApproval) {
    const loginUrl = new URL("/", req.url);
    loginUrl.searchParams.set("error", "pending_approval");
    const response = NextResponse.redirect(loginUrl, 307);
    response.cookies.delete("kiyim_pos_token");
    response.cookies.delete("kiyim_pos_session");
    return response;
  }

  const role = payload.role;

  // 3. Strict Server-Side Role-Based Redirection
  if (isAdminPath && role !== "ADMIN") {
    // Kassir or Tovar qabul qiluvchi trying to access /admin -> redirected to their own panel
    const target = role === "KASSIR" ? "/cashier" : "/receiver";
    return NextResponse.redirect(new URL(target, req.url), 307);
  }

  if (isCashierPath && role !== "KASSIR" && role !== "ADMIN") {
    // Tovar qabul qiluvchi trying to access /cashier -> redirected to their own panel
    return NextResponse.redirect(new URL("/receiver", req.url), 307);
  }

  if (isReceiverPath && role !== "TOVAR_QABUL_QILUVCHI" && role !== "ADMIN") {
    // Kassir trying to access /receiver -> redirected to their own panel
    return NextResponse.redirect(new URL("/cashier", req.url), 307);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/api/:path*", "/admin/:path*", "/cashier/:path*", "/receiver/:path*"],
};
