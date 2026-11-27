import { describe, expect, it } from "vitest";
import {
  CALIBRATION,
  DEVICE_KIND,
  formatBytes,
  formatDuration,
  formatNumber,
  lateness,
  needsCalibration,
  plural,
  QC,
  shortHash,
} from "../src/lib/format";

describe("formatBytes", () => {
  it("uses powers of 1000, with one decimal until 100", () => {
    expect(formatBytes(0)).toBe("0 B");
    expect(formatBytes(999)).toBe("999 B");
    expect(formatBytes(11268096)).toBe("11.3 MB");
    expect(formatBytes(1000)).toBe("1.0 kB");
    expect(formatBytes(250_000_000)).toBe("250 MB");
    expect(formatBytes(3_200_000_000_000)).toBe("3.2 TB");
  });
});

describe("formatDuration", () => {
  it("says seconds, minutes or hours, and drops a zero part", () => {
    expect(formatDuration(45)).toBe("45 s");
    expect(formatDuration(60)).toBe("1 min");
    expect(formatDuration(352)).toBe("5 min 52 s");
    expect(formatDuration(3600)).toBe("1 h");
    expect(formatDuration(3700)).toBe("1 h 1 min");
  });
});

describe("small helpers", () => {
  it("count with the right noun", () => {
    expect(plural(1, "session")).toBe("1 session");
    expect(plural(2, "session")).toBe("2 sessions");
    expect(plural(0, "study", "studies")).toBe("0 studies");
    expect(plural(1234, "recording")).toBe("1,234 recordings");
  });

  it("round numbers", () => {
    expect(formatNumber(1234.5678, 1)).toBe("1,234.6");
    expect(formatNumber(2)).toBe("2");
  });

  it("shorten a hash but keep both ends", () => {
    const hash = "936e123abba524932e851509f0f7130f2bd88d5109ec4b1dded1efb2646fd764";
    expect(shortHash(hash)).toBe("936e123a…646fd764");
    expect(shortHash("abc")).toBe("abc");
  });

  it("name every value the API can send", () => {
    expect(Object.keys(CALIBRATION).sort()).toEqual([
      "due_soon",
      "never_calibrated",
      "ok",
      "overdue",
      "retired",
    ]);
    expect(Object.keys(QC).sort()).toEqual(["flagged", "passed", "pending", "rejected"]);
    expect(Object.keys(DEVICE_KIND)).toHaveLength(4);
  });
});

describe("needsCalibration and lateness", () => {
  it("count a device as needing calibration when it is overdue or never had one, and not when it is only due soon", () => {
    expect(needsCalibration("overdue")).toBe(true);
    expect(needsCalibration("never_calibrated")).toBe(true);
    expect(needsCalibration("due_soon")).toBe(false);
    expect(needsCalibration("ok")).toBe(false);
    expect(needsCalibration("retired")).toBe(false);
  });

  it("say how late only for a device that is overdue", () => {
    expect(lateness("overdue", 1)).toBe("1 day late");
    expect(lateness("overdue", 90)).toBe("90 days late");
    expect(lateness("overdue", 0)).toBeUndefined();
    // the API counts days for a retired device too; nobody waits on it
    expect(lateness("retired", 223)).toBeUndefined();
    expect(lateness("ok", 0)).toBeUndefined();
    expect(lateness("never_calibrated", 0)).toBeUndefined();
  });
});
