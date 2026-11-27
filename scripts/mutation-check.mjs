// Break labtrack-web in one small way at a time and check that the tests notice.
//
//   npm run mutation-check                    every mutation, one after the other (a few minutes)
//   npm run mutation-check -- clock cursor    only the mutations whose name contains one of these words
//   npm run mutation-check -- --list          the names, and nothing else
//
// The project is copied to a temporary folder and the copy is the one that gets broken, so your files are never
// touched. It needs what the tests need: run `npm ci` first.
//
// A test suite that passes proves little until you have seen it fail. Each mutation below is a plausible mistake (a day
// taken in UTC, a read key that may cancel a session, a cursor that is dropped...). The test file named next to it must
// fail. If it does not, the script says SURVIVED and exits with 1: either the tests miss something, or the mutation is
// harmless and should go.
//
// tests/scripts.test.ts fails when the line that a mutation breaks is no longer in the code exactly once, so a refactor
// cannot quietly turn this check into a check of nothing.
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

// from the path, not from `new URL(...)`: a test in jsdom has a `URL` of its own, which Node's functions refuse
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/**
 * @typedef {object} Mutation
 * @property {string} name what goes wrong, in a few words
 * @property {string} file the file that is broken, from the root of the project
 * @property {string} before the text to break; it must be in the file exactly once
 * @property {string} after what it becomes
 * @property {string[]} tests the test files that must notice it (it is enough that one of them fails)
 */

/** @type {Mutation[]} */
export const MUTATIONS = [
  {
    name: "no second look at the clock change",
    file: "src/lib/time.ts",
    before: "const offset = offsetMinutesAt(guess - firstTry * 60000);",
    after: "const offset = firstTry;",
    tests: ["tests/time.test.ts"],
  },
  {
    name: "lab day taken in UTC",
    file: "src/lib/time.ts",
    before:
      "const wall = wallOf(new Date(instant).getTime());\n  return `${pad(wall.year, 4)}-${pad(wall.month)}-${pad(wall.day)}`;",
    after: "return new Date(instant).toISOString().slice(0, 10);",
    tests: ["tests/time.test.ts"],
  },
  {
    name: "31 February accepted by the next-day filter",
    file: "src/lib/time.ts",
    before: " || startOfLabDay(day) === null",
    after: "",
    tests: ["tests/filters.test.ts"],
  },
  {
    name: "31 February accepted by the form",
    file: "src/lib/time.ts",
    before: "if (new Date(guess).getUTCMonth() !== month - 1) return null;",
    after: "",
    tests: ["tests/scheduleForm.test.ts"],
  },
  {
    name: "the 'to' day is inclusive",
    file: "src/lib/filters.ts",
    before: "search.to ? startOfNextLabDay(search.to)",
    after: "search.to ? startOfLabDay(search.to)",
    tests: ["tests/filters.test.ts"],
  },
  {
    name: "a 'to' before the 'from' is accepted",
    file: "src/lib/filters.ts",
    before: "search.to < search.from",
    after: "search.to > search.from",
    tests: ["tests/filters.test.ts"],
  },
  {
    name: "never calibrated does not need calibration",
    file: "src/lib/format.ts",
    before: 'return status === "overdue" || status === "never_calibrated";',
    after: 'return status === "overdue";',
    tests: ["tests/format.test.ts"],
  },
  {
    name: "a retired device is late",
    file: "src/lib/format.ts",
    before: 'status === "overdue" && daysOverdue > 0',
    after: "daysOverdue > 0",
    tests: ["tests/format.test.ts"],
  },
  {
    name: "the key goes in the wrong header",
    file: "src/api/client.ts",
    before: 'headers: { "X-API-Key": connection.apiKey },',
    after: "headers: { Authorization: connection.apiKey },",
    tests: ["tests/client.test.ts"],
  },
  {
    name: "a network failure shows as an API error",
    file: "src/api/client.ts",
    before: "throw new NetworkError(baseUrl, { cause });",
    after: "throw new ApiError(toProblem(undefined, 0));",
    tests: ["tests/client.test.ts"],
  },
  {
    name: "a read key is taken for a write key",
    file: "src/api/client.ts",
    before: 'if (error.code === "read-only-key") return "read";',
    after: 'if (error.code === "read-only-key") return "write";',
    tests: ["tests/client.test.ts"],
  },
  {
    name: "a bad key is taken for unknown",
    file: "src/api/client.ts",
    before: "if (error.status === 401) throw error;",
    after: "",
    tests: ["tests/client.test.ts"],
  },
  {
    name: "the probe touches session 1",
    file: "src/api/client.ts",
    before: "const NO_SUCH_SESSION = Number.MAX_SAFE_INTEGER;",
    after: "const NO_SUCH_SESSION = 1;",
    tests: ["tests/client.test.ts"],
  },
  {
    name: "the type of a problem is not shortened",
    file: "src/api/problem.ts",
    before: "problem.type.startsWith(PROBLEM_PREFIX)",
    after: "false",
    tests: ["tests/problem.test.ts"],
  },
  {
    name: "no next page",
    file: "src/api/hooks.ts",
    before: "last.next_cursor ?? undefined",
    after: "undefined",
    tests: ["tests/participants.test.tsx"],
  },
  {
    name: "the scope is asked again after a reload",
    file: "src/connection/ConnectionContext.tsx",
    before: "knownScope ?? (await api.probeScope())",
    after: "await api.probeScope()",
    tests: ["tests/connection.test.tsx"],
  },
  {
    name: "a read key may cancel a session",
    file: "src/pages/Session.tsx",
    before: 'if (scope === "read") {',
    after: "if (false) {",
    tests: ["tests/session.test.tsx"],
  },
  {
    name: "a read key may change the QC",
    file: "src/pages/Recording.tsx",
    before: 'disabled={scope === "read" || setQc.isPending',
    after: "disabled={setQc.isPending",
    tests: ["tests/recording.test.tsx"],
  },
  {
    name: "a read key may fill in the form",
    file: "src/pages/ScheduleSession.tsx",
    before: 'const read = scope === "read";',
    after: "const read = false;",
    tests: ["tests/schedule.test.tsx"],
  },
  {
    name: "a researcher who did not work that day stays picked",
    file: "src/pages/ScheduleSession.tsx",
    before:
      'researchers.data?.some((r) => String(r.researcher_id) === form.researcher)\n    ? form.researcher\n    : "";',
    after: "form.researcher;",
    tests: ["tests/schedule.test.tsx"],
  },
  {
    name: "a session may end when it starts",
    file: "src/lib/scheduleForm.ts",
    before: "Date.parse(endsAt) <= Date.parse(startsAt)",
    after: "Date.parse(endsAt) < Date.parse(startsAt)",
    tests: ["tests/scheduleForm.test.ts"],
  },
  {
    name: "codes are not put in capitals",
    file: "src/lib/scheduleForm.ts",
    before: "const participant = form.participant.trim().toUpperCase();",
    after: "const participant = form.participant.trim();",
    tests: ["tests/scheduleForm.test.ts"],
  },
  {
    name: "the withdrawn filter is inverted",
    file: "src/pages/Participants.tsx",
    before: 'withdrawn: show === "all" ? undefined : show === "withdrawn"',
    after: 'withdrawn: show === "all" ? undefined : show !== "withdrawn"',
    tests: ["tests/participants.test.tsx"],
  },
  {
    name: "the overview tile leads to every device",
    file: "src/pages/Overview.tsx",
    before: '<Link to="/devices?status=needs_calibration">',
    after: '<Link to="/devices">',
    tests: ["tests/overview.test.tsx"],
  },
  {
    name: "the anchor of the reports is not scrolled to",
    file: "src/pages/Reports.tsx",
    before: "if (hash.length > 1)",
    after: "if (false)",
    tests: ["tests/reports.test.tsx"],
  },
  {
    name: "a ninth study gets a hue of its own",
    file: "src/lib/throughput.ts",
    before: "index === -1 || index >= MAX_SERIES ? MAX_SERIES : index",
    after: "index === -1 ? MAX_SERIES : index",
    tests: ["tests/throughput.test.ts"],
  },
];

/**
 * What is wrong with a list of mutations: a line that is gone or is there twice, a test that does not exist, two
 * mutations with one name. Empty when the list is sound.
 * @param {string} [root]
 * @param {readonly Mutation[]} [mutations]
 * @returns {string[]}
 */
export function problemsWithTheList(root = ROOT, mutations = MUTATIONS) {
  const problems = [];
  const names = new Set();
  for (const mutation of mutations) {
    const { name, file, before, after, tests } = mutation;
    if (names.has(name)) problems.push(`two mutations are called "${name}"`);
    names.add(name);
    if (before === after) problems.push(`"${name}" changes nothing`);
    if (tests.length === 0) problems.push(`"${name}" names no test that should fail`);
    for (const test of tests) {
      if (!existsSync(join(root, test))) problems.push(`"${name}" names ${test}, which does not exist`);
    }
    if (!existsSync(join(root, file))) {
      problems.push(`"${name}" breaks ${file}, which does not exist`);
      continue;
    }
    const times = readFileSync(join(root, file), "utf8").split(before).length - 1;
    if (times !== 1) problems.push(`"${name}": the text to break is in ${file} ${times} times, not once`);
  }
  return problems;
}

/** The text without the codes that make it coloured, in case something in the environment asked for colours anyway. */
const withoutColours = (text) => text.replace(new RegExp(`${String.fromCharCode(27)}\\[[0-9;]*m`, "g"), "");

/** The project without what is built or installed, with the installed packages linked in. */
function copyProject(destination) {
  cpSync(ROOT, destination, {
    recursive: true,
    filter: (source) =>
      !/(^|[\\/])(node_modules|dist|coverage|\.git|\.vite)([\\/]|$)/.test(relative(ROOT, source)),
  });
  // "junction" is what Windows allows without special rights; elsewhere the argument is ignored
  symlinkSync(join(ROOT, "node_modules"), join(destination, "node_modules"), "junction");
}

/**
 * The packages are linked into the copy, not copied, so the link goes first: nothing that removes the rest can follow
 * it into the real ones. If it cannot be taken away, the copy stays where it is and the person is told.
 * @param {string} folder
 * @param {string} copy
 */
function removeCopy(folder, copy) {
  const link = join(copy, "node_modules");
  try {
    unlinkSync(link);
  } catch (error) {
    if (existsSync(link)) {
      const why = error instanceof Error ? error.message : String(error);
      console.error(
        `Could not remove the link ${link} (${why}). Delete ${folder} by hand; do not recurse into the link.`,
      );
      return;
    }
  }
  rmSync(folder, { recursive: true, force: true });
}

/**
 * @param {string[]} argv
 * @param {readonly Mutation[]} [mutations]
 * @returns {number} the exit code: 0 when every mutation was noticed, 1 when one was not, 2 when it could not start
 */
export function main(argv, mutations = MUTATIONS) {
  if (argv.includes("--list")) {
    for (const mutation of mutations) console.log(mutation.name);
    return 0;
  }
  const words = argv.map((word) => word.toLowerCase());
  const chosen =
    words.length === 0
      ? mutations
      : mutations.filter((m) => words.some((word) => m.name.toLowerCase().includes(word)));
  if (chosen.length === 0) {
    console.error(`No mutation has any of these words in its name: ${argv.join(", ")}`);
    return 2;
  }
  const problems = problemsWithTheList(ROOT, mutations);
  if (problems.length > 0) {
    console.error(`The list of mutations is not sound:\n  ${problems.join("\n  ")}`);
    return 2;
  }
  if (!existsSync(join(ROOT, "node_modules", "vitest"))) {
    console.error("The tests need their packages: run `npm ci` first.");
    return 2;
  }

  const folder = mkdtempSync(join(tmpdir(), "labtrack-web-mutation-"));
  const copy = join(folder, "labtrack-web");
  const vitest = join(copy, "node_modules", "vitest", "vitest.mjs");
  // a run of vitest that is started by a test of vitest must not take itself for one of its workers; and no colours
  // (FORCE_COLOR=0 would not do it: any text in it, "0" too, means "yes")
  const env = Object.fromEntries(
    Object.entries(process.env).filter(([key]) => !key.startsWith("VITEST") && key !== "FORCE_COLOR"),
  );
  const started = Date.now();
  let missed = 0;
  try {
    copyProject(copy);
    console.log(`Breaking a copy of the project in ${chosen.length} way${chosen.length === 1 ? "" : "s"}.`);
    chosen.forEach((mutation, index) => {
      const path = join(copy, mutation.file);
      const original = readFileSync(path, "utf8");
      const label = `${String(index + 1).padStart(2)}/${chosen.length}`;
      let run;
      try {
        writeFileSync(
          path,
          original.replace(mutation.before, () => mutation.after),
        );
        run = spawnSync(process.execPath, [vitest, "run", "--bail", "1", ...mutation.tests], {
          cwd: copy,
          encoding: "utf8",
          env: { ...env, NO_COLOR: "1" },
          timeout: 300_000,
        });
      } finally {
        writeFileSync(path, original);
      }
      const output = withoutColours(`${run.stdout}\n${run.stderr}`);
      const failed = /^ FAIL +(.+)$/m.exec(output)?.[1]?.trim();
      if (run.status === 0) {
        missed += 1;
        console.log(`${label}  SURVIVED  ${mutation.name}`);
      } else if (failed === undefined) {
        // the tests did not fail: they did not run
        missed += 1;
        console.log(
          `${label}  BROKEN    ${mutation.name}\n${output.trim().split("\n").slice(-12).join("\n")}`,
        );
      } else {
        const test = failed.length > 110 ? `${failed.slice(0, 107)}...` : failed;
        console.log(`${label}  caught    ${mutation.name}  ->  ${test}`);
      }
    });
  } finally {
    removeCopy(folder, copy);
  }
  const seconds = Math.round((Date.now() - started) / 1000);
  console.log(`\n${chosen.length - missed} of ${chosen.length} mutations were caught in ${seconds} s.`);
  return missed === 0 ? 0 : 1;
}

/** Was this file started with `node scripts/mutation-check.mjs`, and not imported by a test? (Links in the path count.) */
function isTheScriptThatWasRun() {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isTheScriptThatWasRun()) {
  process.exitCode = main(process.argv.slice(2));
}
