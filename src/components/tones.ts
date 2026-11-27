import type { CalibrationStatus, ProgressState, Qc, SessionStatus } from "../api/types";
import type { Tone } from "./ui";

const SESSION: Record<SessionStatus, Tone> = {
  scheduled: "info",
  completed: "good",
  cancelled: "neutral",
  no_show: "warn",
};
const CALIBRATION: Record<CalibrationStatus, Tone> = {
  ok: "good",
  due_soon: "warn",
  overdue: "bad",
  never_calibrated: "bad",
  retired: "neutral",
};
const QC: Record<Qc, Tone> = { pending: "neutral", passed: "good", flagged: "warn", rejected: "bad" };
const PROGRESS: Record<ProgressState, Tone> = {
  not_started: "neutral",
  in_progress: "info",
  finished: "good",
  withdrawn: "warn",
};

export const sessionTone = (status: SessionStatus): Tone => SESSION[status];
export const calibrationTone = (status: CalibrationStatus): Tone => CALIBRATION[status];
export const qcTone = (qc: Qc): Tone => QC[qc];
export const progressTone = (progress: ProgressState): Tone => PROGRESS[progress];
