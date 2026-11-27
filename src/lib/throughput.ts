/**
 * The numbers behind the throughput chart: one column per month of the calendar (months without a session are
 * there, empty, so the time axis is true), stacked by study. Pure functions, so they can be tested without a screen.
 */
import type { Throughput } from "../api/types";

/** Colors the palette offers for series. A ninth study is folded into "Other" instead of getting a made-up hue. */
export const MAX_SERIES = 8;
export const OTHER = "Other";

export interface Series {
  /** The study code, or "Other". */
  name: string;
  /** Position in the palette, 0-based; the study's own, however many studies the filter leaves on screen. */
  slot: number;
  /** Sessions completed in each month of `months`. */
  values: number[];
}

export interface ThroughputData {
  /** "2026-03-01"-style first days of every month from the first to the last one with data. */
  months: string[];
  series: Series[];
  /** Sum over the series, per month. */
  totals: number[];
}

function nextMonth(month: string): string {
  const [year = 0, mm = 1] = month.split("-").map(Number);
  return mm === 12 ? `${year + 1}-01-01` : `${year}-${String(mm + 1).padStart(2, "0")}-01`;
}

export function monthRange(first: string, last: string): string[] {
  const months: string[] = [];
  for (let month = first; month <= last; month = nextMonth(month)) months.push(month);
  return months;
}

/**
 * `studyCodes` is every study of the lab, not only the ones on screen: a study keeps its color when a filter hides the
 * others (color follows the entity, never its rank among what is shown).
 */
export function buildThroughput(rows: Throughput[], studyCodes: string[]): ThroughputData {
  if (rows.length === 0) return { months: [], series: [], totals: [] };
  const months = monthRange(
    rows.reduce((a, r) => (r.month < a ? r.month : a), rows[0]?.month ?? ""),
    rows.reduce((a, r) => (r.month > a ? r.month : a), rows[0]?.month ?? ""),
  );
  const position = new Map(months.map((month, i) => [month, i]));
  const order = [...new Set([...studyCodes].sort())];
  const slotOf = (code: string): number => {
    const index = order.indexOf(code);
    return index === -1 || index >= MAX_SERIES ? MAX_SERIES : index;
  };

  const bySlot = new Map<number, Series>();
  for (const row of rows) {
    const slot = slotOf(row.study_code);
    let series = bySlot.get(slot);
    if (!series) {
      series = { name: slot === MAX_SERIES ? OTHER : row.study_code, slot, values: months.map(() => 0) };
      bySlot.set(slot, series);
    }
    const at = position.get(row.month);
    if (at !== undefined) series.values[at] = (series.values[at] ?? 0) + row.sessions_completed;
  }
  const series = [...bySlot.values()].sort((a, b) => a.slot - b.slot);
  const totals = months.map((_, i) => series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0));
  return { months, series, totals };
}

/** Round tick values from 0 up to a round number at or above `max`: 0, 5, 10, 15 for a maximum of 13. */
export function niceTicks(max: number, wanted = 4): number[] {
  if (max <= 0) return [0, 1];
  const rough = max / wanted;
  const magnitude = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * magnitude).find((s) => s >= rough) ?? 10 * magnitude;
  const ticks: number[] = [];
  for (let tick = 0; tick < max + step; tick += step) {
    ticks.push(tick);
    if (tick >= max) break;
  }
  return ticks;
}
