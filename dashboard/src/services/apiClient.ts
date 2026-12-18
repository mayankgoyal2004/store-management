const RAW_BASE_URL = (import.meta.env.VITE_BASE_URL || "").trim();

export const API_CONFIG_ERROR = !RAW_BASE_URL
  ? "Missing VITE_BASE_URL configuration. Set VITE_BASE_URL (e.g., http://localhost:5173 locally or https://erp.example.com in production) in dashboard/.env."
  : /\/admin\/?$/i.test(RAW_BASE_URL)
    ? "Invalid VITE_BASE_URL configuration. Omit the /admin suffix because API endpoint paths already include /admin."
    : null;

const BASE_URL = RAW_BASE_URL.replace(/\/+$/, "");
const AUTH_BROADCAST_KEY = "freshmart_auth_sync_event";

export class ApiError extends Error {
  status: number;
  code?: string;
  errors?: Record<string, string[]>;

  constructor(
    status: number,
    message: string,
    options?: { code?: string; errors?: Record<string, string[]> },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = options?.code;
    this.errors = options?.errors;
  }
}

let inMemoryAccessToken: string | null = null;
let inFlightRefresh: Promise<string | null> | null = null;

type SessionCallbacks = {
  onSessionExpired?: () => void;
  onPasswordChangeRequired?: () => void;
  onCrossTabSync?: (event: {
    type: "LOGIN" | "LOGOUT" | "PASSWORD_CHANGED";
    adminId?: string;
  }) => void;
};

let callbacks: SessionCallbacks = {};

export function registerSessionCallbacks(next: SessionCallbacks) {
  callbacks = next;
}

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

const channel =
  typeof BroadcastChannel !== "undefined"
    ? new BroadcastChannel("freshmart_auth_sync")
    : null;

export function broadcastAuthEvent(payload: {
  type: "LOGIN" | "LOGOUT" | "PASSWORD_CHANGED";
  adminId?: string;
}) {
  try {
    channel?.postMessage(payload);
    localStorage.setItem(
      AUTH_BROADCAST_KEY,
      JSON.stringify({ ...payload, ts: Date.now() }),
    );
  } catch {
    // Ignore storage/channel errors in restricted browsers
  }
}

if (typeof window !== "undefined") {
  channel?.addEventListener("message", (ev) => {
    if (ev.data && typeof ev.data.type === "string") {
      callbacks.onCrossTabSync?.(ev.data);
    }
  });
  window.addEventListener("storage", (ev) => {
    if (ev.key === AUTH_BROADCAST_KEY && ev.newValue) {
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed && typeof parsed.type === "string") {
          callbacks.onCrossTabSync?.(parsed);
        }
      } catch {
        // Ignore malformed event
      }
    }
  });
}

function buildUrl(
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): string {
  if (API_CONFIG_ERROR) {
    throw new ApiError(0, API_CONFIG_ERROR, { code: "CONFIG_ERROR" });
  }
  const cleanPath = path.startsWith("/") ? path : `/${path}`;
  const base = `${BASE_URL}${cleanPath}`;
  if (!query) return base;
  const params = new URLSearchParams();
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== "") params.set(k, String(v));
  });
  const qs = params.toString();
  return qs ? `${base}?${qs}` : base;
}

export async function refreshAccessToken(): Promise<string | null> {
  if (API_CONFIG_ERROR) {
    return null;
  }
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    try {
      const res = await fetch(buildUrl("/admin/auth/refresh"), {
        method: "POST",
        credentials: "include",
      });
      if (!res.ok) {
        inMemoryAccessToken = null;
        return null;
      }
      const json = (await res.json()) as { data?: { accessToken?: string } };
      const nextToken = json?.data?.accessToken ?? null;
      inMemoryAccessToken = nextToken;
      return nextToken;
    } catch {
      inMemoryAccessToken = null;
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

interface FetchOptions {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  headers?: Record<string, string>;
  skipAuthRefresh?: boolean;
}

async function executeAuthenticatedFetch(
  path: string,
  options: FetchOptions = {},
): Promise<Response> {
  const {
    method = "GET",
    body,
    query,
    headers: customHeaders,
    skipAuthRefresh = false,
  } = options;

  const send = async (token: string | null) => {
    const headers: Record<string, string> = { ...(customHeaders ?? {}) };
    if (body !== undefined) {
      headers["Content-Type"] = "application/json";
    }
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }

    return fetch(buildUrl(path, query), {
      method,
      headers,
      credentials: "include",
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  };

  let res = await send(inMemoryAccessToken);

  if (res.status === 401 && !skipAuthRefresh) {
    const refreshed = await refreshAccessToken();
    if (refreshed) {
      res = await send(refreshed);
    } else {
      callbacks.onSessionExpired?.();
    }
  }

  return res;
}

export async function apiRequest<T>(
  path: string,
  options: FetchOptions = {},
): Promise<T> {
  const res = await executeAuthenticatedFetch(path, options);

  let json: any = null;
  try {
    json = await res.json();
  } catch {
    // Non-JSON response
  }

  if (!res.ok) {
    if (res.status === 403 && json?.code === "PASSWORD_CHANGE_REQUIRED") {
      callbacks.onPasswordChangeRequired?.();
    }
    throw new ApiError(
      res.status,
      json?.message || `Request failed (${res.status})`,
      {
        code: json?.code,
        errors: json?.errors,
      },
    );
  }

  return json as T;
}

export async function apiTextRequest(
  path: string,
  options: FetchOptions = {},
): Promise<string> {
  const res = await executeAuthenticatedFetch(path, options);
  const text = await res.text();
  if (!res.ok) {
    let json: any = null;
    try {
      json = JSON.parse(text);
    } catch {
      // ignore non-JSON error
    }
    throw new ApiError(
      res.status,
      json?.message || `Request failed (${res.status})`,
      { code: json?.code, errors: json?.errors },
    );
  }
  return text;
}
