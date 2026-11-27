import { describe, expect, it } from "vitest";
import {
  DAY_ERROR,
  EMPTY_SEARCH,
  PARTICIPANT_CODE,
  ROOM,
  checkSessionSearch,
  readSessionSearch,
  writeSessionSearch,
  type SessionSearch,
} from "../src/lib/filters";

const search = (over: Partial<SessionSearch>): SessionSearch => ({ ...EMPTY_SEARCH, ...over });

describe("the patterns the API checks", () => {
  it("accept what the API accepts and nothing else", () => {
    for (const code of ["P0001", "P12345", "P123456"]) expect(PARTICIPANT_CODE.test(code), code).toBe(true);
    for (const code of ["P001", "P1234567", "p0001", "X0001", "P00 1", " P0001", "P0001\n"])
      expect(PARTICIPANT_CODE.test(code), code).toBe(false);
    for (const room of ["R01", "R99"]) expect(ROOM.test(room), room).toBe(true);
    for (const room of ["R1", "R001", "r01", "A01", "R0A"]) expect(ROOM.test(room), room).toBe(false);
  });
});

describe("reading and writing the filters of the address", () => {
  it("round-trips, and writes only what is filled in, in a fixed order", () => {
    const filled = search({ room: "R05", study: "EMG-03", from: "2026-10-01" });
    const params = writeSessionSearch(filled);
    expect(params.toString()).toBe("study=EMG-03&room=R05&from=2026-10-01");
    expect(readSessionSearch(params)).toEqual(filled);
  });

  it("reads an address with nothing as no filters, and trims what it finds", () => {
    expect(readSessionSearch(new URLSearchParams())).toEqual(EMPTY_SEARCH);
    expect(readSessionSearch(new URLSearchParams("room=%20R05%20")).room).toBe("R05");
  });

  it("does not write a field that is only spaces", () => {
    expect(writeSessionSearch(search({ room: "   ", study: "EMG-03" })).toString()).toBe("study=EMG-03");
  });

  it("ignores parameters it does not know", () => {
    expect(readSessionSearch(new URLSearchParams("utm_source=mail&room=R01"))).toEqual(
      search({ room: "R01" }),
    );
  });
});

describe("checking the filters", () => {
  it("asks for nothing when nothing is filled in", () => {
    expect(checkSessionSearch(EMPTY_SEARCH)).toEqual({ filters: {}, errors: {} });
  });

  it("writes codes in the form the API checks, however they were typed", () => {
    const { filters, errors } = checkSessionSearch(
      search({ study: "emg-03", participant: "p0010", room: "r05" }),
    );
    expect(filters).toEqual({ study: "EMG-03", participant: "P0010", room: "R05" });
    expect(errors).toEqual({});
  });

  it("names what is wrong, and leaves it out of the request", () => {
    const { filters, errors } = checkSessionSearch(
      search({ participant: "banana", room: "5", status: "done", study: "EMG-03" }),
    );
    expect(filters).toEqual({ study: "EMG-03" });
    expect(errors).toEqual({
      participant: "Participant codes look like P0042.",
      room: "Rooms look like R03.",
      status: "Pick one of the statuses in the list.",
    });
  });

  it("accepts the four statuses of a session", () => {
    for (const status of ["scheduled", "completed", "cancelled", "no_show"]) {
      expect(checkSessionSearch(search({ status })).filters.status).toBe(status);
    }
  });

  it("turns a day into the lab's moment, with the offset of that day", () => {
    const { filters } = checkSessionSearch(search({ from: "2026-10-01", to: "2026-10-31" }));
    expect(filters.starts_from).toBe("2026-10-01T00:00:00-03:00");
    expect(filters.starts_to).toBe("2026-11-01T00:00:00-03:00");
  });

  it("makes 'until' include the day it names: the API's end is exclusive, so it asks for the start of the next day", () => {
    expect(checkSessionSearch(search({ to: "2026-12-31" })).filters.starts_to).toBe(
      "2027-01-01T00:00:00-03:00",
    );
    expect(checkSessionSearch(search({ to: "2026-02-28" })).filters.starts_to).toBe(
      "2026-03-01T00:00:00-03:00",
    );
    expect(checkSessionSearch(search({ to: "2028-02-28" })).filters.starts_to).toBe(
      "2028-02-29T00:00:00-03:00",
    );
  });

  it("uses the offset that the lab had on that day, not today's (São Paulo had summer time until 2019)", () => {
    expect(checkSessionSearch(search({ from: "2018-12-01" })).filters.starts_from).toBe(
      "2018-12-01T00:00:00-02:00",
    );
    expect(checkSessionSearch(search({ from: "2018-07-01" })).filters.starts_from).toBe(
      "2018-07-01T00:00:00-03:00",
    );
  });

  it.each(["2026-02-31", "2026-13-01", "26-10-01", "2026/10/01", "tomorrow", "2026-10-1"])(
    "rejects the day '%s'",
    (day) => {
      const { filters, errors } = checkSessionSearch(search({ from: day, to: day }));
      expect(errors.from).toBe(DAY_ERROR);
      expect(errors.to).toBe(DAY_ERROR);
      expect(filters.starts_from).toBeUndefined();
      expect(filters.starts_to).toBeUndefined();
    },
  );

  it("does not take an 'until' before the 'from', and takes the same day for both", () => {
    const wrong = checkSessionSearch(search({ from: "2026-10-31", to: "2026-10-01" }));
    expect(wrong.errors.to).toBe("This day is before the first one.");
    expect(wrong.filters.starts_to).toBeUndefined();
    expect(wrong.filters.starts_from).toBe("2026-10-31T00:00:00-03:00");

    const same = checkSessionSearch(search({ from: "2026-10-31", to: "2026-10-31" }));
    expect(same.errors).toEqual({});
    expect(same.filters.starts_from).toBe("2026-10-31T00:00:00-03:00");
    expect(same.filters.starts_to).toBe("2026-11-01T00:00:00-03:00");
  });
});
