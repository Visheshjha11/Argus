import { useEffect, useState } from "react";
import { HealthResponse } from "@shared/types";
import { BarChart3, Database, Orbit, Radar, Sliders } from "lucide-react";
import { fetchHealth } from "./api";
import { DatasetView } from "./components/DatasetView";
import { LiveRadarView } from "./components/LiveRadarView";
import { ModelCardView } from "./components/ModelCardView";
import { SimulatorView } from "./components/SimulatorView";

type TabId = "live" | "simulator" | "dataset" | "model";

export function App() {
  const [tab, setTab] = useState<TabId>("live");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [healthError, setHealthError] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      try {
        setHealth(await fetchHealth());
      } catch (err) {
        setHealthError(err instanceof Error ? err.message : "Backend unreachable");
      }
    })();
  }, []);

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <div className="brand-mark">
            <Orbit size={21} />
          </div>
          <div>
            <h1 className="brand-title">ARGUS // NEO RISK INTELLIGENCE</h1>
            <p className="brand-sub">
              Calibrated Random Forest + Exact Shapley Attribution · TypeScript / Node.js GUI
            </p>
          </div>
        </div>

        <nav className="nav-tabs" aria-label="Primary sections">
          <button className={`nav-tab ${tab === "live" ? "active" : ""}`} onClick={() => setTab("live")}>
            <Radar size={15} /> Live Radar
          </button>
          <button className={`nav-tab ${tab === "simulator" ? "active" : ""}`} onClick={() => setTab("simulator")}>
            <Sliders size={15} /> What-If Simulator
          </button>
          <button className={`nav-tab ${tab === "dataset" ? "active" : ""}`} onClick={() => setTab("dataset")}>
            <Database size={15} /> Historical Dataset
          </button>
          <button className={`nav-tab ${tab === "model" ? "active" : ""}`} onClick={() => setTab("model")}>
            <BarChart3 size={15} /> Model Card
          </button>
        </nav>

        <div className="status-pills">
          <span className="status-pill">
            <span className={`status-dot ${health?.worker_ready ? "ok" : healthError ? "err" : "warn"}`} />
            {health?.worker_ready
              ? `Model Ready (sklearn ${health.model_meta.sklearn_version})`
              : healthError
                ? "Worker Offline"
                : "Warming Model..."}
          </span>
          <span className="status-pill">
            <span className={`status-dot ${health?.nasa_key_configured ? "ok" : "warn"}`} />
            {health?.nasa_key_configured ? "NASA API Key Ready" : "No NASA_API_KEY"}
          </span>
        </div>
      </header>

      {healthError && (
        <div className="alert-banner alert-error">
          <div>
            <strong>Inference Engine Error:</strong> {healthError}
          </div>
        </div>
      )}

      {tab === "live" && <LiveRadarView onNavigateDataset={() => setTab("dataset")} />}
      {tab === "simulator" && <SimulatorView />}
      {tab === "dataset" && <DatasetView />}
      {tab === "model" && <ModelCardView />}
    </div>
  );
}
