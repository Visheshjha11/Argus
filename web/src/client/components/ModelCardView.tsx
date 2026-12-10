import { useEffect, useState } from "react";
import { MetricsPayload } from "@shared/types";
import { Activity, AlertTriangle } from "lucide-react";
import { fetchMetrics, fetchTreeImageUrl } from "../api";

function TreeImage() {
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let created: string | null = null;
    let live = true;
    fetchTreeImageUrl()
      .then((u) => {
        created = u;
        if (live) setUrl(u);
        else URL.revokeObjectURL(u);
      })
      .catch((err) => live && setError(err instanceof Error ? err.message : "Could not load the tree image."));
    return () => {
      live = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, []);

  if (error) return <p className="panel-subtitle">{error}</p>;
  if (!url) return <p className="panel-subtitle">Loading tree image...</p>;
  return <img src={url} alt="Argus Random Forest Decision Tree" style={{ maxWidth: "100%", height: "auto", display: "block" }} />;
}

export function ModelCardView() {
  const [metrics, setMetrics] = useState<MetricsPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showTree, setShowTree] = useState(false);

  useEffect(() => {
    void (async () => {
      try {
        setMetrics(await fetchMetrics());
      } catch (err) {
        setError(err instanceof Error ? err.message : "Failed to load model metrics.");
      }
    })();
  }, []);

  if (error) return <div className="alert-banner alert-error">{error}</div>;
  if (!metrics) return <div className="panel empty-state">Loading Argus Model Card diagnostics...</div>;

  const { holdout, meta, data_report, confusion } = { ...metrics, confusion: metrics.holdout.confusion };
  const [[tn, fp], [fn, tp]] = confusion;
  const maxImportance = Math.max(...Object.values(metrics.feature_importance));

  return (
    <div>
      {/* Top KPI Summary */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Held-Out ROC-AUC</div>
          <div className="kpi-value mono" style={{ color: "var(--accent)" }}>
            {holdout.roc_auc.toFixed(3)}
          </div>
          <div className="kpi-hint">20% unseen asteroids (grouped split)</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">PR-AUC</div>
          <div className="kpi-value mono">{holdout.pr_auc.toFixed(3)}</div>
          <div className="kpi-hint">Chance baseline: {(meta.hazardous_rate).toFixed(3)}</div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Accuracy</div>
          <div className="kpi-value mono">{(holdout.accuracy * 100).toFixed(2)}%</div>
          <div className="kpi-hint">
            Majority baseline: {(metrics.baselines.majority_class.accuracy * 100).toFixed(2)}%
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-label">Calibration Error (ECE)</div>
          <div className="kpi-value mono" style={{ color: "#10b981" }}>
            {holdout.ece.toFixed(4)}
          </div>
          <div className="kpi-hint">Isotonic calibration · Brier {holdout.brier.toFixed(4)}</div>
        </div>
      </div>

      {/* Known ceiling banner */}
      <div className="alert-banner alert-info">
        <div style={{ display: "flex", gap: 10 }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <strong>Architectural Scope &amp; Known Ceiling:</strong> {meta.note} NASA defines PHAs using orbital MOID (≤ 0.05 AU) and absolute magnitude (H ≤ 22), but NeoWs feed observations do not include MOID directly. Argus acts as an analytical decision-support layer rather than replacing NASA&apos;s orbital classification.
          </div>
        </div>
      </div>

      <div className="cards-2col">
        {/* Feature Importance */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">
                <Activity size={16} color="var(--accent)" /> Feature Importance (Impurity)
              </h3>
              <p className="panel-subtitle">Deterministic physical features from argus_core.featurize</p>
            </div>
          </div>

          {Object.entries(metrics.feature_importance).map(([name, val]) => (
            <div className="bar-row" key={name}>
              <span className="mono" style={{ color: "var(--text-primary)" }}>{name}</span>
              <div className="bar-track">
                <div className="bar-fill" style={{ width: `${(val / maxImportance) * 100}%` }} />
              </div>
              <span className="mono" style={{ textAlign: "right", color: "var(--text-secondary)" }}>
                {(val * 100).toFixed(1)}%
              </span>
            </div>
          ))}
        </div>

        {/* Confusion Matrix & Baselines */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Held-Out Confusion Matrix (Threshold 0.50)</h3>
              <p className="panel-subtitle">
                Evaluated on {(tn + fp + fn + tp).toLocaleString()} unseen asteroid approaches
              </p>
            </div>
          </div>

          <div className="matrix-grid" style={{ marginBottom: 16 }}>
            <div />
            <div className="mono" style={{ textAlign: "center", fontSize: "0.72rem", color: "var(--text-muted)" }}>
              PRED SAFE
            </div>
            <div className="mono" style={{ textAlign: "center", fontSize: "0.72rem", color: "var(--text-muted)" }}>
              PRED HAZARDOUS
            </div>

            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>ACTUAL SAFE</div>
            <div className="matrix-cell good">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>{tn.toLocaleString()}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>True Negative</div>
            </div>
            <div className="matrix-cell bad">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>{fp.toLocaleString()}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>False Positive</div>
            </div>

            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>ACTUAL HAZ</div>
            <div className="matrix-cell bad">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>{fn.toLocaleString()}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>False Negative</div>
            </div>
            <div className="matrix-cell good">
              <div className="mono" style={{ fontSize: "1.25rem", fontWeight: 700 }}>{tp.toLocaleString()}</div>
              <div style={{ fontSize: "0.7rem", color: "var(--text-secondary)" }}>True Positive</div>
            </div>
          </div>

          <div style={{ fontSize: "0.78rem", color: "var(--text-secondary)", display: "flex", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span>Single-pass PHA rule F1: <strong className="mono">{metrics.baselines.single_pass_pha_rule.f1.toFixed(3)}</strong></span>
            <span>Argus F1 (0.50): <strong className="mono">{holdout.f1.toFixed(3)}</strong></span>
            <span>MCC: <strong className="mono">{holdout.mcc.toFixed(3)}</strong></span>
          </div>
        </div>
      </div>

      <div className="cards-2col">
        {/* Risk Bands Calibration */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Risk-Band Calibration</h3>
              <p className="panel-subtitle">Predicted probability vs. actual observed NASA PHA rate</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Risk Band</th>
                  <th>Count</th>
                  <th>Mean Predicted</th>
                  <th>Observed Hazardous</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(metrics.risk_bands).map(([band, s]) => (
                  <tr key={band} style={{ cursor: "default" }}>
                    <td className="mono" style={{ fontWeight: 600 }}>{band}</td>
                    <td className="mono">{s.count.toLocaleString()}</td>
                    <td className="mono">{s.mean_predicted !== null ? `${(s.mean_predicted * 100).toFixed(1)}%` : "—"}</td>
                    <td className="mono" style={{ color: "var(--accent)", fontWeight: 700 }}>
                      {s.observed_hazardous_rate !== null ? `${(s.observed_hazardous_rate * 100).toFixed(1)}%` : "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Operating Points */}
        <div className="panel">
          <div className="panel-header">
            <div>
              <h3 className="panel-title">Operating-Point Sweep</h3>
              <p className="panel-subtitle">Argus live flag threshold is 0.40 (40/100 score)</p>
            </div>
          </div>

          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Threshold</th>
                  <th>Flagged</th>
                  <th>Precision</th>
                  <th>Recall</th>
                  <th>F1</th>
                </tr>
              </thead>
              <tbody>
                {metrics.operating_points.map((op) => (
                  <tr
                    key={op.threshold}
                    className={Math.abs(op.threshold - 0.4) < 0.01 ? "selected" : ""}
                    style={{ cursor: "default" }}
                  >
                    <td className="mono" style={{ fontWeight: 700 }}>{op.threshold.toFixed(2)}</td>
                    <td className="mono">{op.flagged.toLocaleString()}</td>
                    <td className="mono">{(op.precision * 100).toFixed(1)}%</td>
                    <td className="mono">{(op.recall * 100).toFixed(1)}%</td>
                    <td className="mono">{op.f1.toFixed(3)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Metadata & Tree Preview */}
      <div className="panel">
        <div className="panel-header">
          <div>
            <h3 className="panel-title">Training Provenance &amp; Decision Tree Artifact</h3>
            <p className="panel-subtitle">
              Trained {meta.trained_utc} · scikit-learn {meta.sklearn_version} · {data_report.rows_clean.toLocaleString()} clean rows ({data_report.unique_asteroids.toLocaleString()} asteroids, {data_report.date_min} to {data_report.date_max})
            </p>
          </div>
          <button className="btn" onClick={() => setShowTree((v) => !v)}>
            {showTree ? "Hide argus_tree.png" : "Show argus_tree.png"}
          </button>
        </div>
        {showTree && (
          <div style={{ overflowX: "auto", borderRadius: 10, border: "1px solid var(--border-subtle)", background: "#fff", padding: 10 }}>
            <TreeImage />
          </div>
        )}
      </div>
    </div>
  );
}
