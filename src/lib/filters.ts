import type { SessionFilters } from "../api/client";
import type { SessionStatus } from "../api/types";
import { startOfLabDay, startOfNextLabDay } from "./time";

/** The patterns the API itself checks (labtrack-api's request models); here only to answer before the round trip. */
export const PARTICIPANT_CODE = /^P[0-9]{4,6}$/;
export const ROOM = /^R[0-9]{2}$/;
export const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const DAY_ERROR = "Write the day as YYYY-MM-DD, for example 2026-12-04.";

export const SESSION_STATUSES: SessionStatus[] = ["scheduled", "completed", "cancelled", "no_show"];

/** What the filter form holds, and what the address of the page carries: text, as typed. */
export interface SessionSearch {
  study: string;
  participant: string;
  status: string;
  room: string;
  from: string;
  to: string;
}

export const EMPTY_SEARCH: SessionSearch = {
  study: "",
  participant: "",
  status: "",
  room: "",
  from: "",
  to: "",
};

const FIELDS = Object.keys(EMPTY_SEARCH) as (keyof SessionSearch)[];

export function readSessionSearch(params: URLSearchParams): SessionSearch {
  const search = { ...EMPTY_SEARCH };
  for (const field of FIELDS) search[field] = params.get(field)?.trim() ?? "";
  return search;
}

export function writeSessionSearch(search: SessionSearch): URLSearchParams {
  const params = new URLSearchParams();
  for (const field of FIELDS) if (search[field].trim()) params.set(field, search[field].trim());
  return params;
}

export interface CheckedSearch {
  /** What can be asked of the API. A field that is wrong is left out, and named in `errors`. */
  filters: SessionFilters;
  errors: Partial<Record<keyof SessionSearch, string>>;
}

export function checkSessionSearch(search: SessionSearch): CheckedSearch {
  const filters: SessionFilters = {};
  const errors: CheckedSearch["errors"] = {};

  if (search.study) filters.study = search.study.toUpperCase();
  if (search.participant) {
    const code = search.participant.toUpperCase();
    if (PARTICIPANT_CODE.test(code)) filters.participant = code;
    else errors.participant = "Participant codes look like P0042.";
  }
  if (search.status) {
    if ((SESSION_STATUSES as string[]).includes(search.status))
      filters.status = search.status as SessionStatus;
    else errors.status = "Pick one of the statuses in the list.";
  }
  if (search.room) {
    const room = search.room.toUpperCase();
    if (ROOM.test(room)) filters.room = room;
    else errors.room = "Rooms look like R03.";
  }

  const from = search.from ? startOfLabDay(search.from) : undefined;
  const to = search.to ? startOfNextLabDay(search.to) : undefined;
  if (search.from && (!DAY.test(search.from) || !from)) errors.from = DAY_ERROR;
  else if (from) filters.starts_from = from;
  if (search.to && (!DAY.test(search.to) || !to)) errors.to = DAY_ERROR;
  else if (to) filters.starts_to = to;
  if (search.from && search.to && !errors.from && !errors.to && search.to < search.from) {
    errors.to = "This day is before the first one.";
    delete filters.starts_to;
  }
  return { filters, errors };
}
