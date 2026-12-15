"use client";

// Client-Side Unified API Client with Silent Token Refresh & Cross-Tab Concurrency

const AUTH_SYNC_CHANNEL_NAME = "kiyim_pos_auth_sync";
let authBroadcastChannel: BroadcastChannel | null = null;

if (typeof window !== "undefined" && "BroadcastChannel" in window) {
  try {
    authBroadcastChannel = new BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
  } catch {
    authBroadcastChannel = null;
  }
}

// Single-flight promise in current tab
let activeRefreshPromise: Promise<boolean> | null = null;

// Track last successful refresh timestamp for pre-emptive refresh
let lastRefreshTime = Date.now();
let silentRefreshTimer: any = null;

export function broadcastAuthEvent(event: { type: string; payload?: any }) {
  if (authBroadcastChannel) {
    try {
      authBroadcastChannel.postMessage(event);
    } catch {}
  }
}

// Listen for cross-tab auth events
if (authBroadcastChannel) {
  authBroadcastChannel.onmessage = (event) => {
    const data = event.data;
    if (data?.type === "SESSION_EXPIRED" || data?.type === "LOGOUT") {
      if (typeof window !== "undefined" && window.location.pathname !== "/") {
        window.location.href = "/";
      }
    } else if (data?.type === "REFRESH_SUCCESS") {
      lastRefreshTime = Date.now();
    }
  };
}

/**
 * Execute token refresh with single-flight locking and Web Locks API (cross-tab safe)
 */
export async function refreshAuthToken(): Promise<boolean> {
  if (typeof window === "undefined") return false;

  // 1. If a refresh is already in-flight in this tab, reuse its promise
  if (activeRefreshPromise) {
    return activeRefreshPromise;
  }

  activeRefreshPromise = (async () => {
    try {
      // 2. Cross-tab synchronization via Web Locks API if available
      if (navigator?.locks?.request) {
        return await navigator.locks.request("kiyim_pos_refresh_lock", async () => {
          // Check if another tab just finished refreshing while we were waiting for the lock
          if (Date.now() - lastRefreshTime < 4000) {
            return true;
          }
          return await executeRefreshCall();
        });
      }

      return await executeRefreshCall();
    } finally {
      activeRefreshPromise = null;
    }
  })();

  return activeRefreshPromise;
}

async function executeRefreshCall(): Promise<boolean> {
  try {
    broadcastAuthEvent({ type: "REFRESH_STARTED" });

    const res = await fetch("/api/auth/refresh", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
    });

    if (res.ok) {
      lastRefreshTime = Date.now();
      broadcastAuthEvent({ type: "REFRESH_SUCCESS" });
      return true;
    }

    if (res.status === 401) {
      broadcastAuthEvent({ type: "SESSION_EXPIRED" });
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Unified fetch wrapper:
 * - Automatically retries on 401 after silent refresh
 * - Notifies Admin Lock on 423
 * - Handles single-flight coordination
 */
export async function fetchWithAuth(
  input: RequestInfo | URL,
  init?: RequestInit & { _retry?: boolean }
): Promise<Response> {
  const urlString = typeof input === "string" ? input : input.toString();

  // 1. Initial request
  const response = await fetch(input, init);

  // 2. Check for Admin 30-Second Inactivity Lock (423 Locked)
  if (response.status === 423) {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("kiyim_pos_admin_locked"));
    }
    return response;
  }

  // 3. Check for 401 Unauthorized
  if (response.status === 401) {
    // Skip retry on auth endpoints to avoid loops
    const isAuthEndpoint =
      urlString.includes("/api/auth/login") ||
      urlString.includes("/api/auth/register") ||
      urlString.includes("/api/auth/refresh") ||
      urlString.includes("/api/auth/logout");

    if (isAuthEndpoint || init?._retry) {
      return response;
    }

    // Attempt single-flight refresh
    const refreshed = await refreshAuthToken();
    if (refreshed) {
      // Retry original request once
      const retryInit = { ...init, _retry: true };
      const retryResponse = await fetch(input, retryInit);

      if (retryResponse.status === 423 && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("kiyim_pos_admin_locked"));
      }
      return retryResponse;
    } else {
      // Refresh failed, session has ended
      if (typeof window !== "undefined" && window.location.pathname !== "/") {
        window.location.href = "/";
      }
    }
  }

  return response;
}

/**
 * Pre-emptive silent refresh scheduler:
 * Checks every 60 seconds; refreshes token when ~12 minutes have elapsed
 * (well before the 15-minute access token expiry)
 */
export function startPreemptiveRefresh() {
  if (typeof window === "undefined" || silentRefreshTimer) return;

  const CHECK_INTERVAL_MS = 60 * 1000; // Check every 60s
  const REFRESH_THRESHOLD_MS = 12 * 60 * 1000; // Pre-emptively refresh after 12 minutes

  silentRefreshTimer = setInterval(async () => {
    const elapsed = Date.now() - lastRefreshTime;
    if (elapsed >= REFRESH_THRESHOLD_MS) {
      await refreshAuthToken();
    }
  }, CHECK_INTERVAL_MS);
}

export function stopPreemptiveRefresh() {
  if (silentRefreshTimer) {
    clearInterval(silentRefreshTimer);
    silentRefreshTimer = null;
  }
}
