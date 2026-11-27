import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import recording from "./fixtures/recording.json";
import trialsFeatures from "./fixtures/trials-features.json";
import trialsPage1 from "./fixtures/trials-page1.json";
import trialsPage2 from "./fixtures/trials-page2.json";
import { createFakeApi, json, READ_KEY, WRITE_KEY } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { at, defined } from "./support/util";

async function open(path = "/recordings/459", options: Parameters<typeof renderApp>[0] = {}) {
  const view = renderApp({ path, ...options });
  await screen.findByRole("heading", { level: 1, name: /^Recording #/ });
  await screen.findByRole("table");
  return view;
}

const fact = (label: string): HTMLElement =>
  screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;
const rowsOf = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const lastTrialsCall = (fake: ReturnType<typeof createFakeApi>) =>
  fake.callsTo("GET", "/recordings/459/trials").at(-1);

describe("a recording", () => {
  it("says what it is and where it came from", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Recording #459");
    expect(screen.getByRole("link", { name: "session #252" })).toHaveAttribute("href", "/sessions/252");
    expect(screen.getByText(/EMG, block 1, from/)).toBeInTheDocument();
  });

  it("gives the facts of the file: lab time, length, rate, size, and a hash whose full text is one hover away", async () => {
    await open();
    expect(fact("Recorded")).toHaveTextContent("2026-10-29 08:07");
    expect(fact("Length")).toHaveTextContent("5 min 52 s");
    expect(fact("Sampling rate")).toHaveTextContent("2,000 Hz");
    expect(fact("Channels")).toHaveTextContent("4");
    expect(fact("File")).toHaveTextContent("11.3 MB");
    expect(fact("Trials")).toHaveTextContent("28 valid of 29 (96.6%)");
    expect(fact("Stored at")).toHaveTextContent(recording.storage_uri);
    const hash = screen.getByTitle(recording.sha256);
    expect(hash).toHaveTextContent(`${recording.sha256.slice(0, 8)}…${recording.sha256.slice(-8)}`);
  });

  it("links to the device and says whether it was calibrated that day", async () => {
    await open();
    expect(within(fact("Device")).getByRole("link", { name: "SN-EMG-05" })).toHaveAttribute(
      "href",
      "/devices/15",
    );
    expect(fact("Calibrated that day")).toHaveTextContent("yes");
  });

  it("says when the device was not calibrated that day", async () => {
    const fake = createFakeApi().on("GET", "/recordings/:id", { ...recording, device_calibrated: false });
    await open("/recordings/459", { fake });
    expect(fact("Calibrated that day")).toHaveTextContent("no");
  });

  it("lists the channels with their units", async () => {
    await open();
    for (const [i, label, unit] of [
      [1, "biceps", "uV"],
      [2, "triceps", "uV"],
      [3, "flexor_carpi", "uV"],
      [4, "extensor_carpi", "uV"],
    ] as const) {
      expect(screen.getByText(new RegExp(`^${i}\\. ${label}`))).toHaveTextContent(`(${unit})`);
    }
  });

  it.each(["0", "x", "007", "3.5"])("does not ask the API about recording '%s'", async (id) => {
    const { fake } = renderApp({ path: `/recordings/${id}` });
    expect(
      await screen.findByRole("heading", { level: 1, name: "There is no such recording" }),
    ).toBeInTheDocument();
    expect(fake.calls.some((call) => call.path.startsWith("/recordings/"))).toBe(false);
  });

  it("shows the API's answer for a recording that does not exist", async () => {
    const fake = createFakeApi().on(
      "GET",
      "/recordings/:id",
      json(
        {
          type: "urn:labtrack-api:problem:recording-not-found",
          title: "There is no such recording",
          status: 404,
        },
        404,
      ),
    );
    renderApp({ path: "/recordings/99999", fake });
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no such recording");
  });
});

describe("the quality control of a recording", () => {
  const stateful = () => {
    let qc = "pending";
    return createFakeApi()
      .on("GET", "/recordings/:id", () => ({ ...recording, qc }))
      .on("PATCH", "/recordings/:id", (call) => {
        qc = (call.body as { qc: string }).qc;
        return { ...recording, qc };
      });
  };

  it("offers the three results, none chosen yet while it is pending", async () => {
    await open();
    const group = screen.getByRole("group", { name: "Quality control result" });
    for (const name of ["Passed", "Flagged", "Rejected"]) {
      const button = within(group).getByRole("button", { name });
      expect(button).toBeEnabled();
      expect(button).toHaveAttribute("aria-pressed", "false");
    }
  });

  it("sets the result the person picks, once, and shows it in the header and on the button", async () => {
    const { user, fake } = await open("/recordings/459", { fake: stateful() });
    await user.click(screen.getByRole("button", { name: "Flagged" }));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Flagged" })).toHaveAttribute("aria-pressed", "true");
    });
    const patches = fake.callsTo("PATCH", "/recordings/459");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ qc: "flagged" });
    expect(patches[0]?.headers.get("X-API-Key")).toBe(WRITE_KEY);
    expect(within(screen.getByRole("banner")).getByText("Flagged")).toBeInTheDocument();
    // what is already the result cannot be set again; the others can
    expect(screen.getByRole("button", { name: "Flagged" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Passed" })).toBeEnabled();
  });

  it("can change its mind: flagged first, passed after", async () => {
    const { user, fake } = await open("/recordings/459", { fake: stateful() });
    await user.click(screen.getByRole("button", { name: "Flagged" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Flagged" })).toBeDisabled();
    });
    await user.click(screen.getByRole("button", { name: "Passed" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Passed" })).toHaveAttribute("aria-pressed", "true");
    });
    expect(fake.callsTo("PATCH", "/recordings/459").map((c) => c.body)).toEqual([
      { qc: "flagged" },
      { qc: "passed" },
    ]);
  });

  it("says why when the API cannot do it, and leaves the buttons usable", async () => {
    const fake = createFakeApi().on(
      "PATCH",
      "/recordings/:id",
      json(
        {
          type: "urn:labtrack-api:problem:database-unavailable",
          title: "The database is not available",
          status: 503,
        },
        503,
      ),
    );
    const { user } = await open("/recordings/459", { fake });
    await user.click(screen.getByRole("button", { name: "Rejected" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The database is not available");
    expect(alert).toHaveTextContent("Try again in a moment.");
    expect(screen.getByRole("button", { name: "Rejected" })).toBeEnabled();
  });

  it("is not available to a key that can only read, and says so", async () => {
    const { fake } = await open("/recordings/459", { key: READ_KEY, scope: "read" });
    for (const name of ["Passed", "Flagged", "Rejected"])
      expect(screen.getByRole("button", { name })).toBeDisabled();
    expect(screen.getByText("This key can only read, so the result cannot be set.")).toBeInTheDocument();
    expect(fake.callsTo("PATCH", "/recordings/459")).toHaveLength(0);
  });
});

describe("the trials of a recording", () => {
  it("lists them with their condition, onset, length and result, with the reason when one was rejected", async () => {
    await open();
    const rows = rowsOf();
    expect(rows).toHaveLength(trialsPage1.items.length);
    expect(rows[0]).toHaveTextContent("fatigue_pre");
    expect(rows[0]).toHaveTextContent("Valid");
    expect(screen.getByText(`Showing ${trialsPage1.items.length} trials so far`)).toBeInTheDocument();
  });

  it("adds the next page with its cursor, and shows the reason a trial was rejected", async () => {
    const { user, fake } = await open();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText(`Showing ${trialsPage1.items.length + trialsPage2.items.length} trials`);
    expect(lastTrialsCall(fake)?.query.get("cursor")).toBe(trialsPage1.next_cursor);
    const rejected = rowsOf().find((row) => within(row).queryByText(/Rejected:/));
    expect(rejected).toBeDefined();
    expect(rejected).toHaveTextContent("Rejected: electrode_noise");
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
  });

  it("asks for every trial at first: no valid filter", async () => {
    const { fake } = await open();
    expect(lastTrialsCall(fake)?.query.has("valid")).toBe(false);
  });

  it.each([
    ["Valid only", "true"],
    ["Rejected only", "false"],
  ])("'%s' asks for valid=%s", async (option, wanted) => {
    const { user, fake } = await open();
    await user.selectOptions(screen.getByLabelText("Show"), option);
    await waitFor(() => {
      expect(lastTrialsCall(fake)?.query.get("valid")).toBe(wanted);
    });
  });

  it("goes back to all the trials from the answer it already had, without asking again", async () => {
    const { user, fake } = await open();
    await user.selectOptions(screen.getByLabelText("Show"), "Valid only");
    await waitFor(() => {
      expect(lastTrialsCall(fake)?.query.get("valid")).toBe("true");
    });
    const asked = fake.callsTo("GET", "/recordings/459/trials").length;
    await user.selectOptions(screen.getByLabelText("Show"), "All trials");
    await waitFor(() => {
      expect(rowsOf()).toHaveLength(trialsPage1.items.length);
    });
    expect(fake.callsTo("GET", "/recordings/459/trials")).toHaveLength(asked);
  });

  it("does not show the feature values until asked, because they are many", async () => {
    const { fake } = await open();
    expect(screen.queryByRole("columnheader", { name: "Features" })).toBeNull();
    expect(lastTrialsCall(fake)?.query.has("include_features")).toBe(false);
  });

  it("shows the feature values of each trial as channels by features, when asked", async () => {
    const { user, fake } = await open();
    await user.click(screen.getByLabelText("Show the feature values"));
    await screen.findByRole("columnheader", { name: "Features" });
    expect(lastTrialsCall(fake)?.query.get("include_features")).toBe("true");

    const first = trialsFeatures.items[0];
    const summary = await screen.findAllByText(`${first?.features.length} values`);
    const summaryOfFirst = at(summary, 0);
    await user.click(summaryOfFirst);
    const details = summaryOfFirst.closest("details");
    expect(details).toHaveAttribute("open");
    const matrix = within(details as HTMLElement).getByRole("table");
    // a column per feature, with its unit, and a row per channel, by the name the channel has
    expect(within(matrix).getByRole("columnheader", { name: "rms (uV)" })).toBeInTheDocument();
    expect(within(matrix).getByRole("columnheader", { name: "mdf (Hz)" })).toBeInTheDocument();
    const biceps = within(matrix).getByRole("rowheader", { name: "biceps" }).closest("tr") as HTMLElement;
    const rms = first?.features.find((f) => f.channel_no === 1 && f.feature === "rms");
    expect(biceps).toHaveTextContent(String(rms?.value.toFixed(2)));
    expect(
      within(matrix)
        .getAllByRole("rowheader")
        .map((h) => h.textContent),
    ).toEqual(["biceps", "triceps", "flexor_carpi", "extensor_carpi"]);
  });

  it("says 'none' for a trial that has no feature values (a rejected trial has none)", async () => {
    const rejected = {
      ...at(trialsFeatures.items, 0),
      valid: false,
      reject_reason: "electrode_noise",
      features: null,
    };
    const fake = createFakeApi().on("GET", "/recordings/:id/trials", {
      items: [rejected],
      next_cursor: null,
    });
    const { user } = await open("/recordings/459", { fake });
    await user.click(screen.getByLabelText("Show the feature values"));
    await screen.findByRole("columnheader", { name: "Features" });
    expect(
      within(defined(screen.getAllByRole("table")[0], "the trials table")).getByText("none"),
    ).toBeInTheDocument();
  });

  it("says so when there are no trials", async () => {
    const fake = createFakeApi().on("GET", "/recordings/:id/trials", { items: [], next_cursor: null });
    renderApp({ path: "/recordings/459", fake });
    expect(await screen.findByText("No trial matches.")).toBeInTheDocument();
  });
});
