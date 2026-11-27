import { useId, useState } from "react";
import { formatNumber, plural } from "../lib/format";
import { niceTicks, type ThroughputData } from "../lib/throughput";
import { formatMonth } from "../lib/time";
import { ScrollTable } from "./ui";

// ---- one whole, split into parts: the progress of a study --------------------------------------------------------

export interface Part {
  key: string;
  label: string;
  value: number;
}

/** A thin segmented bar, no text on it: the legend under it names the parts and says how many each has. */
export function SegmentedBar({ parts, name }: { parts: Part[]; name: string }) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  const summary = `${name}: ${parts.map((part) => `${part.label} ${part.value}`).join(", ")}`;
  return (
    <div className="segmented">
      <div className="segmented-bar" role="img" aria-label={summary}>
        {total === 0 ? (
          <span className="segment segment-empty" style={{ flexGrow: 1 }} />
        ) : (
          parts.map((part) =>
            part.value > 0 ? (
              <span
                key={part.key}
                className={`segment segment-${part.key}`}
                style={{ flexGrow: part.value }}
                title={`${part.label}: ${part.value} of ${total}`}
              />
            ) : null,
          )
        )}
      </div>
      <ul className="legend">
        {parts.map((part) => (
          <li key={part.key}>
            <span className={`swatch segment-${part.key}`} aria-hidden="true" />
            {part.label} <strong>{formatNumber(part.value)}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}

// ---- columns by month, stacked by study ---------------------------------------------------------------------------

const W = 760;
const H = 300;
const MARGIN = { left: 40, right: 8, top: 14, bottom: 30 };
const PLOT_W = W - MARGIN.left - MARGIN.right;
const PLOT_H = H - MARGIN.top - MARGIN.bottom;
const BAR_MAX = 24;
const GAP = 2;

/** A column whose top corners are rounded and whose foot is square, because it grows from a baseline. */
function columnPath(x: number, y: number, width: number, height: number, round: boolean): string {
  const r = round ? Math.min(4, width / 2, height) : 0;
  return `M${x},${y + height}V${y + r}${r ? `Q${x},${y} ${x + r},${y}` : ""}H${x + width - r}${r ? `Q${x + width},${y} ${x + width},${y + r}` : ""}V${y + height}Z`;
}

export function ThroughputChart({ data, unit = "session" }: { data: ThroughputData; unit?: string }) {
  const [active, setActive] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const tableId = useId();

  const { months, series, totals } = data;
  if (months.length === 0) return <p className="empty">No sessions have been completed yet.</p>;

  const peak = Math.max(...totals);
  const ticks = niceTicks(peak);
  const top = ticks.at(-1) ?? 1;
  const slot = PLOT_W / months.length;
  const barW = Math.min(BAR_MAX, slot * 0.7);
  const y = (value: number): number => MARGIN.top + PLOT_H - (value / top) * PLOT_H;
  const labelEvery = Math.max(1, Math.ceil(months.length / 8));
  const peakAt = totals.indexOf(peak);
  const total = totals.reduce((a, b) => a + b, 0);

  const activeIndex = active ?? -1;
  const tooltipLeft = activeIndex >= 0 ? ((MARGIN.left + (activeIndex + 0.5) * slot) / W) * 100 : 0;

  return (
    <figure className="chart">
      <div className="chart-bar">
        <ul className="legend" aria-label="Studies">
          {series.map((s) => (
            <li key={s.slot}>
              <span className={`swatch series-${s.slot}`} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
        <button
          type="button"
          className="link-button"
          aria-expanded={asTable}
          aria-controls={tableId}
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? "Show the chart" : "Show as a table"}
        </button>
      </div>

      {asTable ? (
        <ScrollTable id={tableId} label="Sessions per month, as a table">
          <table className="data compact">
            <caption className="sr-only">Sessions completed per month</caption>
            <thead>
              <tr>
                <th scope="col">Month</th>
                {series.map((s) => (
                  <th key={s.slot} scope="col" className="num">
                    {s.name}
                  </th>
                ))}
                <th scope="col" className="num">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {months.map((month, i) => (
                <tr key={month}>
                  <th scope="row">{formatMonth(month)}</th>
                  {series.map((s) => (
                    <td key={s.slot} className="num">
                      {s.values[i]}
                    </td>
                  ))}
                  <td className="num">{totals[i]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </ScrollTable>
      ) : (
        <div className="chart-frame" onMouseLeave={() => setActive(null)}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            role="group"
            aria-label={`${plural(total, unit)} completed, by month, ${formatMonth(months[0] ?? "")} to ${formatMonth(months.at(-1) ?? "")}`}
          >
            {ticks.map((tick) => (
              <g key={tick}>
                <line
                  className={tick === 0 ? "axis" : "grid"}
                  x1={MARGIN.left}
                  x2={W - MARGIN.right}
                  y1={y(tick)}
                  y2={y(tick)}
                />
                <text
                  className="tick"
                  x={MARGIN.left - 8}
                  y={y(tick)}
                  textAnchor="end"
                  dominantBaseline="middle"
                >
                  {tick}
                </text>
              </g>
            ))}

            {months.map((month, i) => {
              const x0 = MARGIN.left + i * slot;
              const x = x0 + (slot - barW) / 2;
              const parts = series.filter((s) => (s.values[i] ?? 0) > 0);
              let stacked = 0;
              const label = `${formatMonth(month)}: ${parts.map((s) => `${s.name} ${s.values[i]}`).join(", ") || "none"}, total ${totals[i]}`;
              return (
                <g
                  key={month}
                  className={`column${activeIndex === i ? " is-active" : ""}`}
                  tabIndex={0}
                  role="img"
                  aria-label={label}
                  onMouseEnter={() => setActive(i)}
                  onFocus={() => setActive(i)}
                  onBlur={() => setActive(null)}
                >
                  <rect className="wash" x={x0} y={MARGIN.top} width={slot} height={PLOT_H} />
                  {parts.map((s, k) => {
                    const value = s.values[i] ?? 0;
                    const height = (value / top) * PLOT_H;
                    const isTop = k === parts.length - 1;
                    const bottom = y(stacked);
                    stacked += value;
                    // a surface gap of 2px between the segments of a stack, none at the baseline
                    const trimmed = k === 0 ? height : Math.max(height - GAP, 1);
                    return (
                      <path
                        key={s.slot}
                        className={`series-${s.slot}`}
                        d={columnPath(x, bottom - trimmed, barW, trimmed, isTop)}
                      />
                    );
                  })}
                  {i === peakAt && (
                    <text className="peak" x={x + barW / 2} y={y(peak) - 5} textAnchor="middle">
                      {peak}
                    </text>
                  )}
                  {/* the hit target is the whole slot, not just the painted pixels */}
                  <rect className="hit" x={x0} y={MARGIN.top} width={slot} height={PLOT_H + 20} />
                </g>
              );
            })}

            {months.map((month, i) =>
              i % labelEvery === 0 ? (
                <text
                  key={month}
                  className="tick"
                  x={MARGIN.left + (i + 0.5) * slot}
                  y={H - 8}
                  textAnchor="middle"
                >
                  {formatMonth(month)}
                </text>
              ) : null,
            )}
          </svg>

          {activeIndex >= 0 && (
            <div
              className="tooltip"
              style={{ left: `${Math.min(Math.max(tooltipLeft, 14), 86)}%` }}
              aria-hidden="true"
            >
              <strong>{formatMonth(months[activeIndex] ?? "")}</strong>
              <ul>
                {series.map((s) => (
                  <li key={s.slot}>
                    <span className={`key series-${s.slot}`} />
                    <strong>{s.values[activeIndex]}</strong> {s.name}
                  </li>
                ))}
              </ul>
              <span className="total">{plural(totals[activeIndex] ?? 0, unit)} in total</span>
            </div>
          )}
        </div>
      )}
    </figure>
  );
}
