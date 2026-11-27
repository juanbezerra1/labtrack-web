import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import participantDetail from "./fixtures/participant-p0010.json";
import participantsPage1 from "./fixtures/participants-page1.json";
import participantsPage2 from "./fixtures/participants-page2.json";
import studyEmg03 from "./fixtures/study-emg-03.json";
import studyParticipantsPage1 from "./fixtures/study-participants-page1.json";
import studyParticipantsPage2 from "./fixtures/study-participants-page2.json";
import { createFakeApi, json } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { at, defined } from "./support/util";

const fact = (label: string): HTMLElement =>
  screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;
const rowsOf = () => within(screen.getByRole("table")).getAllByRole("row").slice(1);

describe("the list of participants", () => {
  async function list() {
    const view = renderApp({ path: "/participants" });
    await screen.findByRole("heading", { level: 1, name: "Participants" });
    await screen.findByRole("table");
    return view;
  }
  const lastCall = (fake: ReturnType<typeof createFakeApi>) => fake.callsTo("GET", "/participants").at(-1);

  it("shows their pseudonymised codes and the facts the lab keeps, never a name", async () => {
    await list();
    const rows = rowsOf();
    expect(rows).toHaveLength(participantsPage1.items.length);
    const first = at(participantsPage1.items, 0);
    expect(within(at(rows, 0)).getByRole("link", { name: first.code })).toHaveAttribute(
      "href",
      `/participants/${first.code}`,
    );
    expect(at(rows, 0)).toHaveTextContent(String(first.birth_year));
    expect(at(rows, 0)).toHaveTextContent(first.consent_signed_on);
    expect(screen.queryByRole("columnheader", { name: /name/i })).toBeNull();
  });

  it("adds the next page with the cursor the API gave", async () => {
    const { user, fake } = await list();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText(
      `Showing ${participantsPage1.items.length + participantsPage2.items.length} participants`,
    );
    expect(lastCall(fake)?.query.get("cursor")).toBe(participantsPage1.next_cursor);
  });

  it.each([
    ["Not withdrawn", "false"],
    ["Withdrawn only", "true"],
  ])("'%s' asks the API for withdrawn=%s", async (option, wanted) => {
    const { user, fake } = await list();
    expect(lastCall(fake)?.query.has("withdrawn")).toBe(false);
    await user.selectOptions(screen.getByLabelText("Show"), option);
    await waitFor(() => {
      expect(lastCall(fake)?.query.get("withdrawn")).toBe(wanted);
    });
  });

  it("goes straight to a participant by code, however the code is typed", async () => {
    const { user, where } = await list();
    await user.type(screen.getByRole("textbox", { name: "Go to a participant" }), " p0010 ");
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(await screen.findByRole("heading", { level: 1, name: "P0010" })).toBeInTheDocument();
    expect(where()).toBe("/participants/P0010");
  });

  it("goes with Enter too", async () => {
    const { user, where } = await list();
    await user.type(screen.getByRole("textbox", { name: "Go to a participant" }), "P0010{Enter}");
    await screen.findByRole("heading", { level: 1, name: "P0010" });
    expect(where()).toBe("/participants/P0010");
  });

  it("says what a code looks like instead of going to a page that cannot exist", async () => {
    const { user, where } = await list();
    await user.type(screen.getByRole("textbox", { name: "Go to a participant" }), "banana");
    await user.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getByRole("textbox", { name: "Go to a participant" })).toHaveAccessibleDescription(
      "Participant codes look like P0042.",
    );
    expect(where()).toBe("/participants");
  });

  it("says there is nothing when nobody matches", async () => {
    const fake = createFakeApi().on("GET", "/participants", { items: [], next_cursor: null });
    renderApp({ path: "/participants", fake });
    expect(await screen.findByText("No participant matches.")).toBeInTheDocument();
  });
});

describe("a participant", () => {
  async function participant(path = "/participants/P0010", options: Parameters<typeof renderApp>[0] = {}) {
    const view = renderApp({ path, ...options });
    await screen.findByRole("heading", { level: 1, name: /^P\d+/ });
    return view;
  }

  it("shows the facts the lab keeps, and says 'no' when they have not withdrawn", async () => {
    await participant();
    expect(fact("Born")).toHaveTextContent(String(participantDetail.birth_year));
    expect(fact("Consent signed")).toHaveTextContent(participantDetail.consent_signed_on);
    expect(fact("Withdrawn")).toHaveTextContent("no");
    expect(screen.getByText("Pseudonymised participant")).toBeInTheDocument();
  });

  it("shows the day of withdrawal when there is one", async () => {
    const fake = createFakeApi().on("GET", "/participants/:code", {
      ...participantDetail,
      withdrawn_on: "2026-11-02",
    });
    await participant("/participants/P0010", { fake });
    expect(fact("Withdrawn")).toHaveTextContent("2026-11-02");
  });

  it("shows where they stand in each study: group, visits done of planned, scheduled, missed and progress", async () => {
    await participant();
    const enrollment = at(participantDetail.enrollments, 0);
    const row = defined(
      screen.getAllByRole("table")[0]?.querySelector<HTMLElement>("tbody tr"),
      "the first row",
    );
    expect(within(row).getByRole("link", { name: enrollment.study_code })).toHaveAttribute(
      "href",
      `/studies/${enrollment.study_code}`,
    );
    expect(row).toHaveTextContent("Intervention");
    expect(row).toHaveTextContent(`${enrollment.completed_visits} / ${enrollment.planned_visits}`);
    expect(row).toHaveTextContent("In progress");
  });

  it("lists their sessions by asking the API for this participant's, and links to a new one", async () => {
    const { fake } = await participant();
    await screen.findByText(/sessions/, { selector: "span" });
    expect(fake.callsTo("GET", "/sessions").at(-1)?.query.get("participant")).toBe("P0010");
    expect(screen.getByRole("link", { name: "Schedule a session" })).toHaveAttribute(
      "href",
      "/sessions/new?participant=P0010",
    );
  });

  it("says so when they are in no study", async () => {
    const fake = createFakeApi().on("GET", "/participants/:code", { ...participantDetail, enrollments: [] });
    await participant("/participants/P0010", { fake });
    expect(screen.getByText("Not enrolled in any study.")).toBeInTheDocument();
  });

  it("shows the API's answer for a code that is nobody", async () => {
    const fake = createFakeApi().on(
      "GET",
      "/participants/:code",
      json(
        {
          type: "urn:labtrack-api:problem:participant-not-found",
          title: "There is no such participant",
          status: 404,
          detail: "There is no participant P9999.",
        },
        404,
      ),
    );
    renderApp({ path: "/participants/P9999", fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("There is no such participant");
    expect(alert).toHaveTextContent("There is no participant P9999.");
  });
});

describe("a study", () => {
  async function study(path = "/studies/EMG-03", options: Parameters<typeof renderApp>[0] = {}) {
    const view = renderApp({ path, ...options });
    await screen.findByRole("heading", { level: 1, name: /^[A-Z]{3}-\d{2}$/ });
    await screen.findByRole("table");
    return view;
  }
  const lastCall = (fake: ReturnType<typeof createFakeApi>) =>
    fake.callsTo("GET", "/studies/EMG-03/participants").at(-1);

  it("says what the study is, how long it runs and how many were enrolled of how many planned", async () => {
    await study();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(studyEmg03.code);
    expect(screen.getByText(studyEmg03.title)).toBeInTheDocument();
    expect(fact("Period")).toHaveTextContent(`${studyEmg03.started_on} to now`);
    expect(fact("Visits per participant")).toHaveTextContent(String(studyEmg03.planned_visits));
    expect(fact("Enrolled / planned")).toHaveTextContent(`${studyEmg03.enrolled} / ${studyEmg03.target_n}`);
    expect(screen.getByRole("link", { name: "Sessions of this study" })).toHaveAttribute(
      "href",
      "/sessions?study=EMG-03",
    );
  });

  it("shows the progress of the participants as a bar with the numbers in its label", async () => {
    await study();
    const { finished, in_progress, not_started, withdrawn } = studyEmg03;
    expect(
      screen.getByRole("img", {
        name: `Participants of EMG-03: Finished ${finished}, In progress ${in_progress}, Not started ${not_started}, Withdrawn ${withdrawn}`,
      }),
    ).toBeInTheDocument();
  });

  it("lists the participants of the study with their progress", async () => {
    await study();
    const rows = rowsOf();
    expect(rows).toHaveLength(studyParticipantsPage1.items.length);
    const first = at(studyParticipantsPage1.items, 0);
    expect(within(at(rows, 0)).getByRole("link", { name: first.participant_code })).toHaveAttribute(
      "href",
      `/participants/${first.participant_code}`,
    );
    expect(at(rows, 0)).toHaveTextContent("Finished");
    expect(at(rows, 1)).toHaveTextContent("In progress");
  });

  it("adds the next page with its cursor", async () => {
    const { user, fake } = await study();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    await screen.findByText(
      `Showing ${studyParticipantsPage1.items.length + studyParticipantsPage2.items.length} participants`,
    );
    expect(lastCall(fake)?.query.get("cursor")).toBe(studyParticipantsPage1.next_cursor);
  });

  it("filters the participants by group and by progress, through the API", async () => {
    const { user, fake } = await study();
    await user.selectOptions(screen.getByLabelText("Group"), "Control");
    await waitFor(() => {
      expect(lastCall(fake)?.query.get("group")).toBe("control");
    });
    await user.selectOptions(screen.getByLabelText("Progress"), "Finished");
    await waitFor(() => {
      expect(lastCall(fake)?.query.get("progress")).toBe("finished");
    });
    expect(lastCall(fake)?.query.get("group")).toBe("control");
    expect(lastCall(fake)?.query.has("cursor")).toBe(false);
  });

  it("shows the API's answer for a study that does not exist", async () => {
    renderApp({ path: "/studies/XYZ-99" });
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no such study");
  });

  it("says 'to now' for a study without an end, and the end day for one that has ended", async () => {
    const ended = { ...studyEmg03, ended_on: "2026-08-28" };
    const fake = createFakeApi().on("GET", "/studies/:code", ended);
    await study("/studies/EMG-03", { fake });
    expect(fact("Period")).toHaveTextContent(`${studyEmg03.started_on} to 2026-08-28`);
  });
});

describe("the main menu and the pages that do not exist", () => {
  it("leads to every part of the app and marks the one the person is in", async () => {
    const { user } = renderApp({ path: "/devices" });
    await screen.findByRole("heading", { level: 1, name: "Devices" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(
      within(nav)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Overview", "Sessions", "Participants", "Devices", "Reports"]);
    expect(within(nav).getByRole("link", { name: "Devices" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");

    await user.click(within(nav).getByRole("link", { name: "Reports" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
    expect(within(nav).getByRole("link", { name: "Reports" })).toHaveAttribute("aria-current", "page");
  });

  it("marks 'Sessions' while a session is open, and not 'Overview' on every page", async () => {
    renderApp({ path: "/sessions/252" });
    await screen.findByRole("heading", { level: 1, name: "Session #252" });
    const nav = screen.getByRole("navigation", { name: "Main" });
    expect(within(nav).getByRole("link", { name: "Sessions" })).toHaveAttribute("aria-current", "page");
    expect(within(nav).getByRole("link", { name: "Overview" })).not.toHaveAttribute("aria-current");
  });

  it("has a skip link to the content", async () => {
    renderApp({ path: "/reports" });
    await screen.findByRole("heading", { level: 1, name: "Reports" });
    expect(screen.getByRole("link", { name: "Skip to the content" })).toHaveAttribute("href", "#main");
    expect(document.getElementById("main")).not.toBeNull();
  });

  it("says that an address leads nowhere, and does not ask the API", async () => {
    const { fake } = renderApp({ path: "/nothing/here" });
    expect(
      await screen.findByRole("heading", { level: 1, name: "There is no such page" }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back to the overview" })).toHaveAttribute("href", "/");
    expect(fake.calls.map((call) => call.path)).not.toContain("/nothing/here");
  });

  it("shows who is connected, to what, and with which kind of key", async () => {
    renderApp({ path: "/reports" });
    await screen.findByRole("heading", { level: 1, name: "Reports" });
    const connection = screen.getByLabelText("Connection");
    expect(connection).toHaveTextContent("Write key");
    expect(connection).toHaveTextContent("API 0.1.0");
    expect(connection).toHaveTextContent("labtrack_web");
    expect(connection).toHaveTextContent("http://lab.test/api");
    expect(within(connection).getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });
});
