import type { components } from "./schema";

type Schemas = components["schemas"];

export type Health = Schemas["Health"];
export type Study = Schemas["StudyOut"];
export type Progress = Schemas["ProgressOut"];
export type Participant = Schemas["ParticipantOut"];
export type ParticipantDetail = Schemas["ParticipantDetail"];
export type Researcher = Schemas["ResearcherOut"];
export type SessionRow = Schemas["SessionRow"];
export type SessionDetail = Schemas["SessionDetail"];
export type SessionIn = Schemas["SessionIn"];
export type RecordingRow = Schemas["RecordingRow"];
export type RecordingDetail = Schemas["RecordingDetail"];
export type Trial = Schemas["TrialOut"];
export type FeatureValue = Schemas["FeatureValue"];
export type DeviceStatus = Schemas["DeviceStatus"];
export type DeviceDetail = Schemas["DeviceDetail"];
export type DeviceList = Schemas["DeviceList"];
export type Throughput = Schemas["ThroughputRow"];
export type Uncalibrated = Schemas["UncalibratedRow"];

export type SessionStatus = SessionRow["status"];
export type ProgressState = Progress["progress"];
export type CalibrationStatus = DeviceStatus["calibration_status"];
export type DeviceKind = DeviceStatus["kind"];
export type Modality = RecordingRow["modality"];
export type Qc = RecordingRow["qc"];
export type GroupLabel = Progress["group_label"];

/** What every list of the API answers: the items, and the cursor of the next page (null or absent on the last). */
export interface Page<T> {
  items: T[];
  next_cursor?: string | null;
}

/** What a key may do. "unknown" when the probe could not tell, so the server decides. */
export type Scope = "read" | "write" | "unknown";
