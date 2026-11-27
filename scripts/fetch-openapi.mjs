// Saves the OpenAPI document of a running labtrack-api as openapi/openapi.json, which the types of this app are
// generated from. The API does not ask for a key to serve it.
//
//   LABTRACK_API_URL=http://127.0.0.1:8000 npm run api:update      (this, then `npm run api:types`)
//   node scripts/fetch-openapi.mjs --out somewhere.json            (write it somewhere else, to look at it)
import { writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { prettyJson } from "./prettyJson.mjs";

const base = (process.env.LABTRACK_API_URL ?? "http://127.0.0.1:8000").replace(/\/+$/, "");
const outIndex = process.argv.indexOf("--out");
const target =
  outIndex === -1
    ? fileURLToPath(new URL("../openapi/openapi.json", import.meta.url))
    : (process.argv[outIndex + 1] ?? "");
if (!target) {
  console.error("--out needs a file name.");
  process.exit(2);
}

let response;
try {
  response = await fetch(`${base}/openapi.json`);
} catch (error) {
  console.error(
    `Could not reach the API at ${base}: ${error instanceof Error ? error.message : String(error)}`,
  );
  process.exit(1);
}
if (!response.ok) {
  console.error(`${base}/openapi.json answered ${response.status}; is that the labtrack-api?`);
  process.exit(1);
}
const text = await response.text();
let document;
try {
  document = JSON.parse(text);
} catch {
  console.error(`${base}/openapi.json is not JSON.`);
  process.exit(1);
}
if (typeof document?.openapi !== "string" || typeof document.paths !== "object" || document.paths === null) {
  console.error(`${base}/openapi.json is not an OpenAPI document.`);
  process.exit(1);
}
await writeFile(target, prettyJson(text));
console.log(
  `${outIndex === -1 ? "openapi/openapi.json" : target}: ${Object.keys(document.paths).length} paths, from ${base}`,
);
