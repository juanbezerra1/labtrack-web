/**
 * What the app takes for granted about the API, checked against the OpenAPI document the API publishes (so a change
 * of the API that breaks one of these assumptions is a failing test, not a 422 in front of someone).
 */
import { describe, expect, it } from "vitest";
import { createApi } from "../src/api/client";
import { PAGE_SIZE, RESEARCHER_LIMIT } from "../src/api/hooks";
import { PARTICIPANT_CODE, ROOM } from "../src/lib/filters";
import { parseScheduleForm, type ScheduleForm } from "../src/lib/scheduleForm";
import { parameter, validatorOfSchema, violations } from "./support/contract";

describe("what the app asks of the API", () => {
  it("asks for pages that the API allows, features or not", () => {
    for (const [path, name] of [
      ["/studies/{code}/participants", "limit"],
      ["/participants", "limit"],
      ["/sessions", "limit"],
      ["/recordings/{recording_id}/trials", "limit"],
    ] as const) {
      const { schema } = parameter("GET", path, name);
      expect(schema?.minimum, path).toBeLessThanOrEqual(PAGE_SIZE);
      expect(schema?.maximum, path).toBeGreaterThanOrEqual(PAGE_SIZE);
    }

    // "Add the feature values of each trial. Then limit is at most 50."
    const features = parameter("GET", "/recordings/{recording_id}/trials", "include_features");
    const most = /limit is at most (\d+)/.exec(features.description ?? "")?.[1];
    expect(most, "the document says how many trials a page with features may hold").toBeDefined();
    expect(PAGE_SIZE).toBeLessThanOrEqual(Number(most));
  });

  it("brings the researchers of a menu in one request", () => {
    expect(parameter("GET", "/researchers", "limit").schema?.maximum).toBeGreaterThanOrEqual(
      RESEARCHER_LIMIT,
    );
  });

  it("probes the scope of a key with a session number that the API accepts", () => {
    // src/api/client.ts uses Number.MAX_SAFE_INTEGER; a number the path does not accept would be a 422, not a 404
    const { schema } = parameter("PATCH", "/sessions/{session_id}", "session_id");
    expect(schema?.minimum ?? 1).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
    expect(schema?.maximum).toBeGreaterThanOrEqual(Number.MAX_SAFE_INTEGER);
  });
});

describe("what the app sends to the API", () => {
  const filled: ScheduleForm = {
    study: "EMG-03",
    participant: "p0010",
    researcher: "4",
    visit: "3",
    room: "r05",
    start: "2026-12-04T09:00",
    end: "2026-12-04T10:30",
    protocol: "",
    devices: [15, 16],
    bookedBy: "",
  };

  function pattern(field: string): string | undefined {
    const schema = validatorOfSchema("SessionIn").schema as {
      properties: Record<string, { pattern?: string }>;
    };
    return schema.properties[field]?.pattern;
  }

  it("checks codes with the patterns of the API", () => {
    expect(PARTICIPANT_CODE.source).toBe(pattern("participant_code"));
    expect(ROOM.source).toBe(pattern("room"));
  });

  it("builds a new session that is a SessionIn, with or without the optional parts", () => {
    const sessionIn = validatorOfSchema("SessionIn");
    for (const form of [
      filled,
      { ...filled, protocol: "v3" },
      { ...filled, bookedBy: "Juan" },
      {
        ...filled,
        protocol: " v12 ",
        bookedBy: " Juan ",
        start: "2018-12-01T09:00",
        end: "2018-12-01T10:00",
      },
    ]) {
      const { body, errors } = parseScheduleForm(form);
      expect(errors).toEqual({});
      expect(violations(sessionIn, body)).toEqual([]);
    }
  });

  it("leaves a visit number above the limit of the API to the API, which says so under the field", () => {
    const visit = (validatorOfSchema("SessionIn").schema as { properties: { visit_no: { maximum: number } } })
      .properties.visit_no;
    const { body } = parseScheduleForm({ ...filled, visit: String(visit.maximum + 1) });
    expect(violations(validatorOfSchema("SessionIn"), body)).not.toEqual([]);
  });

  it("changes a session and a recording with bodies the API accepts, and nothing else", async () => {
    const sent: { method: string; path: string; body: unknown }[] = [];
    const api = createApi({ baseUrl: "http://lab.test/api", apiKey: "k" }, async (request) => {
      sent.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: await request.clone().json(),
      });
      return Response.json({ type: "x", title: "x", status: 500 }, { status: 500 });
    });
    const calls = [
      () => api.changeSession(1, "cancelled"),
      () => api.changeSession(1, "no_show"),
      () => api.setQc(1, "passed"),
      () => api.setQc(1, "flagged"),
      () => api.setQc(1, "rejected"),
    ];
    for (const call of calls) await call().catch(() => undefined);

    expect(sent.map((request) => `${request.method} ${request.path}`)).toEqual([
      "PATCH /api/sessions/1",
      "PATCH /api/sessions/1",
      "PATCH /api/recordings/1",
      "PATCH /api/recordings/1",
      "PATCH /api/recordings/1",
    ]);
    for (const request of sent) {
      const schema = request.path.includes("/sessions/") ? "SessionPatch" : "QcPatch";
      expect(
        violations(validatorOfSchema(schema), request.body),
        `${request.path} ${JSON.stringify(request.body)}`,
      ).toEqual([]);
    }
  });
});
