import { useEffect, useState } from "react";
import { AsteroidPrediction, DatasetOverviewResponse, DatasetQueryResponse } from "@shared/types";
import { Database, Search } from "lucide-react";
import { fetchDatasetOverview, queryDataset } from "../api";
import { AsteroidInspector } from "./AsteroidInspector";
import { ThreatBadge, threatColor } from "./ThreatBadge";

export function DatasetView() {
  const [overview, setOverview] = useState<DatasetOverviewResponse | null>(null);
  const [data, setData] = useState<DatasetQueryResponse | null>(null);
  const [selected, setSelected] = useState<AsteroidPrediction | null>(null);

  const [dateFilter, setDateFilter] = useState("");
  const [search, setSearch] = useState("");
  const [hazardous, setHazardous] = useState<"all" | "hazardous" | "safe">("all");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const runQuery = async (opts?: { date?: string; nextHaz?: "all" | "hazardous" | "safe" }) => {
    setLoading(true);
    setError(null);
    try {
      const res = await queryDataset({
        date: opts?.date ?? dateFilter,
        search,
        hazardous: opts?.nextHaz ?? hazardous,
        limit: 40,
      });
      setData(res);
      setSelected(res.results[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query dataset.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void (async () => {
      try {
        const ov = await fetchDatasetOverview();
        setOverview(ov);
      } catch {
        // non-fatal
      }
      await runQuery();
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div>
      {overview && (
        <div className="kpi-grid">
          <div className="kpi-card">
            <div className="kpi-label">Cleaned Historical Rows</div>
            <div className="kpi-value mono">{overview.rows_clean.toLocaleString()}</div>
            <div className="kpi-hint">Loaded from nasa_neo_dataset.csv</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Unique Asteroids</div>
            <div className="kpi-value mono">{overview.unique_asteroids.toLocaleString()}</div>
            <div className="kpi-hint">Grouped by asteroid_id (zero leakage)</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Archive Coverage</div>
            <div className="kpi-value mono" style={{ fontSize: "1.1rem" }}>
              {overview.date_min} → {overview.date_max}
            </div>
            <div className="kpi-hint">Works 100% offline without NASA API</div>
          </div>
          <div className="kpi-card">
            <div className="kpi-label">Base Hazardous Rate</div>
            <div className="kpi-value mono">{(overview.hazardous_rate * 100).toFixed(2)}%</div>
            <div className="kpi-hint">Population prior baseline</div>
          </div>
        </div>
      )}

      <div className="panel controls-bar">
        <div className="field" style={{ minWidth: 220 }}>
          <label htmlFor="ds-search">Search Name or ID</label>
          <div style={{ position: "relative" }}>
            <Search
              size={14}
              style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", color: "var(--text-muted)" }}
            />
            <input
              id="ds-search"
              className="input"
              placeholder="e.g. 2006 HC2 or 3330049"
              style={{ paddingLeft: 30, width: "100%" }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void runQuery();
              }}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="ds-date">Approach Date (optional)</label>
          <input
            id="ds-date"
            type="date"
            className="input mono"
            value={dateFilter}
            onChange={(e) => setDateFilter(e.target.value)}
          />
        </div>

        <div className="field">
          <label htmlFor="ds-haz">NASA Label</label>
          <select
            id="ds-haz"
            className="select"
            value={hazardous}
            onChange={(e) => {
              const nextHaz = e.target.value as "all" | "hazardous" | "safe";
              setHazardous(nextHaz);
              void runQuery({ nextHaz });
            }}
          >
            <option value="all">All Approaches</option>
            <option value="hazardous">Hazardous Only</option>
            <option value="safe">Non-Hazardous Only</option>
          </select>
        </div>

        <button className="btn btn-primary" disabled={loading} onClick={() => void runQuery()}>
          <Database size={14} /> {loading ? "Querying..." : "Query & Score"}
        </button>

        {dateFilter && (
          <button
            className="btn"
            onClick={() => {
              setDateFilter("");
              void runQuery({ date: "" });
            }}
          >
            Clear Date
          </button>
        )}
      </div>

      {overview && overview.recent_dates.length > 0 && (
        <div className="preset-strip">
          <span style={{ fontSize: "0.74rem", color: "var(--text-muted)", alignSelf: "center", marginRight: 4 }}>
            Recent Archive Dates:
          </span>
          {overview.recent_dates.slice(0, 8).map((d) => (
            <button
              key={d.date}
              className="preset-btn mono"
              style={dateFilter === d.date ? { borderColor: "var(--accent-cyan)", color: "var(--text-primary)" } : undefined}
              onClick={() => {
                setDateFilter(d.date);
                void runQuery({ date: d.date });
              }}
            >
              {d.date} ({d.total}{d.hazardous > 0 ? `, ${d.hazardous} PHA` : ""})
            </button>
          ))}
        </div>
      )}

      {error && <div className="alert-banner alert-error">{error}</div>}

      <div className="split-layout">
        <div className="panel">
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Historical Approach Records</h2>
              <p className="panel-subtitle">
                {data ? `Showing top ${data.returned} of ${data.total_matching.toLocaleString()} matching approaches` : "Loading dataset..."}
              </p>
            </div>
          </div>

          {!data || data.results.length === 0 ? (
            <div className="empty-state">
              {loading ? "Loading and scoring historical approaches..." : "No records matched your query."}
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Asteroid</th>
                    <th>Date</th>
                    <th>ML Risk</th>
                    <th>Threat</th>
                    <th>NASA PHA</th>
                    <th>Diameter</th>
                    <th>Miss (LD)</th>
                  </tr>
                </thead>
                <tbody>
                  {data.results.map((item) => {
                    const color = threatColor(item.threat_level);
                    return (
                      <tr
                        key={`${item.id}-${item.close_approach_date ?? ""}`}
                        className={selected?.id === item.id && selected?.close_approach_date === item.close_approach_date ? "selected" : ""}
                        onClick={() => setSelected(item)}
                      >
                        <td>
                          <div style={{ fontWeight: 600 }}>{item.name}</div>
                          <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                            ID {item.id}
                          </div>
                        </td>
                        <td className="mono">{item.close_approach_date ?? "—"}</td>
                        <td>
                          <span className="mono" style={{ fontWeight: 700, color }}>
                            {item.ml_risk_score.toFixed(1)}
                          </span>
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
