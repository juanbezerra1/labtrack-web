import { describe, expect, it } from "vitest";
import type { Throughput } from "../src/api/types";
import { buildThroughput, MAX_SERIES, monthRange, niceTicks, OTHER } from "../src/lib/throughput";
import fixture from "./fixtures/throughput.json";

const row = (month: string, study: string, done: number): Throughput => ({
  month,
  study_code: study,
  sessions_completed: done,
  sessions_missed: 0,
  recordings: done * 2,
  hours_recorded: 1,
});

describe("monthRange", () => {
  it("counts every month, across the end of a year", () => {
    expect(monthRange("2025-11-01", "2026-02-01")).toEqual([
      "2025-11-01",
      "2025-12-01",
      "2026-01-01",
      "2026-02-01",
    ]);
    expect(monthRange("2026-03-01", "2026-03-01")).toEqual(["2026-03-01"]);
  });
});

describe("buildThroughput", () => {
  it("keeps the months in which nothing happened, so the time axis is true", () => {
    const data = buildThroughput([row("2026-01-01", "A", 2), row("2026-04-01", "A", 3)], ["A"]);
    expect(data.months).toEqual(["2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01"]);
    expect(data.series).toEqual([{ name: "A", slot: 0, values: [2, 0, 0, 3] }]);
    expect(data.totals).toEqual([2, 0, 0, 3]);
  });

  it("stacks the studies of a month and adds them up", () => {
    const data = buildThroughput(
      [row("2026-01-01", "B", 4), row("2026-01-01", "A", 1), row("2026-02-01", "B", 5)],
      ["A", "B"],
    );
    expect(data.series.map((s) => [s.name, s.values])).toEqual([
      ["A", [1, 0]],
      ["B", [4, 5]],
    ]);
    expect(data.totals).toEqual([5, 5]);
  });

  it("gives a study the same color whatever the filter leaves on screen", () => {
    const all = ["A", "B", "C"];
    const onlyC = buildThroughput([row("2026-01-01", "C", 1)], all);
    expect(onlyC.series[0]).toMatchObject({ name: "C", slot: 2 });
    const bAndC = buildThroughput([row("2026-01-01", "B", 1), row("2026-01-01", "C", 1)], all);
    expect(bAndC.series.map((s) => s.slot)).toEqual([1, 2]);
  });

  it("folds the ninth study and the next ones into Other instead of inventing a color", () => {
    const codes = Array.from({ length: 10 }, (_, i) => `S${String(i).padStart(2, "0")}`);
    const data = buildThroughput(
      codes.map((code) => row("2026-01-01", code, 1)),
      codes,
    );
    expect(data.series).toHaveLength(MAX_SERIES + 1);
    const other = data.series.at(-1);
    expect(other).toMatchObject({ name: OTHER, slot: MAX_SERIES, values: [2] });
    expect(data.totals).toEqual([10]);
  });

  it("is empty without rows", () => {
    expect(buildThroughput([], ["A"])).toEqual({ months: [], series: [], totals: [] });
  });

  it("holds all the real sessions of the fixture, none lost or counted twice", () => {
    const data = buildThroughput(fixture, ["EEG-02", "EMG-03", "FFB-01"]);
    const completed = fixture.reduce((sum, r) => sum + r.sessions_completed, 0);
    expect(data.totals.reduce((a, b) => a + b, 0)).toBe(completed);
    expect(data.series.map((s) => s.name)).toEqual(["EEG-02", "EMG-03", "FFB-01"]);
    expect(data.months[0]).toBe("2024-03-01");
  });
});

describe("niceTicks", () => {
  it("goes from zero to a round number at or above the maximum", () => {
    expect(niceTicks(13)).toEqual([0, 5, 10, 15]);
    expect(niceTicks(8)).toEqual([0, 2, 4, 6, 8]);
    expect(niceTicks(100)).toEqual([0, 50, 100]);
    expect(niceTicks(0)).toEqual([0, 1]);
  });

  it("always covers the maximum, with few ticks", () => {
    for (const max of [1, 2, 3, 7, 9, 13, 17, 24, 99, 101, 480, 1234]) {
      const ticks = niceTicks(max);
      expect(ticks[0]).toBe(0);
      expect(ticks.at(-1) ?? 0).toBeGreaterThanOrEqual(max);
      expect(ticks.length).toBeLessThanOrEqual(7);
    }
  });
});
