import { Link } from "react-router";
import { useDevices, useStudies, useThroughput, useUncalibrated } from "../api/hooks";
import type { Study } from "../api/types";
import { SegmentedBar, ThroughputChart } from "../components/charts";
import { ErrorNotice, Loading, PageHeader, QueryBoundary } from "../components/ui";
import { formatNumber, needsCalibration, plural } from "../lib/format";
import { buildThroughput } from "../lib/throughput";
import { formatMonth } from "../lib/time";

export function StudyProgress({ study }: { study: Study }) {
  return (
    <SegmentedBar
      name={`Participants of ${study.code}`}
      parts={[
        { key: "finished", label: "Finished", value: study.finished },
        { key: "in_progress", label: "In progress", value: study.in_progress },
        { key: "not_started", label: "Not started", value: study.not_started },
        { key: "withdrawn", label: "Withdrawn", value: study.withdrawn },
      ]}
    />
  );
}

function StudyCard({ study }: { study: Study }) {
  const share = study.target_n > 0 ? Math.round((study.enrolled / study.target_n) * 100) : 0;
  return (
    <article className="card">
      <h3>
        <Link to={`/studies/${study.code}`}>{study.code}</Link>
      </h3>
      <p className="card-title">{study.title}</p>
      <p className="small muted">
        {study.started_on} to {study.ended_on ?? "now"} · {plural(study.planned_visits, "visit")} each
      </p>
      <p>
        <strong>{formatNumber(study.enrolled)}</strong> enrolled of {formatNumber(study.target_n)} planned
        <span className="muted"> ({share}%)</span>
      </p>
      <StudyProgress study={study} />
    </article>
  );
}

function Alerts() {
  const devices = useDevices({});
  const uncalibrated = useUncalibrated();
  if (devices.status === "pending" || uncalibrated.status === "pending")
    return <Loading what="Checking the calibration" />;
  if (devices.status === "error")
    return <ErrorNotice error={devices.error} onRetry={() => void devices.refetch()} />;
  if (uncalibrated.status === "error")
    return <ErrorNotice error={uncalibrated.error} onRetry={() => void uncalibrated.refetch()} />;

  const late = devices.data.items.filter((d) => needsCalibration(d.calibration_status));
  const soon = devices.data.items.filter((d) => d.calibration_status === "due_soon");
  const recordings = uncalibrated.data.reduce((sum, row) => sum + row.recordings, 0);

  return (
    <ul className="stat-row">
      <li>
        <Link to="/devices?status=needs_calibration">
          <span className="stat-value">{late.length}</span>
          <span className="stat-label">
            {late.length === 1 ? "device" : "devices"} overdue or never calibrated
          </span>
        </Link>
      </li>
      <li>
        <Link to="/devices?status=due_soon">
          <span className="stat-value">{soon.length}</span>
          <span className="stat-label">
            {soon.length === 1 ? "device" : "devices"} due for calibration soon
          </span>
        </Link>
      </li>
      <li>
        <Link to="/reports#uncalibrated">
          <span className="stat-value">{formatNumber(recordings)}</span>
          <span className="stat-label">
            {recordings === 1 ? "recording" : "recordings"} made on days no calibration covered (
            {plural(uncalibrated.data.length, "device")})
          </span>
        </Link>
      </li>
    </ul>
  );
}

export function OverviewPage() {
  const studies = useStudies();
  const throughput = useThroughput();
  return (
    <>
      <PageHeader
        title="Overview"
        subtitle="The studies of the lab, how far their participants are, and what was recorded each month."
      />

      <section aria-labelledby="alerts-h">
        <h2 id="alerts-h">Calibration</h2>
        <Alerts />
      </section>

      <section aria-labelledby="studies-h">
        <h2 id="studies-h">Studies</h2>
        <QueryBoundary query={studies} what="Loading the studies">
          {(items) => (
            <div className="cards">
              {items.map((study) => (
                <StudyCard key={study.code} study={study} />
              ))}
            </div>
          )}
        </QueryBoundary>
      </section>

      <section aria-labelledby="throughput-h">
        <h2 id="throughput-h">Sessions completed per month</h2>
        <QueryBoundary query={throughput} what="Loading the report">
          {(rows) => {
            const codes = studies.data?.map((s) => s.code) ?? [...new Set(rows.map((r) => r.study_code))];
            const data = buildThroughput(rows, codes);
            const first = data.months[0];
            const last = data.months.at(-1);
            return (
              <>
                {first && last && (
                  <p className="small muted">
                    {formatMonth(first)} to {formatMonth(last)}, by study.{" "}
                    <Link to="/reports">All the numbers</Link>.
                  </p>
                )}
                <ThroughputChart data={data} />
              </>
            );
          }}
        </QueryBoundary>
      </section>
    </>
  );
}
