/**
 * The documentation is part of the project, so it is tested like the rest: the numbers in the README are the numbers of
 * the code, every link and path points at something, every script that it names exists, and the two READMEs say the
 * same thing. A README that has drifted from the code is a bug that nobody reports.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import pkg from "../package.json";
import { MUTATIONS } from "../scripts/mutation-check.mjs";
import { declaredSchema, operations } from "./support/contract";

const ROOT = join(import.meta.dirname, "..");
const text = (path: string): string => readFileSync(join(ROOT, path), "utf8").replaceAll("\r\n", "\n");
/** The same, with every run of white space as one space: a sentence that is wrapped to another line is the same sentence. */
const flat = (path: string): string => text(path).replace(/\s+/g, " ");

const README = { en: "README.md", pt: "README.pt-BR.md" } as const;
const DOCS = [README.en, README.pt, "docs/design-notes.md"] as const;

/**
 * The owner that the documentation gives to the other repositories of the author. In the package it is a placeholder
 * that the publishing script replaces with the login of whoever publishes, so this file does not spell it: it reads
 * it from the link to the API, and the tests ask that it be one only.
 */
const OWNER = /github\.com\/([\w-]+)\/labtrack-api/.exec(text(README.en))?.[1] ?? "";

// ---- reading markdown, just enough

/** The row under the head of a table: `|---|---:|`. (`| | |` is a head that has nothing in it, not this.) */
const DELIMITER = /^\|(\s*:?-+:?\s*\|)+$/;

function withoutFences(markdown: string): string {
  return markdown.replace(/^```[^\n]*\n[\s\S]*?^```$/gm, "");
}

function fences(markdown: string): string[] {
  return [...markdown.matchAll(/^```[^\n]*\n([\s\S]*?)^```$/gm)].map((match) => match[1] ?? "");
}

function headings(markdown: string): string[] {
  return withoutFences(markdown)
    .split("\n")
    .filter((line) => /^#{1,6} /.test(line));
}

function linkTargets(markdown: string): string[] {
  return [...withoutFences(markdown).matchAll(/!?\[[^\]]*\]\(([^)\s]+)\)/g)].map((match) => match[1] ?? "");
}

function codeSpans(markdown: string): string[] {
  return [...withoutFences(markdown).matchAll(/`([^`\n]+)`/g)].map((match) => match[1] ?? "");
}

/** The rows of the first table under a heading, as lists of cells. */
function tableUnder(markdown: string, headingStart: string): string[][] {
  const lines = markdown.split("\n");
  const at = lines.findIndex((line) => line.startsWith(headingStart));
  expect(at, `a heading that starts with "${headingStart}"`).toBeGreaterThanOrEqual(0);
  const rows: string[][] = [];
  for (const line of lines.slice(at + 1)) {
    if (line.startsWith("## ") && rows.length > 0) break;
    if (!line.startsWith("|")) {
      if (rows.length > 0) break;
      continue;
    }
    if (DELIMITER.test(line)) continue;
    rows.push(
      line
        .slice(1, -1)
        .split("|")
        .map((cell) => cell.trim()),
    );
  }
  return rows.slice(1); // without the header row
}

// ---- what the code says

function usedOperations(): string[] {
  const source = text("src/api/client.ts");
  const found = new Set<string>();
  for (const match of source.matchAll(/client\.(GET|POST|PUT|PATCH|DELETE)\(\s*"([^"]+)"/g)) {
    found.add(`${match[1] ?? ""} ${match[2] ?? ""}`);
  }
  return [...found].sort();
}

function pages(): number {
  const routes = [...text("src/App.tsx").matchAll(/<Route (index|path="([^"]+)")/g)].map(
    (m) => m[2] ?? "index",
  );
  return routes.filter((route) => route !== "*" && route !== "/connect").length;
}

function files(directory = ROOT): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (["node_modules", "dist", ".git", ".vite", "coverage"].includes(entry.name)) continue;
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...files(path));
    else found.push(relative(ROOT, path).replaceAll("\\", "/"));
  }
  return found;
}

const NUMBER_WORDS: Record<"en" | "pt", string[]> = {
  en: [
    "zero",
    "one",
    "two",
    "three",
    "four",
    "five",
    "six",
    "seven",
    "eight",
    "nine",
    "ten",
    "eleven",
    "twelve",
    "thirteen",
  ],
  pt: [
    "zero",
    "um",
    "dois",
    "três",
    "quatro",
    "cinco",
    "seis",
    "sete",
    "oito",
    "nove",
    "dez",
    "onze",
    "doze",
    "treze",
  ],
};

const facts = {
  pages: pages(),
  used: usedOperations().length,
  all: operations().length,
  changing: usedOperations().filter((operation) => !operation.startsWith("GET ")).length,
  recorded: readdirSync(join(ROOT, "tests/fixtures")).filter((name) => name.endsWith(".json")).length,
  dependencies: Object.keys(pkg.dependencies).length,
  mutations: MUTATIONS.length,
  wrongInTheDocument: operations().filter(
    (operation) =>
      JSON.stringify(declaredSchema(operation.method, operation.path, 422)) ===
      JSON.stringify({ $ref: "#/components/schemas/HTTPValidationError" }),
  ).length,
};

describe("the numbers in the README are the numbers of the code", () => {
  it("knows what it counts", () => {
    expect(facts).toMatchObject({ pages: 11, used: 18, all: 23, changing: 3 });
  });

  it.each([README.en, README.pt])("%s: the table at a glance", (name) => {
    const rows = tableUnder(text(name), name === README.en ? "## At a glance" : "## Em resumo");
    const numbers = rows.flatMap((row) => (row[1] ?? "").match(/\d+/g) ?? []).map(Number);
    expect(numbers).toEqual([
      facts.pages,
      facts.used,
      facts.all,
      facts.changing,
      facts.recorded,
      facts.dependencies,
      facts.mutations,
    ]);
  });

  it.each([
    [README.en, /Every one of the (\d+) recorded answers/, facts.recorded],
    [README.en, /holds the (\d+) recorded answers/, facts.recorded],
    [README.en, /breaks the copy in (\d+) plausible ways/, facts.mutations],
    [README.en, /Breaks the code in (\d+) ways/, facts.mutations],
    [README.en, /caught (\d+) of \d+ \(in \d+ seconds/, facts.mutations],
    [README.en, /caught \d+ of (\d+) \(in \d+ seconds/, facts.mutations],
    [README.pt, /Cada uma das (\d+) respostas gravadas/, facts.recorded],
    [README.pt, /guarda as (\d+) respostas gravadas/, facts.recorded],
    [README.pt, /quebra a cópia de (\d+) jeitos plausíveis/, facts.mutations],
    [README.pt, /Quebra o código de (\d+) jeitos/, facts.mutations],
    [README.pt, /pegou (\d+) de \d+ \(em \d+ segundos/, facts.mutations],
    [README.pt, /pegou \d+ de (\d+) \(em \d+ segundos/, facts.mutations],
  ] as const)("%s says %s", (name, pattern, expected) => {
    const found = pattern.exec(flat(name));
    expect(found, `${name} has no sentence like ${String(pattern)}`).not.toBeNull();
    expect(Number(found?.[1])).toBe(expected);
  });

  it("counts in words the operations that the document gets wrong, and the ones that the screen does not have", () => {
    const left = facts.all - facts.used;
    const en = flat(README.en);
    expect(en).toMatch(
      new RegExp(`on ${NUMBER_WORDS.en[facts.wrongInTheDocument] ?? "?"} (routes|operations)`),
    );
    expect(en).toMatch(
      new RegExp(`\\*\\*${NUMBER_WORDS.en[left] ?? "?"} of the ${facts.all} operations`, "i"),
    );
    const pt = flat(README.pt);
    expect(pt).toMatch(
      new RegExp(`em ${NUMBER_WORDS.pt[facts.wrongInTheDocument] ?? "?"} (rotas|operações)`),
    );
    expect(pt).toMatch(new RegExp(`\\*\\*${NUMBER_WORDS.pt[left] ?? "?"} das ${facts.all} operações`, "i"));
  });

  it("uses only operations that the document of the API has", () => {
    const known = new Set(operations().map((operation) => `${operation.method} ${operation.path}`));
    expect(usedOperations().filter((operation) => !known.has(operation))).toEqual([]);
  });

  it("asks for the Node that jsdom asks for, says so, and CI runs the lines that it allows", () => {
    // the tests run in jsdom, so the Node of the project is the Node of jsdom: an upgrade that changes it fails here
    const jsdom = JSON.parse(readFileSync(join(ROOT, "node_modules", "jsdom", "package.json"), "utf8")) as {
      engines: { node: string };
    };
    expect(pkg.engines.node).toBe(jsdom.engines.node);

    // "^22.22.2 || ^24.15.0 || >=26.0.0": the READMEs name the lowest version of the first two lines
    const lowest = pkg.engines.node.split("||").map((clause) => clause.trim().replace(/^[\^>=]+/, ""));
    expect(lowest.length).toBeGreaterThanOrEqual(2);
    const asks = {
      [README.en]: /You need \[Node\.js\]\([^)]*\) (\d+\.\d+\.\d+) or newer \((\d+\.\d+) or newer/,
      [README.pt]:
        /Você precisa do \[Node\.js\]\([^)]*\) (\d+\.\d+\.\d+) ou mais novo \((\d+\.\d+) ou mais novo/,
    };
    for (const name of [README.en, README.pt]) {
      const found = asks[name].exec(flat(name));
      expect(found, `${name} says which Node is needed`).not.toBeNull();
      expect(found?.[1]).toBe(lowest[0]);
      expect(found?.[2]).toBe((lowest[1] ?? "?").replace(/\.0$/, ""));
    }

    // CI runs a Node of every line that is allowed, and the READMEs say which
    const workflow = text(".github/workflows/ci.yml");
    const majors = [...(/node: \[([^\]]+)\]/.exec(workflow)?.[1] ?? "").matchAll(/\d+/g)].map((m) => m[0]);
    expect(majors).toEqual(["22", "24", "26"]);
    const last = majors.at(-1) ?? "?";
    for (const name of [README.en, README.pt]) {
      expect(flat(name)).toMatch(new RegExp(`Node ${majors.slice(0, -1).join(", ")} (and|e) ${last}`));
    }

    expect(workflow).toContain("tz: [America/Sao_Paulo, UTC, Asia/Kolkata]");
    for (const name of [README.en, README.pt]) {
      for (const zone of ["America/Sao_Paulo", "UTC", "Asia/Kolkata"]) expect(text(name)).toContain(zone);
    }
    // a step, not a part of the name of another one: `npm run lint` is not `npm run lint:fix`
    for (const script of ["typecheck", "lint", "format:check", "build"]) {
      expect(workflow, `CI runs npm run ${script}`).toMatch(new RegExp(`run: npm run ${script}(?![\\w:-])`));
    }
    expect(workflow).toMatch(/run: npm test(?![\w:-])/);
  });
});

describe("every link and path of the documentation points at something", () => {
  const everyFile = new Set(files());
  const everyName = new Set([...everyFile].map((path) => path.split("/").pop()));
  // yours (.env.local), built (dist/), or in the repository of the API (its docker-compose.yml)
  const NOT_HERE = new Set([".env.local", "dist/", "docker-compose.yml"]);

  it.each(DOCS)("%s: the links", (name) => {
    const broken: string[] = [];
    for (const target of linkTargets(text(name))) {
      if (/^(mailto:|#)/.test(target)) continue;
      if (/^https?:\/\//.test(target)) {
        if (target.includes("github.com/") && !target.includes(`github.com/${OWNER}/`)) {
          broken.push(`${target} is a GitHub address of somebody else`);
        }
        continue;
      }
      const path = join(dirname(join(ROOT, name)), target.split("#")[0] ?? "");
      if (!existsSync(path)) broken.push(`${target} does not exist`);
    }
    expect(broken).toEqual([]);
  });

  it.each(DOCS)("%s: the files and folders in `code`", (name) => {
    const missing: string[] = [];
    for (const span of codeSpans(text(name))) {
      if (NOT_HERE.has(span)) continue;
      const inFolder = /^(src|tests|scripts|docs|openapi|public|\.github)\/[\w.\-/]*$/.test(span);
      const bare = /^[\w.-]+\.(ts|tsx|mjs|json|yml|css|html|svg|md)$/.test(span) || span === ".env.example";
      if (inFolder) {
        const path = span.replace(/\/$/, "");
        if (!existsSync(join(ROOT, path))) missing.push(span);
      } else if (bare && !everyName.has(span)) {
        missing.push(span);
      }
    }
    expect(missing).toEqual([]);
  });

  it.each(DOCS)("%s: the scripts that it names exist", (name) => {
    const markdown = text(name);
    const named = [...markdown.matchAll(/npm run ([\w:-]+)/g)].map((match) => match[1] ?? "");
    expect(named.filter((script) => !(script in pkg.scripts))).toEqual([]);
    if (/npm test\b/.test(markdown)) expect(pkg.scripts).toHaveProperty("test");
  });

  it("explains the scripts that matter", () => {
    for (const name of [README.en, README.pt]) {
      const markdown = text(name);
      for (const script of [
        "dev",
        "build",
        "preview",
        "test:live",
        "check",
        "api:types",
        "api:update",
        "fixtures",
        "mutation-check",
      ]) {
        expect(markdown, `${name} says what npm run ${script} does`).toContain(`npm run ${script}`);
      }
    }
  });

  it("names every variable of the environment, and every one of them is used", () => {
    const code = [
      "vite.config.ts",
      ".env.example",
      "src/env.d.ts",
      "src/pages/ConnectPage.tsx",
      "scripts/capture-fixtures.mjs",
      "scripts/fetch-openapi.mjs",
      "tests/live/contract.live.ts",
    ]
      .map(text)
      .join("\n");
    const OF_THE_API = new Set(["LABTRACK_API_KEYS"]);
    for (const name of [README.en, README.pt]) {
      for (const variable of new Set(text(name).match(/\b(?:VITE_)?LABTRACK_[A-Z_]+\b/g) ?? [])) {
        if (OF_THE_API.has(variable)) continue;
        expect(code, `${name} names ${variable}`).toContain(variable);
      }
    }
    for (const variable of text(".env.example").matchAll(/^(\w+)=/gm)) {
      expect(text(README.en), `the README names ${variable[1] ?? ""}`).toContain(variable[1] ?? "?");
    }
  });

  it("gives an example of API keys that the API would accept (name:scope:key, a key of 16 characters or more)", () => {
    // the rules are the ones of labtrack-api (settings.py: parse_keys, MIN_KEY_LENGTH)
    for (const name of [README.en, README.pt]) {
      const example = /LABTRACK_API_KEYS=([^\s`)]+)/.exec(flat(name))?.[1];
      expect(example, `${name} has an example of LABTRACK_API_KEYS`).toBeDefined();
      const entries = (example ?? "").split(",");
      expect(entries.length).toBeGreaterThanOrEqual(2);
      for (const entry of entries) {
        const [keyName = "", scope = "", key = ""] = entry.split(":");
        expect(keyName, entry).toMatch(/^[a-z0-9_-]{1,30}$/);
        expect(["read", "write"], entry).toContain(scope);
        expect(key.length, `${entry}: a key of 16 characters or more`).toBeGreaterThanOrEqual(16);
      }
      expect(entries.some((entry) => entry.split(":")[1] === "read")).toBe(true);
    }
  });

  it("lists in the layout every folder of the project that holds its work", () => {
    for (const name of [README.en, README.pt]) {
      const layout = tableUnder(
        text(name),
        name === README.en ? "## Repository layout" : "## Estrutura do repositório",
      )
        .map((row) => row[0] ?? "")
        .join(" ");
      for (const folder of [
        "src/api/",
        "src/connection/",
        "src/lib/",
        "src/pages/",
        "tests/",
        "scripts/",
        "docs/",
        "openapi/",
      ]) {
        expect(layout, `${name} lists ${folder}`).toContain(folder);
      }
    }
  });
});

describe("the two READMEs say the same thing", () => {
  const en = text(README.en);
  const pt = text(README.pt);

  it("have the same commands and outputs, to the letter", () => {
    expect(fences(pt)).toEqual(fences(en));
  });

  it("have the same shape: sections, tables, links and paths", () => {
    expect(headings(pt).map((line) => line.split(" ")[0])).toEqual(
      headings(en).map((line) => line.split(" ")[0]),
    );
    expect(
      linkTargets(pt)
        .filter((target) => !target.startsWith("README"))
        .sort(),
    ).toEqual(
      linkTargets(en)
        .filter((target) => !target.startsWith("README"))
        .sort(),
    );
    const paths = (markdown: string): string[] =>
      codeSpans(markdown)
        .filter((span) => /^[\w.\-/]+\.\w+$|\/$/.test(span))
        .sort();
    expect(paths(pt)).toEqual(paths(en));
    const tables = (markdown: string): number[][] =>
      withoutFences(markdown)
        .split("\n")
        .filter((line) => line.startsWith("|") && !DELIMITER.test(line))
        .map((line) => [line.split("|").length]);
    expect(tables(pt)).toEqual(tables(en));
  });

  it("point at each other", () => {
    expect(en).toContain("(README.pt-BR.md)");
    expect(pt).toContain("(README.md)");
  });
});

describe("what the package must carry", () => {
  it("says that its files end their lines with LF everywhere, so that Prettier and the tests that read files agree on Windows", () => {
    expect(text(".gitattributes")).toMatch(/^\* text=auto eol=lf$/m);
  });

  it("has the files that GitHub and a person who clones it look for", () => {
    for (const path of [
      "LICENSE",
      "README.md",
      "README.pt-BR.md",
      ".gitignore",
      ".env.example",
      "package-lock.json",
    ]) {
      expect(existsSync(join(ROOT, path)), path).toBe(true);
    }
    expect(text("LICENSE")).toMatch(/^MIT License/);
  });
});

describe("what the package must not carry", () => {
  const isBinary = (path: string): boolean => /\.(png|jpg|ico)$/.test(path);
  /** An address: a name, an at sign and a domain that ends in letters. (`node@22.22.2` is a version: it does not.) */
  const ADDRESS = /[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}/g;

  it("has no e-mail address in it, other than the no-reply kind of GitHub", () => {
    const hits: string[] = [];
    for (const path of files()) {
      if (isBinary(path) || path === "package-lock.json") continue;
      for (const match of text(path).matchAll(ADDRESS)) {
        if (!match[0].endsWith("@users.noreply.github.com")) hits.push(`${path}: ${match[0]}`);
      }
    }
    expect(hits).toEqual([]);
  });

  it("names its author only in the licence and in package.json", () => {
    const author = (pkg as { author?: string }).author ?? "";
    expect(author).not.toBe("");
    expect(text("LICENSE")).toContain(author);
    const elsewhere = files().filter(
      (path) =>
        !["LICENSE", "package.json", "package-lock.json"].includes(path) &&
        !isBinary(path) &&
        text(path).includes(author),
    );
    expect(elsewhere).toEqual([]);
  });

  it("gives its other repositories one owner only, and no other GitHub address is named", () => {
    expect(OWNER, "the README links to the repository of the API").not.toBe("");
    for (const path of files()) {
      if (isBinary(path) || path === "package-lock.json") continue;
      for (const match of text(path).matchAll(/github\.com\/([\w-]+)\//g)) {
        const owner = match[1] ?? "";
        expect([OWNER, "actions", "ungap"], `${path} names the GitHub user ${owner}`).toContain(owner);
      }
    }
  });
});
