/**
 * The scripts of the project are code too, and the one that breaks the app on purpose is only worth something if it
 * really does: these tests run it, with a mutation that is caught, one that is not, and a list that is wrong, and run
 * the script that saves the OpenAPI document against a server of their own.
 */
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MUTATIONS, problemsWithTheList, type Mutation } from "../scripts/mutation-check.mjs";
import { prettyJson } from "../scripts/prettyJson.mjs";

const ROOT = join(import.meta.dirname, "..");
const SNAPSHOT = readFileSync(join(ROOT, "openapi", "openapi.json"), "utf8");
const PATHS = Object.keys((JSON.parse(SNAPSHOT) as { paths: object }).paths).length;
const execFileAsync = promisify(execFile);

interface Outcome {
  code: number;
  stdout: string;
  stderr: string;
}

/** Runs a program and says how it ended; a program that fails is not an exception here, it is the thing to look at. */
async function run(args: string[], env: Record<string, string> = {}): Promise<Outcome> {
  try {
    const { stdout, stderr } = await execFileAsync(process.execPath, args, {
      cwd: ROOT,
      env: { ...process.env, ...env },
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failure = error as { code?: unknown; stdout?: unknown; stderr?: unknown };
    return {
      code: typeof failure.code === "number" ? failure.code : -1,
      stdout: typeof failure.stdout === "string" ? failure.stdout : "",
      stderr: typeof failure.stderr === "string" ? failure.stderr : "",
    };
  }
}

/** Calls `main` of the mutation script with a list of mutations of the test's own, in a process of its own. */
async function runMain(argv: string[], mutations?: Mutation[]): Promise<Outcome> {
  const folder = mkdtempSync(join(tmpdir(), "labtrack-web-test-"));
  try {
    const wrapper = join(folder, "run.mjs");
    const script = pathToFileURL(join(ROOT, "scripts", "mutation-check.mjs")).href;
    writeFileSync(
      wrapper,
      [
        `import { main } from ${JSON.stringify(script)};`,
        `process.exitCode = main(${JSON.stringify(argv)}, ${mutations ? JSON.stringify(mutations) : "undefined"});`,
      ].join("\n"),
    );
    return await run([wrapper]);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

/** Every file of the project that is not installed or built, with a hash of what is in it. */
function fingerprint(directory = ROOT): Record<string, string> {
  const found: Record<string, string> = {};
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", ".vite", "coverage"].includes(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) Object.assign(found, fingerprint(path));
    else found[relative(ROOT, path)] = createHash("sha1").update(readFileSync(path)).digest("hex");
  }
  return found;
}

/** A real mutation, to build lists from. */
function firstMutation(): Mutation {
  const first = MUTATIONS[0];
  if (!first) throw new Error("the list of mutations is empty");
  return first;
}

const leftovers = (): string[] =>
  readdirSync(tmpdir()).filter((name) => name.startsWith("labtrack-web-mutation-"));

describe("scripts/mutation-check.mjs: the list", () => {
  it("is sound: every line it breaks is in its file once, and every test it names exists", () => {
    expect(problemsWithTheList()).toEqual([]);
  });

  it("breaks the code of the app, never a test", () => {
    for (const mutation of MUTATIONS) expect(mutation.file).toMatch(/^src\//);
  });

  describe("says what is wrong with a list", () => {
    const root = mkdtempSync(join(tmpdir(), "labtrack-web-list-"));
    const sound: Mutation = {
      name: "x",
      file: "a.ts",
      before: "one",
      after: "uno",
      tests: ["tests/a.test.ts"],
    };

    beforeAll(() => {
      writeFileSync(join(root, "a.ts"), "one two two");
      mkdirSync(join(root, "tests"));
      writeFileSync(join(root, "tests", "a.test.ts"), "");
    });
    afterAll(() => {
      rmSync(root, { recursive: true, force: true });
    });

    it("finds nothing wrong with a sound one", () => {
      expect(problemsWithTheList(root, [sound])).toEqual([]);
    });

    it.each<[string, Partial<Mutation>, string]>([
      ["a mutation that changes nothing", { after: "one" }, `"x" changes nothing`],
      ["no test that must notice it", { tests: [] }, `"x" names no test that should fail`],
      [
        "a test that does not exist",
        { tests: ["tests/none.test.ts"] },
        `"x" names tests/none.test.ts, which does not exist`,
      ],
      ["a file that does not exist", { file: "missing.ts" }, `"x" breaks missing.ts, which does not exist`],
      [
        "a text that is there twice",
        { before: "two" },
        `"x": the text to break is in a.ts 2 times, not once`,
      ],
      [
        "a text that is not there",
        { before: "three" },
        `"x": the text to break is in a.ts 0 times, not once`,
      ],
    ])("finds %s", (_what, change, problem) => {
      expect(problemsWithTheList(root, [{ ...sound, ...change }])).toEqual([problem]);
    });

    it("finds two mutations with one name", () => {
      expect(problemsWithTheList(root, [sound, sound])).toEqual([`two mutations are called "x"`]);
    });
  });
});

describe("scripts/mutation-check.mjs: running it", () => {
  it("--list prints the names and nothing else", async () => {
    const outcome = await run(["scripts/mutation-check.mjs", "--list"]);
    expect(outcome.code).toBe(0);
    expect(outcome.stdout.trimEnd().split("\n")).toEqual(MUTATIONS.map((m) => m.name));
    expect(outcome.stderr).toBe("");
  });

  it("does not start when no mutation has the word, and says so", async () => {
    const outcome = await run(["scripts/mutation-check.mjs", "no-such-thing"]);
    expect(outcome.code).toBe(2);
    expect(outcome.stderr).toContain("No mutation has any of these words in its name: no-such-thing");
  });

  it("does not start with a list that is wrong, and does not touch anything", async () => {
    const before = fingerprint();
    const outcome = await runMain([], [{ ...firstMutation(), tests: ["tests/none.test.ts"] }]);
    expect(outcome.code).toBe(2);
    expect(outcome.stderr).toContain("The list of mutations is not sound");
    expect(outcome.stderr).toContain("tests/none.test.ts, which does not exist");
    expect(fingerprint()).toEqual(before);
  });

  it(
    "breaks a copy, sees the tests fail, and leaves the project as it was",
    { timeout: 180_000 },
    async () => {
      const before = fingerprint();
      const folders = leftovers();

      const outcome = await run(["scripts/mutation-check.mjs", "clock"]);

      expect(outcome.stderr).toBe("");
      expect(outcome.stdout).toContain("Breaking a copy of the project in 1 way.");
      expect(outcome.stdout).toMatch(
        / 1\/1 {2}caught {4}no second look at the clock change {2}-> {2}tests\/time\.test\.ts/,
      );
      expect(outcome.stdout).toMatch(/1 of 1 mutations were caught in \d+ s\./);
      expect(outcome.code).toBe(0);
      expect(fingerprint()).toEqual(before);
      expect(leftovers()).toEqual(folders);
    },
  );

  it(
    "says SURVIVED, and exits with 1, for a mutation that no test can notice",
    { timeout: 180_000 },
    async () => {
      const before = fingerprint();
      const harmless: Mutation = {
        name: "two spaces in the licence",
        file: "LICENSE",
        before: "MIT License",
        after: "MIT  License",
        tests: ["tests/time.test.ts"],
      };

      const outcome = await runMain([], [harmless]);

      expect(outcome.stdout).toMatch(/ 1\/1 {2}SURVIVED {2}two spaces in the licence/);
      expect(outcome.stdout).toMatch(/0 of 1 mutations were caught/);
      expect(outcome.code).toBe(1);
      expect(fingerprint()).toEqual(before);
    },
  );

  it(
    "says BROKEN, and exits with 1, when the test it names cannot run at all",
    { timeout: 180_000 },
    async () => {
      const dead: Mutation = {
        name: "a test that is not a test",
        file: "LICENSE",
        before: "MIT License",
        after: "MIT  License",
        tests: ["package.json"],
      };

      const outcome = await runMain([], [dead]);

      expect(outcome.stdout).toMatch(/ 1\/1 {2}BROKEN {4}a test that is not a test/);
      expect(outcome.code).toBe(1);
    },
  );
});

describe("scripts/fetch-openapi.mjs", () => {
  /** The document without its layout, as the API sends it: what is inside the strings stays as it is. */
  function compact(text: string): string {
    let out = "";
    let inString = false;
    let escaped = false;
    for (const char of text) {
      if (inString) {
        out += char;
        if (escaped) escaped = false;
        else if (char === "\\") escaped = true;
        else if (char === '"') inString = false;
      } else if (char === '"') {
        inString = true;
        out += char;
      } else if (!/\s/.test(char)) {
        out += char;
      }
    }
    return out;
  }

  interface Answer {
    status: number;
    type: string;
    body: string;
  }
  let answer: Answer;
  let server: Server;
  let base: string;
  let folder: string;

  beforeAll(async () => {
    folder = mkdtempSync(join(tmpdir(), "labtrack-web-fetch-"));
    server = createServer((request, response) => {
      response.writeHead(request.url === "/openapi.json" ? answer.status : 404, {
        "content-type": answer.type,
      });
      response.end(answer.body);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise((resolve) => server.close(resolve));
    rmSync(folder, { recursive: true, force: true });
  });

  const fetchIt = (out: string, api = base): Promise<Outcome> =>
    run(["scripts/fetch-openapi.mjs", "--out", out], { LABTRACK_API_URL: api });

  it("the test's own compacting loses nothing: the snapshot comes back from it exactly", () => {
    const flat = compact(SNAPSHOT);
    expect(flat).not.toBe(SNAPSHOT);
    expect(flat).not.toMatch(/\n/);
    expect(flat).toContain("9223372036854775807");
    expect(prettyJson(flat)).toBe(SNAPSHOT);
  });

  it("writes what the API serves, byte for byte as the snapshot that is committed", async () => {
    answer = { status: 200, type: "application/json", body: compact(SNAPSHOT) };
    const out = join(folder, "same.json");

    const outcome = await fetchIt(out);

    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toBe(`${out}: ${PATHS} paths, from ${base}\n`);
    expect(readFileSync(out, "utf8")).toBe(SNAPSHOT);
  });

  it("writes a document that has changed as it is, and counts its paths", async () => {
    const changed = JSON.parse(SNAPSHOT) as { paths: Record<string, unknown> };
    changed.paths["/a-new-path"] = {};
    answer = { status: 200, type: "application/json", body: JSON.stringify(changed) };
    const out = join(folder, "changed.json");

    const outcome = await fetchIt(out);

    expect(outcome.code).toBe(0);
    expect(outcome.stdout).toContain(`${PATHS + 1} paths`);
    expect(readFileSync(out, "utf8")).toContain('"/a-new-path": {}');
  });

  it.each<[string, Answer, string]>([
    ["a 404", { status: 404, type: "text/plain", body: "no" }, "answered 404; is that the labtrack-api?"],
    ["a page that is not JSON", { status: 200, type: "text/html", body: "<html>" }, "is not JSON."],
    [
      "JSON that is not an OpenAPI document",
      { status: 200, type: "application/json", body: '{"hello":"world"}' },
      "is not an OpenAPI document.",
    ],
    [
      "an OpenAPI document without paths",
      { status: 200, type: "application/json", body: '{"openapi":"3.1.0"}' },
      "is not an OpenAPI document.",
    ],
  ])("exits with 1, and writes nothing, for %s", async (name, given, message) => {
    answer = given;
    const out = join(folder, `failed-${name.replace(/\W+/g, "-")}.json`);

    const outcome = await fetchIt(out);

    expect(outcome.code).toBe(1);
    expect(outcome.stderr).toContain(message);
    expect(existsSync(out)).toBe(false);
  });

  it("exits with 1, and writes nothing, when nothing answers at all", async () => {
    const closed = createServer();
    await new Promise<void>((resolve) => closed.listen(0, "127.0.0.1", resolve));
    const port = (closed.address() as AddressInfo).port;
    await new Promise((resolve) => closed.close(resolve));
    const out = join(folder, "nobody.json");

    const outcome = await fetchIt(out, `http://127.0.0.1:${port}`);

    expect(outcome.code).toBe(1);
    expect(outcome.stderr).toContain(`Could not reach the API at http://127.0.0.1:${port}`);
    expect(existsSync(out)).toBe(false);
  });

  it("exits with 2 when --out has no file name, before it asks anyone anything", async () => {
    const outcome = await run(["scripts/fetch-openapi.mjs", "--out"], {
      LABTRACK_API_URL: "http://127.0.0.1:1",
    });
    expect(outcome.code).toBe(2);
    expect(outcome.stderr).toContain("--out needs a file name.");
  });
});
