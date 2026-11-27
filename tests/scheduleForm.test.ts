import { describe, expect, it } from "vitest";
import { ApiError, toProblem } from "../src/api/problem";
import { EMPTY_FORM, parseScheduleForm, serverErrors, type ScheduleForm } from "../src/lib/scheduleForm";
import validation from "./fixtures/problem-validation-error.json";

const filled: ScheduleForm = {
  study: "EMG-03",
  participant: "P0010",
  researcher: "4",
  visit: "3",
  room: "R05",
  start: "2026-12-04T09:00",
  end: "2026-12-04T10:30",
  protocol: "",
  devices: [15],
  bookedBy: "",
};

describe("parseScheduleForm", () => {
  it("makes the request the API wants from what was typed", () => {
    const { body, errors } = parseScheduleForm(filled);
    expect(errors).toEqual({});
    expect(body).toEqual({
      study_code: "EMG-03",
      participant_code: "P0010",
      researcher_id: 4,
      visit_no: 3,
      room: "R05",
      starts_at: "2026-12-04T09:00:00-03:00",
      ends_at: "2026-12-04T10:30:00-03:00",
      device_ids: [15],
    });
  });

  it("writes codes the way the API checks them, and trims what was typed around them", () => {
    const { body } = parseScheduleForm({ ...filled, participant: " p0010 ", room: " r05\n" });
    expect(body?.participant_code).toBe("P0010");
    expect(body?.room).toBe("R05");
  });

  it("adds the protocol and the booker only when they were given, trimmed", () => {
    const { body } = parseScheduleForm({ ...filled, protocol: " v3 ", bookedBy: " Juan " });
    expect(body?.protocol_version).toBe("v3");
    expect(body?.notes).toEqual({ booked_by: "Juan" });
    const plain = parseScheduleForm({ ...filled, protocol: "  ", bookedBy: "" }).body;
    expect(plain).not.toHaveProperty("protocol_version");
    expect(plain).not.toHaveProperty("notes");
  });

  it("gives the moments the offset the lab had on that day", () => {
    const { body } = parseScheduleForm({ ...filled, start: "2018-12-01T09:00", end: "2018-12-01T10:00" });
    expect(body?.starts_at).toBe("2018-12-01T09:00:00-02:00");
    expect(body?.ends_at).toBe("2018-12-01T10:00:00-02:00");
  });

  it("tells all that is missing at once, and makes no request", () => {
    const { body, errors } = parseScheduleForm(EMPTY_FORM);
    expect(body).toBeNull();
    expect(Object.keys(errors).sort()).toEqual([
      "devices",
      "end",
      "participant",
      "researcher",
      "room",
      "start",
      "study",
    ]);
  });

  const refused: [keyof ScheduleForm, Partial<ScheduleForm>, string][] = [
    ["participant", { participant: "banana" }, "Participant codes look like P0042."],
    ["room", { room: "5" }, "Rooms look like R03."],
    ["visit", { visit: "0" }, "The visit number is 1 or more."],
    ["visit", { visit: "1.5" }, "The visit number is 1 or more."],
    ["visit", { visit: "" }, "The visit number is 1 or more."],
    ["start", { start: "2026-02-31T09:00" }, "Pick the day and the time it starts."],
    ["end", { end: "" }, "Pick the day and the time it ends."],
    ["end", { end: "2026-12-04T09:00" }, "It has to end after it starts."],
    ["end", { end: "2026-12-04T08:00" }, "It has to end after it starts."],
    ["devices", { devices: [] }, "Book at least one device."],
  ];

  it.each(refused)("refuses a bad %s", (field, over, message) => {
    const { body, errors } = parseScheduleForm({ ...filled, ...over });
    expect(body).toBeNull();
    expect(errors[field]).toBe(message);
  });

  it("does not call the end wrong when the start is already wrong", () => {
    const { errors } = parseScheduleForm({ ...filled, start: "" });
    expect(errors.start).toBeDefined();
    expect(errors.end).toBeUndefined();
  });
});

describe("serverErrors", () => {
  it("moves the messages of the API from its names for fields to the form's", () => {
    const problem = toProblem(validation, 422);
    expect(serverErrors(problem)).toEqual({
      participant: "String should match pattern '^P[0-9]{4,6}$'",
      visit: "Input should be greater than or equal to 1",
      room: "String should match pattern '^R[0-9]{2}$'",
      start: "Input should have timezone info",
      devices: "List should have at least 1 item after validation, not 0",
    });
  });

  it("keeps the first message when a field has several, and ignores fields the form does not have", () => {
    const problem = toProblem(
      {
        type: "urn:labtrack-api:problem:validation-error",
        title: "The request is not valid",
        status: 422,
        errors: [
          { where: "body.room", message: "first", type: "a" },
          { where: "body.room", message: "second", type: "b" },
          { where: "body.nothing_like_it", message: "x", type: "c" },
          { where: "header.x-api-key", message: "y", type: "d" },
        ],
      },
      422,
    );
    expect(serverErrors(problem)).toEqual({ room: "first" });
  });

  it("finds nothing in a refusal that is not about fields", () => {
    const problem = toProblem(
      { type: "urn:labtrack-api:problem:visit-already-exists", title: "Visit exists", status: 409 },
      409,
    );
    expect(serverErrors(problem)).toEqual({});
    expect(new ApiError(problem).code).toBe("visit-already-exists");
  });
});
