import { useId, type KeyboardEvent } from "react";
import { AsteroidPrediction } from "@shared/types";
import { threatColor } from "./ThreatBadge";

function hash(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function rng(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A lumpy rock drawn from the object's id, so the same asteroid always looks the same. */
export function AsteroidGlyph({ id, size = 120 }: { id: string; size?: number }) {
  const uid = useId().replace(/:/g, "");
  const rand = rng(hash(id));
  const pts: string[] = [];
  const n = 16;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const rad = 38 + rand() * 11;
    pts.push(`${(50 + Math.cos(a) * rad * 1.08).toFixed(1)},${(50 + Math.sin(a) * rad * 0.9).toFixed(1)}`);
  }
  const craters = Array.from({ length: 4 }, () => ({
    x: 30 + rand() * 40,
    y: 30 + rand() * 40,
    r: 3 + rand() * 6,
  }));
  return (
    <svg viewBox="0 0 100 100" width={size} height={size} aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`g-${uid}`} cx="32%" cy="28%" r="85%">
          <stop offset="0" stopColor="#cdd8e2" />
          <stop offset="0.45" stopColor="#6b7886" />
          <stop offset="1" stopColor="#141a22" />
        </radialGradient>
      </defs>
      <polygon points={pts.join(" ")} fill={`url(#g-${uid})`} stroke="rgba(255,255,255,0.18)" strokeWidth="0.6" strokeLinejoin="round" />
      {craters.map((c, i) => (
        <g key={i}>
          <ellipse cx={c.x} cy={c.y} rx={c.r} ry={c.r * 0.8} fill="rgba(8,12,18,0.42)" />
          <ellipse cx={c.x - c.r * 0.18} cy={c.y - c.r * 0.2} rx={c.r * 0.8} ry={c.r * 0.6} fill="rgba(255,255,255,0.08)" />
        </g>
      ))}
    </svg>
  );
}

const MAX_LD = 200;
const norm = (ld: number) => Math.log10(1 + Math.min(ld, MAX_LD) * 3) / Math.log10(1 + MAX_LD * 3);

interface RadarProps {
  asteroids: AsteroidPrediction[];
  selectedId: string | null;
  onSelect: (a: AsteroidPrediction) => void;
}

/** Earth at the centre; each object sits at its miss distance on a log scale. Angle is arbitrary. */
export function MiniRadar({ asteroids, selectedId, onSelect }: RadarProps) {
  const cx = 150;
  const cy = 110;
  const rMin = 16;
  const rMax = 100;
  const radius = (ld: number) => rMin + norm(ld) * (rMax - rMin);
  const rings = [1, 10, 50];

  const key = (e: KeyboardEvent, a: AsteroidPrediction) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect(a);
    }
  };

  return (
    <svg
      className="mini-radar"
      viewBox="0 0 300 220"
      role="group"
      aria-label="Radar of approaching objects by miss distance. Earth is at the centre."
    >
      <defs>
        <radialGradient id="radar-sweep" cx="0" cy="0" r="1">
          <stop offset="0" stopColor="#f3efe6" stopOpacity="0.5" />
          <stop offset="1" stopColor="#f3efe6" stopOpacity="0" />
        </radialGradient>
      </defs>
      {rings.map((ld) => (
        <g key={ld}>
          <circle cx={cx} cy={cy} r={radius(ld)} fill="none" stroke="rgba(243,239,230,0.22)" strokeWidth="1" />
          <text x={cx + radius(ld) * 0.72 + 3} y={cy - radius(ld) * 0.72 - 2} className="radar-label">
            {ld} LD
          </text>
        </g>
      ))}
      <line x1={cx - rMax} y1={cy} x2={cx + rMax} y2={cy} stroke="rgba(243,239,230,0.1)" />
      <line x1={cx} y1={cy - rMax} x2={cx} y2={cy + rMax} stroke="rgba(243,239,230,0.1)" />
      <g transform={`translate(${cx} ${cy})`}>
        <path className="radar-sweep" d={`M0 0 L ${rMax} 0 A ${rMax} ${rMax} 0 0 0 ${rMax * Math.cos(0.7)} ${-rMax * Math.sin(0.7)} Z`} fill="url(#radar-sweep)" />
      </g>
      <circle cx={cx} cy={cy} r="5.5" fill="#8cb8ff" />
      <circle cx={cx} cy={cy} r="9" fill="none" stroke="#8cb8ff" strokeOpacity="0.5" />
      {asteroids.slice(0, 80).map((a) => {
        const ang = (hash(a.id) % 3600) / 3600 * Math.PI * 2;
        const rr = radius(a.miss_ld);
        const x = cx + Math.cos(ang) * rr;
        const y = cy + Math.sin(ang) * rr;
        const sel = a.id === selectedId;
        const dot = Math.max(2.2, Math.min(5.5, 1.6 + Math.log10(Math.max(a.diameter, 1)) * 1.3));
        const c = threatColor(a.threat_level);
        return (
          <g
            key={`${a.id}-${a.close_approach_date ?? ""}`}
            tabIndex={0}
            role="button"
            aria-label={`${a.name}, ${a.miss_ld.toFixed(1)} lunar distances, ${a.threat_level} threat`}
            onClick={() => onSelect(a)}
            onKeyDown={(e) => key(e, a)}
            className="radar-dot"
          >
            <circle cx={x} cy={y} r="9" fill="transparent" />
            {sel && <circle cx={x} cy={y} r={dot + 5} fill="none" stroke={c} strokeOpacity="0.8" />}
            <circle cx={x} cy={y} r={dot} fill={c} />
            <title>{`${a.name} · ${a.miss_ld.toFixed(2)} LD`}</title>
          </g>
        );
      })}
    </svg>
  );
}
