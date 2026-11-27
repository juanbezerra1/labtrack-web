import type {
  CalibrationStatus,
  DeviceKind,
  GroupLabel,
  Modality,
  ProgressState,
  Qc,
  SessionStatus,
} from "../api/types";

export function formatBytes(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  const units = ["kB", "MB", "GB", "TB"];
  let value = bytes;
  let unit = -1;
  do {
    value /= 1000;
    unit += 1;
  } while (value >= 1000 && unit < units.length - 1);
  return `${value >= 100 ? value.toFixed(0) : value.toFixed(1)} ${units[unit]}`;
}

/** 352 => "5 min 52 s" ; 45 => "45 s" ; 3700 => "1 h 1 min" */
export function formatDuration(seconds: number): string {
  const total = Math.round(seconds);
  if (total < 60) return `${total} s`;
  if (total < 3600) {
    const s = total % 60;
    return s ? `${Math.floor(total / 60)} min ${s} s` : `${Math.floor(total / 60)} min`;
  }
  const m = Math.floor((total % 3600) / 60);
  return m ? `${Math.floor(total / 3600)} h ${m} min` : `${Math.floor(total / 3600)} h`;
}

export function formatNumber(value: number, digits = 0): string {
  return value.toLocaleString("en-US", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function plural(count: number, one: string, many = `${one}s`): string {
  return `${formatNumber(count)} ${count === 1 ? one : many}`;
}

/** A device somebody has to calibrate: its calibration ran out, or it never had one. (Due soon is not late yet.) */
export function needsCalibration(status: CalibrationStatus): boolean {
  return status === "overdue" || status === "never_calibrated";
}

/**
 * How late a device's calibration is, said only when the device is overdue. The API reports the gap for a retired
 * device too (its last calibration ran out long ago), but nobody is waiting on a retired device.
 */
export function lateness(status: CalibrationStatus, daysOverdue: number): string | undefined {
  return status === "overdue" && daysOverdue > 0 ? `${plural(daysOverdue, "day")} late` : undefined;
}

export function shortHash(hash: string): string {
  return hash.length > 16 ? `${hash.slice(0, 8)}…${hash.slice(-8)}` : hash;
}

export const SESSION_STATUS: Record<SessionStatus, string> = {
  scheduled: "Scheduled",
  completed: "Completed",
  cancelled: "Cancelled",
  no_show: "No-show",
};

export const PROGRESS: Record<ProgressState, string> = {
  not_started: "Not started",
  in_progress: "In progress",
  finished: "Finished",
  withdrawn: "Withdrawn",
};

export const CALIBRATION: Record<CalibrationStatus, string> = {
  ok: "Calibrated",
  due_soon: "Due soon",
  overdue: "Overdue",
  never_calibrated: "Never calibrated",
  retired: "Retired",
};

export const DEVICE_KIND: Record<DeviceKind, string> = {
  emg_amplifier: "EMG amplifier",
  eeg_amplifier: "EEG amplifier",
  dynamometer: "Dynamometer",
  stimulator: "Stimulator",
};

export const MODALITY: Record<Modality, string> = { emg: "EMG", eeg: "EEG", force: "Force" };

export const QC: Record<Qc, string> = {
  pending: "Pending",
  passed: "Passed",
  flagged: "Flagged",
  rejected: "Rejected",
};

export const GROUP: Record<GroupLabel, string> = { control: "Control", intervention: "Intervention" };
