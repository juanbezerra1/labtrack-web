/**
 * A stand-in for the API that the tests hand to the app as its `fetch`. It answers with what the real API said (the
 * files in tests/fixtures), checks keys the way the real one does, and remembers every call so a test can say what the
 * app asked for.
 */
import type { FetchLike } from "../../src/api/client";
import devices from "../fixtures/devices.json";
import deviceDetail from "../fixtures/device-detail.json";
import health from "../fixtures/health.json";
import participantDetail from "../fixtures/participant-p0010.json";
import participantsPage1 from "../fixtures/participants-page1.json";
import participantsPage2 from "../fixtures/participants-page2.json";
import invalidApiKey from "../fixtures/problem-invalid-api-key.json";
import readOnlyKey from "../fixtures/problem-read-only-key.json";
import sessionNotFound from "../fixtures/problem-session-not-found.json";
import recording from "../fixtures/recording.json";
import researchers from "../fixtures/researchers.json";
import sessionCompleted from "../fixtures/session-completed.json";
import sessionScheduled from "../fixtures/session-scheduled.json";
import sessionsCompleted from "../fixtures/sessions-completed.json";
import sessionsPage1 from "../fixtures/sessions-page1.json";
import sessionsPage2 from "../fixtures/sessions-page2.json";
import studies from "../fixtures/studies.json";
import studyEmg03 from "../fixtures/study-emg-03.json";
import studyParticipantsPage1 from "../fixtures/study-participants-page1.json";
import studyParticipantsPage2 from "../fixtures/study-participants-page2.json";
import throughput from "../fixtures/throughput.json";
import trialsFeatures from "../fixtures/trials-features.json";
import trialsPage1 from "../fixtures/trials-page1.json";
import trialsPage2 from "../fixtures/trials-page2.json";
import uncalibrated from "../fixtures/uncalibrated.json";

export const READ_KEY = "read-key-for-the-tests";
export const WRITE_KEY = "write-key-for-the-tests";
export const BASE = "http://lab.test/api";

export interface Call {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: Headers;
  body: unknown;
  url: string;
}

/**
 * Computes an answer, or promises one. It gives a Response (`json(body, status)` makes one) or any other value, which
 * is sent as JSON with status 200.
 */
type Handler = (call: Call, params: Record<string, string>) => unknown;

interface Route {
  method: string;
  pattern: RegExp;
  names: string[];
  handler: Handler;
}

export function json(body: unknown, status = 200): Response {
  const problem = status >= 400;
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": problem ? "application/problem+json" : "application/json" },
  });
}

function asResponse(reply: unknown): Response {
  if (reply instanceof Response) return reply;
  return json(reply);
}

function compile(path: string): { pattern: RegExp; names: string[] } {
  const names: string[] = [];
  const source = path.replace(/:([a-z_]+)/g, (_, name: string) => {
    names.push(name);
    return "([^/]+)";
  });
  return { pattern: new RegExp(`^${source}$`), names };
}

export class FakeApi {
  readonly calls: Call[] = [];
  private readonly routes: Route[] = [];
  private offline = false;

  /** From now on the network is down: every request fails the way a browser's fetch does when nothing answers. */
  goOffline(): this {
    this.offline = true;
    return this;
  }

  goOnline(): this {
    this.offline = false;
    return this;
  }

  /** Add a route, or replace one with the same method and path: the newest wins. A function answers by computing; anything else is the answer. */
  on(method: string, path: string, handler: Handler | object): this {
    const { pattern, names } = compile(path);
    const fn: Handler = typeof handler === "function" ? (handler as Handler) : () => handler;
    this.routes.unshift({ method: method.toUpperCase(), pattern, names, handler: fn });
    return this;
  }

  /** Calls of a method and path, in order. */
  callsTo(method: string, path: string): Call[] {
    return this.calls.filter((call) => call.method === method.toUpperCase() && call.path === path);
  }

  readonly fetch: FetchLike = async (request) => {
    if (this.offline) throw new TypeError("Failed to fetch");
    const url = new URL(request.url);
    const text = await request.text();
    const call: Call = {
      method: request.method,
      path: url.pathname.replace(/^\/api/, ""),
      query: url.searchParams,
      headers: request.headers,
      body: text ? (JSON.parse(text) as unknown) : undefined,
      url: request.url,
    };
    this.calls.push(call);

    if (call.path !== "/health") {
      const key = call.headers.get("X-API-Key");
      if (key !== READ_KEY && key !== WRITE_KEY) return json(invalidApiKey, 401);
      if (call.method !== "GET" && key !== WRITE_KEY) return json(readOnlyKey, 403);
    }
    for (const route of this.routes) {
      if (route.method !== call.method) continue;
      const match = route.pattern.exec(call.path);
      if (!match) continue;
      const params = Object.fromEntries(
        route.names.map((name, i) => [name, decodeURIComponent(match[i + 1] ?? "")]),
      );
      return asResponse(await route.handler(call, params));
    }
    return json(
      { type: "urn:labtrack-api:problem:http-404", title: "There is no such address", status: 404 },
      404,
    );
  };
}

/** The pages of a list as the real API gave them: the first page, then (with its cursor) the second, the last. */
function paged(first: { next_cursor?: string | null }, second: unknown) {
  return (call: Call): unknown => (call.query.get("cursor") === first.next_cursor ? second : first);
}

/** A fake API that knows what the fixtures know. A test adds or replaces routes with `.on(...)`. */
export function createFakeApi(): FakeApi {
  const lastPage = <T extends { next_cursor?: string | null }>(page: T): T => ({
    ...page,
    next_cursor: null,
  });
  const fake = new FakeApi();
  fake
    .on("GET", "/health", health)
    .on("GET", "/studies", studies)
    .on("GET", "/studies/:code", (_, { code }) =>
      code === studyEmg03.code
        ? studyEmg03
        : json(
            {
              type: "urn:labtrack-api:problem:study-not-found",
              title: "There is no such study",
              status: 404,
            },
            404,
          ),
    )
    .on("GET", "/studies/:code/participants", paged(studyParticipantsPage1, lastPage(studyParticipantsPage2)))
    .on("GET", "/participants", paged(participantsPage1, lastPage(participantsPage2)))
    .on("GET", "/participants/:code", participantDetail)
    .on("GET", "/researchers", researchers)
    .on("GET", "/sessions", (call) =>
      call.query.get("status") === "completed"
        ? lastPage(sessionsCompleted)
        : paged(sessionsPage1, lastPage(sessionsPage2))(call),
    )
    .on("POST", "/sessions", () => json(sessionScheduled, 201))
    .on("GET", "/sessions/:id", (_, { id }) =>
      Number(id) === sessionCompleted.session_id
        ? sessionCompleted
        : Number(id) === sessionScheduled.session_id
          ? sessionScheduled
          : json(
              {
                type: "urn:labtrack-api:problem:session-not-found",
                title: "There is no such session",
                status: 404,
              },
              404,
            ),
    )
    .on("PATCH", "/sessions/:id", (_, { id }) =>
      Number(id) === sessionScheduled.session_id
        ? { ...sessionScheduled, status: "cancelled" }
        : json(sessionNotFound, 404),
    )
    .on("GET", "/recordings/:id", recording)
    .on("PATCH", "/recordings/:id", (call) => ({ ...recording, qc: (call.body as { qc: string }).qc }))
    .on("GET", "/recordings/:id/trials", (call) =>
      call.query.get("include_features") === "true"
        ? trialsFeatures
        : paged(trialsPage1, lastPage(trialsPage2))(call),
    )
    .on("GET", "/devices", devices)
    .on("GET", "/devices/:id", deviceDetail)
    .on("GET", "/reports/monthly-throughput", (call) => {
      const study = call.query.get("study");
      return study ? throughput.filter((row) => row.study_code === study) : throughput;
    })
    .on("GET", "/reports/uncalibrated-recordings", uncalibrated);
  return fake;
}
