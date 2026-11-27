import { useState, type SubmitEvent } from "react";
import { Link, useSearchParams } from "react-router";
import { useSessions, useStudies } from "../api/hooks";
import { Badge, Field, ListBoundary, PageHeader, ScrollTable } from "../components/ui";
import { sessionTone } from "../components/tones";
import { SESSION_STATUS, formatDuration } from "../lib/format";
import {
  EMPTY_SEARCH,
  SESSION_STATUSES,
  checkSessionSearch,
  readSessionSearch,
  writeSessionSearch,
  type SessionSearch,
} from "../lib/filters";
import { formatLabDateTime } from "../lib/time";

export function SessionsPage() {
  const [params, setParams] = useSearchParams();
  const applied = readSessionSearch(params);
  const [draft, setDraft] = useState<SessionSearch>(applied);
  const { filters, errors } = checkSessionSearch(applied);
  const draftErrors = checkSessionSearch(draft).errors;
  const studies = useStudies();
  const sessions = useSessions(filters);

  const set = (field: keyof SessionSearch) => (value: string) => setDraft({ ...draft, [field]: value });

  function apply(event: SubmitEvent) {
    event.preventDefault();
    setParams(writeSessionSearch(draft));
  }

  function clear() {
    setDraft(EMPTY_SEARCH);
    setParams(new URLSearchParams());
  }

  return (
    <>
      <PageHeader
        title="Sessions"
        subtitle="Newest first. Times are the lab's wall clock (São Paulo)."
        actions={
          <Link className="button primary" to="/sessions/new">
            Schedule a session
          </Link>
        }
      />

      <form className="filters" role="search" aria-label="Filter the sessions" onSubmit={apply} noValidate>
        <Field id="f-study" label="Study">
          {(control) => (
            <select {...control} value={draft.study} onChange={(e) => set("study")(e.target.value)}>
              <option value="">All studies</option>
              {studies.data?.map((study) => (
                <option key={study.code} value={study.code}>
                  {study.code}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="f-status" label="Status">
          {(control) => (
            <select {...control} value={draft.status} onChange={(e) => set("status")(e.target.value)}>
              <option value="">Any status</option>
              {SESSION_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {SESSION_STATUS[status]}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="f-participant" label="Participant" error={draftErrors.participant}>
          {(control) => (
            <input
              {...control}
              value={draft.participant}
              onChange={(e) => set("participant")(e.target.value)}
              placeholder="P0042"
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="f-room" label="Room" error={draftErrors.room}>
          {(control) => (
            <input
              {...control}
              value={draft.room}
              onChange={(e) => set("room")(e.target.value)}
              placeholder="R03"
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="f-from" label="From (day)" error={draftErrors.from}>
          {(control) => (
            <input
              {...control}
              value={draft.from}
              onChange={(e) => set("from")(e.target.value)}
              placeholder="YYYY-MM-DD"
              autoComplete="off"
            />
          )}
        </Field>
        <Field id="f-to" label="Until (day, included)" error={draftErrors.to}>
          {(control) => (
            <input
              {...control}
              value={draft.to}
              onChange={(e) => set("to")(e.target.value)}
              placeholder="YYYY-MM-DD"
              autoComplete="off"
            />
          )}
        </Field>
        <div className="filter-actions">
          <button type="submit" className="primary">
            Apply filters
          </button>
          <button type="button" onClick={clear}>
            Clear
          </button>
        </div>
      </form>
      {Object.keys(errors).length > 0 && (
        <p className="note error-text" role="status">
          A filter in the address is not valid and was left out: {Object.values(errors).join(" ")}
        </p>
      )}

      <ListBoundary list={sessions} noun="sessions" empty="No session matches these filters.">
        {(items) => (
          <ScrollTable label="Sessions">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Session</th>
                  <th scope="col">Study</th>
                  <th scope="col">Participant</th>
                  <th scope="col" className="num">
                    Visit
                  </th>
                  <th scope="col">Starts</th>
                  <th scope="col" className="num">
                    Duration
                  </th>
                  <th scope="col">Room</th>
                  <th scope="col">Researcher</th>
                  <th scope="col">Status</th>
                </tr>
              </thead>
              <tbody>
                {items.map((s) => (
                  <tr key={s.session_id}>
                    <th scope="row">
                      <Link to={`/sessions/${s.session_id}`}>#{s.session_id}</Link>
                    </th>
                    <td>
                      <Link to={`/studies/${s.study_code}`}>{s.study_code}</Link>
                    </td>
                    <td>
                      <Link to={`/participants/${s.participant_code}`}>{s.participant_code}</Link>
                    </td>
                    <td className="num">{s.visit_no}</td>
                    <td>{formatLabDateTime(s.starts_at)}</td>
                    <td className="num">{formatDuration(s.duration_min * 60)}</td>
                    <td>{s.room}</td>
                    <td>{s.researcher}</td>
                    <td>
                      <Badge tone={sessionTone(s.status)}>{SESSION_STATUS[s.status]}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </ScrollTable>
        )}
      </ListBoundary>
    </>
  );
}
