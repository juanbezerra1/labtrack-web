import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import invalidTransition from "./fixtures/problem-invalid-transition.json";
import sessionCompleted from "./fixtures/session-completed.json";
import sessionScheduled from "./fixtures/session-scheduled.json";
import { createFakeApi, json, READ_KEY, WRITE_KEY } from "./support/fakeApi";
import { renderApp } from "./support/render";

const SCHEDULED = `/sessions/${sessionScheduled.session_id}`;

/** The row of a fact ("Starts", "Room") in the list of facts at the top of the page. */
const fact = (label: string): HTMLElement =>
  screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;

async function open(path: string, options: Parameters<typeof renderApp>[0] = {}) {
  const view = renderApp({ path, ...options });
  await screen.findByRole("heading", { level: 1, name: /^Session #/ });
  return view;
}

/** A fake API in which the session really changes when it is told to, as the real one does. */
function statefulFake() {
  let status = "scheduled";
  const fake = createFakeApi()
    .on("GET", "/sessions/:id", () => ({ ...sessionScheduled, status }))
    .on("PATCH", "/sessions/:id", (call) => {
      status = (call.body as { status: string }).status;
      return { ...sessionScheduled, status };
    });
  return fake;
}

describe("a completed session", () => {
  it("shows when it happened on the lab's clock and as the instant the API gave, so neither can be mistaken", async () => {
    await open("/sessions/252");
    const facts = fact("Starts");
    expect(facts).toHaveTextContent("2026-10-29 08:02 (2026-10-29T11:02:00Z)");
    expect(fact("Ends")).toHaveTextContent("2026-10-29 09:36 (2026-10-29T12:36:00Z)");
    expect(fact("Duration")).toHaveTextContent("1 h 34 min");
    expect(fact("Researcher")).toHaveTextContent("Rafael Horta");
    expect(fact("Room")).toHaveTextContent("R05");
    expect(fact("Protocol")).toHaveTextContent("v3");
  });

  it("links to its study, participant, devices and recordings", async () => {
    await open("/sessions/252");
    expect(screen.getByRole("link", { name: "EMG-03" })).toHaveAttribute("href", "/studies/EMG-03");
    expect(screen.getByRole("link", { name: "P0010" })).toHaveAttribute("href", "/participants/P0010");
    expect(screen.getByRole("link", { name: "SN-EMG-05" })).toHaveAttribute("href", "/devices/15");
    expect(screen.getByRole("link", { name: "#459" })).toHaveAttribute("href", "/recordings/459");
    expect(screen.getByRole("link", { name: "#460" })).toHaveAttribute("href", "/recordings/460");
  });

  it("lists the recordings with their valid trials and quality control, and shows the notes it was given", async () => {
    await open("/sessions/252");
    const row = screen.getByRole("link", { name: "#459" }).closest("tr") as HTMLElement;
    expect(row).toHaveTextContent("EMG");
    expect(row).toHaveTextContent("28 / 29");
    expect(row).toHaveTextContent("(96.6%)");
    expect(within(row).getByText("Pending")).toBeInTheDocument();
    expect(screen.getByText(/"room_temp_c": 21.9/)).toBeInTheDocument();
  });

  it("offers no change: only a scheduled session can be changed", async () => {
    await open("/sessions/252");
    expect(screen.queryByRole("button", { name: "Cancel session" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark as no-show" })).toBeNull();
    expect(screen.queryByText(/This key can only read/)).toBeNull();
  });

  it("says when no recording was delivered", async () => {
    const fake = createFakeApi().on("GET", "/sessions/:id", { ...sessionCompleted, recordings: [] });
    await open("/sessions/252", { fake });
    expect(screen.getByText("No recording was delivered.")).toBeInTheDocument();
  });

  it("leaves out the notes when there are none", async () => {
    const fake = createFakeApi().on("GET", "/sessions/:id", { ...sessionCompleted, notes: {} });
    await open("/sessions/252", { fake });
    expect(screen.queryByRole("heading", { name: "Notes" })).toBeNull();
  });
});

describe("a scheduled session", () => {
  it("says that recordings come after it is completed", async () => {
    await open(SCHEDULED);
    expect(screen.getByText("A session has recordings once it is completed.")).toBeInTheDocument();
  });

  it("shows how it is booked: the device and the visit", async () => {
    await open(SCHEDULED);
    expect(screen.getByText(/visit 4/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: sessionScheduled.devices[0]?.serial_no ?? "" }),
    ).toBeInTheDocument();
  });
});

describe("cancelling or marking a no-show", () => {
  it("asks first, and leaves the session alone if the person changes their mind", async () => {
    const { user, fake } = await open(SCHEDULED, { fake: statefulFake() });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    const question = screen.getByRole("group", { name: "Cancel this session?" });
    expect(question).toHaveTextContent("The session stays in the history; nothing is deleted.");
    await user.click(within(question).getByRole("button", { name: "Keep it as it is" }));
    expect(screen.getByRole("button", { name: "Cancel session" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Cancel this session?" })).toBeNull();
    expect(fake.callsTo("PATCH", SCHEDULED)).toHaveLength(0);
  });

  it("cancels once confirmed: one PATCH with the new status, and the page shows the new state", async () => {
    const { user, fake } = await open(SCHEDULED, { fake: statefulFake() });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));

    await waitFor(() => {
      expect(within(screen.getByRole("banner")).getByText("Cancelled")).toBeInTheDocument();
    });
    const patches = fake.callsTo("PATCH", SCHEDULED);
    expect(patches).toHaveLength(1);
    expect(patches[0]?.body).toEqual({ status: "cancelled" });
    expect(patches[0]?.headers.get("X-API-Key")).toBe(WRITE_KEY);
    // the page was read again, and the buttons are gone because the session is no longer scheduled
    expect(fake.callsTo("GET", SCHEDULED).length).toBeGreaterThanOrEqual(2);
    expect(screen.queryByRole("button", { name: "Cancel session" })).toBeNull();
  });

  it("marks a no-show with its own question and its own status", async () => {
    const { user, fake } = await open(SCHEDULED, { fake: statefulFake() });
    await user.click(screen.getByRole("button", { name: "Mark as no-show" }));
    expect(
      screen.getByRole("group", { name: "Mark that the participant did not come?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Yes, mark a no-show" }));
    await waitFor(() => {
      expect(within(screen.getByRole("banner")).getByText("No-show")).toBeInTheDocument();
    });
    expect(fake.callsTo("PATCH", SCHEDULED)[0]?.body).toEqual({ status: "no_show" });
  });

  it("cannot be confirmed twice while it is being saved", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fake = createFakeApi().on("PATCH", "/sessions/:id", async () => {
      await gate;
      return { ...sessionScheduled, status: "cancelled" };
    });
    const { user } = await open(SCHEDULED, { fake });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    const saving = await screen.findByRole("button", { name: "Saving…" });
    expect(saving).toBeDisabled();
    expect(screen.getByRole("button", { name: "Keep it as it is" })).toBeDisabled();
    release();
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Saving…" })).toBeNull();
    });
  });

  it("shows why the API refused (the session is not scheduled any more) and what to do, and keeps the question open", async () => {
    const fake = createFakeApi().on("PATCH", "/sessions/:id", json(invalidTransition, 409));
    const { user } = await open(SCHEDULED, { fake });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Only a scheduled session can change status");
    expect(alert).toHaveTextContent("Session 252 is completed.");
    expect(alert).toHaveTextContent(
      "Only a scheduled session can be cancelled or marked as a no-show. Reload to see its state.",
    );
    // the person can still back out, and the error goes with the question
    await user.click(screen.getByRole("button", { name: "Keep it as it is" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("when the key turns out to be read-only after all, says so and says what to do", async () => {
    // the app was told the key could write (say, the key was changed on the server since)
    const fake = createFakeApi();
    const { user } = await open(SCHEDULED, { fake, key: READ_KEY, scope: "write" });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This key may only read");
    expect(alert).toHaveTextContent("Connect with a write key to do this.");
  });

  it("refreshes what the other pages show: the list is read again when the person goes back to it", async () => {
    const { user, fake } = renderApp({ path: "/sessions", fake: statefulFake() });
    await screen.findByRole("table");
    const before = fake.callsTo("GET", "/sessions").length;
    await user.click(screen.getByRole("link", { name: `#${sessionScheduled.session_id}` }));
    await screen.findByRole("heading", { level: 1, name: `Session #${sessionScheduled.session_id}` });
    await user.click(screen.getByRole("button", { name: "Cancel session" }));
    await user.click(screen.getByRole("button", { name: "Yes, cancel it" }));
    await waitFor(() => {
      expect(within(screen.getByRole("banner")).getByText("Cancelled")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("link", { name: "Sessions" }));
    await screen.findByRole("table");
    await waitFor(() => {
      expect(fake.callsTo("GET", "/sessions").length).toBeGreaterThan(before);
    });
  });
});

describe("a key that can only read", () => {
  it("does not offer to change the session, and says why", async () => {
    const { fake } = await open(SCHEDULED, { key: READ_KEY, scope: "read" });
    expect(screen.queryByRole("button", { name: "Cancel session" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Mark as no-show" })).toBeNull();
    expect(screen.getByText("This key can only read, so the session cannot be changed.")).toBeInTheDocument();
    expect(fake.callsTo("PATCH", SCHEDULED)).toHaveLength(0);
  });
});

describe("a session that is not there", () => {
  it("shows the API's answer for a number that no session has", async () => {
    const fake = createFakeApi().on(
      "GET",
      "/sessions/:id",
      json(
        {
          type: "urn:labtrack-api:problem:session-not-found",
          title: "There is no such session",
          status: 404,
          detail: "There is no session 99999.",
        },
        404,
      ),
    );
    renderApp({ path: "/sessions/99999", fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("There is no such session");
    expect(alert).toHaveTextContent("There is no session 99999.");
  });

  it.each(["abc", "0", "007", "12abc", "-4", "1.5"])(
    "does not even ask the API about session '%s'",
    async (id) => {
      const { fake } = renderApp({ path: `/sessions/${id}` });
      expect(
        await screen.findByRole("heading", { level: 1, name: "There is no such session" }),
      ).toBeInTheDocument();
      expect(fake.calls.some((call) => call.path.startsWith("/sessions/"))).toBe(false);
      expect(screen.getByRole("link", { name: "Back to the overview" })).toHaveAttribute("href", "/");
    },
  );
});
