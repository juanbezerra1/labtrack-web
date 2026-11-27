import { useState, type SubmitEvent } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { useParticipant, useParticipants, useSessions } from "../api/hooks";
import { Badge, Facts, Field, ListBoundary, PageHeader, QueryBoundary, ScrollTable } from "../components/ui";
import { progressTone, sessionTone } from "../components/tones";
import { GROUP, PROGRESS, SESSION_STATUS, formatDuration } from "../lib/format";
import { PARTICIPANT_CODE } from "../lib/filters";
import { formatLabDateTime } from "../lib/time";

type Show = "all" | "active" | "withdrawn";

export function ParticipantsPage() {
  const navigate = useNavigate();
  const [show, setShow] = useState<Show>("all");
  const [code, setCode] = useState("");
  const [problem, setProblem] = useState<string | undefined>();
  const list = useParticipants({ withdrawn: show === "all" ? undefined : show === "withdrawn" });

  function jump(event: SubmitEvent) {
    event.preventDefault();
    const wanted = code.trim().toUpperCase();
    if (!PARTICIPANT_CODE.test(wanted)) {
      setProblem("Participant codes look like P0042.");
      return;
    }
    setProblem(undefined);
    void navigate(`/participants/${wanted}`);
  }

  return (
    <>
      <PageHeader
        title="Participants"
        subtitle="Pseudonymised: the lab knows them by code only. In the order they were registered."
      />
      <div className="filters">
        <form role="search" aria-label="Go to a participant" onSubmit={jump} noValidate>
          <Field id="p-code" label="Go to a participant" error={problem}>
            {(control) => (
              <input
                {...control}
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="P0042"
                autoComplete="off"
              />
            )}
          </Field>
          <button type="submit">Go</button>
        </form>
        <Field id="p-show" label="Show">
          {(control) => (
            <select {...control} value={show} onChange={(e) => setShow(e.target.value as Show)}>
              <option value="all">All participants</option>
              <option value="active">Not withdrawn</option>
              <option value="withdrawn">Withdrawn only</option>
            </select>
          )}
        </Field>
      </div>
      <ListBoundary list={list} noun="participants" empty="No participant matches.">
        {(items) => (
          <ScrollTable label="Participants">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">Code</th>
                  <th scope="col" className="num">
                    Born
                  </th>
                  <th scope="col">Sex</th>
                  <th scope="col">Dominant hand</th>
                  <th scope="col">Consent signed</th>
                  <th scope="col">Withdrawn</th>
                </tr>
              </thead>
              <tbody>
                {items.map((p) => (
                  <tr key={p.code}>
                    <th scope="row">
                      <Link to={`/participants/${p.code}`}>{p.code}</Link>
                    </th>
                    <td className="num">{p.birth_year}</td>
                    <td>{p.sex}</td>
                    <td>{p.dominant_hand}</td>
                    <td>{p.consent_signed_on}</td>
                    <td>{p.withdrawn_on ?? "—"}</td>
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

export function ParticipantPage() {
  const { code = "" } = useParams();
  const participant = useParticipant(code);
  const sessions = useSessions({ participant: code });
  return (
    <QueryBoundary query={participant} what="Loading the participant">
      {(p) => (
        <>
          <PageHeader
            title={p.code}
            subtitle="Pseudonymised participant"
            actions={
              <Link className="button" to={`/sessions/new?participant=${p.code}`}>
                Schedule a session
              </Link>
            }
          />
          <Facts
            items={[
              ["Born", p.birth_year],
              ["Sex", p.sex],
              ["Dominant hand", p.dominant_hand],
              ["Consent signed", p.consent_signed_on],
              ["Withdrawn", p.withdrawn_on ?? "no"],
            ]}
          />
          <h2>Studies</h2>
          {p.enrollments.length === 0 ? (
            <p className="empty">Not enrolled in any study.</p>
          ) : (
            <ScrollTable label="Studies of this participant">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">Study</th>
                    <th scope="col">Group</th>
                    <th scope="col">Enrolled</th>
                    <th scope="col" className="num">
                      Visits done
                    </th>
                    <th scope="col" className="num">
                      Scheduled
                    </th>
                    <th scope="col" className="num">
                      Missed
                    </th>
                    <th scope="col">Progress</th>
                  </tr>
                </thead>
                <tbody>
                  {p.enrollments.map((e) => (
                    <tr key={e.study_code}>
                      <th scope="row">
                        <Link to={`/studies/${e.study_code}`}>{e.study_code}</Link>
                      </th>
                      <td>{GROUP[e.group_label]}</td>
                      <td>{e.enrolled_on}</td>
                      <td className="num">
                        {e.completed_visits} / {e.planned_visits}
                      </td>
                      <td className="num">{e.scheduled_visits}</td>
                      <td className="num">{e.missed_visits}</td>
                      <td>
                        <Badge tone={progressTone(e.progress)}>{PROGRESS[e.progress]}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}

          <h2>Sessions</h2>
          <ListBoundary list={sessions} noun="sessions" empty="No session yet.">
            {(items) => (
              <ScrollTable label="Sessions of this participant">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">Session</th>
                      <th scope="col">Study</th>
                      <th scope="col" className="num">
                        Visit
                      </th>
                      <th scope="col">Starts</th>
                      <th scope="col" className="num">
                        Duration
                      </th>
                      <th scope="col">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((s) => (
                      <tr key={s.session_id}>
                        <th scope="row">
                          <Link to={`/sessions/${s.session_id}`}>#{s.session_id}</Link>
                        </th>
                        <td>{s.study_code}</td>
                        <td className="num">{s.visit_no}</td>
                        <td>{formatLabDateTime(s.starts_at)}</td>
                        <td className="num">{formatDuration(s.duration_min * 60)}</td>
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
      )}
    </QueryBoundary>
  );
}
