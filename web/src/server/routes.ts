import { Router } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import {
  ArgusConstants,
  AsteroidPrediction,
  DatasetOverviewResponse,
  DatasetQueryResponse,
  HealthResponse,
  LiveFeedResponse,
  MetricsPayload,
} from "../shared/types.js";
import { fetchNasaNeoFeed } from "./nasaService.js";
import { createAuthRouter, requireAuth } from "./auth.js";
import { PythonInferenceBridge } from "./pythonBridge.js";

interface WorkerHealthPayload {
  worker_ready: boolean;
  model_meta: HealthResponse["model_meta"];
  constants: ArgusConstants;
}

export function createApiRouter(bridge: PythonInferenceBridge, argusRoot: string): Router {
  const router = Router();

  router.use("/auth", createAuthRouter());

  const getApiKey = (): string => process.env.NASA_API_KEY?.trim() || "";

  router.get("/health", async (_req, res) => {
    try {
      const workerHealth = await bridge.call<WorkerHealthPayload>("health");
      const payload: HealthResponse = {
        ok: true,
        worker_ready: workerHealth.worker_ready,
        nasa_key_configured: Boolean(getApiKey()),
        model_meta: workerHealth.model_meta,
      };
      res.json(payload);
    } catch (err) {
      res.status(503).json({
        ok: false,
        worker_ready: false,
        nasa_key_configured: Boolean(getApiKey()),
        error: err instanceof Error ? err.message : String(err),
      });
    }
  });

  router.get("/metrics", requireAuth, async (_req, res) => {
    try {
      const [metricsRaw, workerHealth] = await Promise.all([
        fs.readFile(path.join(argusRoot, "argus_metrics.json"), "utf8"),
        bridge.call<WorkerHealthPayload>("health"),
      ]);
      const parsed = JSON.parse(metricsRaw) as Omit<MetricsPayload, "constants">;
      const payload: MetricsPayload = {
        constants: workerHealth.constants,
        ...parsed,
      };
      res.json(payload);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to load model metrics.",
      });
    }
  });

  router.get("/neo/live", async (req, res) => {
    const apiKey = getApiKey();
    if (!apiKey) {
      res.status(400).json({
        error: "NASA_API_KEY is not configured in .env. Use the Historical Dataset or What-If Simulator, or add NASA_API_KEY to .env.",
      });
      return;
    }

    const startDate = typeof req.query.startDate === "string" ? req.query.startDate.trim() : undefined;
    const endDate = typeof req.query.endDate === "string" ? req.query.endDate.trim() : undefined;
    const mode = req.query.mode === "all_days" ? "all_days" : "latest_day";

    try {
      const feed = await fetchNasaNeoFeed({ apiKey, startDate, endDate, mode });
      const scored = await bridge.call<{ results: AsteroidPrediction[] }>("predict_batch", {
        items: feed.items,
      });

      const response: LiveFeedResponse = {
        source: "nasa_neows",
        start_date: feed.startDate,
        end_date: feed.endDate,
        active_date: feed.activeDate,
        available_dates: feed.availableDates,
        total_detected: scored.results.length,
        nasa_hazardous_count: scored.results.filter((r) => r.nasa_hazardous).length,
        ml_elevated_count: scored.results.filter((r) => r.ml_risk_score >= 40).length,
        results: scored.results,
      };
      res.json(response);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : "Failed to fetch live NASA NEO feed.",
      });
    }
  });

  router.post("/predict/custom", async (req, res) => {
    const body = req.body as Record<string, unknown> | undefined;
    const diameterM = Number(body?.diameter_m);
    const velocityKmh = Number(body?.velocity_kmh);
    const missKm = Number(body?.miss_km);
    const magnitude = Number(body?.magnitude);
    const nasaHazardous = Boolean(body?.nasa_hazardous);
    const name = typeof body?.name === "string" && body.name.trim() ? body.name.trim() : "Simulated NEO";

    if (
      ![diameterM, velocityKmh, missKm, magnitude].every((v) => Number.isFinite(v)) ||
      diameterM <= 0 ||
      velocityKmh <= 0 ||
      missKm <= 0
    ) {
      res.status(400).json({
        error: "diameter_m, velocity_kmh, and miss_km must be positive numbers, and magnitude must be finite.",
      });
      return;
    }

    try {
      const scored = await bridge.call<{ results: AsteroidPrediction[] }>("predict_batch", {
        items: [
          {
            id: "simulator",
            name,
            diameter_m: diameterM,
            velocity_kmh: velocityKmh,
            miss_km: missKm,
            magnitude,
            nasa_hazardous: nasaHazardous,
          },
        ],
      });
      res.json(scored.results[0]);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Prediction failed.",
      });
    }
  });

  router.get("/dataset/overview", requireAuth, async (_req, res) => {
    try {
      const overview = await bridge.call<DatasetOverviewResponse>("dataset_overview", {}, 45_000);
      res.json(overview);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to read dataset overview.",
      });
    }
  });

  router.get("/dataset/approaches", requireAuth, async (req, res) => {
    const date = typeof req.query.date === "string" ? req.query.date : "";
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const hazardous = typeof req.query.hazardous === "string" ? req.query.hazardous : "all";
    const limitRaw = typeof req.query.limit === "string" ? Number.parseInt(req.query.limit, 10) : 30;
    const limit = Number.isFinite(limitRaw) ? Math.max(1, Math.min(limitRaw, 100)) : 30;

    try {
      const result = await bridge.call<DatasetQueryResponse>(
        "dataset_query",
        { date, search, hazardous, limit },
        45_000
      );
      res.json(result);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to query dataset.",
      });
    }
  });

  router.get("/assets/tree", requireAuth, async (_req, res) => {
    const treePath = path.join(argusRoot, "argus_tree.png");
    try {
      await fs.access(treePath);
      res.sendFile(treePath);
    } catch {
      res.status(404).json({ error: "argus_tree.png not found." });
    }
  });

  return router;
}
