import {
  AsteroidPrediction,
  DatasetOverviewResponse,
  DatasetQueryResponse,
  HealthResponse,
  LiveFeedResponse,
  MetricsPayload,
} from "@shared/types";

const TOKEN_KEY = "argus.session";

export function getAuthToken(): string {
  try {
    return sessionStorage.getItem(TOKEN_KEY) ?? "";
  } catch {
    return "";
  }
}

function setAuthToken(token: string): void {
  try {
    if (token) sessionStorage.setItem(TOKEN_KEY, token);
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    /* storage unavailable: the gate will simply ask again */
  }
}

export class AuthRequiredError extends Error {
  constructor() {
    super("Password required.");
    this.name = "AuthRequiredError";
  }
}

function authHeaders(init?: RequestInit): HeadersInit {
  const token = getAuthToken();
  return { ...(init?.headers as Record<string, string> | undefined), ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: authHeaders(init) });
  const body = (await res.json()) as T & { error?: string };
  if (res.status === 401 && getAuthToken()) {
    setAuthToken("");
    window.dispatchEvent(new Event("argus:auth-expired"));
    throw new AuthRequiredError();
  }
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
}

export async function verifySession(): Promise<boolean> {
  if (!getAuthToken()) return false;
  const res = await fetch("/api/auth/check", { headers: authHeaders() });
  if (!res.ok) setAuthToken("");
  return res.ok;
}

export async function login(password: string): Promise<void> {
  const res = await fetch("/api/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const body = (await res.json()) as { token?: string; error?: string };
  if (!res.ok || !body.token) throw new Error(body.error || "Could not sign in.");
  setAuthToken(body.token);
}

export function logout(): void {
  setAuthToken("");
}

/** The tree image sits behind the password, so it is fetched with the session header and shown from a blob URL. */
export async function fetchTreeImageUrl(): Promise<string> {
  const res = await fetch("/api/assets/tree", { headers: authHeaders() });
  if (!res.ok) throw new Error(res.status === 404 ? "argus_tree.png not found." : "Could not load the tree image.");
  return URL.createObjectURL(await res.blob());
}

export function fetchHealth(): Promise<HealthResponse> {
  return requestJson<HealthResponse>("/api/health");
}

export function fetchMetrics(): Promise<MetricsPayload> {
  return requestJson<MetricsPayload>("/api/metrics");
}

export function fetchLiveFeed(params: {
  startDate?: string;
  endDate?: string;
  mode?: "latest_day" | "all_days";
}): Promise<LiveFeedResponse> {
  const qs = new URLSearchParams();
  if (params.startDate) qs.set("startDate", params.startDate);
  if (params.endDate) qs.set("endDate", params.endDate);
  if (params.mode) qs.set("mode", params.mode);
  return requestJson<LiveFeedResponse>(`/api/neo/live?${qs.toString()}`);
}

export function simulateAsteroid(payload: {
  name: string;
  diameter_m: number;
  velocity_kmh: number;
  miss_km: number;
  magnitude: number;
  nasa_hazardous: boolean;
}): Promise<AsteroidPrediction> {
  return requestJson<AsteroidPrediction>("/api/predict/custom", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function fetchDatasetOverview(): Promise<DatasetOverviewResponse> {
  return requestJson<DatasetOverviewResponse>("/api/dataset/overview");
}

export function queryDataset(params: {
  date?: string;
  search?: string;
  hazardous?: "all" | "hazardous" | "safe";
  limit?: number;
}): Promise<DatasetQueryResponse> {
  const qs = new URLSearchParams();
  if (params.date) qs.set("date", params.date);
  if (params.search) qs.set("search", params.search);
  if (params.hazardous) qs.set("hazardous", params.hazardous);
  if (params.limit) qs.set("limit", String(params.limit));
  return requestJson<DatasetQueryResponse>(`/api/dataset/approaches?${qs.toString()}`);
}
