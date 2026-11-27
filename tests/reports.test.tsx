import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import throughput from "./fixtures/throughput.json";
import uncalibrated from "./fixtures/uncalibrated.json";
import { createFakeApi, json } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { at } from "./support/util";

async function reports(path = "/reports", options: Parameters<typeof renderApp>[0] = {}) {
  const view = renderApp({ path, ...options });
  await screen.findByRole("heading", { level: 1, name: "Reports" });
  await screen.findByRole("group", { name: /completed, by month/ });
  return view;
}

const totalsOf = (study: string) => {
  const rows = throughput.filter((row) => row.study_code === study);
  return {
    completed: rows.reduce((n, r) => n + r.sessions_completed, 0),
    missed: rows.reduce((n, r) => n + r.sessions_missed, 0),
    recordings: rows.reduce((n, r) => n + r.recordings, 0),
    hours: rows.reduce((n, r) => n + r.hours_recorded, 0),
  };
};

// jsdom has no scrollIntoView: give the page one that remembers who it was asked to scroll to
let scrollIntoView = vi.fn();
beforeEach(() => {
  scrollIntoView = vi.fn();
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    value: scrollIntoView,
    configurable: true,
    writable: true,
  });
});
afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "scrollIntoView");
});

describe("the monthly throughput", () => {
  it("totals what each study produced, with the hours to one decimal", async () => {
    await reports();
    const table = screen.getByRole("table", { name: "Totals per study" });
    for (const code of ["EEG-02", "EMG-03", "FFB-01"]) {
      const row = within(table).getByRole("link", { name: code }).closest("tr") as HTMLElement;
      const t = totalsOf(code);
      expect(row).toHaveTextContent(String(t.completed));
      expect(row).toHaveTextContent(String(t.missed));
      expect(row).toHaveTextContent(String(t.recordings));
      expect(row).toHaveTextContent(t.hours.toFixed(1));
      expect(within(row).getByRole("link", { name: code })).toHaveAttribute("href", `/studies/${code}`);
    }
  });

  it("asks for one study when one is picked, and draws only that study", async () => {
    const { user, fake } = await reports();
    expect(at(fake.callsTo("GET", "/reports/monthly-throughput"), 0).query.has("study")).toBe(false);
    await user.selectOptions(screen.getByLabelText("Study"), "EMG-03");
    await waitFor(() => {
      expect(fake.callsTo("GET", "/reports/monthly-throughput").at(-1)?.query.get("study")).toBe("EMG-03");
    });
    const table = await screen.findByRole("table", { name: "Totals per study" });
    await waitFor(() => {
      expect(within(table).getAllByRole("row")).toHaveLength(2); // the heading and EMG-03
    });
    expect(table).toHaveTextContent("EMG-03");
    expect(table).not.toHaveTextContent("FFB-01");
  });

  it("keeps the colour of a study when another is picked: a study is its colour, not its place in the legend", async () => {
    const { user } = await reports();
    const slotOf = (code: string) => {
      const item = within(screen.getByRole("list", { name: "Studies" }))
        .getByText(code)
        .closest("li");
      return item?.querySelector(".swatch")?.className;
    };
    const before = slotOf("EMG-03");
    await user.selectOptions(screen.getByLabelText("Study"), "EMG-03");
    await waitFor(() => {
      expect(screen.getByRole("table", { name: "Totals per study" })).not.toHaveTextContent("FFB-01");
    });
    expect(slotOf("EMG-03")).toBe(before);
  });

  it("says so when no session was completed", async () => {
    const fake = createFakeApi().on("GET", "/reports/monthly-throughput", []);
    renderApp({ path: "/reports", fake });
    expect(await screen.findByText("No sessions have been completed yet.")).toBeInTheDocument();
    expect(screen.queryByRole("table", { name: "Totals per study" })).toBeNull();
  });
});

describe("recordings made on days no calibration covered", () => {
  it("lists each device with how many recordings and between which days", async () => {
    await reports();
    for (const row of uncalibrated) {
      const tr = screen.getByRole("link", { name: row.serial_no }).closest("tr") as HTMLElement;
      expect(tr).toHaveTextContent(String(row.recordings));
      expect(tr).toHaveTextContent(row.first_day);
      expect(tr).toHaveTextContent(row.last_day);
      expect(within(tr).getByRole("link", { name: row.serial_no })).toHaveAttribute(
        "href",
        `/devices/${row.device_id}`,
      );
    }
  });

  it("has the anchor the overview links to, and scrolls to it once the reports are there", async () => {
    await reports("/reports#uncalibrated");
    expect(document.getElementById("uncalibrated")).toHaveTextContent(
      "Recordings made on days no calibration covered",
    );
    await waitFor(() => {
      expect(scrollIntoView).toHaveBeenCalled();
    });
    const target = scrollIntoView.mock.contexts.at(-1) as HTMLElement;
    expect(target.id).toBe("uncalibrated");
  });

  it("does not scroll anywhere when the address has no anchor", async () => {
    await reports("/reports");
    await screen.findByRole("table", { name: /Totals per study/ });
    expect(scrollIntoView).not.toHaveBeenCalled();
  });

  it("is glad to say when every recording was made with a calibrated device", async () => {
    const fake = createFakeApi().on("GET", "/reports/uncalibrated-recordings", []);
    await reports("/reports", { fake });
    expect(await screen.findByText("Every recording was made with a calibrated device.")).toBeInTheDocument();
  });

  it("fails on its own: the other report stays", async () => {
    const fake = createFakeApi().on(
      "GET",
      "/reports/uncalibrated-recordings",
      json(
        { type: "urn:labtrack-api:problem:query-timeout", title: "The query took too long", status: 503 },
        503,
      ),
    );
    renderApp({ path: "/reports", fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The query took too long");
    expect(screen.getByRole("group", { name: /completed, by month/ })).toBeInTheDocument();
  });
});
