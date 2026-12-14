import { AsteroidPrediction } from "@shared/types";
import { threatColor } from "./ThreatBadge";

interface Props {
  asteroids: AsteroidPrediction[];
  selectedId: string | null;
  onSelect: (asteroid: AsteroidPrediction) => void;
  phaMoidLd?: number;
  phaDiameterM?: number;
}

export function ApproachScatterPlot({
  asteroids,
  selectedId,
  onSelect,
  phaMoidLd = 19.4586,
  phaDiameterM = 140,
}: Props) {
  if (asteroids.length === 0) return null;

  const width = 620;
  const height = 270;
  const padL = 56;
  const padR = 20;
  const padT = 18;
  const padB = 38;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  // Log10 domains covering typical NEO approaches plus PHA thresholds
  const xLogs = asteroids.map((a) => Math.log10(Math.max(0.05, a.miss_ld)));
  const yLogs = asteroids.map((a) => Math.log10(Math.max(1, a.diameter)));

  const minX = Math.min(-0.6, ...xLogs, Math.log10(phaMoidLd) - 0.5);
  const maxX = Math.max(2.4, ...xLogs, Math.log10(phaMoidLd) + 0.5);
  const minY = Math.min(0.4, ...yLogs, Math.log10(phaDiameterM) - 0.6);
  const maxY = Math.max(3.4, ...yLogs, Math.log10(phaDiameterM) + 0.6);

  const toX = (ld: number) => {
    const val = Math.log10(Math.max(0.05, ld));
    return padL + ((val - minX) / (maxX - minX)) * plotW;
  };

  const toY = (d: number) => {
    const val = Math.log10(Math.max(1, d));
    return padT + plotH - ((val - minY) / (maxY - minY)) * plotH;
  };

  const phaX = toX(phaMoidLd);
  const phaY = toY(phaDiameterM);

  const xTicks = [0.2, 1, 5, 19.5, 50, 200].filter(
    (v) => Math.log10(v) >= minX && Math.log10(v) <= maxX
  );
  
  const yTicks = [5, 20, 140, 500, 2000].filter(
    (v) => Math.log10(v) >= minY && Math.log10(v) <= maxY
  );

  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
        <span style={{ fontSize: "0.76rem", color: "var(--text-secondary)", fontWeight: 600 }}>
          PROXIMITY VS. SIZE RADAR (LOG SCALE)
        </span>
        <span style={{ fontSize: "0.72rem", color: "var(--text-muted)" }}>
          Dashed lines: 19.5 LD (0.05 AU) &amp; 140 m PHA benchmark — click a node to inspect
        </span>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        style={{
          width: "100%",
          height: "auto",
          background: "var(--bg-input)",
          borderRadius: 10,
          border: "1px solid var(--border-subtle)",
          display: "block",
        }}
      >
        {/* Quadrant highlight: large + close */}
        <rect
          x={padL}
          y={padT}
          width={Math.max(0, phaX - padL)}
          height={Math.max(0, phaY - padT)}
          fill="rgba(239, 68, 68, 0.06)"
        />

        {/* Grid ticks */}
        {xTicks.map((tick) => {
          const x = toX(tick);
          return (
            <g key={`x-${tick}`}>
              <line x1={x} y1={padT} x2={x} y2={padT + plotH} stroke="rgba(148,163,184,0.12)" />
              <text x={x} y={height - 18} textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {tick} LD
              </text>
            </g>
          );
        })}

        {yTicks.map((tick) => {
          const y = toY(tick);
          return (
            <g key={`y-${tick}`}>
              <line x1={padL} y1={y} x2={padL + plotW} y2={y} stroke="rgba(148,163,184,0.12)" />
              <text x={padL - 8} y={y + 3} textAnchor="end" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {tick}m
              </text>
            </g>
          );
        })}

        {/* PHA Reference Lines */}
        <line x1={phaX} y1={padT} x2={phaX} y2={padT + plotH} stroke="rgba(245, 158, 11, 0.55)" strokeDasharray="4 4" />
        <line x1={padL} y1={phaY} x2={padL + plotW} y2={phaY} stroke="rgba(245, 158, 11, 0.55)" strokeDasharray="4 4" />

        <text x={phaX + 4} y={padT + 12} fill="#fbbf24" fontSize="9" fontFamily="JetBrains Mono, monospace">
          0.05 AU
        </text>
        <text x={padL + 6} y={phaY - 5} fill="#fbbf24" fontSize="9" fontFamily="JetBrains Mono, monospace">
          ~140 m (H≈22)
        </text>

        {/* Points */}
        {asteroids.map((a) => {
          const cx = toX(a.miss_ld);
          const cy = toY(a.diameter);
          const isSelected = a.id === selectedId;
          const color = threatColor(a.threat_level);
          const radius = isSelected ? 7.5 : a.nasa_hazardous || a.ml_risk_score >= 40 ? 5.5 : 4.2;

          return (
            <g key={`${a.id}-${a.close_approach_date ?? ""}`} style={{ cursor: "pointer" }} onClick={() => onSelect(a)}>
              {isSelected && (
                <circle cx={cx} cy={cy} r={12} fill="none" stroke="#38bdf8" strokeWidth={1.8} opacity={0.9} />
              )}
              <circle
                cx={cx}
                cy={cy}
                r={radius}
                fill={color}
                fillOpacity={isSelected ? 1 : 0.82}
                stroke={a.nasa_hazardous ? "#ffffff" : "#060a13"}
                strokeWidth={a.nasa_hazardous ? 1.5 : 1}
              >
                <title>
                  {`${a.name}\nML Score: ${a.ml_risk_score.toFixed(1)}/100 (${a.threat_level})\nDiameter: ${a.diameter.toFixed(1)} m | Miss: ${a.miss_ld.toFixed(2)} LD\nNASA PHA: ${a.nasa_hazardous ? "YES" : "NO"}`}
                </title>
              </circle>
            </g>
          );
        })}

        {/* Axis labels */}
        <text x={padL + plotW / 2} y={height - 4} textAnchor="middle" fill="#94a3b8" fontSize="10">
          Miss Distance (Lunar Distances, log10)
        </text>
      </svg>
    </div>
  );
}
