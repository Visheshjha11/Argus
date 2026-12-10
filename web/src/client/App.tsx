import { useEffect, useState } from "react";
import { HealthResponse } from "@shared/types";
import { fetchHealth } from "./api";
import { AuthGate } from "./components/AuthGate";
import { DatasetView } from "./components/DatasetView";
import { LiveRadarView } from "./components/LiveRadarView";
import { ModelCardView } from "./components/ModelCardView";
import { SimulatorView } from "./components/SimulatorView";

type TabId = "live" | "simulator" | "dataset" | "model";

const TABS: { id: TabId; label: string }[] = [
  { id: "live", label: "Home" },
  { id: "simulator", label: "Simulator" },
  { id: "dataset", label: "Dataset" },
  { id: "model", label: "Model" },
];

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

  const modelState = health?.worker_ready ? "ok" : healthError ? "err" : "warn";
  const modelText = health?.worker_ready
    ? `Model ready (scikit-learn ${health.model_meta.sklearn_version})`
    : healthError
      ? "Model worker offline"
      : "Model warming up";
  const keyState = health?.nasa_key_configured ? "ok" : "warn";
  const keyText = health?.nasa_key_configured ? "NASA API key ready" : "NASA API key missing";

  return (
    <div className={`app-shell ${tab === "live" ? "is-live" : ""}`}>
      <header className="topbar">
        <div className="brand">
          <h1 className="brand-title">Argus</h1>
        </div>

        <nav className="nav-tabs" aria-label="Primary sections">
          {TABS.map((t) => (
            <button
              key={t.id}
              className={`nav-tab ${tab === t.id ? "active" : ""}`}
              aria-current={tab === t.id ? "page" : undefined}
              onClick={() => setTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </nav>

        <div className="status-pills">
          <span className="status" role="status" title={modelText} aria-label={modelText} tabIndex={0}>
            <i className={`status-dot ${modelState}`} />
            Model
          </span>
          <span className="status" role="status" title={keyText} aria-label={keyText} tabIndex={0}>
            <i className={`status-dot ${keyState}`} />
            NASA key
          </span>
        </div>
      </header>

      {healthError && (
        <div className="alert-banner alert-error">
          <div>
            <strong>Inference engine error:</strong> {healthError}
          </div>
        </div>
      )}

      {tab === "live" && <LiveRadarView onNavigateDataset={() => setTab("dataset")} />}
      {tab === "simulator" && <SimulatorView />}
      {tab === "dataset" && (
        <AuthGate section="Dataset">
          <DatasetView />
        </AuthGate>
      )}
      {tab === "model" && (
        <AuthGate section="Model">
          <ModelCardView />
        </AuthGate>
      )}
    </div>
  );
}
