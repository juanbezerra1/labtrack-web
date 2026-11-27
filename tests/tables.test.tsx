/**
 * A table that is wider than the screen scrolls sideways, and what scrolls has to be reachable with the keyboard, or a
 * person who does not use a mouse cannot see the last columns. axe-core found six places where it was not (a table
 * without a link in it, on a phone). Now every table is inside a `ScrollTable`, and these tests keep it so.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { screen, waitFor } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "./support/render";

const SRC = join(import.meta.dirname, "..", "src");

function sources(directory = SRC): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

describe("every table that may scroll can be reached with the keyboard", () => {
  it("is written in one place: no page makes its own box for a table", () => {
    const own = sources()
      .filter((path) => readFileSync(path, "utf8").includes('className="table-scroll"'))
      .map((path) => relative(SRC, path).replaceAll("\\", "/"));
    expect(own).toEqual(["components/ui.tsx"]);
  });

  it.each([
    ["the list of sessions", "/sessions"],
    ["a session", "/sessions/252"],
    ["a recording", "/recordings/459"],
    ["a study", "/studies/EMG-03"],
    ["the list of participants", "/participants"],
    ["a participant", "/participants/P0010"],
    ["the list of devices", "/devices"],
    ["a device", "/devices/2"],
    ["the reports", "/reports"],
  ])("%s: each table is in a region that has a name and takes focus", async (_name, path) => {
    renderApp({ path });
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => {
      expect(screen.queryAllByRole("status")).toEqual([]);
    });

    const tables = screen.getAllByRole("table");
    expect(tables.length).toBeGreaterThan(0);
    const names: string[] = [];
    for (const table of tables) {
      const box = table.closest(".table-scroll");
      expect(box, "a table outside of a ScrollTable").not.toBeNull();
      expect(box).toHaveAttribute("role", "region");
      expect(box).toHaveAttribute("tabindex", "0");
      const name = box?.getAttribute("aria-label") ?? "";
      expect(name).not.toBe("");
      names.push(name);
    }
    expect(new Set(names).size).toBe(names.length);

    // two regions of a page with one name cannot be told apart by a person who hears them (axe: "landmark-unique"); a
    // section is named by its heading, a table by its label
    const regions = screen.getAllByRole("region").map((region) => {
      const heading = document.getElementById(region.getAttribute("aria-labelledby") ?? "")?.textContent;
      return region.getAttribute("aria-label") ?? heading ?? "";
    });
    expect(regions.every((name) => name !== "")).toBe(true);
    expect(new Set(regions).size).toBe(regions.length);
  });
});
