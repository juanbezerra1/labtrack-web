import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router";
import { useStudies, useThroughput, useUncalibrated } from "../api/hooks";
import type { Throughput } from "../api/types";
import { ThroughputChart } from "../components/charts";
import { EmptyState, Field, PageHeader, QueryBoundary, ScrollTable } from "../components/ui";
import { DEVICE_KIND, formatNumber } from "../lib/format";
import { buildThroughput } from "../lib/throughput";

function totalsByStudy(rows: Throughput[]) {
  const totals = new Map<string, { completed: number; missed: number; recordings: number; hours: number }>();
  for (const row of rows) {
    const t = totals.get(row.study_code) ?? { completed: 0, missed: 0, recordings: 0, hours: 0 };
    t.completed += row.sessions_completed;
    t.missed += row.sessions_missed;
    t.recordings += row.recordings;
    t.hours += row.hours_recorded;
    totals.set(row.study_code, t);
  }
  return [...totals.entries()].sort(([a], [b]) => a.localeCompare(b));
}

export function ReportsPage() {
  const [study, setStudy] = useState("");
  const studies = useStudies();
  const throughput = useThroughput(study || undefined);
  const uncalibrated = useUncalibrated();
  const codes = studies.data?.map((s) => s.code) ?? [];

  // The overview links to /reports#uncalibrated. The browser does not scroll to an anchor when the app changes the page
  // by itself, and the chart above grows as it loads, so go there again once each report has arrived.
  const { hash } = useLocation();
  useEffect(() => {
    if (hash.length > 1) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [hash, throughput.status, uncalibrated.status]);

  return (
    <>
      <PageHeader
        title="Reports"
        subtitle="Two reports the database answers: what the lab produced each month, and what was recorded without a valid calibration."
      />

      <section aria-labelledby="monthly-h">
        <h2 id="monthly-h">Monthly throughput</h2>
        <div className="filters">
          <Field id="r-study" label="Study">
            {(control) => (
              <select {...control} value={study} onChange={(e) => setStudy(e.target.value)}>
                <option value="">All studies</option>
                {codes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            )}
          </Field>
        </div>
        <QueryBoundary query={throughput} what="Loading the report">
          {(rows) => (
            <>
              <ThroughputChart
                data={buildThroughput(
                  rows,
                  codes.length ? codes : [...new Set(rows.map((r) => r.study_code))],
                )}
              />
              {rows.length > 0 && (
                <ScrollTable label="Totals per study">
                  <table className="data">
                    <caption className="sr-only">Totals per study</caption>
                    <thead>
                      <tr>
                        <th scope="col">Study</th>
                        <th scope="col" className="num">
                          Sessions completed
                        </th>
                        <th scope="col" className="num">
                          Sessions missed
                        </th>
                        <th scope="col" className="num">
                          Recordings
                        </th>
                        <th scope="col" className="num">
                          Hours recorded
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {totalsByStudy(rows).map(([code, t]) => (
                        <tr key={code}>
                          <th scope="row">
                            <Link to={`/studies/${code}`}>{code}</Link>
                          </th>
                          <td className="num">{formatNumber(t.completed)}</td>
                          <td className="num">{formatNumber(t.missed)}</td>
                          <td className="num">{formatNumber(t.recordings)}</td>
                          <td className="num">{formatNumber(t.hours, 1)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollTable>
              )}
            </>
          )}
        </QueryBoundary>
      </section>

      <section aria-labelledby="uncalibrated">
        <h2 id="uncalibrated">Recordings made on days no calibration covered</h2>
        <p className="small muted">
          A device is listed when it made recordings on days that no passed calibration of it covered.
        </p>
        <QueryBoundary query={uncalibrated} what="Loading the report">
          {(rows) =>
            rows.length === 0 ? (
              <EmptyState>Every recording was made with a calibrated device.</EmptyState>
            ) : (
              <ScrollTable label="Uncalibrated recordings">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">Device</th>
                      <th scope="col">Kind</th>
                      <th scope="col" className="num">
                        Recordings
                      </th>
                      <th scope="col">First day</th>
                      <th scope="col">Last day</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((r) => (
                      <tr key={r.device_id}>
                        <th scope="row">
                          <Link to={`/devices/${r.device_id}`}>{r.serial_no}</Link>
                        </th>
                        <td>{DEVICE_KIND[r.kind]}</td>
                        <td className="num">{formatNumber(r.recordings)}</td>
                        <td>{r.first_day}</td>
                        <td>{r.last_day}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            )
          }
        </QueryBoundary>
      </section>
    </>
  );
}
