import { useEffect, useMemo, useState } from "react";
import { AsteroidPrediction, LiveFeedResponse } from "@shared/types";
import { RefreshCw, Search, Database } from "lucide-react";
import { fetchLiveFeed } from "../api";
import { ApproachScatterPlot } from "./ApproachScatterPlot";
import { AsteroidInspector } from "./AsteroidInspector";
import { ThreatBadge, threatColor } from "./ThreatBadge";

interface Props {
  onNavigateDataset: () => void;
}

function defaultRange() {
  const end = new Date();
  const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

export function LiveRadarView({ onNavigateDataset }: Props) {
  const initial = useMemo(() => defaultRange(), []);
  const [startDate, setStartDate] = useState(initial.start);
  const [endDate, setEndDate] = useState(initial.end);
  const [mode, setMode] = useState<"latest_day" | "all_days">("latest_day");
  const [search, setSearch] = useState("");
  const [filterThreat, setFilterThreat] = useState<"ALL" | "ELEVATED" | "NASA">("ALL");

  const [feed, setFeed] = useState<LiveFeedResponse | null>(null);
  const [selected, setSelected] = useState<AsteroidPrediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadFeed = async (opts?: { start?: string; end?: string; nextMode?: "latest_day" | "all_days" }) => {
    setLoading(true);
    setError(null);
    try {
      const data = await fetchLiveFeed({
        startDate: opts?.start ?? startDate,
        endDate: opts?.end ?? endDate,
        mode: opts?.nextMode ?? mode,
      });
      setFeed(data);
      setSelected(data.results[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load live NASA NEO feed.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadFeed();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const filtered = useMemo(() => {
    if (!feed) return [];
    const q = search.trim().toLowerCase();
    return feed.results.filter((item) => {
      if (filterThreat === "ELEVATED" && item.ml_risk_score < 40) return false;
      if (filterThreat === "NASA" && !item.nasa_hazardous) return false;
      if (q && !item.name.toLowerCase().includes(q) && !item.id.includes(q)) return false;
      return true;
    });
  }, [feed, search, filterThreat]);

  const topRisk = feed?.results[0];

  return (
    <div>
      {/* Controls */}
      <div className="panel controls-bar">
        <div className="field">
          <label htmlFor="live-start">Start Date (UTC)</label>
          <input
            id="live-start"
            type="date"
            className="input mono"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="live-end">End Date (Max 7d)</label>
          <input
            id="live-end"
            type="date"
            className="input mono"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="live-mode">Window Scope</label>
          <select
            id="live-mode"
            className="select"
            value={mode}
            onChange={(e) => {
              const nextMode = e.target.value as "latest_day" | "all_days";
              setMode(nextMode);
              void loadFeed({ nextMode });
            }}
          >
            <option value="latest_day">Latest Day with Data</option>
            <option value="all_days">Full Window (All Days)</option>
          </select>
        </div>

        <button className="btn btn-primary" disabled={loading} onClick={() => void loadFeed()}>
          <RefreshCw size={15} className={loading ? "spin" : ""} />
          {loading ? "Scanning NASA NeoWs..." : "Scan NASA Feed"}
        </button>

        <div className="field" style={{ marginLeft: "auto", minWidth: 210 }}>
          <label htmlFor="live-search">Filter Name / ID</label>
          <div style={{ position: "relative" }}>
            <Search
              size={14}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }}
            />
            <input
              id="live-search"
              type="text"
              className="input"
              placeholder="e.g. 2026 or 3836114"
              style={{ paddingLeft: 30, width: "100%" }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="live-filter">Signal Filter</label>
          <select
            id="live-filter"
            className="select"
            value={filterThreat}
            onChange={(e) => setFilterThreat(e.target.value as "ALL" | "ELEVATED" | "NASA")}
          >
            <option value="ALL">All Objects</option>
            <option value="ELEVATED">ML Score ≥ 40</option>
            <option value="NASA">NASA Flagged PHA</option>
          </select>
        </div>
      </div>

      {error && (
        <div className="alert-banner alert-error">
          <div>
            <strong>NASA NeoWs Live Feed Unavailable:</strong> {error}
          </div>
          <button className="btn" onClick={onNavigateDataset}>
            <Database size={14} /> Open Offline Dataset Explorer
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">Active Observation Window</div>
          <div className="kpi-value mono" style={{ fontSize: "1.15rem" }}>
            {feed?.active_date ?? "—"}
          </div>
          <div className="kpi-hint">
            {feed ? `${feed.available_dates.length} day(s) returned by NeoWs` : "Waiting for NASA telemetry"}
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Approaches Scanned</div>
          <div className="kpi-value mono">{feed?.total_detected ?? "—"}</div>
          <div className="kpi-hint">Sorted descending by Argus ML Risk Score</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">NASA Flagged PHAs</div>
          <div className="kpi-value mono" style={{ color: feed && feed.nasa_hazardous_count > 0 ? "#ef4444" : "var(--text-primary)" }}>
            {feed?.nasa_hazardous_count ?? "—"}
          </div>
          <div className="kpi-hint">Official JPL H ≤ 22 &amp; MOID ≤ 0.05 AU</div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">Argus Elevated Signals (≥ 40)</div>
          <div className="kpi-value mono" style={{ color: feed && feed.ml_elevated_count > 0 ? "#f59e0b" : "#10b981" }}>
            {feed?.ml_elevated_count ?? "—"}
          </div>
          <div className="kpi-hint">
            {topRisk ? `Peak: ${topRisk.name} (${topRisk.ml_risk_score.toFixed(1)}/100)` : "No objects loaded"}
          </div>
        </div>
      </div>

      {/* Main Split View */}
      <div className="split-layout">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Detected Near-Earth Approaches</h2>
              <p className="panel-subtitle">
                Showing {filtered.length} of {feed?.total_detected ?? 0} objects
              </p>
            </div>
          </div>

          <ApproachScatterPlot
            asteroids={filtered}
            selectedId={selected?.id ?? null}
            onSelect={(a) => setSelected(a)}
          />

          {loading && !feed ? (
            <div className="empty-state">Fetching NASA NeoWs feed and computing exact Shapley attributions...</div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">No approaches match the current filter.</div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Asteroid</th>
                    <th>ML Risk</th>
                    <th>Threat</th>
                    <th>NASA PHA</th>
                    <th>Diameter</th>
                    <th>Miss (LD)</th>
                    <th>Speed</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map((item) => {
                    const color = threatColor(item.threat_level);
                    return (
                      <tr
                        key={`${item.id}-${item.close_approach_date ?? ""}`}
                        className={selected?.id === item.id ? "selected" : ""}
                        onClick={() => setSelected(item)}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                            {item.close_approach_date || item.id}
                          </div>
                        </td>
                        <td>
                          <div className="score-bar-wrap">
                            <span className="mono" style={{ fontWeight: 700, color, minWidth: 42 }}>
                              {item.ml_risk_score.toFixed(1)}
                            </span>
                            <div className="score-bar-track">
                              <div
                                className="score-bar-fill"
                                style={{ width: `${Math.min(100, item.ml_risk_score)}%`, background: color }}
                              />
                            </div>
                          </div>
                        </td>
                        <td>
                          <ThreatBadge level={item.threat_level} />
                        </td>
                        <td>
                          <span className={`badge ${item.nasa_hazardous ? "badge-high" : "badge-neutral"}`}>
                            {item.nasa_hazardous ? "YES" : "NO"}
                          </span>
                        </td>
                        <td className="mono">{item.diameter.toFixed(1)} m</td>
                        <td className="mono">{item.miss_ld.toFixed(2)}</td>
                        <td className="mono">{item.velocity_kms.toFixed(1)} km/s</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <AsteroidInspector asteroid={selected} />
      </div>
    </div>
  );
}
