import {
  AsteroidPrediction,
  DatasetOverviewResponse,
  DatasetQueryResponse,
  HealthResponse,
  LiveFeedResponse,
  MetricsPayload,
} from "@shared/types";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const body = (await res.json()) as T & { error?: string };
  if (!res.ok) {
    throw new Error(body.error || `Request failed (${res.status})`);
  }
  return body;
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
