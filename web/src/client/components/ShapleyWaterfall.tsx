import { ShapleyAttribution } from "@shared/types";

interface Props {
  attribution: ShapleyAttribution;
}

export function ShapleyWaterfall({ attribution }: Props) {
  const baselinePct = attribution.baseline * 100;
  const predictionPct = attribution.prediction * 100;

  const entries = (Object.entries(attribution.contributions) as Array<
    ["Size" | "Speed" | "Distance", number]
  >).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1]));

  let running = baselinePct;
  const steps = entries.map(([label, delta]) => {
    const deltaPts = delta * 100;
    const start = running;
    const end = running + deltaPts;
    running = end;
    return {
      label,
      deltaPts,
      start,
      end,
    };
  });

  const width = 440;
  const height = 186;
  const padLeft = 104;
  const padRight = 64;
  const plotW = width - padLeft - padRight;
  const rowH = 30;
  const topY = 14;

  const toX = (pct: number) => padLeft + (Math.max(0, Math.min(100, pct)) / 100) * plotW;

  return (
    <div style={{ background: "var(--bg-input)", border: "1px solid var(--border-subtle)", borderRadius: 10, padding: "12px 14px" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
        <span className="reasoning-title" style={{ margin: 0 }}>
          Exact Shapley Attribution (pp)
        </span>
        <span className="mono" style={{ fontSize: "0.75rem", color: "var(--text-secondary)" }}>
          {baselinePct.toFixed(1)}% → {predictionPct.toFixed(1)}%
        </span>
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", height: "auto", display: "block" }}>
        {/* Grid lines */}
        {[0, 25, 50, 75, 100].map((tick) => {
          const x = toX(tick);
          return (
            <g key={tick}>
              <line x1={x} y1={topY} x2={x} y2={height - 20} stroke="rgba(148,163,184,0.14)" strokeDasharray="3 3" />
              <text x={x} y={height - 5} textAnchor="middle" fill="#64748b" fontSize="9.5" fontFamily="JetBrains Mono, monospace">
                {tick}%
              </text>
            </g>
          );
        })}

        {/* Baseline */}
        <g transform={`translate(0, ${topY})`}>
          <text x={padLeft - 10} y={17} textAnchor="end" fill="#94a3b8" fontSize="11" fontWeight="600">
            Baseline
          </text>
          <rect x={toX(0)} y={5} width={Math.max(2, toX(baselinePct) - toX(0))} height={16} rx={4} fill="#475569" />
          <text x={toX(baselinePct) + 6} y={17} fill="#cbd5e1" fontSize="10" fontFamily="JetBrains Mono, monospace">
            {baselinePct.toFixed(1)}%
          </text>
        </g>

        {/* Shapley players */}
        {steps.map((step, i) => {
          const y = topY + (i + 1) * rowH;
          const x1 = toX(Math.min(step.start, step.end));
          const x2 = toX(Math.max(step.start, step.end));
          const barW = Math.max(2, x2 - x1);
          const isPositive = step.deltaPts >= 0;
          const color = Math.abs(step.deltaPts) < 0.2 ? "#64748b" : isPositive ? "#ef4444" : "#10b981";
          const sign = step.deltaPts >= 0 ? "+" : "";

          return (
            <g key={step.label} transform={`translate(0, ${y})`}>
              <text x={padLeft - 10} y={17} textAnchor="end" fill="#e2e8f0" fontSize="11" fontWeight="600">
                {step.label}
              </text>
              <line
                x1={toX(step.start)}
                y1={-4}
                x2={toX(step.start)}
                y2={13}
                stroke="rgba(148,163,184,0.35)"
                strokeDasharray="2 2"
              />
              <rect x={x1} y={5} width={barW} height={16} rx={4} fill={color} opacity={0.9} />
              <text
                x={Math.min(width - 4, x2 + 6)}
                y={17}
                fill={color}
                fontSize="10"
                fontWeight="600"
                fontFamily="JetBrains Mono, monospace"
              >
                {sign}
                {step.deltaPts.toFixed(1)} pts
              </text>
            </g>
          );
        })}

        {/* Final prediction */}
        <g transform={`translate(0, ${topY + 4 * rowH})`}>
          <text x={padLeft - 10} y={17} textAnchor="end" fill="#38bdf8" fontSize="11" fontWeight="700">
            ML Score
          </text>
          <rect x={toX(0)} y={5} width={Math.max(2, toX(predictionPct) - toX(0))} height={16} rx={4} fill="#38bdf8" />
          <text
            x={Math.min(width - 4, toX(predictionPct) + 6)}
            y={17}
            fill="#f1f5f9"
            fontSize="10.5"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {predictionPct.toFixed(1)}%
          </text>
        </g>
      </svg>
    </div>
  );
}
