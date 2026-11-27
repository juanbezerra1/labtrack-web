/**
 * The tests of the app run on answers recorded from the real API (tests/fixtures). Those files are only worth
 * something if they are what the API says it answers, so every one is checked here against the OpenAPI document that
 * the API publishes, with a JSON Schema validator. If an answer or the document changes, this is where it shows.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  declaredSchema,
  operations,
  RECORDED,
  UNDECLARED,
  validatorFor,
  validatorOfSchema,
  violations,
} from "./support/contract";

const FIXTURES = join(import.meta.dirname, "fixtures");

function fixture(name: string): unknown {
  return JSON.parse(readFileSync(join(FIXTURES, `${name}.json`), "utf8")) as unknown;
}

function copy<T>(value: T): T {
  return structuredClone(value);
}

describe("the recorded answers match the OpenAPI document", () => {
  it.each(RECORDED)(
    "$fixture is what $method $path answers with $status",
    ({ fixture: name, method, path, status }) => {
      expect(violations(validatorFor(method, path, status), fixture(name))).toEqual([]);
    },
  );

  it.each(UNDECLARED)(
    "$fixture ($status) is a Problem, though no operation declares that answer",
    ({ fixture: name, status }) => {
      const body = fixture(name) as { status: number };
      expect(violations(validatorOfSchema("Problem"), body)).toEqual([]);
      expect(body.status).toBe(status);
    },
  );

  it("has a recording of every GET the app can call, and no file that no case names", () => {
    const named = new Set([...RECORDED.map((r) => r.fixture), ...UNDECLARED.map((u) => u.fixture)]);
    const files = readdirSync(FIXTURES)
      .filter((file) => file.endsWith(".json"))
      .map((file) => file.replace(/\.json$/, ""));
    expect(files.filter((file) => !named.has(file))).toEqual([]);
    expect([...named].filter((name) => !files.includes(name))).toEqual([]);

    const recorded = new Set(RECORDED.filter((r) => r.status === 200).map((r) => `${r.method} ${r.path}`));
    const everyGet = operations()
      .filter((operation) => operation.method === "GET")
      .map((operation) => `${operation.method} ${operation.path}`);
    expect(everyGet.filter((operation) => !recorded.has(operation))).toEqual([]);
  });

  it("says the same thing about the same body, however it was reached", () => {
    // the 200 of PATCH and POST on a session is the schema of GET on a session
    const detail = fixture("session-scheduled");
    for (const [method, path] of [
      ["GET", "/sessions/{session_id}"],
      ["PATCH", "/sessions/{session_id}"],
      ["POST", "/sessions/{session_id}/complete"],
    ] as const) {
      expect(violations(validatorFor(method, path, 200), detail), `${method} ${path}`).toEqual([]);
    }
    expect(violations(validatorFor("POST", "/sessions", 201), detail)).toEqual([]);
  });
});

describe("the check can fail", () => {
  const page = validatorFor("GET", "/sessions", 200);
  const detail = validatorFor("GET", "/sessions/{session_id}", 200);

  it("notices a missing field", () => {
    const body = copy(fixture("sessions-page1")) as { items: Record<string, unknown>[] };
    delete body.items[0]?.participant_code;
    expect(violations(page, body).join("\n")).toMatch(/participant_code/);
  });

  it("notices a field of the wrong type", () => {
    const body = copy(fixture("sessions-page1")) as { items: Record<string, unknown>[] };
    body.items[0] = { ...body.items[0], visit_no: "4" };
    expect(violations(page, body).join("\n")).toMatch(/visit_no.*integer/);
  });

  it("notices a value outside an enum", () => {
    const body = copy(fixture("session-scheduled")) as Record<string, unknown>;
    body.status = "paused";
    expect(violations(detail, body).join("\n")).toMatch(/status/);
  });

  it("notices a date that is not a date", () => {
    const body = copy(fixture("session-scheduled")) as Record<string, unknown>;
    body.starts_at = "next tuesday";
    expect(violations(detail, body).join("\n")).toMatch(/starts_at.*format/);
  });

  it("notices a list where the document says there is a page", () => {
    expect(violations(page, [])).not.toEqual([]);
  });

  it("notices a problem without a status", () => {
    const body = copy(fixture("problem-session-not-found")) as Record<string, unknown>;
    delete body.status;
    expect(violations(validatorOfSchema("Problem"), body).join("\n")).toMatch(/status/);
  });
});

describe("what the OpenAPI document leaves out or gets wrong (the README says so; the client does not rely on it)", () => {
  const operationsDeclaring = (status: number): string[] =>
    operations()
      .filter((operation) => operation.statuses.includes(status))
      .map((operation) => `${operation.method} ${operation.path}`);

  it("declares neither 401 nor 403, though every route can answer them", () => {
    expect(operationsDeclaring(401)).toEqual([]);
    expect(operationsDeclaring(403)).toEqual([]);
  });

  it("declares FastAPI's own error body for some routes, which the API never sends", () => {
    const wrong = operations().filter(
      (operation) =>
        JSON.stringify(declaredSchema(operation.method, operation.path, 422)) ===
        JSON.stringify({ $ref: "#/components/schemas/HTTPValidationError" }),
    );
    expect(wrong.length).toBeGreaterThan(0);

    // the answer to a bad request is the same problem document on every route
    const real = fixture("problem-validation-error");
    expect(violations(validatorOfSchema("Problem"), real)).toEqual([]);
    expect(violations(validatorOfSchema("HTTPValidationError"), real)).not.toEqual([]);
  });

  it("describes the entries of `errors` loosely, so the app checks them itself", () => {
    // Problem.errors: an array of objects whose values are strings, and nothing about which keys
    const errors = (
      validatorOfSchema("Problem").schema as {
        properties: { errors: { anyOf: { items?: { additionalProperties?: unknown } }[] } };
      }
    ).properties.errors.anyOf[0]?.items?.additionalProperties;
    expect(errors).toEqual({ type: "string" });
  });
});
