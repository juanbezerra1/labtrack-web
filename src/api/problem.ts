/**
 * Errors of the API are problem documents (RFC 9457). The OpenAPI file declares FastAPI's default error body for
 * some routes, but the real answers differ (a validation error lists `where` and `message`, not `loc` and `msg`),
 * so nothing here trusts the generated types for errors: the body is read as unknown and checked.
 */

export const PROBLEM_PREFIX = "urn:labtrack-api:problem:";

export interface FieldError {
  where: string;
  message: string;
  type: string;
}

export interface Problem {
  type: string;
  title: string;
  status: number;
  detail?: string | null;
  instance?: string | null;
  constraint?: string | null;
  errors?: FieldError[] | null;
}

/** The API answered, and said no. */
export class ApiError extends Error {
  readonly problem: Problem;

  constructor(problem: Problem) {
    super(problem.detail ?? problem.title);
    this.name = "ApiError";
    this.problem = problem;
  }

  get status(): number {
    return this.problem.status;
  }

  /** The end of the problem type: "room-already-booked". */
  get code(): string {
    return problemName(this.problem);
  }
}

/** The API did not answer at all (it is down, or the address is wrong). */
export class NetworkError extends Error {
  readonly url: string;

  constructor(url: string, options?: { cause?: unknown }) {
    super(`Could not reach the API at ${url}`, options);
    this.name = "NetworkError";
    this.url = url;
  }
}

export function problemName(problem: Pick<Problem, "type" | "status">): string {
  return problem.type.startsWith(PROBLEM_PREFIX)
    ? problem.type.slice(PROBLEM_PREFIX.length)
    : `http-${problem.status}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isFieldError(value: unknown): value is FieldError {
  return (
    isRecord(value) &&
    typeof value.where === "string" &&
    typeof value.message === "string" &&
    typeof value.type === "string"
  );
}

function optionalText(value: unknown): string | null | undefined {
  return typeof value === "string" || value === null ? value : undefined;
}

/** Whatever came back with a failing status, as a Problem: a real problem document is kept, anything else is described. */
export function toProblem(body: unknown, status: number): Problem {
  if (isRecord(body) && typeof body.type === "string" && typeof body.title === "string") {
    const problem: Problem = {
      type: body.type,
      title: body.title,
      status: typeof body.status === "number" ? body.status : status,
    };
    const detail = optionalText(body.detail);
    const instance = optionalText(body.instance);
    const constraint = optionalText(body.constraint);
    if (detail !== undefined) problem.detail = detail;
    if (instance !== undefined) problem.instance = instance;
    if (constraint !== undefined) problem.constraint = constraint;
    if (Array.isArray(body.errors)) problem.errors = body.errors.filter(isFieldError);
    return problem;
  }
  // A proxy or a gateway answered (HTML, plain text, nothing): keep a short, readable trace of it.
  const text =
    typeof body === "string"
      ? body
          .replace(/<[^>]*>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 200)
      : "";
  const problem: Problem = { type: "about:blank", title: statusTitle(status), status };
  if (text) problem.detail = text;
  return problem;
}

function statusTitle(status: number): string {
  if (status === 502 || status === 503 || status === 504) return "The API is not available right now";
  if (status === 404) return "There is no such address";
  if (status >= 500) return "Something went wrong on the server";
  return `The API answered ${status}`;
}

/** A hint that the API cannot give itself: what the person can do next. Only for answers that have a clear next step. */
const HINTS: Record<string, string> = {
  "invalid-api-key": "Check the key, or ask for a new one.",
  "missing-api-key": "Connect again with a key.",
  "read-only-key": "This key can look but not change. Connect with a write key to do this.",
  "room-already-booked": "Pick another room or another time.",
  "visit-already-exists": "That visit number is already taken for this participant. Pick the next one.",
  "visit-out-of-order": "Visits must follow each other in time: check the dates of the other visits.",
  "researcher-not-employed": "Pick a researcher who worked at the lab on that day.",
  "session-before-consent": "The consent date of the participant comes first: see the participant's page.",
  "session-before-enrollment": "Enroll the participant in the study before booking a session.",
  "not-enrolled": "Enroll the participant in the study before booking a session.",
  "invalid-transition":
    "Only a scheduled session can be cancelled or marked as a no-show. Reload to see its state.",
  "database-unavailable": "Try again in a moment.",
  "query-timeout": "Try again, or narrow the filters.",
  "try-again": "Try again in a moment.",
};

export function hintFor(problem: Problem): string | undefined {
  return HINTS[problemName(problem)];
}

/** The messages of a validation error by field: "starts_at" => "Input should have timezone info". */
export function fieldErrors(problem: Problem): Record<string, string> {
  const result: Record<string, string> = {};
  for (const error of problem.errors ?? []) {
    // "body.starts_at" or "body.trials.3.onset_s": the field the form knows is the first name after "body"
    const parts = error.where.split(".");
    const field = parts[0] === "body" || parts[0] === "query" || parts[0] === "path" ? parts[1] : parts[0];
    if (field && !(field in result)) result[field] = error.message;
  }
  return result;
}

export function describeError(error: unknown): { headline: string; detail?: string; hint?: string } {
  if (error instanceof ApiError) {
    const { problem } = error;
    const result: { headline: string; detail?: string; hint?: string } = { headline: problem.title };
    if (problem.detail) result.detail = problem.detail;
    const hint = hintFor(problem);
    if (hint) result.hint = hint;
    return result;
  }
  if (error instanceof NetworkError) {
    return {
      headline: "The API does not answer",
      detail: error.message,
      hint: "Is it running? In development, this app forwards /api to http://127.0.0.1:8000 (see LABTRACK_API_URL).",
    };
  }
  return { headline: "Something went wrong", detail: error instanceof Error ? error.message : String(error) };
}
