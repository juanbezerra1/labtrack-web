import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { useLink } from "../connection/ConnectionContext";
import type { PageQuery, SessionFilters } from "./client";
import type { CalibrationStatus, DeviceKind, GroupLabel, Page, ProgressState, Qc, SessionIn } from "./types";

/**
 * How many items one request asks for. The API allows 200 a page, but only 50 when the trials come with their
 * features (include_features=true); tests/contract.test.ts reads both limits from the OpenAPI document.
 */
export const PAGE_SIZE = 25;

/** The most researchers one request can bring, which is all the menus of the app ask for. */
export const RESEARCHER_LIMIT = 200;

/** A list that grows with a "load more": the pages the API sent, glued together. */
export interface CursorList<T> {
  items: T[];
  status: "pending" | "error" | "success";
  error: unknown;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  refetch: () => void;
}

function useCursorList<T>(
  key: readonly unknown[],
  fetchPage: (query: PageQuery) => Promise<Page<T>>,
): CursorList<T> {
  const { id } = useLink();
  const query = useInfiniteQuery({
    queryKey: [id, ...key],
    queryFn: ({ pageParam }) => fetchPage({ cursor: pageParam, limit: PAGE_SIZE }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
  });
  const items = useMemo(() => query.data?.pages.flatMap((page) => page.items) ?? [], [query.data]);
  return {
    items,
    status: query.status,
    error: query.error,
    hasNextPage: query.hasNextPage,
    isFetchingNextPage: query.isFetchingNextPage,
    fetchNextPage: () => void query.fetchNextPage(),
    refetch: () => void query.refetch(),
  };
}

export function useHealth() {
  const { health } = useLink();
  return health;
}

export function useStudies() {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "studies"], queryFn: () => api.studies() });
}

export function useStudy(code: string) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "study", code], queryFn: () => api.study(code) });
}

export function useStudyParticipants(
  code: string,
  filters: { group?: GroupLabel | undefined; progress?: ProgressState | undefined },
) {
  const { api } = useLink();
  return useCursorList(["study-participants", code, filters], (page) =>
    api.studyParticipants(code, { ...page, ...filters }),
  );
}

export function useParticipants(filters: { withdrawn?: boolean | undefined }) {
  const { api } = useLink();
  return useCursorList(["participants", filters], (page) => api.participants({ ...page, ...filters }));
}

export function useParticipant(code: string) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "participant", code], queryFn: () => api.participant(code) });
}

export function useResearchers(employedOn: string | undefined) {
  const { api, id } = useLink();
  return useQuery({
    queryKey: [id, "researchers", employedOn],
    queryFn: async () => (await api.researchers({ employed_on: employedOn, limit: RESEARCHER_LIMIT })).items,
    // while another day's list is on its way, keep showing the last one instead of emptying the select
    placeholderData: keepPreviousData,
  });
}

export function useSessions(filters: SessionFilters) {
  const { api } = useLink();
  return useCursorList(["sessions", filters], (page) => api.sessions({ ...page, ...filters }));
}

export function useSession(sessionId: number) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "session", sessionId], queryFn: () => api.session(sessionId) });
}

export function useRecording(recordingId: number) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "recording", recordingId], queryFn: () => api.recording(recordingId) });
}

export function useTrials(
  recordingId: number,
  filters: {
    valid?: boolean | undefined;
    condition?: string | undefined;
    include_features?: boolean | undefined;
  },
) {
  const { api } = useLink();
  return useCursorList(["trials", recordingId, filters], (page) =>
    api.trials(recordingId, { ...page, ...filters }),
  );
}

export function useDevices(filters: {
  kind?: DeviceKind | undefined;
  calibration_status?: CalibrationStatus | undefined;
  as_of?: string | undefined;
}) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "devices", filters], queryFn: () => api.devices(filters) });
}

export function useDevice(deviceId: number) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "device", deviceId], queryFn: () => api.device(deviceId) });
}

export function useThroughput(study?: string) {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "throughput", study], queryFn: () => api.throughput(study) });
}

export function useUncalibrated() {
  const { api, id } = useLink();
  return useQuery({ queryKey: [id, "uncalibrated"], queryFn: () => api.uncalibrated() });
}

/** After a change, everything the connection has cached may be out of date: sessions, counts of studies, reports. */
function useRefreshAll() {
  const queryClient = useQueryClient();
  const { id } = useLink();
  return () => queryClient.invalidateQueries({ queryKey: [id] });
}

export function useScheduleSession() {
  const { api } = useLink();
  const refresh = useRefreshAll();
  return useMutation({ mutationFn: (body: SessionIn) => api.scheduleSession(body), onSuccess: refresh });
}

export function useChangeSession(sessionId: number) {
  const { api } = useLink();
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (status: "cancelled" | "no_show") => api.changeSession(sessionId, status),
    onSuccess: refresh,
  });
}

export function useSetQc(recordingId: number) {
  const { api } = useLink();
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: (qc: Exclude<Qc, "pending">) => api.setQc(recordingId, qc),
    onSuccess: refresh,
  });
}
