import { describe, expect, it } from "vitest";
import { absoluteBaseUrl, createApi } from "../src/api/client";
import { ApiError, NetworkError } from "../src/api/problem";
import { BASE, createFakeApi, json, READ_KEY, WRITE_KEY } from "./support/fakeApi";

function setup(key = READ_KEY) {
  const fake = createFakeApi();
  const api = createApi({ baseUrl: BASE, apiKey: key }, fake.fetch);
  return { fake, api };
}

describe("absoluteBaseUrl", () => {
  it("makes /api relative to the page and trims a trailing slash", () => {
    expect(absoluteBaseUrl("/api", "http://localhost:5173/sessions")).toBe("http://localhost:5173/api");
    expect(absoluteBaseUrl("http://127.0.0.1:8000/", "http://localhost:5173/")).toBe("http://127.0.0.1:8000");
    expect(absoluteBaseUrl("  ", "http://localhost:5173/")).toBe("http://localhost:5173/api");
  });
});

describe("the client", () => {
  it("sends the key in X-API-Key on every call, and nothing else that is secret", async () => {
    const { fake, api } = setup();
    await api.studies();
    await api.session(261);
    expect(fake.calls.map((call) => call.headers.get("X-API-Key"))).toEqual([READ_KEY, READ_KEY]);
    expect(fake.calls[0]?.url).toBe(`${BASE}/studies`);
    expect(fake.calls.every((call) => !call.url.includes(READ_KEY))).toBe(true);
  });

  it("answers what the API answered, typed", async () => {
    const { api } = setup();
    const studies = await api.studies();
    expect(studies.map((study) => study.code)).toEqual(["EEG-02", "EMG-03", "FFB-01"]);
    const session = await api.session(252);
    expect(session.recordings[0]?.modality).toBe("emg");
    expect((await api.devices()).items).toHaveLength(24);
  });

  it("asks for the next page with the cursor it was given, and leaves out the filters it does not use", async () => {
    const { fake, api } = setup();
    const first = await api.sessions({ limit: 4 });
    expect(first.next_cursor).toBeTruthy();
    const second = await api.sessions({ limit: 4, cursor: first.next_cursor ?? undefined });
    expect(second.next_cursor).toBeNull();
    expect(fake.calls[0]?.query.toString()).toBe("limit=4");
    expect(fake.calls[1]?.query.get("cursor")).toBe(first.next_cursor);
  });

  it("writes the plus sign of an offset as %2B, because a bare + arrives at the API as a space", async () => {
    const { fake, api } = setup();
    await api.sessions({ starts_from: "2026-12-04T00:00:00+03:00", starts_to: "2026-12-05T00:00:00-03:00" });
    const call = fake.calls[0];
    expect(call?.url).toContain("starts_from=2026-12-04T00%3A00%3A00%2B03%3A00");
    expect(call?.url).not.toMatch(/\+03/);
    expect(call?.query.get("starts_from")).toBe("2026-12-04T00:00:00+03:00");
    expect(call?.query.get("starts_to")).toBe("2026-12-05T00:00:00-03:00");
  });

  it("sends a body as JSON for a change", async () => {
    const { fake, api } = setup(WRITE_KEY);
    const changed = await api.changeSession(261, "cancelled");
    expect(changed.status).toBe("cancelled");
    expect(fake.calls[0]?.method).toBe("PATCH");
    expect(fake.calls[0]?.body).toEqual({ status: "cancelled" });
    expect(fake.calls[0]?.headers.get("content-type")).toContain("application/json");
  });
});

describe("when the API says no", () => {
  it("throws an ApiError that carries the problem", async () => {
    const { api } = setup("a-key-nobody-knows");
    const failure = await api.studies().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiError);
    expect((failure as ApiError).status).toBe(401);
    expect((failure as ApiError).code).toBe("invalid-api-key");
    expect((failure as ApiError).message).toBe("The API key is not valid");
  });

  it("tells a read key from a write key by what it may change", async () => {
    const failure = await setup(READ_KEY)
      .api.changeSession(261, "no_show")
      .catch((error: unknown) => error);
    expect((failure as ApiError).code).toBe("read-only-key");
  });

  it("reads a gateway page as a problem too", async () => {
    const fake = createFakeApi().on(
      "GET",
      "/studies",
      new Response("<h1>502 Bad Gateway</h1>", { status: 502 }),
    );
    const failure = await createApi({ baseUrl: BASE, apiKey: READ_KEY }, fake.fetch)
      .studies()
      .catch((error: unknown) => error);
    expect((failure as ApiError).problem.title).toBe("The API is not available right now");
    expect((failure as ApiError).code).toBe("http-502");
  });

  it("throws a NetworkError when nothing answers", async () => {
    const api = createApi({ baseUrl: BASE, apiKey: READ_KEY }, () =>
      Promise.reject(new TypeError("fetch failed")),
    );
    const failure = await api.health().catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(NetworkError);
    expect((failure as NetworkError).url).toBe(BASE);
    expect((failure as NetworkError).cause).toBeInstanceOf(TypeError);
  });
});

describe("probeScope", () => {
  it("says read to a read key and write to a write key, using a session that cannot exist", async () => {
    const read = setup(READ_KEY);
    expect(await read.api.probeScope()).toBe("read");
    const write = setup(WRITE_KEY);
    expect(await write.api.probeScope()).toBe("write");
    for (const { fake } of [read, write]) {
      expect(fake.calls).toHaveLength(1);
      expect(fake.calls[0]?.method).toBe("PATCH");
      expect(fake.calls[0]?.path).toBe("/sessions/9007199254740991");
    }
  });

  it("lets a key that is not valid fail loudly", async () => {
    await expect(setup("nope-nope-nope").api.probeScope()).rejects.toMatchObject({ status: 401 });
  });

  it("does not guess when the answer is something else", async () => {
    const fake = createFakeApi().on(
      "PATCH",
      "/sessions/:id",
      json({ type: "urn:labtrack-api:problem:internal-error", title: "x", status: 500 }, 500),
    );
    expect(await createApi({ baseUrl: BASE, apiKey: WRITE_KEY }, fake.fetch).probeScope()).toBe("unknown");
    const down = createApi({ baseUrl: BASE, apiKey: WRITE_KEY }, () => Promise.reject(new TypeError("down")));
    expect(await down.probeScope()).toBe("unknown");
  });
});
