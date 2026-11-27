import { describe, expect, it } from "vitest";
import {
  ApiError,
  describeError,
  fieldErrors,
  hintFor,
  NetworkError,
  problemName,
  toProblem,
  type Problem,
} from "../src/api/problem";
import roomOrVisit from "./fixtures/problem-visit-already-exists.json";
import readOnly from "./fixtures/problem-read-only-key.json";
import validation from "./fixtures/problem-validation-error.json";

describe("toProblem", () => {
  it("keeps what the API said, including the constraint that refused the data", () => {
    const problem = toProblem(roomOrVisit, 409);
    expect(problem.type).toBe("urn:labtrack-api:problem:visit-already-exists");
    expect(problem.status).toBe(409);
    expect(problem.constraint).toBe("session_visit_unique");
    expect(problem.detail).toContain("already exists");
  });

  it("keeps the list of fields of a validation error, as the API really sends it (where, message, type)", () => {
    const problem = toProblem(validation, 422);
    expect(problem.errors).toHaveLength(5);
    expect(problem.errors?.[0]).toEqual({
      where: "body.participant_code",
      message: "String should match pattern '^P[0-9]{4,6}$'",
      type: "string_pattern_mismatch",
    });
  });

  it("drops entries of `errors` that are not in that shape instead of showing 'undefined'", () => {
    const problem = toProblem(
      {
        type: "urn:labtrack-api:problem:validation-error",
        title: "x",
        status: 422,
        errors: [{ loc: ["body"], msg: "m" }, "text", { where: "a", message: "b", type: "c" }],
      },
      422,
    );
    expect(problem.errors).toEqual([{ where: "a", message: "b", type: "c" }]);
  });

  it("describes an answer that is not a problem document (a proxy, a gateway) instead of failing on it", () => {
    const gateway = toProblem("<html><body><h1>502 Bad Gateway</h1>\n<p>nginx</p></body></html>", 502);
    expect(gateway.title).toBe("The API is not available right now");
    expect(gateway.detail).toBe("502 Bad Gateway nginx");
    expect(gateway.type).toBe("about:blank");
    expect(toProblem(undefined, 500).title).toBe("Something went wrong on the server");
    expect(toProblem(null, 404).title).toBe("There is no such address");
    expect(toProblem({ detail: "Not Found" }, 418).title).toBe("The API answered 418");
  });

  it("does not let a long page flood the screen", () => {
    expect(toProblem("x".repeat(5000), 500).detail).toHaveLength(200);
  });
});

describe("names and hints", () => {
  it("takes the name from the end of the type", () => {
    expect(problemName(toProblem(readOnly, 403))).toBe("read-only-key");
  });

  it("falls back to the status for anything that is not ours", () => {
    expect(problemName({ type: "about:blank", status: 502 })).toBe("http-502");
  });

  it("has a next step for the answers that have one, and none for the rest", () => {
    expect(hintFor(toProblem(roomOrVisit, 409))).toMatch(/visit number/);
    expect(
      hintFor(toProblem({ type: "urn:labtrack-api:problem:internal-error", title: "x", status: 500 }, 500)),
    ).toBeUndefined();
  });
});

describe("fieldErrors", () => {
  it("gives one message per field of the form, with the first one winning", () => {
    expect(fieldErrors(toProblem(validation, 422))).toEqual({
      participant_code: "String should match pattern '^P[0-9]{4,6}$'",
      visit_no: "Input should be greater than or equal to 1",
      room: "String should match pattern '^R[0-9]{2}$'",
      starts_at: "Input should have timezone info",
      device_ids: "List should have at least 1 item after validation, not 0",
    });
  });

  it("finds the field of a nested error, and of a query string", () => {
    const problem: Problem = {
      type: "urn:labtrack-api:problem:validation-error",
      title: "x",
      status: 422,
      errors: [
        { where: "body.trials.3.onset_s", message: "too big", type: "less_than" },
        { where: "query.starts_from", message: "no offset", type: "timezone_aware" },
        { where: "body.device_ids", message: "first", type: "a" },
        { where: "body.device_ids", message: "second", type: "b" },
      ],
    };
    expect(fieldErrors(problem)).toEqual({
      trials: "too big",
      starts_from: "no offset",
      device_ids: "first",
    });
  });

  it("is empty for a problem without a list", () => {
    expect(fieldErrors(toProblem(readOnly, 403))).toEqual({});
  });
});

describe("describeError", () => {
  it("shows the title, the detail and the hint of an answer of the API", () => {
    const shown = describeError(new ApiError(toProblem(readOnly, 403)));
    expect(shown.headline).toBe("This key may only read");
    expect(shown.detail).toContain("read scope");
    expect(shown.hint).toMatch(/write key/);
  });

  it("says that the API is out of reach, with the address and what to check", () => {
    const shown = describeError(new NetworkError("http://lab.test/api"));
    expect(shown.headline).toBe("The API does not answer");
    expect(shown.detail).toContain("http://lab.test/api");
    expect(shown.hint).toContain("LABTRACK_API_URL");
  });

  it("does not hide a bug of ours behind a friendly face", () => {
    expect(describeError(new TypeError("x is undefined"))).toEqual({
      headline: "Something went wrong",
      detail: "x is undefined",
    });
    expect(describeError("plain text").detail).toBe("plain text");
  });
});
