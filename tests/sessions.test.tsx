import { fireEvent, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import sessionsCompleted from "./fixtures/sessions-completed.json";
import sessionsPage1 from "./fixtures/sessions-page1.json";
import sessionsPage2 from "./fixtures/sessions-page2.json";
import { createFakeApi, json } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { defined } from "./support/util";

async function sessionsPage(path = "/sessions") {
  const view = renderApp({ path });
  await screen.findByRole("heading", { level: 1, name: "Sessions" });
  await screen.findByRole("table");
  return view;
}

const rowsOf = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);
const lastSessionsCall = (fake: ReturnType<typeof createFakeApi>) => fake.callsTo("GET", "/sessions").at(-1);

describe("the list of sessions", () => {
  it("shows a row per session with its numbers, and times on the lab's clock whatever the browser's", async () => {
    await sessionsPage();
    const rows = rowsOf();
    expect(rows).toHaveLength(sessionsPage1.items.length);
    const first = sessionsPage1.items[0];
    expect(first?.starts_at).toBe("2026-12-07T11:05:00Z");
    const row = defined(rows[0], "the first row");
    expect(within(row).getByRole("link", { name: `#${first?.session_id}` })).toHaveAttribute(
      "href",
      `/sessions/${first?.session_id}`,
    );
    expect(within(row).getByRole("link", { name: first?.study_code ?? "" })).toHaveAttribute(
      "href",
      `/studies/${first?.study_code}`,
    );
    expect(within(row).getByRole("link", { name: first?.participant_code ?? "" })).toHaveAttribute(
      "href",
      `/participants/${first?.participant_code}`,
    );
    // 11:05 UTC is 08:05 in São Paulo, and the tests run in Tokyo (see vite.config.ts): the app does not use the browser's zone
    expect(row).toHaveTextContent("2026-12-07 08:05");
    expect(within(row).getByText("Scheduled")).toBeInTheDocument();
  });

  it("asks for 25 at a time, newest first as the API sends them, and says how many it shows", async () => {
    const { fake } = await sessionsPage();
    expect(lastSessionsCall(fake)?.query.get("limit")).toBe("25");
    expect(lastSessionsCall(fake)?.query.get("cursor")).toBeNull();
    expect(screen.getByText(`Showing ${sessionsPage1.items.length} sessions so far`)).toBeInTheDocument();
  });

  it("adds the next page under the first when asked, with the cursor the API gave, and stops offering more at the end", async () => {
    const { user, fake } = await sessionsPage();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText(`Showing ${sessionsPage1.items.length + sessionsPage2.items.length} sessions`);
    expect(rowsOf()).toHaveLength(sessionsPage1.items.length + sessionsPage2.items.length);
    expect(lastSessionsCall(fake)?.query.get("cursor")).toBe(sessionsPage1.next_cursor);
    expect(screen.queryByRole("button", { name: "Load more" })).toBeNull();
    // the first page is still there, in order
    expect(rowsOf()[0]).toHaveTextContent(`#${sessionsPage1.items[0]?.session_id}`);
    expect(rowsOf().at(-1)).toHaveTextContent(`#${sessionsPage2.items.at(-1)?.session_id}`);
  });

  it("says there is nothing, and does not draw an empty table, when no session matches", async () => {
    const fake = createFakeApi().on("GET", "/sessions", { items: [], next_cursor: null });
    renderApp({ fake, path: "/sessions" });
    expect(await screen.findByText("No session matches these filters.")).toBeInTheDocument();
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("shows the API's own words when it fails, and loads again on request", async () => {
    let failing = true;
    const fake = createFakeApi().on("GET", "/sessions", () => {
      if (!failing) return { items: sessionsPage1.items, next_cursor: null };
      return json(
        { type: "urn:labtrack-api:problem:query-timeout", title: "The query took too long", status: 503 },
        503,
      );
    });
    const { user } = renderApp({ fake, path: "/sessions" });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The query took too long");
    expect(alert).toHaveTextContent("Try again, or narrow the filters.");
    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });

  it("has a way to schedule a session", async () => {
    await sessionsPage();
    expect(screen.getByRole("link", { name: "Schedule a session" })).toHaveAttribute("href", "/sessions/new");
  });
});

describe("filtering the sessions", () => {
  it("keeps the filters in the address, writes the days as lab days, and asks the API with the lab's offset", async () => {
    const { user, fake, where } = await sessionsPage();
    await user.selectOptions(screen.getByLabelText("Study"), "EMG-03");
    await user.selectOptions(screen.getByLabelText("Status"), "completed");
    await user.type(screen.getByLabelText("Participant"), "p0010");
    await user.type(screen.getByLabelText("Room"), "r05");
    await user.type(screen.getByLabelText("From (day)"), "2026-10-01");
    await user.type(screen.getByLabelText("Until (day, included)"), "2026-10-31");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));

    expect(where()).toBe(
      "/sessions?study=EMG-03&participant=p0010&status=completed&room=r05&from=2026-10-01&to=2026-10-31",
    );
    await screen.findByText(`Showing ${sessionsCompleted.items.length} sessions`);
    const query = lastSessionsCall(fake)?.query;
    expect(query?.get("study")).toBe("EMG-03");
    expect(query?.get("participant")).toBe("P0010"); // typed in lower case, asked in the form the API checks
    expect(query?.get("status")).toBe("completed");
    expect(query?.get("room")).toBe("R05");
    expect(query?.get("starts_from")).toBe("2026-10-01T00:00:00-03:00");
    // "until 31 October" includes the 31st, and the API's end is exclusive: the first moment of 1 November
    expect(query?.get("starts_to")).toBe("2026-11-01T00:00:00-03:00");
    expect(query?.get("cursor")).toBeNull();
  });

  it("starts from the address: a link with filters shows the filtered list, with the form already filled", async () => {
    const { fake } = await sessionsPage("/sessions?study=EMG-03&status=completed&room=R05&from=2026-10-01");
    expect(screen.getByLabelText("Study")).toHaveValue("EMG-03");
    expect(screen.getByLabelText("Status")).toHaveValue("completed");
    expect(screen.getByLabelText("Room")).toHaveValue("R05");
    expect(screen.getByLabelText("From (day)")).toHaveValue("2026-10-01");
    const query = lastSessionsCall(fake)?.query;
    expect(query?.get("study")).toBe("EMG-03");
    expect(query?.get("status")).toBe("completed");
    expect(query?.get("room")).toBe("R05");
    expect(query?.get("starts_from")).toBe("2026-10-01T00:00:00-03:00");
    expect(query?.has("starts_to")).toBe(false);
  });

  it("tells a typo under its field at once, and never sends it to the API", async () => {
    const { user, fake } = await sessionsPage();
    await user.type(screen.getByLabelText("Participant"), "banana");
    const field = screen.getByLabelText("Participant");
    expect(field).toHaveAttribute("aria-invalid", "true");
    expect(field).toHaveAccessibleDescription("Participant codes look like P0042.");
    await user.type(screen.getByLabelText("Room"), "5");
    expect(screen.getByLabelText("Room")).toHaveAccessibleDescription("Rooms look like R03.");
    await user.type(screen.getByLabelText("From (day)"), "2026-02-31");
    expect(screen.getByLabelText("From (day)")).toHaveAccessibleDescription(
      "Write the day as YYYY-MM-DD, for example 2026-12-04.",
    );

    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    const query = lastSessionsCall(fake)?.query;
    expect(query?.has("participant")).toBe(false);
    expect(query?.has("room")).toBe(false);
    expect(query?.has("starts_from")).toBe(false);
    expect(screen.getByRole("status")).toHaveTextContent(
      "A filter in the address is not valid and was left out",
    );
  });

  it("does not take an 'until' that is before the 'from'", async () => {
    const { user, fake } = await sessionsPage();
    await user.type(screen.getByLabelText("From (day)"), "2026-10-31");
    await user.type(screen.getByLabelText("Until (day, included)"), "2026-10-01");
    expect(screen.getByLabelText("Until (day, included)")).toHaveAccessibleDescription(
      "This day is before the first one.",
    );
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    expect(lastSessionsCall(fake)?.query.has("starts_to")).toBe(false);
  });

  it("clears every filter, in the form and in the address", async () => {
    const { user, fake, where } = await sessionsPage("/sessions?study=EMG-03&room=R05");
    await user.click(screen.getByRole("button", { name: "Clear" }));
    expect(where()).toBe("/sessions");
    expect(screen.getByLabelText("Study")).toHaveValue("");
    expect(screen.getByLabelText("Room")).toHaveValue("");
    const query = lastSessionsCall(fake)?.query;
    expect(query?.has("study")).toBe(false);
    expect(query?.has("room")).toBe(false);
  });

  it("lists the studies it knows in the study filter", async () => {
    await sessionsPage();
    const options = within(screen.getByLabelText("Study")).getAllByRole("option");
    expect(options.map((o) => o.textContent)).toEqual(["All studies", "EEG-02", "EMG-03", "FFB-01"]);
  });

  it("applies with Enter, as a form should", async () => {
    const { user, where } = await sessionsPage();
    await user.type(screen.getByLabelText("Room"), "R03{Enter}");
    expect(where()).toBe("/sessions?room=R03");
  });

  it("starts a new list from the first page when the filters change, not from the cursor of the old one", async () => {
    const { user, fake } = await sessionsPage();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText(/Showing 8 sessions/);
    fireEvent.change(screen.getByLabelText("Room"), { target: { value: "R05" } });
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await screen.findByText(/Showing 4 sessions/);
    const query = lastSessionsCall(fake)?.query;
    expect(query?.get("room")).toBe("R05");
    expect(query?.has("cursor")).toBe(false);
  });
});
