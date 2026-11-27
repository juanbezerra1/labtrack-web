import { useState, type SubmitEvent } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useDevices, useResearchers, useScheduleSession, useStudies } from "../api/hooks";
import { ApiError } from "../api/problem";
import { Badge, ErrorNotice, Field, PageHeader } from "../components/ui";
import { calibrationTone } from "../components/tones";
import { useLink } from "../connection/ConnectionContext";
import { CALIBRATION, DEVICE_KIND } from "../lib/format";
import {
  EMPTY_FORM,
  parseScheduleForm,
  serverErrors,
  type FormErrors,
  type ScheduleForm,
} from "../lib/scheduleForm";
import { fromLocalInput, labDay } from "../lib/time";

export function ScheduleSessionPage() {
  const { scope } = useLink();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [form, setForm] = useState<ScheduleForm>({
    ...EMPTY_FORM,
    study: params.get("study") ?? "",
    participant: params.get("participant") ?? "",
  });
  const [errors, setErrors] = useState<FormErrors>({});
  const schedule = useScheduleSession();

  // The researchers that can be booked are the ones employed on the day of the session.
  const startsAt = fromLocalInput(form.start);
  const researchers = useResearchers(startsAt ? labDay(startsAt) : undefined);
  // Whoever did not work on the day of a new start cannot stay picked without showing: the select would say
  // "Pick a researcher" while the form still held the old person.
  const researcher = researchers.data?.some((r) => String(r.researcher_id) === form.researcher)
    ? form.researcher
    : "";
  const studies = useStudies();
  const devices = useDevices({});
  const bookable = devices.data?.items.filter((d) => d.calibration_status !== "retired") ?? [];

  const set = <K extends keyof ScheduleForm>(field: K, value: ScheduleForm[K]) =>
    setForm({ ...form, [field]: value });

  function toggleDevice(id: number) {
    set("devices", form.devices.includes(id) ? form.devices.filter((d) => d !== id) : [...form.devices, id]);
  }

  function submit(event: SubmitEvent) {
    event.preventDefault();
    const { body, errors: found } = parseScheduleForm({ ...form, researcher });
    setErrors(found);
    if (!body) return;
    schedule.mutate(body, {
      onSuccess: (created) => void navigate(`/sessions/${created.session_id}`),
      onError: (error) => {
        if (error instanceof ApiError) setErrors(serverErrors(error.problem));
      },
    });
  }

  const read = scope === "read";
  return (
    <>
      <PageHeader
        title="Schedule a session"
        subtitle="Books a room, a researcher and the devices for one visit."
        actions={<Link to="/sessions">Back to the sessions</Link>}
      />
      {read && (
        <div role="status" className="notice notice-warn">
          <strong>This key can only read.</strong>
          <p>Connect with a write key to schedule sessions.</p>
        </div>
      )}
      <form className="form" onSubmit={submit} noValidate aria-label="New session">
        <Field id="s-study" label="Study" error={errors.study}>
          {(control) => (
            <select {...control} value={form.study} onChange={(e) => set("study", e.target.value)}>
              <option value="">Pick a study</option>
              {studies.data?.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.code} — {s.title}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="s-participant"
          label="Participant"
          error={errors.participant}
          hint="The code, such as P0042. The participant has to be enrolled in the study."
        >
          {(control) => (
            <input
              {...control}
              value={form.participant}
              onChange={(e) => set("participant", e.target.value)}
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="s-visit" label="Visit number" error={errors.visit}>
          {(control) => (
            <input
              {...control}
              type="number"
              min={1}
              value={form.visit}
              onChange={(e) => set("visit", e.target.value)}
            />
          )}
        </Field>
        <Field id="s-start" label="Starts" error={errors.start} hint="Time of the lab's clock (São Paulo).">
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              value={form.start}
              onChange={(e) => set("start", e.target.value)}
            />
          )}
        </Field>
        <Field id="s-end" label="Ends" error={errors.end}>
          {(control) => (
            <input
              {...control}
              type="datetime-local"
              value={form.end}
              onChange={(e) => set("end", e.target.value)}
            />
          )}
        </Field>
        <Field
          id="s-researcher"
          label="Researcher"
          error={errors.researcher}
          hint={
            startsAt
              ? "Only those who worked at the lab on that day."
              : "Pick the start first to see who worked at the lab that day."
          }
        >
          {(control) => (
            <select {...control} value={researcher} onChange={(e) => set("researcher", e.target.value)}>
              <option value="">Pick a researcher</option>
              {researchers.data?.map((r) => (
                <option key={r.researcher_id} value={r.researcher_id}>
                  {r.full_name} ({r.role})
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="s-room" label="Room" error={errors.room} hint="Such as R05.">
          {(control) => (
            <input
              {...control}
              value={form.room}
              onChange={(e) => set("room", e.target.value)}
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="s-protocol" label="Protocol version (optional)" error={errors.protocol}>
          {(control) => (
            <input
              {...control}
              value={form.protocol}
              onChange={(e) => set("protocol", e.target.value)}
              placeholder="v2"
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="s-booked" label="Booked by (optional)" error={errors.bookedBy}>
          {(control) => (
            <input
              {...control}
              value={form.bookedBy}
              onChange={(e) => set("bookedBy", e.target.value)}
              autoComplete="off"
            />
          )}
        </Field>

        <fieldset
          className={`devices${errors.devices ? " has-error" : ""}`}
          aria-describedby={errors.devices ? "s-devices-note" : undefined}
        >
          <legend>Devices</legend>
          {devices.status === "pending" && <p className="muted">Loading the devices…</p>}
          <div className="device-list">
            {bookable.map((d) => (
              <label key={d.device_id} className="check">
                <input
                  type="checkbox"
                  checked={form.devices.includes(d.device_id)}
                  onChange={() => toggleDevice(d.device_id)}
                />
                <span>
                  {d.serial_no} · {DEVICE_KIND[d.kind]} · {d.model}{" "}
                  <Badge tone={calibrationTone(d.calibration_status)}>
                    {CALIBRATION[d.calibration_status]}
                  </Badge>
                </span>
              </label>
            ))}
          </div>
          {errors.devices && (
            <small id="s-devices-note" className="note error-text">
              {errors.devices}
            </small>
          )}
        </fieldset>

        {schedule.isError && <ErrorNotice error={schedule.error} />}
        <div className="form-actions">
          <button type="submit" className="primary" disabled={read || schedule.isPending}>
            {schedule.isPending ? "Scheduling…" : "Schedule the session"}
          </button>
        </div>
      </form>
    </>
  );
}
