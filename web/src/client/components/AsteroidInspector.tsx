import { AsteroidPrediction } from "@shared/types";
import { ExternalLink, ShieldAlert, ShieldCheck } from "lucide-react";
import { ShapleyWaterfall } from "./ShapleyWaterfall";
import { ThreatBadge, threatColor } from "./ThreatBadge";

interface Props {
  asteroid: AsteroidPrediction | null;
}

export function AsteroidInspector({ asteroid }: Props) {
  if (!asteroid) {
    return (
      <div className="panel">
        <div className="empty-state">
          Select an asteroid from the radar plot or table to inspect its calibrated ML risk score, exact Shapley attribution, and NASA PHA criteria breakdown.
        </div>
      </div>
    );
  }

  const accent = threatColor(asteroid.threat_level);
  const spreadText = asteroid.diameter_range_m
    ? `${asteroid.diameter_range_m[0].toFixed(0)}–${asteroid.diameter_range_m[1].toFixed(0)} m range`
    : "point estimate";

  return (
    <div className="panel inspector-stack">
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <h3 className="panel-title" style={{ fontSize: "1.12rem", margin: 0 }}>
              {asteroid.name}
            </h3>
            <ThreatBadge level={asteroid.threat_level} />
          </div>
          <div className="mono" style={{ fontSize: "0.75rem", color: "var(--text-secondary)", marginTop: 4 }}>
            ID {asteroid.id}
            {asteroid.close_approach_date ? ` · Approach ${asteroid.close_approach_date}` : ""}
          </div>
        </div>
        {asteroid.nasa_jpl_url && (
          <a
            href={asteroid.nasa_jpl_url}
            target="_blank"
            rel="noreferrer"
            className="btn"
            style={{ padding: "5px 10px", fontSize: "0.75rem", textDecoration: "none" }}
          >
            JPL SBDB <ExternalLink size={13} />
          </a>
        )}
      </div>

      {/* Risk score & dual assessment */}
      <div
        style={{
          background: "var(--bg-input)",
          border: `1px solid ${accent}55`,
          borderRadius: 12,
          padding: "14px 16px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
          <span style={{ fontSize: "0.74rem", textTransform: "uppercase", letterSpacing: "0.08em", color: "var(--text-secondary)" }}>
            Argus ML Risk Score
          </span>
          <span className="mono" style={{ fontSize: "1.55rem", fontWeight: 700, color: accent }}>
            {asteroid.ml_risk_score.toFixed(2)} <span style={{ fontSize: "0.85rem", color: "var(--text-muted)" }}>/ 100</span>
          </span>
        </div>

        <div className="score-bar-track" style={{ width: "100%", height: 8, marginBottom: 12 }}>
          <div
            className="score-bar-fill"
            style={{
              width: `${Math.min(100, Math.max(2, asteroid.ml_risk_score))}%`,
              background: accent,
            }}
          />
        </div>

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, fontSize: "0.78rem" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            {asteroid.nasa_hazardous ? <ShieldAlert size={15} color="#ef4444" /> : <ShieldCheck size={15} color="#10b981" />}
            <div>
              <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>NASA CLASSIFICATION</div>
              <div style={{ fontWeight: 600 }}>
                {asteroid.nasa_hazardous ? "Potentially Hazardous" : "Not Potentially Hazardous"}
              </div>
            </div>
          </div>

          <div>
            <div style={{ color: "var(--text-muted)", fontSize: "0.7rem" }}>ARGUS ASSESSMENT</div>
            <div style={{ fontWeight: 700, color: accent }}>{asteroid.final_prediction}</div>
          </div>
        </div>
      </div>

      {/* Telemetry grid */}
      <div className="telemetry-mini-grid">
        <div className="telemetry-cell">
          <div className="label">Est. Diameter</div>
          <div className="val">{asteroid.diameter.toLocaleString(undefined, { maximumFractionDigits: 1 })} m</div>
          <div className="sub">
            {spreadText} · {asteroid.percentiles.diameter.toFixed(0)}th pct
          </div>
        </div>

        <div className="telemetry-cell">
          <div className="label">Relative Velocity</div>
          <div className="val">{asteroid.velocity_kms.toFixed(2)} km/s</div>
          <div className="sub">
            {asteroid.velocity.toLocaleString(undefined, { maximumFractionDigits: 0 })} km/h · {asteroid.percentiles.velocity.toFixed(0)}th pct
          </div>
        </div>

        <div className="telemetry-cell">
          <div className="label">Miss Distance</div>
          <div className="val">{asteroid.miss_ld.toFixed(2)} LD</div>
          <div className="sub">
            {asteroid.miss_distance.toLocaleString(undefined, { maximumFractionDigits: 0 })} km ({asteroid.miss_au.toFixed(4)} AU)
          </div>
        </div>

        <div className="telemetry-cell">
          <div className="label">Absolute Magnitude (H)</div>
          <div className="val">{asteroid.magnitude.toFixed(2)}</div>
          <div className="sub">
            Impact energy ~{asteroid.reasoning.energy_mt.toPrecision(3)} Mt TNT
          </div>
        </div>
      </div>

      {/* Shapley Waterfall */}
      <ShapleyWaterfall attribution={asteroid.attribution} />

      {/* Sectioned reasoning */}
      <div className="reasoning-section">
        <h4 className="reasoning-title">NASA Hazard Criteria (H ≤ 22 &amp; MOID ≤ 0.05 AU)</h4>
        <ul className="reasoning-list">
          {asteroid.reasoning.criteria.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      </div>

      <div className="reasoning-section">
        <h4 className="reasoning-title">Impact Severity Context</h4>
        <ul className="reasoning-list">
          {asteroid.reasoning.severity.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      </div>

      <div className="reasoning-section">
        <h4 className="reasoning-title">Verdict &amp; Recommendation</h4>
        <ul className="reasoning-list">
          {asteroid.reasoning.verdict.map((line, idx) => (
            <li key={idx}>{line}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}
