import { useState } from "react";
import { Link, useParams } from "react-router";
import { useChangeSession, useSession } from "../api/hooks";
import type { SessionDetail } from "../api/types";
import { Badge, ErrorNotice, Facts, PageHeader, QueryBoundary, ScrollTable } from "../components/ui";
import { qcTone, sessionTone } from "../components/tones";
import { useLink } from "../connection/ConnectionContext";
import { MODALITY, QC, SESSION_STATUS, DEVICE_KIND, formatDuration } from "../lib/format";
import { formatLabDateTime } from "../lib/time";
import { NotFoundPage } from "./NotFound";

type Change = "cancelled" | "no_show";

const QUESTION: Record<Change, { ask: string; confirm: string }> = {
  cancelled: { ask: "Cancel this session?", confirm: "Yes, cancel it" },
  no_show: { ask: "Mark that the participant did not come?", confirm: "Yes, mark a no-show" },
};

function Actions({ session }: { session: SessionDetail }) {
  const { scope } = useLink();
  const change = useChangeSession(session.session_id);
  const [asking, setAsking] = useState<Change | null>(null);

  if (session.status !== "scheduled") return null;
  if (scope === "read") {
    return <p className="small muted">This key can only read, so the session cannot be changed.</p>;
  }
  return (
    <div className="actions-box">
      {asking === null ? (
        <>
          <button type="button" onClick={() => setAsking("cancelled")}>
            Cancel session
          </button>
          <button type="button" onClick={() => setAsking("no_show")}>
            Mark as no-show
          </button>
        </>
      ) : (
        <div role="group" aria-label={QUESTION[asking].ask} className="confirm">
          <strong>{QUESTION[asking].ask}</strong>
          <p className="small muted">The session stays in the history; nothing is deleted.</p>
          <button
            type="button"
            className="danger"
            disabled={change.isPending}
            onClick={() => change.mutate(asking, { onSuccess: () => setAsking(null) })}
          >
            {change.isPending ? "Saving…" : QUESTION[asking].confirm}
          </button>
          <button
            type="button"
            onClick={() => {
              setAsking(null);
              change.reset();
            }}
            disabled={change.isPending}
          >
            Keep it as it is
          </button>
        </div>
      )}
      {change.isError && <ErrorNotice error={change.error} />}
    </div>
  );
}

export function SessionPage() {
  const raw = useParams().id ?? "";
  const id = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : null;
  if (id === null) return <NotFoundPage what="session" />;
  return <SessionView id={id} />;
}

function SessionView({ id }: { id: number }) {
  const session = useSession(id);
  return (
    <QueryBoundary query={session} what="Loading the session">
      {(s) => (
        <>
          <PageHeader
            title={`Session #${s.session_id}`}
            subtitle={
              <>
                <Link to={`/studies/${s.study_code}`}>{s.study_code}</Link> ·{" "}
                <Link to={`/participants/${s.participant_code}`}>{s.participant_code}</Link> · visit{" "}
                {s.visit_no}
              </>
            }
            actions={<Badge tone={sessionTone(s.status)}>{SESSION_STATUS[s.status]}</Badge>}
          />
          <Actions session={s} />
          <Facts
            items={[
              ["Starts", `${formatLabDateTime(s.starts_at)} (${s.starts_at})`],
              ["Ends", `${formatLabDateTime(s.ends_at)} (${s.ends_at})`],
              ["Duration", formatDuration(s.duration_min * 60)],
              ["Room", s.room],
              ["Researcher", s.researcher],
              ["Group", s.group_label],
              ["Protocol", s.protocol_version],
              ["Registered", formatLabDateTime(s.created_at)],
            ]}
          />
          {Object.keys(s.notes).length > 0 && (
            <>
              <h2>Notes</h2>
              <pre className="notes">{JSON.stringify(s.notes, null, 2)}</pre>
            </>
          )}

          <h2>Devices booked</h2>
          {s.devices.length === 0 ? (
            <p className="empty">No device is booked for this session.</p>
          ) : (
            <ul className="plain">
              {s.devices.map((d) => (
                <li key={d.device_id}>
                  <Link to={`/devices/${d.device_id}`}>{d.serial_no}</Link> · {DEVICE_KIND[d.kind]} ·{" "}
                  {d.model}
                </li>
              ))}
            </ul>
          )}

          <h2>Recordings</h2>
          {s.recordings.length === 0 ? (
            <p className="empty">
              {s.status === "completed"
                ? "No recording was delivered."
                : "A session has recordings once it is completed."}
            </p>
          ) : (
            <ScrollTable label="Recordings of this session">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">Recording</th>
                    <th scope="col">Modality</th>
                    <th scope="col" className="num">
                      Block
                    </th>
                    <th scope="col">Recorded</th>
                    <th scope="col" className="num">
                      Length
                    </th>
                    <th scope="col" className="num">
                      Valid trials
                    </th>
                    <th scope="col">Quality control</th>
                  </tr>
                </thead>
                <tbody>
                  {s.recordings.map((r) => (
                    <tr key={r.recording_id}>
                      <th scope="row">
                        <Link to={`/recordings/${r.recording_id}`}>#{r.recording_id}</Link>
                      </th>
                      <td>{MODALITY[r.modality]}</td>
                      <td className="num">{r.block_no}</td>
                      <td>{formatLabDateTime(r.recorded_at)}</td>
                      <td className="num">{formatDuration(r.duration_s)}</td>
                      <td className="num">
                        {r.n_valid_trials} / {r.n_trials}
                        {r.valid_pct !== null && <span className="muted"> ({r.valid_pct}%)</span>}
                      </td>
                      <td>
                        <Badge tone={qcTone(r.qc)}>{QC[r.qc]}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ScrollTable>
          )}
        </>
      )}
    </QueryBoundary>
  );
}
