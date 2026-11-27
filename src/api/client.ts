import createClient from "openapi-fetch";
import { ApiError, NetworkError, toProblem } from "./problem";
import type { paths } from "./schema";
import type {
  DeviceDetail,
  DeviceKind,
  CalibrationStatus,
  DeviceList,
  GroupLabel,
  Health,
  Page,
  Participant,
  ParticipantDetail,
  Progress,
  ProgressState,
  Qc,
  RecordingDetail,
  Researcher,
  Scope,
  SessionDetail,
  SessionIn,
  SessionRow,
  SessionStatus,
  Study,
  Throughput,
  Trial,
  Uncalibrated,
} from "./types";

export interface Connection {
  /** Where the API is, as typed by the person: "/api" (through this app's proxy) or a full address. */
  baseUrl: string;
  apiKey: string;
}

/** What openapi-fetch calls to reach the network; the tests put a fake one here. */
export type FetchLike = (request: Request) => Promise<Response>;

export interface PageQuery {
  cursor?: string | undefined;
  limit?: number | undefined;
}

export interface SessionFilters {
  study?: string | undefined;
  participant?: string | undefined;
  status?: SessionStatus | undefined;
  room?: string | undefined;
  starts_from?: string | undefined;
  starts_to?: string | undefined;
}

/**
 * A session number the API accepts (up to 9223372036854775807) and no session will ever have. It is the biggest
 * integer that JavaScript can write exactly: 9223372036854775807 itself becomes 9223372036854776000 as a number.
 */
const NO_SUCH_SESSION = Number.MAX_SAFE_INTEGER;

/** "/api" is relative to the page; the client needs an absolute address. */
export function absoluteBaseUrl(base: string, page: string = globalThis.location.href): string {
  return new URL(base.trim() || "/api", page).toString().replace(/\/+$/, "");
}

type Result<T> = Promise<{ data?: T; error?: unknown; response: Response }>;

export function createApi(connection: Connection, fetchImpl?: FetchLike) {
  const baseUrl = absoluteBaseUrl(connection.baseUrl);
  const client = createClient<paths>({
    baseUrl,
    headers: { "X-API-Key": connection.apiKey },
    ...(fetchImpl ? { fetch: fetchImpl } : {}),
  });

  async function run<T>(call: () => Result<T>): Promise<T> {
    let result: Awaited<Result<T>>;
    try {
      result = await call();
    } catch (cause) {
      throw new NetworkError(baseUrl, { cause });
    }
    const { data, error, response } = result;
    if (data === undefined) throw new ApiError(toProblem(error, response.status));
    return data;
  }

  const changeSession = (id: number, status: "cancelled" | "no_show"): Promise<SessionDetail> =>
    run(() =>
      client.PATCH("/sessions/{session_id}", { params: { path: { session_id: id } }, body: { status } }),
    );

  /**
   * What may this key do? The API checks the key before it reads the body, so a PATCH on a session that cannot
   * exist is answered 403 to a read key and 404 to a write key, and changes nothing either way.
   */
  async function probeScope(): Promise<Scope> {
    try {
      await changeSession(NO_SUCH_SESSION, "cancelled");
    } catch (error) {
      if (error instanceof ApiError) {
        if (error.status === 401) throw error;
        if (error.code === "read-only-key") return "read";
        if (error.code === "session-not-found") return "write";
      }
    }
    return "unknown";
  }

  return {
    baseUrl,

    health: (): Promise<Health> => run(() => client.GET("/health")),

    studies: (): Promise<Study[]> => run(() => client.GET("/studies")),
    study: (code: string): Promise<Study> =>
      run(() => client.GET("/studies/{code}", { params: { path: { code } } })),
    studyParticipants: (
      code: string,
      query: PageQuery & { group?: GroupLabel | undefined; progress?: ProgressState | undefined } = {},
    ): Promise<Page<Progress>> =>
      run(() => client.GET("/studies/{code}/participants", { params: { path: { code }, query } })),

    participants: (query: PageQuery & { withdrawn?: boolean | undefined } = {}): Promise<Page<Participant>> =>
      run(() => client.GET("/participants", { params: { query } })),
    participant: (code: string): Promise<ParticipantDetail> =>
      run(() => client.GET("/participants/{code}", { params: { path: { code } } })),

    researchers: (query: PageQuery & { employed_on?: string | undefined } = {}): Promise<Page<Researcher>> =>
      run(() => client.GET("/researchers", { params: { query } })),

    sessions: (query: PageQuery & SessionFilters = {}): Promise<Page<SessionRow>> =>
      run(() => client.GET("/sessions", { params: { query } })),
    session: (id: number): Promise<SessionDetail> =>
      run(() => client.GET("/sessions/{session_id}", { params: { path: { session_id: id } } })),
    scheduleSession: (body: SessionIn): Promise<SessionDetail> =>
      run(() => client.POST("/sessions", { body })),
    changeSession,

    recording: (id: number): Promise<RecordingDetail> =>
      run(() => client.GET("/recordings/{recording_id}", { params: { path: { recording_id: id } } })),
    setQc: (id: number, qc: Exclude<Qc, "pending">): Promise<RecordingDetail> =>
      run(() =>
        client.PATCH("/recordings/{recording_id}", { params: { path: { recording_id: id } }, body: { qc } }),
      ),
    trials: (
      id: number,
      query: PageQuery & {
        valid?: boolean | undefined;
        condition?: string | undefined;
        include_features?: boolean | undefined;
      } = {},
    ): Promise<Page<Trial>> =>
      run(() =>
        client.GET("/recordings/{recording_id}/trials", { params: { path: { recording_id: id }, query } }),
      ),

    devices: (
      query: {
        kind?: DeviceKind | undefined;
        calibration_status?: CalibrationStatus | undefined;
        as_of?: string | undefined;
      } = {},
    ): Promise<DeviceList> => run(() => client.GET("/devices", { params: { query } })),
    device: (id: number): Promise<DeviceDetail> =>
      run(() => client.GET("/devices/{device_id}", { params: { path: { device_id: id } } })),

    throughput: (study?: string): Promise<Throughput[]> =>
      run(() => client.GET("/reports/monthly-throughput", { params: { query: { study } } })),
    uncalibrated: (): Promise<Uncalibrated[]> => run(() => client.GET("/reports/uncalibrated-recordings")),

    probeScope,
  };
}

export type Api = ReturnType<typeof createApi>;
