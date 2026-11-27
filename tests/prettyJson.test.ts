import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { prettyJson } from "../scripts/prettyJson.mjs";

describe("prettyJson (how openapi/openapi.json is written)", () => {
  it("indents with two spaces and puts a space after a colon", () => {
    expect(prettyJson('{"a":[1,2],"b":{"c":null}}')).toBe(
      '{\n  "a": [\n    1,\n    2\n  ],\n  "b": {\n    "c": null\n  }\n}\n',
    );
  });

  it("gives the same text as JSON.stringify when nothing is lost by parsing", () => {
    const value = {
      name: "x",
      list: [1, 2.5, true, null, "é"],
      nested: { deep: [{ a: 1 }] },
      empty: {},
      none: [],
    };
    expect(prettyJson(JSON.stringify(value))).toBe(JSON.stringify(value, null, 2) + "\n");
  });

  it("keeps a number that JavaScript would change", () => {
    expect(JSON.stringify(JSON.parse("9223372036854775807"))).toBe("9223372036854776000");
    expect(prettyJson('{"maximum":9223372036854775807}')).toContain("9223372036854775807");
  });

  it("keeps the order of keys that JavaScript would sort", () => {
    expect(Object.keys(JSON.parse('{"409":1,"404":2}') as object)).toEqual(["404", "409"]);
    const text = prettyJson('{"409":{},"404":{}}');
    expect(text.indexOf('"409"')).toBeLessThan(text.indexOf('"404"'));
  });

  it("does not touch braces, commas, colons or quotes inside a string", () => {
    const text = prettyJson('{"a":"x,{[]}: \\"y\\" \\\\","b":1}');
    expect(text).toBe('{\n  "a": "x,{[]}: \\"y\\" \\\\",\n  "b": 1\n}\n');
  });

  it("is idempotent, and the committed snapshot is already in this form", () => {
    const snapshot = readFileSync(join(import.meta.dirname, "..", "openapi", "openapi.json"), "utf8");
    expect(prettyJson(snapshot)).toBe(snapshot);
    expect(prettyJson(prettyJson(snapshot))).toBe(snapshot);
  });
});
