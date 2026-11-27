import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import devices from "./fixtures/devices.json";
import visitExists from "./fixtures/problem-visit-already-exists.json";
import validation from "./fixtures/problem-validation-error.json";
import researchers from "./fixtures/researchers.json";
import sessionScheduled from "./fixtures/session-scheduled.json";
import { createFakeApi, json, READ_KEY } from "./support/fakeApi";
import { renderApp } from "./support/render";

const deviceId = (serial: string): number => {
  const found = devices.items.find((d) => d.serial_no === serial);
  if (!found) throw new Error(`no device ${serial} in the fixture`);
  return found.device_id;
};

async function form(path = "/sessions/new", options: Parameters<typeof renderApp>[0] = {}) {
  const view = renderApp({ path, ...options });
  await screen.findByRole("heading", { level: 1, name: "Schedule a session" });
  await screen.findByRole("checkbox", { name: /SN-DYN-01/ });
  return view;
}

type User = Awaited<ReturnType<typeof form>>["user"];

/** Fills in everything a session needs, the way a person would. */
async function fillIn(
  user: User,
  over: Partial<Record<"participant" | "visit" | "room" | "protocol" | "bookedBy", string>> = {},
) {
  await user.selectOptions(screen.getByLabelText("Study"), "EMG-03");
  await user.type(screen.getByLabelText("Participant"), over.participant ?? "p0010");
  await user.clear(screen.getByLabelText("Visit number"));
  await user.type(screen.getByLabelText("Visit number"), over.visit ?? "5");
  fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-12-04T09:00" } });
  fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2026-12-04T10:30" } });
  const first = researchers.items[0];
  const name = `${first?.full_name} (${first?.role})`;
  await screen.findByRole("option", { name });
  await user.selectOptions(screen.getByLabelText("Researcher"), name);
  await user.type(screen.getByLabelText("Room"), over.room ?? "r05");
  if (over.protocol) await user.type(screen.getByLabelText("Protocol version (optional)"), over.protocol);
  if (over.bookedBy) await user.type(screen.getByLabelText("Booked by (optional)"), over.bookedBy);
  await user.click(screen.getByRole("checkbox", { name: /SN-DYN-01/ }));
  await user.click(screen.getByRole("checkbox", { name: /SN-EMG-05/ }));
}

const submit = (user: User) => user.click(screen.getByRole("button", { name: "Schedule the session" }));

describe("the form to schedule a session", () => {
  it("lists the devices that can be booked with the state of their calibration, and leaves out retired ones", async () => {
    await form();
    const boxes = screen.getAllByRole("checkbox");
    const retired = devices.items.filter((d) => d.calibration_status === "retired");
    expect(retired.length).toBeGreaterThan(0);
    expect(boxes).toHaveLength(devices.items.length - retired.length);
    for (const device of retired)
      expect(screen.queryByRole("checkbox", { name: new RegExp(device.serial_no) })).toBeNull();
    expect(screen.getByRole("checkbox", { name: /SN-DYN-02.*Overdue/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /SN-EMG-08.*Never calibrated/ })).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /SN-DYN-01.*Calibrated/ })).toBeInTheDocument();
  });

  it("is filled in from the address when it comes from a participant's page", async () => {
    await form("/sessions/new?participant=P0010&study=EMG-03");
    expect(screen.getByLabelText("Participant")).toHaveValue("P0010");
    expect(screen.getByLabelText("Study")).toHaveValue("EMG-03");
  });

  it("tells everything that is missing at once, each under its own field, and sends nothing", async () => {
    const { user, fake } = await form();
    await submit(user);
    const note = (label: string) => expect(screen.getByLabelText(label)).toHaveAccessibleDescription();
    expect(screen.getByLabelText("Study")).toHaveAccessibleDescription("Pick a study.");
    expect(screen.getByLabelText("Participant")).toHaveAccessibleDescription(
      "Participant codes look like P0042.",
    );
    expect(screen.getByLabelText("Researcher")).toHaveAccessibleDescription("Pick a researcher.");
    expect(screen.getByLabelText("Room")).toHaveAccessibleDescription("Rooms look like R03.");
    expect(screen.getByLabelText("Starts")).toHaveAccessibleDescription(
      "Pick the day and the time it starts.",
    );
    expect(screen.getByLabelText("Ends")).toHaveAccessibleDescription("Pick the day and the time it ends.");
    expect(screen.getByRole("group", { name: "Devices" })).toHaveTextContent("Book at least one device.");
    expect(screen.getByLabelText("Study")).toHaveAttribute("aria-invalid", "true");
    expect(screen.getByLabelText("Visit number")).not.toHaveAttribute("aria-invalid");
    note("Room");
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(0);
  });

  it("does not accept an end that is not after the start", async () => {
    const { user, fake } = await form();
    await fillIn(user);
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2026-12-04T09:00" } });
    await submit(user);
    expect(screen.getByLabelText("Ends")).toHaveAccessibleDescription("It has to end after it starts.");
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(0);
  });

  it("does not accept a visit number below 1", async () => {
    const { user, fake } = await form();
    await fillIn(user, { visit: "0" });
    await submit(user);
    expect(screen.getByLabelText("Visit number")).toHaveAccessibleDescription(
      "The visit number is 1 or more.",
    );
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(0);
  });

  it("asks the API who worked at the lab on the day of the start, by the lab's calendar", async () => {
    const { fake } = await form();
    expect(screen.getByLabelText("Researcher")).toHaveAccessibleDescription(
      "Pick the start first to see who worked at the lab that day.",
    );
    // 23:30 in São Paulo is already the next day in UTC: the day that counts is the lab's
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-12-04T23:30" } });
    await waitFor(() => {
      expect(fake.callsTo("GET", "/researchers").at(-1)?.query.get("employed_on")).toBe("2026-12-04");
    });
    expect(screen.getByLabelText("Researcher")).toHaveAccessibleDescription(
      "Only those who worked at the lab on that day.",
    );
    const options = within(screen.getByLabelText("Researcher")).getAllByRole("option");
    expect(options).toHaveLength(researchers.items.length + 1);
    expect(options[1]).toHaveTextContent(
      `${researchers.items[0]?.full_name} (${researchers.items[0]?.role})`,
    );
  });

  it("forgets a researcher who did not work on the day of a new start, instead of keeping them out of sight", async () => {
    const fake = createFakeApi().on("GET", "/researchers", (call) =>
      call.query.get("employed_on") === "2026-12-05"
        ? { items: researchers.items.slice(1), next_cursor: null }
        : researchers,
    );
    const { user } = await form("/sessions/new", { fake });
    await fillIn(user);
    const select = screen.getByLabelText("Researcher");
    expect(select).toHaveValue(String(researchers.items[0]?.researcher_id));

    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-12-05T09:00" } });
    fireEvent.change(screen.getByLabelText("Ends"), { target: { value: "2026-12-05T10:30" } });
    await waitFor(() => {
      expect(select).toHaveValue("");
    });
    await submit(user);
    expect(select).toHaveAccessibleDescription("Pick a researcher.");
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(0);
  });

  it("keeps the researcher when the new day's list still has them", async () => {
    const { user } = await form();
    await fillIn(user);
    fireEvent.change(screen.getByLabelText("Starts"), { target: { value: "2026-12-07T09:00" } });
    await waitFor(() => {
      expect(screen.getByLabelText("Researcher")).toHaveAccessibleDescription(
        "Only those who worked at the lab on that day.",
      );
    });
    expect(screen.getByLabelText("Researcher")).toHaveValue(String(researchers.items[0]?.researcher_id));
  });

  it("sends what was filled in, in the form the API checks, with the lab's offset, and opens the session it made", async () => {
    const { user, fake, where } = await form();
    await fillIn(user, { protocol: "v3", bookedBy: "Juan" });
    await submit(user);

    await screen.findByRole("heading", { level: 1, name: `Session #${sessionScheduled.session_id}` });
    expect(where()).toBe(`/sessions/${sessionScheduled.session_id}`);
    const posts = fake.callsTo("POST", "/sessions");
    expect(posts).toHaveLength(1);
    expect(posts[0]?.body).toEqual({
      study_code: "EMG-03",
      participant_code: "P0010", // typed as p0010
      researcher_id: researchers.items[0]?.researcher_id,
      visit_no: 5,
      room: "R05", // typed as r05
      starts_at: "2026-12-04T09:00:00-03:00",
      ends_at: "2026-12-04T10:30:00-03:00",
      device_ids: [deviceId("SN-DYN-01"), deviceId("SN-EMG-05")],
      protocol_version: "v3",
      notes: { booked_by: "Juan" },
    });
  });

  it("leaves out what was not given (protocol, notes) instead of sending empty text", async () => {
    const { user, fake } = await form();
    await fillIn(user);
    await submit(user);
    await screen.findByRole("heading", { level: 1, name: /^Session #/ });
    const body = fake.callsTo("POST", "/sessions")[0]?.body as Record<string, unknown>;
    expect(body).not.toHaveProperty("protocol_version");
    expect(body).not.toHaveProperty("notes");
  });

  it("books exactly the devices that are ticked, and a device can be unticked", async () => {
    const { user, fake } = await form();
    await fillIn(user);
    await user.click(screen.getByRole("checkbox", { name: /SN-DYN-01/ }));
    expect(screen.getByRole("checkbox", { name: /SN-DYN-01/ })).not.toBeChecked();
    await submit(user);
    await screen.findByRole("heading", { level: 1, name: /^Session #/ });
    expect((fake.callsTo("POST", "/sessions")[0]?.body as { device_ids: number[] }).device_ids).toEqual([
      deviceId("SN-EMG-05"),
    ]);
  });

  it("cannot be sent twice while the API is working on it", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fake = createFakeApi().on("POST", "/sessions", async () => {
      await gate;
      return json(sessionScheduled, 201);
    });
    const { user } = await form("/sessions/new", { fake });
    await fillIn(user);
    await submit(user);
    const busy = await screen.findByRole("button", { name: "Scheduling…" });
    expect(busy).toBeDisabled();
    release();
    await screen.findByRole("heading", { level: 1, name: /^Session #/ });
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(1);
  });
});

describe("when the API refuses", () => {
  it("puts each of its messages under the field it is about, and says what was wrong in general", async () => {
    const fake = createFakeApi().on("POST", "/sessions", json(validation, 422));
    const { user, where } = await form("/sessions/new", { fake });
    await fillIn(user);
    await submit(user);

    expect(await screen.findByRole("alert")).toHaveTextContent("The request is not valid");
    expect(screen.getByLabelText("Participant")).toHaveAccessibleDescription(
      "String should match pattern '^P[0-9]{4,6}$'",
    );
    expect(screen.getByLabelText("Visit number")).toHaveAccessibleDescription(
      "Input should be greater than or equal to 1",
    );
    expect(screen.getByLabelText("Room")).toHaveAccessibleDescription(
      "String should match pattern '^R[0-9]{2}$'",
    );
    expect(screen.getByLabelText("Starts")).toHaveAccessibleDescription("Input should have timezone info");
    expect(screen.getByRole("group", { name: "Devices" })).toHaveTextContent(
      "List should have at least 1 item after validation, not 0",
    );
    expect(where()).toBe("/sessions/new");
  });

  it("keeps what the person typed when the visit already exists, and says what to do about it", async () => {
    const fake = createFakeApi().on("POST", "/sessions", json(visitExists, 409));
    const { user } = await form("/sessions/new", { fake });
    await fillIn(user);
    await submit(user);

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("This participant already has that visit number in this study");
    expect(alert).toHaveTextContent(
      "That visit number is already taken for this participant. Pick the next one.",
    );
    expect(screen.getByLabelText("Participant")).toHaveValue("p0010");
    expect(screen.getByLabelText("Visit number")).toHaveValue(5);
    expect(screen.getByRole("checkbox", { name: /SN-EMG-05/ })).toBeChecked();
  });

  it("can be corrected and sent again", async () => {
    let first = true;
    const fake = createFakeApi().on("POST", "/sessions", () => {
      if (first) {
        first = false;
        return json(visitExists, 409);
      }
      return json(sessionScheduled, 201);
    });
    const { user, fake: used } = await form("/sessions/new", { fake });
    await fillIn(user);
    await submit(user);
    await screen.findByRole("alert");
    await user.clear(screen.getByLabelText("Visit number"));
    await user.type(screen.getByLabelText("Visit number"), "6");
    await submit(user);
    await screen.findByRole("heading", { level: 1, name: /^Session #/ });
    expect(
      used.callsTo("POST", "/sessions").map((call) => (call.body as { visit_no: number }).visit_no),
    ).toEqual([5, 6]);
  });

  it("says that the key cannot write, when it cannot, and does not offer to send", async () => {
    const { fake } = await form("/sessions/new", { key: READ_KEY, scope: "read" });
    expect(screen.getByRole("status")).toHaveTextContent("This key can only read.");
    expect(screen.getByRole("button", { name: "Schedule the session" })).toBeDisabled();
    expect(fake.callsTo("POST", "/sessions")).toHaveLength(0);
  });
});
