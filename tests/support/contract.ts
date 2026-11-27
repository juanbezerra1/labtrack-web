/**
 * The contract between this app and the API, as the API itself publishes it: the OpenAPI document in openapi/.
 *
 * `validatorFor("GET", "/sessions", 200)` is a JSON Schema validator for exactly what that operation says it answers.
 * Two kinds of test use it: tests/fixtures.test.ts checks the recorded answers the other tests run on, and
 * tests/live/contract.live.ts checks the answers of a running API.
 */
import Ajv2020, { type ErrorObject, type ValidateFunction } from "ajv/dist/2020";
import addFormats from "ajv-formats";
import openapi from "../../openapi/openapi.json";

const ROOT = "https://labtrack.test/openapi.json";

// strict: false because OpenAPI documents carry keywords that are not JSON Schema (`examples` of a field, `openapi`).
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv); // date and date-time: a field that says it is a date must be one
ajv.addSchema({ ...openapi, $id: ROOT });

const escape = (part: string): string => part.replaceAll("~", "~0").replaceAll("/", "~1");

export const METHODS = ["get", "post", "put", "patch", "delete"] as const;

/** Where, in the OpenAPI document, the answer of an operation is described. */
export function responsePointer(method: string, path: string, status: number): string {
  return `#/paths/${escape(path)}/${method.toLowerCase()}/responses/${String(status)}/content/application~1json/schema`;
}

export function schemaPointer(name: string): string {
  return `#/components/schemas/${name}`;
}

function compile(pointer: string): ValidateFunction {
  const validate = ajv.getSchema(ROOT + pointer);
  if (!validate) throw new Error(`The OpenAPI document describes nothing at ${pointer}`);
  return validate;
}

/** The validator for what `method path` answers with `status`; throws if the document does not declare that answer. */
export function validatorFor(method: string, path: string, status: number): ValidateFunction {
  return compile(responsePointer(method, path, status));
}

/** The validator for a named schema under components, such as "Problem". */
export function validatorOfSchema(name: string): ValidateFunction {
  return compile(schemaPointer(name));
}

function describeError(error: ErrorObject): string {
  const where = error.instancePath === "" ? "(the whole body)" : error.instancePath;
  return `${where} ${error.message ?? "is not valid"}`;
}

/** What is wrong with `body`, one line per finding; an empty list means it matches. */
export function violations(validate: ValidateFunction, body: unknown): string[] {
  if (validate(body)) return [];
  return (validate.errors ?? []).slice(0, 8).map(describeError);
}

/** Every operation of the document, as {method, path, declared answers}. */
export interface Operation {
  method: string;
  path: string;
  statuses: number[];
}

export function operations(): Operation[] {
  const found: Operation[] = [];
  for (const [path, item] of Object.entries(openapi.paths)) {
    const methods = item as Record<string, { responses?: Record<string, unknown> } | undefined>;
    for (const method of METHODS) {
      const operation = methods[method];
      if (operation) {
        found.push({
          method: method.toUpperCase(),
          path,
          statuses: Object.keys(operation.responses ?? {}).map(Number),
        });
      }
    }
  }
  return found;
}

/** The schema an operation declares for an answer, as written in the document (a $ref stays a $ref). */
export function declaredSchema(method: string, path: string, status: number): unknown {
  const item = (openapi.paths as Record<string, Record<string, unknown> | undefined>)[path];
  const operation = item?.[method.toLowerCase()] as
    { responses?: Record<string, { content?: Record<string, { schema?: unknown }> }> } | undefined;
  return operation?.responses?.[String(status)]?.content?.["application/json"]?.schema;
}

/** What the document says about one parameter of an operation. */
export interface ParameterDoc {
  name: string;
  in: string;
  description?: string;
  schema?: { minimum?: number; maximum?: number; default?: unknown };
}

export function parameter(method: string, path: string, name: string): ParameterDoc {
  const item = (openapi.paths as Record<string, Record<string, unknown> | undefined>)[path];
  const operation = item?.[method.toLowerCase()] as { parameters?: ParameterDoc[] } | undefined;
  const found = operation?.parameters?.find((candidate) => candidate.name === name);
  if (!found) throw new Error(`${method} ${path} has no parameter ${name} in the OpenAPI document`);
  return found;
}

/**
 * Each recorded answer of tests/fixtures, and the operation that gave it. `status` is what the API really sent; for
 * the error answers the operation is the one that was called to provoke them.
 */
export interface Recorded {
  fixture: string;
  method: string;
  path: string;
  status: number;
}

export const RECORDED: readonly Recorded[] = [
  { fixture: "health", method: "GET", path: "/health", status: 200 },
  { fixture: "studies", method: "GET", path: "/studies", status: 200 },
  { fixture: "study-emg-03", method: "GET", path: "/studies/{code}", status: 200 },
  { fixture: "study-participants-page1", method: "GET", path: "/studies/{code}/participants", status: 200 },
  { fixture: "study-participants-page2", method: "GET", path: "/studies/{code}/participants", status: 200 },
  { fixture: "participants-page1", method: "GET", path: "/participants", status: 200 },
  { fixture: "participants-page2", method: "GET", path: "/participants", status: 200 },
  { fixture: "participant-p0010", method: "GET", path: "/participants/{code}", status: 200 },
  { fixture: "researchers", method: "GET", path: "/researchers", status: 200 },
  { fixture: "sessions-page1", method: "GET", path: "/sessions", status: 200 },
  { fixture: "sessions-page2", method: "GET", path: "/sessions", status: 200 },
  { fixture: "sessions-completed", method: "GET", path: "/sessions", status: 200 },
  { fixture: "session-scheduled", method: "GET", path: "/sessions/{session_id}", status: 200 },
  { fixture: "session-completed", method: "GET", path: "/sessions/{session_id}", status: 200 },
  { fixture: "recording", method: "GET", path: "/recordings/{recording_id}", status: 200 },
  { fixture: "trials-page1", method: "GET", path: "/recordings/{recording_id}/trials", status: 200 },
  { fixture: "trials-page2", method: "GET", path: "/recordings/{recording_id}/trials", status: 200 },
  { fixture: "trials-features", method: "GET", path: "/recordings/{recording_id}/trials", status: 200 },
  { fixture: "devices", method: "GET", path: "/devices", status: 200 },
  { fixture: "device-detail", method: "GET", path: "/devices/{device_id}", status: 200 },
  { fixture: "throughput", method: "GET", path: "/reports/monthly-throughput", status: 200 },
  { fixture: "uncalibrated", method: "GET", path: "/reports/uncalibrated-recordings", status: 200 },
  // errors the operation declares
  { fixture: "problem-session-not-found", method: "PATCH", path: "/sessions/{session_id}", status: 404 },
  { fixture: "problem-invalid-transition", method: "PATCH", path: "/sessions/{session_id}", status: 409 },
  { fixture: "problem-validation-error", method: "POST", path: "/sessions", status: 422 },
  { fixture: "problem-visit-already-exists", method: "POST", path: "/sessions", status: 409 },
];

/**
 * Errors that every route can give but that no operation declares (the key is checked before the route runs). They
 * are checked against the Problem schema directly.
 */
export const UNDECLARED: readonly { fixture: string; status: number }[] = [
  { fixture: "problem-invalid-api-key", status: 401 },
  { fixture: "problem-read-only-key", status: 403 },
];
