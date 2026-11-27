import { fieldErrors, type Problem } from "../api/problem";
import type { SessionIn } from "../api/types";
import { PARTICIPANT_CODE, ROOM } from "./filters";
import { fromLocalInput } from "./time";

/** What the form holds, as typed. */
export interface ScheduleForm {
  study: string;
  participant: string;
  researcher: string;
  visit: string;
  room: string;
  start: string;
  end: string;
  protocol: string;
  devices: number[];
  bookedBy: string;
}

export type FormField = keyof ScheduleForm;
export type FormErrors = Partial<Record<FormField, string>>;

export const EMPTY_FORM: ScheduleForm = {
  study: "",
  participant: "",
  researcher: "",
  visit: "1",
  room: "",
  start: "",
  end: "",
  protocol: "",
  devices: [],
  bookedBy: "",
};

/**
 * The cheap checks, so a typo is told at once. The API checks the same things again and many more (is the researcher
 * employed that day, is the room free, did the participant consent): it is the authority, and its answers are shown.
 */
export function parseScheduleForm(form: ScheduleForm): { body: SessionIn | null; errors: FormErrors } {
  const errors: FormErrors = {};
  const participant = form.participant.trim().toUpperCase();
  const room = form.room.trim().toUpperCase();
  const visit = Number(form.visit);
  const startsAt = fromLocalInput(form.start);
  const endsAt = fromLocalInput(form.end);

  if (!form.study) errors.study = "Pick a study.";
  if (!PARTICIPANT_CODE.test(participant)) errors.participant = "Participant codes look like P0042.";
  if (!form.researcher) errors.researcher = "Pick a researcher.";
  if (!Number.isInteger(visit) || visit < 1) errors.visit = "The visit number is 1 or more.";
  if (!ROOM.test(room)) errors.room = "Rooms look like R03.";
  if (!startsAt) errors.start = "Pick the day and the time it starts.";
  if (!endsAt) errors.end = "Pick the day and the time it ends.";
  if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt))
    errors.end = "It has to end after it starts.";
  if (form.devices.length === 0) errors.devices = "Book at least one device.";

  if (Object.keys(errors).length > 0 || !startsAt || !endsAt) return { body: null, errors };

  const body: SessionIn = {
    study_code: form.study,
    participant_code: participant,
    researcher_id: Number(form.researcher),
    visit_no: visit,
    room,
    starts_at: startsAt,
    ends_at: endsAt,
    device_ids: form.devices,
  };
  if (form.protocol.trim()) body.protocol_version = form.protocol.trim();
  if (form.bookedBy.trim()) body.notes = { booked_by: form.bookedBy.trim() };
  return { body, errors };
}

const FROM_API: Record<string, FormField> = {
  study_code: "study",
  participant_code: "participant",
  researcher_id: "researcher",
  visit_no: "visit",
  room: "room",
  starts_at: "start",
  ends_at: "end",
  device_ids: "devices",
  protocol_version: "protocol",
  notes: "bookedBy",
};

/** The messages of a refused request, under the fields of this form instead of the names of the API. */
export function serverErrors(problem: Problem): FormErrors {
  const result: FormErrors = {};
  for (const [name, message] of Object.entries(fieldErrors(problem))) {
    const field = FROM_API[name];
    if (field) result[field] = message;
  }
  return result;
}
