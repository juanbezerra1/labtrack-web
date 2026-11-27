/**
 * Tests against a running labtrack-api, to see that the API still says what the OpenAPI document and the recorded
 * answers say. They read, apart from the calls that the API is bound to refuse (a change to a session that cannot
 * exist, a request that is not valid), so they change nothing and can run against any copy of the API.
 *
 *   LABTRACK_API_URL=http://127.0.0.1:8000 LABTRACK_READ_KEY=... LABTRACK_WRITE_KEY=... npm run test:live
 */
import { describe, expect, it } from "vitest";
import snapshot from "../../openapi/openapi.json";
import { createApi } from "../../src/api/client";
import { ApiError, toProblem } from "../../src/api/problem";
import type { DeviceList, Page, SessionDetail, SessionRow, Study } from "../../src/api/types";
import { validatorFor, validatorOfSchema, violations } from "../support/contract";

const base = (process.env.LABTRACK_API_URL ?? "").replace(/\/+$/, "");
const readKey = process.env.LABTRACK_READ_KEY ?? "";
const writeKey = process.env.LABTRACK_WRITE_KEY ?? "";
if (!base || !readKey || !writeKey) {
  throw new Error(
    "These tests need a running labtrack-api: set LABTRACK_API_URL, LABTRACK_READ_KEY (a read key) and " +
      "LABTRACK_WRITE_KEY (a write key). Nothing is skipped silently.",
  );
}

interface Answer {
  status: number;
  contentType: string;
  body: unknown;
}

async function call(method: string, path: string, key: string = readKey, body?: unknown): Promise<Answer> {
  const response = await fetch(base + path, {
    method,
    headers: { "X-API-Key": key, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return {
    status: response.status,
    contentType: response.headers.get("content-type") ?? "",
    body: (await response.json()) as unknown,
  };
}

/** GET `path`, which is the operation `template` ("/sessions/{session_id}") with its parameters filled in. */
async function get<T>(template: string, path: string = template): Promise<T> {
  const answer = await call("GET", path);
  expect(answer.status, `GET ${path}`).toBe(200);
  expect(violations(validatorFor("GET", template, 200), answer.body), `GET ${path}`).toEqual([]);
  return answer.body as T;
}

/** Every item of a list, page after page, each page checked. */
async function everything<T>(template: string, path: string = template, limit = 100): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  for (let pages = 0; pages < 100; pages += 1) {
    const query = `limit=${String(limit)}${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const page: Page<T> = await get<Page<T>>(template, `${path}${path.includes("?") ? "&" : "?"}${query}`);
    items.push(...page.items);
    cursor = page.next_cursor ?? null;
    if (!cursor) return items;
  }
  throw new Error(`${path} has more than 100 pages`);
}

const NO_SUCH_SESSION = Number.MAX_SAFE_INTEGER;

describe("the API against its own OpenAPI document", () => {
  it("serves the contract that this app's types were generated from (if not: npm run api:update)", async () => {
    const live = (await (await fetch(`${base}/openapi.json`)).json()) as {
      paths: unknown;
      components: unknown;
    };
    expect(live.paths).toEqual(snapshot.paths);
    expect(live.components).toEqual(snapshot.components);
  });

  it("answers the studies, participants and researchers as documented, to the last page", async () => {
    await get("/health");
    const studies = await get<Study[]>("/studies");
    expect(studies.length).toBeGreaterThan(0);
    for (const study of studies) {
      await get("/studies/{code}", `/studies/${encodeURIComponent(study.code)}`);
      await everything(
        "/studies/{code}/participants",
        `/studies/${encodeURIComponent(study.code)}/participants`,
      );
    }
    const participants = await everything<{ code: string }>("/participants");
    expect(participants.length).toBeGreaterThan(0);
    for (const { code } of participants.slice(0, 15)) {
      await get("/participants/{code}", `/participants/${encodeURIComponent(code)}`);
    }
    await everything("/researchers");
  });

  it("answers the sessions, recordings and trials as documented, whatever their status", async () => {
    const sessions = await everything<SessionRow>("/sessions");
    expect(sessions.length).toBeGreaterThan(0);

    const seen = new Set<string>();
    const recordingIds: number[] = [];
    for (const row of sessions) {
      // up to four of each status: scheduled, completed, cancelled, no_show
      const key = row.status;
      const already = [...seen].filter((id) => id.startsWith(`${key}:`)).length;
      if (already >= 4) continue;
      seen.add(`${key}:${String(row.session_id)}`);
      const detail = await get<SessionDetail>(
        "/sessions/{session_id}",
        `/sessions/${String(row.session_id)}`,
      );
      recordingIds.push(...detail.recordings.map((recording) => recording.recording_id));
    }
    expect(recordingIds.length).toBeGreaterThan(0);

    for (const id of recordingIds.slice(0, 8)) {
      await get("/recordings/{recording_id}", `/recordings/${String(id)}`);
      await everything("/recordings/{recording_id}/trials", `/recordings/${String(id)}/trials`);
      // with the features of each trial a page may hold at most 50 trials
      await everything(
        "/recordings/{recording_id}/trials",
        `/recordings/${String(id)}/trials?include_features=true`,
        50,
      );
    }
  });

  it("answers the devices and the reports as documented", async () => {
    const list = await get<DeviceList>("/devices");
    expect(list.items.length).toBeGreaterThan(0);
    for (const device of list.items)
      await get("/devices/{device_id}", `/devices/${String(device.device_id)}`);
    await get("/reports/monthly-throughput");
    await get("/reports/monthly-throughput", "/reports/monthly-throughput?study=EMG-03");
    await get("/reports/uncalibrated-recordings");
  });
});

describe("the ways the API says no", () => {
  const problem = validatorOfSchema("Problem");

  it("answers a key it does not know with 401 and a problem document", async () => {
    const answer = await call("GET", "/studies", "not-a-key-of-this-api");
    expect(answer.status).toBe(401);
    expect(answer.contentType).toContain("application/problem+json");
    expect(violations(problem, answer.body)).toEqual([]);
    expect(toProblem(answer.body, answer.status).type).toBe("urn:labtrack-api:problem:invalid-api-key");
  });

  it("tells a read key from a write key by 403 and 404, and changes nothing either way", async () => {
    const asReader = await call("PATCH", `/sessions/${String(NO_SUCH_SESSION)}`, readKey, {
      status: "cancelled",
    });
    expect(asReader.status).toBe(403);
    expect(violations(problem, asReader.body)).toEqual([]);
    expect(toProblem(asReader.body, 403).type).toBe("urn:labtrack-api:problem:read-only-key");

    const asWriter = await call("PATCH", `/sessions/${String(NO_SUCH_SESSION)}`, writeKey, {
      status: "cancelled",
    });
    expect(asWriter.status).toBe(404);
    expect(violations(validatorFor("PATCH", "/sessions/{session_id}", 404), asWriter.body)).toEqual([]);
    expect(toProblem(asWriter.body, 404).type).toBe("urn:labtrack-api:problem:session-not-found");
  });

  it("answers a bad request on any route with one problem document, not FastAPI's own", async () => {
    // GET /sessions declares HTTPValidationError for its 422; what comes back is a Problem with `errors`
    const answer = await call("GET", "/sessions?limit=0");
    expect(answer.status).toBe(422);
    expect(answer.contentType).toContain("application/problem+json");
    expect(violations(problem, answer.body)).toEqual([]);
    expect(violations(validatorOfSchema("HTTPValidationError"), answer.body)).not.toEqual([]);

    const errors = toProblem(answer.body, 422).errors ?? [];
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0]).toMatchObject({ where: "query.limit", type: "greater_than_equal" });
  });

  it("lists one entry per wrong field when a new session is not valid", async () => {
    const answer = await call("POST", "/sessions", writeKey, {
      study_code: "EMG-03",
      participant_code: "X1",
      researcher_id: 1,
      visit_no: 0,
      room: "R5",
      starts_at: "2026-12-04T09:00:00",
      ends_at: "2026-12-04T08:00:00-03:00",
      device_ids: [],
    });
    expect(answer.status).toBe(422);
    expect(violations(validatorFor("POST", "/sessions", 422), answer.body)).toEqual([]);
    const errors = toProblem(answer.body, 422).errors ?? [];
    expect(errors.map((error) => error.where)).toEqual(
      expect.arrayContaining([
        "body.participant_code",
        "body.visit_no",
        "body.room",
        "body.starts_at",
        "body.device_ids",
      ]),
    );
  });
});

describe("the client of the app against the real API", () => {
  it("learns what a key may do", async () => {
    expect(await createApi({ baseUrl: base, apiKey: readKey }).probeScope()).toBe("read");
    expect(await createApi({ baseUrl: base, apiKey: writeKey }).probeScope()).toBe("write");
    const wrong = createApi({ baseUrl: base, apiKey: "not-a-key-of-this-api" }).probeScope();
    await expect(wrong).rejects.toMatchObject({ name: "ApiError", status: 401 });
  });

  it("reads lists page by page with the cursor of the page before", async () => {
    const api = createApi({ baseUrl: base, apiKey: readKey });
    const first = await api.sessions({ limit: 2 });
    expect(first.items).toHaveLength(2);
    expect(first.next_cursor).not.toBeNull();
    const second = await api.sessions({ limit: 2, cursor: first.next_cursor ?? undefined });
    const ids = [...first.items, ...second.items].map((row) => row.session_id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual([...ids].sort((a, b) => b - a)); // the API lists the latest first
  });

  it("is refused a change with a read key, and the refusal is an ApiError the app can read", async () => {
    const api = createApi({ baseUrl: base, apiKey: readKey });
    const refused = await api.changeSession(NO_SUCH_SESSION, "cancelled").catch((error: unknown) => error);
    expect(refused).toBeInstanceOf(ApiError);
    expect((refused as ApiError).code).toBe("read-only-key");
  });
});
