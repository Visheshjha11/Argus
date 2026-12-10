import { useEffect, useMemo, useState } from "react";
import { AsteroidPrediction, LiveFeedResponse, ThreatLevel } from "@shared/types";
import { CalendarDays, Database, RefreshCw } from "lucide-react";
import { fetchLiveFeed } from "../api";
import { ApproachScatterPlot } from "./ApproachScatterPlot";
import { AsteroidInspector } from "./AsteroidInspector";
import { ThreatBadge, threatColor } from "./ThreatBadge";
import { AsteroidGlyph, MiniRadar } from "./Visuals";
import { RouteGlobe, type GlobeTheme, type Place } from "./globe/RouteGlobe";

interface Props {
  onNavigateDataset: () => void;
}

/** The sites that feed discoveries to NASA's Center for Near Earth Object Studies. Decorative geography only. */
const HUB: Place = { name: "JPL CNEOS", lon: -118.17, lat: 34.15 };
const SURVEYS: Place[] = [
  { name: "Catalina Sky Survey", lon: -110.73, lat: 32.42, note: "Arizona, USA" },
  { name: "Pan-STARRS", lon: -156.26, lat: 20.71, note: "Haleakala, Hawaii" },
  { name: "Rubin Observatory", lon: -70.73, lat: -30.24, note: "Cerro Pachon, Chile" },
  { name: "ATLAS Sutherland", lon: 20.81, lat: -32.38, note: "South Africa" },
  { name: "ESA NEOCC", lon: 12.67, lat: 41.81, note: "Frascati, Italy" },
  { name: "Purple Mountain", lon: 118.82, lat: 32.07, note: "Nanjing, China" },
  { name: "Siding Spring", lon: 149.07, lat: -31.27, note: "New South Wales, Australia" },
];
const GLOBE_THEME: GlobeTheme = {
  ground: "transparent",
  land: "#d6dce6",
  arc: "#ff8a4c",
  glow: "rgb(130 160 210 / 0.13)",
  text: "#f3efe6",
  muted: "#8b94a3",
};
const describeSurvey = (p: Place) => p.note ?? "Survey site";

const LEVELS: ThreatLevel[] = ["HIGH", "MEDIUM", "REVIEW", "LOW"];
const levelLabel = (l: ThreatLevel) => l.charAt(0) + l.slice(1).toLowerCase();

function defaultRange() {
  const end = new Date();
  const start = new Date(end.getTime() - 6 * 24 * 60 * 60 * 1000);
  return {
    start: start.toISOString().slice(0, 10),
    end: end.toISOString().slice(0, 10),
  };
}

function shortDate(iso: string) {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" });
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

  const all = feed?.results ?? [];

  const picks = useMemo(() => {
    if (all.length === 0) return [];
    const top = all[0];
    const closest = [...all].sort((a, b) => a.miss_ld - b.miss_ld)[0];
    const largest = [...all].sort((a, b) => b.diameter - a.diameter)[0];
    return [
      { title: "Highest risk", a: top, note: `Score ${top.ml_risk_score.toFixed(1)} of 100` },
      { title: "Closest approach", a: closest, note: `${closest.miss_ld.toFixed(2)} lunar distances` },
      { title: "Largest object", a: largest, note: `About ${Math.round(largest.diameter).toLocaleString()} m across` },
    ];
  }, [all]);

  const byLevel = useMemo(() => {
    const m: Record<ThreatLevel, number> = { HIGH: 0, MEDIUM: 0, REVIEW: 0, LOW: 0 };
    for (const a of all) m[a.threat_level] += 1;
    return m;
  }, [all]);

  const byDate = useMemo(() => {
    const m = new Map<string, { total: number; flagged: number }>();
    for (const a of all) {
      const d = (a.close_approach_date ?? feed?.active_date ?? "").slice(0, 10);
      if (!d) continue;
      const cur = m.get(d) ?? { total: 0, flagged: 0 };
      cur.total += 1;
      if (a.nasa_hazardous) cur.flagged += 1;
      m.set(d, cur);
    }
    return [...m.entries()].sort(([x], [y]) => x.localeCompare(y));
  }, [all, feed]);

  const sizeBands = useMemo(() => {
    const bands = [
      { label: "Under 25 m", n: 0, test: (d: number) => d < 25 },
      { label: "25 to 140 m", n: 0, test: (d: number) => d >= 25 && d < 140 },
      { label: "140 m to 1 km", n: 0, test: (d: number) => d >= 140 && d < 1000 },
      { label: "Over 1 km", n: 0, test: (d: number) => d >= 1000 },
    ];
    for (const a of all) bands.find((b) => b.test(a.diameter))!.n += 1;
    return bands;
  }, [all]);

  const maxBand = Math.max(1, ...sizeBands.map((b) => b.n));
  const dash = (v: number | undefined) => (v === undefined ? "-" : String(v));
  const goAnalysis = () => document.getElementById("analysis")?.scrollIntoView({ behavior: "smooth", block: "start" });
  const accent = selected ? threatColor(selected.threat_level) : "var(--accent)";

  return (
    <div>
      {error && (
        <div className="alert-banner alert-error live-alert">
          <div>
            <strong>NASA NeoWs live feed unavailable:</strong> {error}
          </div>
          <button className="btn" onClick={onNavigateDataset}>
            <Database size={14} /> Open offline dataset
          </button>
        </div>
      )}

      <section className="stage" aria-label="Near-Earth object overview">
        <div className="stage-globe">
          <RouteGlobe hub={HUB} places={SURVEYS} theme={GLOBE_THEME} describe={describeSurvey} />
        </div>

        <div className="stage-grid">
          <div className="hero">
            <p className="hero-line">
              {feed
                ? `${shortDate(feed.start_date)} to ${shortDate(feed.end_date)}. ${feed.total_detected} close approaches scored.`
                : "Waiting for NASA."}
            </p>
            {selected ? (
              <>
                <h2 className="hero-name">{selected.name.replace(/[()]/g, "").trim()}</h2>
                <p className="hero-status">
                  <i style={{ background: accent }} />
                  <span style={{ color: accent }}>{levelLabel(selected.threat_level)} threat.</span> Argus assessment:{" "}
                  {selected.final_prediction}.
                </p>
                <p className="hero-sentence">
                  Passes {selected.miss_ld.toFixed(2)} lunar distances from Earth at {selected.velocity_kms.toFixed(1)} km/s,
                  roughly {Math.round(selected.diameter).toLocaleString()} m across.
                </p>
                <dl className="hero-stats">
                  <div>
                    <dt>Diameter</dt>
                    <dd>
                      {Math.round(selected.diameter).toLocaleString()}
                      <small>m</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Velocity</dt>
                    <dd>
                      {selected.velocity_kms.toFixed(1)}
                      <small>km/s</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Miss distance</dt>
                    <dd>
                      {selected.miss_ld.toFixed(2)}
                      <small>LD</small>
                    </dd>
                  </div>
                  <div>
                    <dt>Risk score</dt>
                    <dd style={{ color: accent }}>
                      {selected.ml_risk_score.toFixed(1)}
                      <small>/100</small>
                    </dd>
                  </div>
                </dl>
                <button className="link-btn" onClick={goAnalysis}>
                  Open full analysis
                </button>
              </>
            ) : (
              <h2 className="hero-name dim">{loading ? "Scanning NASA" : "No objects in this window"}</h2>
            )}
          </div>

          <div className="stats">
            <section>
              <h3>By threat level</h3>
              <ul className="tally">
                {LEVELS.map((l) => (
                  <li key={l}>
                    <i style={{ background: threatColor(l) }} />
                    {levelLabel(l)}
                    <b className="mono">{byLevel[l]}</b>
                  </li>
                ))}
              </ul>
              <p className="stats-note">
                {dash(feed?.nasa_hazardous_count)} flagged by NASA. {dash(feed?.ml_elevated_count)} scored 40 or higher.
              </p>
            </section>
            <section>
              <h3>By day</h3>
              {byDate.length === 0 ? (
                <p className="stats-note">No dates yet.</p>
              ) : (
                <ol className="days">
                  {byDate.map(([d, v]) => (
                    <li key={d}>
                      <span>{shortDate(d)}</span>
                      <b className="mono">{v.total}</b>
                      {v.flagged > 0 && <em>{v.flagged} flagged</em>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
            <section>
              <h3>By size</h3>
              <ul className="sizes">
                {sizeBands.map((b) => (
                  <li key={b.label}>
                    <span>{b.label}</span>
                    <i>
                      <u style={{ width: `${(b.n / maxBand) * 100}%` }} />
                    </i>
                    <b className="mono">{b.n}</b>
                  </li>
                ))}
              </ul>
            </section>
          </div>

          <form
            className="controls"
            onSubmit={(e) => {
              e.preventDefault();
              void loadFeed();
            }}
          >
            <label className="sr-only" htmlFor="live-search">
              Filter by name or ID
            </label>
            <input
              id="live-search"
              type="text"
              className="controls-input"
              placeholder="Find an object by name or ID"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            <label className="sr-only" htmlFor="live-filter">
              Signal filter
            </label>
            <select
              id="live-filter"
              className="controls-select"
              value={filterThreat}
              onChange={(e) => setFilterThreat(e.target.value as "ALL" | "ELEVATED" | "NASA")}
            >
              <option value="ALL">All objects</option>
              <option value="ELEVATED">Risk score 40+</option>
              <option value="NASA">NASA flagged</option>
            </select>
            <details className="window-menu">
              <summary>
                <CalendarDays size={15} /> Dates
              </summary>
              <div className="window-pop">
                <div className="field">
                  <label htmlFor="live-start">Start date (UTC)</label>
                  <input id="live-start" type="date" className="input mono" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="live-end">End date (7 days max)</label>
                  <input id="live-end" type="date" className="input mono" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="live-mode">Show</label>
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
                    <option value="latest_day">Latest day with data</option>
                    <option value="all_days">Whole window</option>
                  </select>
                </div>
              </div>
            </details>
            <button type="submit" className="scan" disabled={loading}>
              <RefreshCw size={14} className={loading ? "spin" : ""} />
              {loading ? "Scanning" : "Scan NASA"}
            </button>
          </form>

          <aside className="index" aria-label="Objects worth watching">
            {picks.length === 0 ? (
              <p className="stats-note">{loading ? "Scoring objects." : "Scan the NASA feed to see objects."}</p>
            ) : (
              <ol>
                {picks.map((p) => (
                  <li key={p.title}>
                    <button
                      className={`index-row ${selected?.id === p.a.id ? "on" : ""}`}
                      onClick={() => setSelected(p.a)}
                      aria-label={`${p.title}: ${p.a.name}`}
                    >
                      <AsteroidGlyph id={p.a.id} size={56} />
                      <span>
                        <small>{p.title}</small>
                        <strong>{p.a.name}</strong>
                        <em>{p.note}</em>
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            )}
            <div className="radar-wrap">
              <MiniRadar asteroids={filtered} selectedId={selected?.id ?? null} onSelect={setSelected} />
            </div>
          </aside>
        </div>
      </section>

      <section id="analysis" className="analysis">
        <div className="split-layout">
          <div className="panel">
            <div className="panel-header">
              <div>
                <h2 className="panel-title">Detected near-Earth approaches</h2>
                <p className="panel-subtitle">
                  Showing {filtered.length} of {feed?.total_detected ?? 0} objects
                </p>
              </div>
            </div>

            <ApproachScatterPlot asteroids={filtered} selectedId={selected?.id ?? null} onSelect={(a) => setSelected(a)} />

            {loading && !feed ? (
              <div className="empty-state">Fetching the NASA NeoWs feed and computing Shapley attributions.</div>
            ) : filtered.length === 0 ? (
              <div className="empty-state">No approaches match the current filter.</div>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Asteroid</th>
                      <th>ML risk</th>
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
                            <div style={{ fontWeight: 500 }}>{item.name}</div>
                            <div className="mono" style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
                              {item.close_approach_date || item.id}
                            </div>
                          </td>
                          <td>
                            <div className="score-bar-wrap">
                              <span className="mono" style={{ fontWeight: 600, color, minWidth: 42 }}>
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
                              {item.nasa_hazardous ? "Yes" : "No"}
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
      </section>
    </div>
  );
}
