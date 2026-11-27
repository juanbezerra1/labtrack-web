import { describe, expect, it } from "vitest";
import {
  formatLabDateTime,
  formatMonth,
  formatOffset,
  fromLocalInput,
  labDay,
  offsetMinutesAt,
  startOfLabDay,
  startOfNextLabDay,
  toLocalInput,
} from "../src/lib/time";

describe("the lab's clock", () => {
  it("is three hours behind UTC now, and was two hours behind during the summer time Brazil used to have", () => {
    expect(offsetMinutesAt(Date.parse("2026-12-04T12:00:00Z"))).toBe(-180);
    expect(offsetMinutesAt(Date.parse("2018-12-01T12:00:00Z"))).toBe(-120);
    expect(offsetMinutesAt(Date.parse("2019-12-01T12:00:00Z"))).toBe(-180);
  });

  it("writes an offset the way the API wants it", () => {
    expect(formatOffset(-180)).toBe("-03:00");
    expect(formatOffset(-120)).toBe("-02:00");
    expect(formatOffset(0)).toBe("+00:00");
    expect(formatOffset(330)).toBe("+05:30");
  });

  it("shows an instant on the wall clock of the lab, wherever the browser is", () => {
    expect(formatLabDateTime("2026-12-07T11:05:00Z")).toBe("2026-12-07 08:05");
    expect(formatLabDateTime("2026-12-07T02:30:00Z")).toBe("2026-12-06 23:30");
    expect(toLocalInput("2026-12-07T11:05:00Z")).toBe("2026-12-07T08:05");
  });

  it("puts a night session on the day it happened in São Paulo, not in UTC", () => {
    // the example of the API's own documentation: 22:00 on 31 October there is already 1 November in UTC
    expect(labDay("2026-11-01T01:00:00Z")).toBe("2026-10-31");
    expect(labDay("2026-11-01T03:00:00Z")).toBe("2026-11-01");
  });
});

describe("from the form to the API", () => {
  it("adds the offset of that day", () => {
    expect(fromLocalInput("2026-12-04T09:00")).toBe("2026-12-04T09:00:00-03:00");
    expect(fromLocalInput("2018-12-01T12:00")).toBe("2018-12-01T12:00:00-02:00");
  });

  it("takes the offset that holds after a clock change for a time after it", () => {
    // Brazil had summer time until 2019: the clocks went forward at 00:00 on 4 November 2018 and back on 17 February 2019
    for (const [typed, written] of [
      ["2018-11-03T23:30", "2018-11-03T23:30:00-03:00"],
      ["2018-11-04T01:30", "2018-11-04T01:30:00-02:00"],
      ["2019-02-16T22:30", "2019-02-16T22:30:00-02:00"],
      ["2019-02-17T00:30", "2019-02-17T00:30:00-03:00"],
    ] as const) {
      expect(fromLocalInput(typed), typed).toBe(written);
      expect(toLocalInput(written), `${written} read back`).toBe(typed);
    }
  });

  it("refuses what is not a date, and the days that do not exist", () => {
    expect(fromLocalInput("")).toBeNull();
    expect(fromLocalInput("2026-12-04")).toBeNull();
    expect(fromLocalInput("2026-12-04 09:00")).toBeNull();
    expect(fromLocalInput("2026-02-31T10:00")).toBeNull();
    expect(fromLocalInput("2026-13-01T10:00")).toBeNull();
  });

  it("comes back to the same instant", () => {
    for (const instant of ["2026-12-07T11:05:00Z", "2026-01-01T00:00:00Z", "2027-02-28T23:59:00Z"]) {
      const written = fromLocalInput(toLocalInput(instant));
      expect(written).not.toBeNull();
      expect(new Date(written ?? "").toISOString()).toBe(new Date(instant).toISOString());
    }
  });

  it("turns a day into the two limits of a filter", () => {
    expect(startOfLabDay("2026-12-04")).toBe("2026-12-04T00:00:00-03:00");
    expect(startOfNextLabDay("2026-12-04")).toBe("2026-12-05T00:00:00-03:00");
    expect(startOfNextLabDay("2026-12-31")).toBe("2027-01-01T00:00:00-03:00");
    expect(startOfNextLabDay("2026-02-28")).toBe("2026-03-01T00:00:00-03:00");
    expect(startOfNextLabDay("not a day")).toBeNull();
  });

  it("does not turn a day that does not exist into another one (31 February is not 4 March)", () => {
    for (const day of [
      "2026-02-31",
      "2026-02-29",
      "2026-04-31",
      "2026-13-01",
      "2026-00-10",
      "2026-10-00",
      "2026-10-32",
    ]) {
      expect(startOfLabDay(day), day).toBeNull();
      expect(startOfNextLabDay(day), day).toBeNull();
    }
    expect(startOfNextLabDay("2028-02-29")).toBe("2028-03-01T00:00:00-03:00"); // a real 29 February
  });
});

describe("months", () => {
  it("are written short", () => {
    expect(formatMonth("2026-03-01")).toBe("Mar 2026");
    expect(formatMonth("2025-12-01")).toBe("Dec 2025");
  });
});
