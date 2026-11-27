// Records real answers of a running labtrack-api into tests/fixtures, so the tests of this app run on what the API
// really says, not on what someone typed from memory. The data is synthetic (labtrack-db's "small" seed).
//
//   LABTRACK_API_URL=http://127.0.0.1:8000 LABTRACK_READ_KEY=... LABTRACK_WRITE_KEY=... npm run fixtures
//
// Nothing here changes data: the calls that need a write key are all refused by the API (409, 404, 422).
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const base = (process.env.LABTRACK_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
const readKey = process.env.LABTRACK_READ_KEY;
const writeKey = process.env.LABTRACK_WRITE_KEY;
if (!readKey || !writeKey) {
  console.error("Set LABTRACK_READ_KEY and LABTRACK_WRITE_KEY (a read key and a write key of the API).");
  process.exit(2);
}
const out = fileURLToPath(new URL("../tests/fixtures/", import.meta.url));
await mkdir(out, { recursive: true });

async function call(method, path, { key = readKey, body } = {}) {
  const response = await fetch(base + path, {
    method,
    headers: { "X-API-Key": key, ...(body ? { "content-type": "application/json" } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, json: await response.json() };
}

async function save(name, result, expected) {
  if (result.status !== expected) throw new Error(`${name}: expected ${expected}, got ${result.status}`);
  await writeFile(out + name + ".json", JSON.stringify(result.json, null, 2) + "\n");
  console.log(`  ${name}.json`);
}

const get = (path) => call("GET", path);

await save("health", await get("/health"), 200);
await save("studies", await get("/studies"), 200);
await save("study-emg-03", await get("/studies/EMG-03"), 200);

const sp1 = await get("/studies/EMG-03/participants?limit=3");
await save("study-participants-page1", sp1, 200);
await save(
  "study-participants-page2",
  await get(`/studies/EMG-03/participants?limit=3&cursor=${sp1.json.next_cursor}`),
  200,
);

const pa1 = await get("/participants?limit=3");
await save("participants-page1", pa1, 200);
await save("participants-page2", await get(`/participants?limit=3&cursor=${pa1.json.next_cursor}`), 200);
await save("participant-p0010", await get("/participants/P0010"), 200);
await save("researchers", await get("/researchers?limit=200"), 200);

const s1 = await get("/sessions?limit=4");
await save("sessions-page1", s1, 200);
await save("sessions-page2", await get(`/sessions?limit=4&cursor=${s1.json.next_cursor}`), 200);
await save("sessions-completed", await get("/sessions?status=completed&limit=4"), 200);
await save("session-scheduled", await get(`/sessions/${s1.json.items[0].session_id}`), 200);
const done = await get("/sessions?status=completed&limit=1");
const doneId = done.json.items[0].session_id;
const doneDetail = await get(`/sessions/${doneId}`);
await save("session-completed", doneDetail, 200);

const recordingId = doneDetail.json.recordings[0].recording_id;
await save("recording", await get(`/recordings/${recordingId}`), 200);
const t1 = await get(`/recordings/${recordingId}/trials?limit=3`);
await save("trials-page1", t1, 200);
await save(
  "trials-page2",
  await get(`/recordings/${recordingId}/trials?limit=3&cursor=${t1.json.next_cursor}`),
  200,
);
await save(
  "trials-features",
  await get(`/recordings/${recordingId}/trials?limit=2&include_features=true`),
  200,
);

await save("devices", await get("/devices"), 200);
await save("device-detail", await get("/devices/2"), 200);
await save("throughput", await get("/reports/monthly-throughput"), 200);
await save("uncalibrated", await get("/reports/uncalibrated-recordings"), 200);

// The ways the API says no. None of these changes anything.
await save("problem-invalid-api-key", await call("GET", "/studies", { key: "not-a-key-of-this-api" }), 401);
// the session number the app's scope probe uses (src/api/client.ts): Number.MAX_SAFE_INTEGER
const NO_SUCH_SESSION = Number.MAX_SAFE_INTEGER;
await save(
  "problem-read-only-key",
  await call("PATCH", `/sessions/${NO_SUCH_SESSION}`, { body: { status: "cancelled" } }),
  403,
);
await save(
  "problem-session-not-found",
  await call("PATCH", `/sessions/${NO_SUCH_SESSION}`, { key: writeKey, body: { status: "cancelled" } }),
  404,
);
await save(
  "problem-invalid-transition",
  await call("PATCH", `/sessions/${doneId}`, { key: writeKey, body: { status: "cancelled" } }),
  409,
);
await save(
  "problem-validation-error",
  await call("POST", "/sessions", {
    key: writeKey,
    body: {
      study_code: "EMG-03",
      participant_code: "X1",
      researcher_id: 1,
      visit_no: 0,
      room: "R5",
      starts_at: "2026-12-04T09:00:00",
      ends_at: "2026-12-04T08:00:00-03:00",
      device_ids: [],
    },
  }),
  422,
);
await save(
  "problem-visit-already-exists",
  await call("POST", "/sessions", {
    key: writeKey,
    body: {
      study_code: "EMG-03",
      participant_code: s1.json.items[0].participant_code,
      researcher_id: 2,
      visit_no: s1.json.items[0].visit_no,
      room: "R06",
      starts_at: "2026-12-09T09:00:00-03:00",
      ends_at: "2026-12-09T10:00:00-03:00",
      device_ids: [13],
    },
  }),
  409,
);
console.log("done");
