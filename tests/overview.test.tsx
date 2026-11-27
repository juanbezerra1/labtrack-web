import { act, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import devices from "./fixtures/devices.json";
import studies from "./fixtures/studies.json";
import throughput from "./fixtures/throughput.json";
import uncalibrated from "./fixtures/uncalibrated.json";
import { createFakeApi, json } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { at, defined } from "./support/util";

/** "2025-10-01" => "Oct 2025", written here on its own so the test does not lean on the code it checks. */
function monthLabel(month: string): string {
  return new Date(`${month}T00:00:00Z`).toLocaleString("en-US", {
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

const months = [...new Set(throughput.map((row) => row.month))].sort();
const totalOf = (month: string) =>
  throughput.filter((row) => row.month === month).reduce((n, row) => n + row.sessions_completed, 0);
const peakMonth = months.reduce(
  (best, month) => (totalOf(month) > totalOf(best) ? month : best),
  months[0] ?? "",
);

async function overview() {
  const view = renderApp({ path: "/" });
  await screen.findByRole("heading", { level: 1, name: "Overview" });
  await screen.findByRole("group", { name: /completed, by month/ });
  return view;
}

describe("the overview", () => {
  it("shows a card for each study, with how many are enrolled of how many were planned", async () => {
    await overview();
    const cards = screen.getAllByRole("article");
    expect(cards).toHaveLength(studies.length);
    for (const study of studies) {
      const card = defined(
        cards.find((c) => within(c).queryByRole("link", { name: study.code })),
        `the card of ${study.code}`,
      );
      const share = Math.round((study.enrolled / study.target_n) * 100);
      expect(card).toHaveTextContent(`${study.enrolled} enrolled of ${study.target_n} planned (${share}%)`);
      expect(card).toHaveTextContent(study.title);
      expect(within(card).getByRole("link", { name: study.code })).toHaveAttribute(
        "href",
        `/studies/${study.code}`,
      );
    }
  });

  it("says over 100 % plainly when a study enrolled more than it planned (EMG-03 did)", async () => {
    await overview();
    const emg = studies.find((study) => study.code === "EMG-03");
    expect(emg && emg.enrolled > emg.target_n).toBe(true);
    expect(screen.getByText(/enrolled of 14 planned/).closest("article")).toHaveTextContent("(136%)");
  });

  it("draws each study's participants as a bar whose label gives the numbers, so it is not only colour", async () => {
    await overview();
    for (const s of studies) {
      const bar = screen.getByRole("img", {
        name: `Participants of ${s.code}: Finished ${s.finished}, In progress ${s.in_progress}, Not started ${s.not_started}, Withdrawn ${s.withdrawn}`,
      });
      expect(bar).toBeInTheDocument();
    }
  });

  it("counts the devices to calibrate and links each count to the list that has exactly those devices", async () => {
    await overview();
    const needing = devices.items.filter(
      (d) => d.calibration_status === "overdue" || d.calibration_status === "never_calibrated",
    ).length;
    const soon = devices.items.filter((d) => d.calibration_status === "due_soon").length;
    const recordings = uncalibrated.reduce((n, row) => n + row.recordings, 0);

    const late = screen.getByRole("link", { name: /overdue or never calibrated/ });
    expect(late).toHaveTextContent(new RegExp(`^${needing}\\s*device`));
    expect(late).toHaveAttribute("href", "/devices?status=needs_calibration");
    const dueSoon = screen.getByRole("link", { name: /due for calibration soon/ });
    expect(dueSoon).toHaveTextContent(new RegExp(`^${soon}\\s*device`));
    expect(dueSoon).toHaveAttribute("href", "/devices?status=due_soon");
    const uncovered = screen.getByRole("link", { name: /made on days no calibration covered/ });
    expect(uncovered).toHaveTextContent(new RegExp(`^${recordings}\\s*recording`));
    expect(uncovered).toHaveTextContent(`(${uncalibrated.length} devices)`);
    expect(uncovered).toHaveAttribute("href", "/reports#uncalibrated");
  });

  it("opens the devices that the first count was about, and shows as many as it counted", async () => {
    const { user } = await overview();
    const needing = devices.items.filter(
      (d) => d.calibration_status === "overdue" || d.calibration_status === "never_calibrated",
    );
    await user.click(screen.getByRole("link", { name: /overdue or never calibrated/ }));
    await screen.findByRole("heading", { level: 1, name: "Devices" });
    const table = await screen.findByRole("table");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(needing.length);
    expect(screen.getByLabelText("Calibration")).toHaveValue("needs_calibration");
  });

  it("describes the chart in words (total and period) and gives every month a label with its numbers", async () => {
    await overview();
    const total = throughput.reduce((n, row) => n + row.sessions_completed, 0);
    const first = months[0] ?? "";
    const last = months.at(-1) ?? "";
    const chart = screen.getByRole("group", {
      name: `${total} sessions completed, by month, ${monthLabel(first)} to ${monthLabel(last)}`,
    });
    expect(chart).toBeInTheDocument();
    expect(within(chart).getAllByRole("img")).toHaveLength(months.length);

    const parts = throughput
      .filter((row) => row.month === peakMonth && row.sessions_completed > 0)
      .sort((a, b) => a.study_code.localeCompare(b.study_code))
      .map((row) => `${row.study_code} ${row.sessions_completed}`)
      .join(", ");
    expect(
      within(chart).getByRole("img", {
        name: `${monthLabel(peakMonth)}: ${parts}, total ${totalOf(peakMonth)}`,
      }),
    ).toBeInTheDocument();
  });

  it("marks the peak month with its number on the chart", async () => {
    await overview();
    const chart = screen.getByRole("group", { name: /completed, by month/ });
    const peak = chart.querySelector("text.peak");
    expect(peak?.textContent).toBe(String(totalOf(peakMonth)));
  });

  it("names the studies in a legend, in the order of the studies", async () => {
    await overview();
    const legend = screen.getByRole("list", { name: "Studies" });
    expect(
      within(legend)
        .getAllByRole("listitem")
        .map((li) => li.textContent),
    ).toEqual(studies.map((s) => s.code));
  });

  it("shows a tooltip with the numbers of a month when it is hovered or focused, and hides it again", async () => {
    const { user } = await overview();
    const chart = screen.getByRole("group", { name: /completed, by month/ });
    expect(document.querySelector(".tooltip")).toBeNull();
    const column = at(within(chart).getAllByRole("img"), months.indexOf(peakMonth));

    await user.hover(column);
    expect(document.querySelector(".tooltip")).toHaveTextContent(monthLabel(peakMonth));
    expect(document.querySelector(".tooltip")).toHaveTextContent(String(totalOf(peakMonth)));
    await user.unhover(column);
    expect(document.querySelector(".tooltip")).toBeNull();

    act(() => column.focus());
    expect(document.querySelector(".tooltip")).toHaveTextContent(monthLabel(peakMonth));
    act(() => column.blur());
    expect(document.querySelector(".tooltip")).toBeNull();
  });

  it("offers the same numbers as a table, and goes back to the chart", async () => {
    const { user } = await overview();
    const toggle = screen.getByRole("button", { name: "Show as a table" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    await user.click(toggle);

    const region = screen.getByRole("region", { name: "Sessions per month, as a table" });
    const table = within(region).getByRole("table", { name: "Sessions completed per month" });
    const rows = within(table).getAllByRole("row");
    expect(rows).toHaveLength(months.length + 1);
    const first = months[0] ?? "";
    expect(rows[1]).toHaveTextContent(monthLabel(first));
    expect(rows[1]).toHaveTextContent(String(totalOf(first)));
    expect(screen.getByRole("button", { name: "Show the chart" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("group", { name: /completed, by month/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: "Show the chart" }));
    expect(screen.getByRole("group", { name: /completed, by month/ })).toBeInTheDocument();
  });

  it("says so when no session was ever completed, instead of drawing an empty chart", async () => {
    const fake = createFakeApi().on("GET", "/reports/monthly-throughput", []);
    renderApp({ fake });
    expect(await screen.findByText("No sessions have been completed yet.")).toBeInTheDocument();
  });
});

describe("when the API fails on the overview", () => {
  const unavailable = {
    type: "urn:labtrack-api:problem:database-unavailable",
    title: "The database is not available",
    status: 503,
    detail: "Could not connect to the database.",
  };

  it("tells what happened and what to do, and tries again on request", async () => {
    let failing = true;
    const fake = createFakeApi().on("GET", "/reports/monthly-throughput", () => {
      if (failing) return json(unavailable, 503);
      return throughput;
    });
    const { user } = renderApp({ fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The database is not available");
    expect(alert).toHaveTextContent("Try again in a moment.");

    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("group", { name: /completed, by month/ })).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not hide the studies because the report failed", async () => {
    const fake = createFakeApi().on("GET", "/reports/monthly-throughput", json(unavailable, 503));
    renderApp({ fake });
    await screen.findByRole("alert");
    expect(screen.getAllByRole("article")).toHaveLength(studies.length);
  });

  it("shows an unreadable answer (a proxy's HTML page) as a short sentence, not as markup", async () => {
    // the connection itself asks /studies once and must succeed; the page asks again and gets the proxy's page
    let asked = 0;
    const fake = createFakeApi().on("GET", "/studies", () =>
      ++asked === 1
        ? studies
        : new Response("<html><body><h1>502 Bad Gateway</h1></body></html>", {
            status: 502,
            headers: { "content-type": "text/html" },
          }),
    );
    renderApp({ fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The API is not available right now");
    expect(alert).toHaveTextContent("502 Bad Gateway");
    expect(alert.innerHTML).not.toContain("<h1>");
  });
});
