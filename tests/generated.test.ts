/**
 * src/api/schema.d.ts is generated from openapi/openapi.json (`npm run api:types`) and committed. This test runs the
 * very command of package.json into a scratch file and compares: a changed OpenAPI file with types nobody regenerated
 * (or types edited by hand) fails here, not in a browser.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";

const ROOT = join(import.meta.dirname, "..");
const scratch = mkdtempSync(join(tmpdir(), "labtrack-web-types-"));
afterAll(() => {
  rmSync(scratch, { recursive: true, force: true });
});

const read = (path: string): string => readFileSync(path, "utf8").replaceAll("\r\n", "\n");

interface PackageJson {
  scripts: Record<string, string>;
}

describe("the generated types", () => {
  const { scripts } = JSON.parse(read(join(ROOT, "package.json"))) as PackageJson;

  it("come from the command that package.json names", () => {
    expect(scripts["api:types"]).toBe(
      "openapi-typescript openapi/openapi.json -o src/api/schema.d.ts --default-non-nullable false",
    );
  });

  it("are what that command writes today", { timeout: 60_000 }, () => {
    const [, ...args] = (scripts["api:types"] ?? "").split(" ");
    const target = join(scratch, "schema.d.ts");
    const run = args.map((arg) => (arg === "src/api/schema.d.ts" ? target : arg));
    execFileSync(process.execPath, [join(ROOT, "node_modules/openapi-typescript/bin/cli.js"), ...run], {
      cwd: ROOT,
      stdio: "pipe",
    });
    expect(read(target)).toBe(read(join(ROOT, "src/api/schema.d.ts")));
  });
});
