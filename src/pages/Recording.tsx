import { useState } from "react";
import { Link, useParams } from "react-router";
import { useRecording, useSetQc, useTrials } from "../api/hooks";
import type { FeatureValue, Qc, RecordingDetail, Trial } from "../api/types";
import {
  Badge,
  ErrorNotice,
  Facts,
  Field,
  ListBoundary,
  PageHeader,
  QueryBoundary,
  ScrollTable,
} from "../components/ui";
import { qcTone } from "../components/tones";
import { useLink } from "../connection/ConnectionContext";
import { MODALITY, QC, formatBytes, formatDuration, formatNumber, shortHash } from "../lib/format";
import { formatLabDateTime } from "../lib/time";
import { NotFoundPage } from "./NotFound";

const QC_ACTIONS: { qc: Exclude<Qc, "pending">; label: string }[] = [
  { qc: "passed", label: "Passed" },
  { qc: "flagged", label: "Flagged" },
  { qc: "rejected", label: "Rejected" },
];

function QcControl({ recording }: { recording: RecordingDetail }) {
  const { scope } = useLink();
  const setQc = useSetQc(recording.recording_id);
  return (
    <div className="actions-box">
      <div role="group" aria-label="Quality control result">
        {QC_ACTIONS.map(({ qc, label }) => (
          <button
            key={qc}
            type="button"
            aria-pressed={recording.qc === qc}
            disabled={scope === "read" || setQc.isPending || recording.qc === qc}
            onClick={() => setQc.mutate(qc)}
          >
            {label}
          </button>
        ))}
      </div>
      {scope === "read" && (
        <p className="small muted">This key can only read, so the result cannot be set.</p>
      )}
      {setQc.isError && <ErrorNotice error={setQc.error} />}
    </div>
  );
}

/** The features of one trial: a row per channel, a column per feature, as the lab reads them. */
function FeatureTable({ features, labels }: { features: FeatureValue[]; labels: Map<number, string> }) {
  const names = [...new Set(features.map((f) => f.feature))];
  const channels = [...new Set(features.map((f) => f.channel_no))].sort((a, b) => a - b);
  const units = new Map(features.map((f) => [f.feature, f.unit]));
  const value = (channel: number, name: string) =>
    features.find((f) => f.channel_no === channel && f.feature === name)?.value;
  return (
    <table className="data compact features">
      <thead>
        <tr>
          <th scope="col">Channel</th>
          {names.map((name) => (
            <th key={name} scope="col" className="num">
              {name} <span className="muted">({units.get(name)})</span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {channels.map((channel) => (
          <tr key={channel}>
            <th scope="row">{labels.get(channel) ?? `channel ${channel}`}</th>
            {names.map((name) => {
              const v = value(channel, name);
              return (
                <td key={name} className="num">
                  {v === undefined ? "—" : formatNumber(v, 2)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

type ValidFilter = "all" | "valid" | "rejected";

function Trials({ recording }: { recording: RecordingDetail }) {
  const [valid, setValid] = useState<ValidFilter>("all");
  const [features, setFeatures] = useState(false);
  const list = useTrials(recording.recording_id, {
    valid: valid === "all" ? undefined : valid === "valid",
    include_features: features || undefined,
  });
  const labels = new Map(recording.channels.map((c) => [c.channel_no, c.label]));
  return (
    <>
      <h2>Trials</h2>
      <div className="filters">
        <Field id="t-show" label="Show">
          {(control) => (
            <select {...control} value={valid} onChange={(e) => setValid(e.target.value as ValidFilter)}>
              <option value="all">All trials</option>
              <option value="valid">Valid only</option>
              <option value="rejected">Rejected only</option>
            </select>
          )}
        </Field>
        <label className="check">
          <input type="checkbox" checked={features} onChange={(e) => setFeatures(e.target.checked)} />
          <span>Show the feature values</span>
        </label>
      </div>
      <ListBoundary list={list} noun="trials" empty="No trial matches.">
        {(items: Trial[]) => (
          <ScrollTable label="Trials of this recording">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col" className="num">
                    No.
                  </th>
                  <th scope="col">Condition</th>
                  <th scope="col" className="num">
                    Onset
                  </th>
                  <th scope="col" className="num">
                    Length
                  </th>
                  <th scope="col">Result</th>
                  {features && <th scope="col">Features</th>}
                </tr>
              </thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.trial_id}>
                    <th scope="row" className="num">
                      {t.trial_no}
                    </th>
                    <td>{t.condition}</td>
                    <td className="num">{formatNumber(t.onset_s, 1)} s</td>
                    <td className="num">{formatNumber(t.duration_s, 1)} s</td>
                    <td>
                      {t.valid ? (
                        <Badge tone="good">Valid</Badge>
                      ) : (
                        <Badge tone="warn">Rejected: {t.reject_reason}</Badge>
                      )}
                    </td>
                    {features && (
                      <td>
                        {t.features && t.features.length > 0 ? (
                          <details>
                            <summary>{t.features.length} values</summary>
                            <FeatureTable features={t.features} labels={labels} />
                          </details>
                        ) : (
                          <span className="muted">none</span>
                        )}
                      </td>
                    )}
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

export function RecordingPage() {
  const raw = useParams().id ?? "";
  const id = /^[1-9]\d{0,15}$/.test(raw) ? Number(raw) : null;
  if (id === null) return <NotFoundPage what="recording" />;
  return <RecordingView id={id} />;
}

function RecordingView({ id }: { id: number }) {
  const recording = useRecording(id);
  return (
    <QueryBoundary query={recording} what="Loading the recording">
      {(r) => (
        <>
          <PageHeader
            title={`Recording #${r.recording_id}`}
            subtitle={
              <>
                {MODALITY[r.modality]}, block {r.block_no}, from{" "}
                <Link to={`/sessions/${r.session_id}`}>session #{r.session_id}</Link>
              </>
            }
            actions={<Badge tone={qcTone(r.qc)}>{QC[r.qc]}</Badge>}
          />
          <QcControl recording={r} />
          <Facts
            items={[
              ["Recorded", formatLabDateTime(r.recorded_at)],
              ["Length", formatDuration(r.duration_s)],
              ["Sampling rate", `${formatNumber(r.sampling_rate_hz)} Hz`],
              ["Channels", r.n_channels],
              [
                "Device",
                <Link key="d" to={`/devices/${r.device_id}`}>
                  {r.device_serial}
                </Link>,
              ],
              ["Calibrated that day", r.device_calibrated ? "yes" : "no"],
              [
                "Trials",
                `${r.n_valid_trials} valid of ${r.n_trials}${r.valid_pct === null ? "" : ` (${r.valid_pct}%)`}`,
              ],
              ["File", formatBytes(r.size_bytes)],
              [
                "SHA-256",
                <code key="h" title={r.sha256}>
                  {shortHash(r.sha256)}
                </code>,
              ],
              ["Stored at", <code key="u">{r.storage_uri}</code>],
            ]}
          />
          <h2>Channels</h2>
          <ul className="plain">
            {r.channels.map((c) => (
              <li key={c.channel_no}>
                {c.channel_no}. {c.label} <span className="muted">({c.unit})</span>
              </li>
            ))}
          </ul>
          <Trials recording={r} />
        </>
      )}
    </QueryBoundary>
  );
}
