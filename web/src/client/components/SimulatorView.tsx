import { useEffect, useState } from "react";
import { AsteroidPrediction } from "@shared/types";
import { Sliders } from "lucide-react";
import { simulateAsteroid } from "../api";
import { AsteroidInspector } from "./AsteroidInspector";

interface Preset {
  label: string;
  name: string;
  diameter_m: number;
  velocity_kmh: number;
  miss_km: number;
  magnitude: number;
  nasa_hazardous: boolean;
}

const PRESETS: Preset[] = [
  {
    label: "Apophis-Class Close Pass",
    name: "99942 Apophis (Simulated)",
    diameter_m: 370,
    velocity_kmh: 30700,
    miss_km: 38000,
    magnitude: 19.7,
    nasa_hazardous: true,
  },
  {
    label: "Large Distant NEO (MOID Blindspot)",
    name: "Large Distant Pass",
    diameter_m: 450,
    velocity_kmh: 64000,
    miss_km: 32000000,
    magnitude: 19.4,
    nasa_hazardous: false,
  },
  {
    label: "Chelyabinsk-Scale Impactor",
    name: "Chelyabinsk-Scale Object",
    diameter_m: 20,
    velocity_kmh: 69000,
    miss_km: 250000,
    magnitude: 26.5,
    nasa_hazardous: false,
  },
  {
    label: "140m PHA Boundary",
    name: "PHA Threshold Probe",
    diameter_m: 145,
    velocity_kmh: 52000,
    miss_km: 7100000,
    magnitude: 21.9,
    nasa_hazardous: true,
  },
];

const LUNAR_KM = 384400;

export function SimulatorView() {
  const [name, setName] = useState(PRESETS[0].name);
  const [diameterM, setDiameterM] = useState(PRESETS[0].diameter_m);
  const [velocityKmh, setVelocityKmh] = useState(PRESETS[0].velocity_kmh);
  const [missKm, setMissKm] = useState(PRESETS[0].miss_km);
  const [magnitude, setMagnitude] = useState(PRESETS[0].magnitude);
  const [nasaHazardous, setNasaHazardous] = useState(PRESETS[0].nasa_hazardous);

  const [result, setResult] = useState<AsteroidPrediction | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(async () => {
      if (diameterM <= 0 || velocityKmh <= 0 || missKm <= 0) return;
      setLoading(true);
      setError(null);
      try {
        const res = await simulateAsteroid({
          name,
          diameter_m: diameterM,
          velocity_kmh: velocityKmh,
          miss_km: missKm,
          magnitude,
          nasa_hazardous: nasaHazardous,
        });
        setResult(res);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Simulation failed.");
      } finally {
        setLoading(false);
      }
    }, 150);

    return () => clearTimeout(timer);
  }, [name, diameterM, velocityKmh, missKm, magnitude, nasaHazardous]);

  const applyPreset = (p: Preset) => {
    setName(p.name);
    setDiameterM(p.diameter_m);
    setVelocityKmh(p.velocity_kmh);
    setMissKm(p.miss_km);
    setMagnitude(p.magnitude);
    setNasaHazardous(p.nasa_hazardous);
  };

  return (
    <div className="split-layout">
      <div className="panel">
        <div className="panel-header">
          <div>
            <h2 className="panel-title">
              <Sliders size={17} color="var(--accent-cyan)" /> What-If Asteroid Simulator
            </h2>
            <p className="panel-subtitle">
              Probe Argus&apos;s calibrated Random Forest + exact Shapley attribution in real time
            </p>
          </div>
          {loading && <span className="badge badge-neutral">Computing...</span>}
        </div>

        <div className="preset-strip">
          {PRESETS.map((p) => (
            <button key={p.label} className="preset-btn" onClick={() => applyPreset(p)}>
              {p.label}
            </button>
          ))}
        </div>

        {error && <div className="alert-banner alert-error">{error}</div>}

        <div className="slider-group">
          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="sim-name">Object Label</label>
            </div>
            <input
              id="sim-name"
              type="text"
              className="input"
              style={{ width: "100%" }}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="sim-mag">Absolute Magnitude (H)</label>
              <span className="mono" style={{ color: magnitude <= 22 ? "#fbbf24" : "var(--text-primary)", fontWeight: 600 }}>
                {magnitude.toFixed(2)} {magnitude <= 22 ? "(≤ 22 PHA size cut)" : "(> 22)"}
              </span>
            </div>
            <input
              id="sim-mag"
              type="range"
              className="range-input"
              min={13}
              max={31}
              step={0.1}
              value={magnitude}
              onChange={(e) => setMagnitude(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="sim-diam">Estimated Diameter (m)</label>
              <input
                type="number"
                className="input mono"
                style={{ width: 120, padding: "4px 8px" }}
                min={1}
                max={20000}
                value={diameterM}
                onChange={(e) => setDiameterM(Math.max(1, Number(e.target.value) || 1))}
              />
            </div>
            <input
              id="sim-diam"
              type="range"
              className="range-input"
              min={0.3}
              max={3.7}
              step={0.02}
              value={Math.log10(Math.max(2, diameterM))}
              onChange={(e) => setDiameterM(Math.round(10 ** Number(e.target.value)))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="sim-vel">Relative Velocity (km/h)</label>
              <span className="mono" style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>
                {velocityKmh.toLocaleString()} km/h ({(velocityKmh / 3600).toFixed(1)} km/s)
              </span>
            </div>
            <input
              id="sim-vel"
              type="range"
              className="range-input"
              min={5000}
              max={160000}
              step={500}
              value={velocityKmh}
              onChange={(e) => setVelocityKmh(Number(e.target.value))}
            />
          </div>

          <div className="slider-row">
            <div className="slider-head">
              <label htmlFor="sim-miss">Miss Distance (km)</label>
              <span className="mono" style={{ color: "var(--text-secondary)", fontSize: "0.8rem" }}>
                {(missKm / LUNAR_KM).toFixed(2)} LD ({missKm.toLocaleString()} km)
              </span>
            </div>
            <input
              id="sim-miss"
              type="range"
              className="range-input"
              min={4.0}
              max={7.9}
              step={0.02}
              value={Math.log10(Math.max(10000, missKm))}
              onChange={(e) => setMissKm(Math.round(10 ** Number(e.target.value)))}
            />
          </div>

          <div className="slider-row" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div>
              <div style={{ fontSize: "0.82rem", fontWeight: 600 }}>NASA Baseline PHA Flag</div>
              <div style={{ fontSize: "0.74rem", color: "var(--text-secondary)" }}>
                Simulates whether JPL&apos;s MOID-based label flags this object as hazardous
              </div>
            </div>
            <button
              className={`btn ${nasaHazardous ? "btn-primary" : ""}`}
              onClick={() => setNasaHazardous((v) => !v)}
            >
              {nasaHazardous ? "NASA PHA: YES" : "NASA PHA: NO"}
            </button>
          </div>
        </div>
      </div>

      <AsteroidInspector asteroid={result} />
    </div>
  );
}
