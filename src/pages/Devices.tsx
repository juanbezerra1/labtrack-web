import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router";
import { useDevice, useDevices } from "../api/hooks";
import type { CalibrationStatus, DeviceKind } from "../api/types";
import { Badge, EmptyState, Facts, Field, PageHeader, QueryBoundary, ScrollTable } from "../components/ui";
import { calibrationTone } from "../components/tones";
import { CALIBRATION, DEVICE_KIND, lateness, needsCalibration, plural } from "../lib/format";
import { DAY, DAY_ERROR } from "../lib/filters";
import { NotFoundPage } from "./NotFound";

/** Not a state of the API but what the overview counts: the devices that are overdue or were never calibrated. */
const NEEDS = "needs_calibration";
type StatusChoice = CalibrationStatus | typeof NEEDS | "";

const KINDS = Object.keys(DEVICE_KIND) as DeviceKind[];
const STATUSES: readonly Exclude<StatusChoice, "">[] = [
  NEEDS,
  ...(Object.keys(CALIBRATION) as CalibrationStatus[]),
];

/** What the address says, or nothing when it says something this page does not know. */
function oneOf<T extends string>(allowed: readonly T[], value: string | null): T | "" {
  return allowed.find((candidate) => candidate === value) ?? "";
}

export function DevicesPage() {
  const [params, setParams] = useSearchParams();
  const kind = oneOf(KINDS, params.get("kind"));
  const status = oneOf(STATUSES, params.get("status"));
  const asOfText = params.get("as_of") ?? "";
  const asOf = DAY.test(asOfText) ? asOfText : undefined;
  const [draftDay, setDraftDay] = useState(asOfText);
  const devices = useDevices({
    kind: kind || undefined,
    calibration_status: status === NEEDS || status === "" ? undefined : status,
    as_of: asOf,
  });

  function update(name: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(name, value);
    else next.delete(name);
    setParams(next);
  }

  return (
    <>
      <PageHeader
        title="Devices"
        subtitle="Amplifiers, dynamometers and stimulators, and whether a passed calibration covers them."
      />
      <div className="filters" role="search" aria-label="Filter the devices">
        <Field id="d-kind" label="Kind">
          {(control) => (
            <select {...control} value={kind} onChange={(e) => update("kind", e.target.value)}>
              <option value="">All kinds</option>
              {Object.entries(DEVICE_KIND).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field id="d-status" label="Calibration">
          {(control) => (
            <select {...control} value={status} onChange={(e) => update("status", e.target.value)}>
              <option value="">Any state</option>
              <option value={NEEDS}>Overdue or never calibrated</option>
              {Object.entries(CALIBRATION).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field
          id="d-asof"
          label="As of (day)"
          error={draftDay && !DAY.test(draftDay) ? DAY_ERROR : undefined}
          hint="Judge overdue and due soon on another day. Default: today."
        >
          {(control) => (
            <input
              {...control}
              value={draftDay}
              onChange={(e) => {
                setDraftDay(e.target.value);
                if (e.target.value === "" || DAY.test(e.target.value)) update("as_of", e.target.value);
              }}
              placeholder="YYYY-MM-DD"
              autoComplete="off"
            />
          )}
        </Field>
      </div>
      <QueryBoundary query={devices} what="Loading the devices">
        {({ items: all, as_of }) => {
          const items = status === NEEDS ? all.filter((d) => needsCalibration(d.calibration_status)) : all;
          return items.length === 0 ? (
            <EmptyState>No device matches these filters.</EmptyState>
          ) : (
            <>
              <p className="small muted">
                {plural(items.length, "device")}, judged as of {as_of}.
              </p>
              <ScrollTable label="Devices">
                <table className="data">
                  <thead>
                    <tr>
                      <th scope="col">Serial</th>
                      <th scope="col">Kind</th>
                      <th scope="col">Model</th>
                      <th scope="col">Home room</th>
                      <th scope="col">Last passed</th>
                      <th scope="col">Valid until</th>
                      <th scope="col">Calibration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((d) => (
                      <tr key={d.device_id}>
                        <th scope="row">
                          <Link to={`/devices/${d.device_id}`}>{d.serial_no}</Link>
                        </th>
                        <td>{DEVICE_KIND[d.kind]}</td>
                        <td>{d.model}</td>
                        <td>{d.home_room}</td>
                        <td>{d.last_passed_on ?? "—"}</td>
                        <td>{d.valid_until ?? "—"}</td>
                        <td>
                          <CalibrationCell status={d.calibration_status} daysOverdue={d.days_overdue} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ScrollTable>
            </>
          );
        }}
      </QueryBoundary>
    </>
  );
}

function CalibrationCell({ status, daysOverdue }: { status: CalibrationStatus; daysOverdue: number }) {
  const late = lateness(status, daysOverdue);
  return (
    <>
      <Badge tone={calibrationTone(status)}>{CALIBRATION[status]}</Badge>
      {late && <span className="muted"> {late}</span>}
    </>
  );
}

function overdueFact(status: CalibrationStatus, daysOverdue: number, asOf: string): string {
  if (status === "retired") return "does not apply: retired";
  return lateness(status, daysOverdue) ? `${daysOverdue} (as of ${asOf})` : `none (as of ${asOf})`;
}

export function DevicePage() {
  const raw = useParams().id ?? "";
  const id = /^[1-9]\d{0,9}$/.test(raw) ? Number(raw) : null;
  if (id === null) return <NotFoundPage what="device" />;
  return <DeviceView id={id} />;
}

function DeviceView({ id }: { id: number }) {
  const device = useDevice(id);
  return (
    <QueryBoundary query={device} what="Loading the device">
      {(d) => (
        <>
          <PageHeader
            title={d.serial_no}
            subtitle={`${DEVICE_KIND[d.kind]} · ${d.model}`}
            actions={
              <Badge tone={calibrationTone(d.calibration_status)}>{CALIBRATION[d.calibration_status]}</Badge>
            }
          />
          <Facts
            items={[
              ["Home room", d.home_room],
              ["Last passed", d.last_passed_on ?? "never"],
              ["Valid until", d.valid_until ?? "—"],
              ["Days overdue", overdueFact(d.calibration_status, d.days_overdue, d.as_of)],
            ]}
          />
          <h2>Calibrations</h2>
          {d.calibrations.length === 0 ? (
            <p className="empty">This device was never calibrated.</p>
          ) : (
            <ScrollTable label="Calibrations of this device">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">Performed</th>
                    <th scope="col">Valid until</th>
                    <th scope="col">Result</th>
                    <th scope="col">By</th>
                    <th scope="col">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {d.calibrations.map((c) => (
                    <tr key={c.calibration_id}>
                      <th scope="row">{c.performed_on}</th>
                      <td>{c.valid_until}</td>
                      <td>
                        {c.passed ? <Badge tone="good">Passed</Badge> : <Badge tone="bad">Failed</Badge>}
                      </td>
                      <td>{c.performed_by}</td>
                      <td className="wrap">{c.notes ?? "—"}</td>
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
