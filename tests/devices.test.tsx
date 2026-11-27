import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import deviceDetail from "./fixtures/device-detail.json";
import devices from "./fixtures/devices.json";
import { createFakeApi, json } from "./support/fakeApi";
import { renderApp } from "./support/render";
import { at } from "./support/util";

async function list(path = "/devices", options: Parameters<typeof renderApp>[0] = {}) {
  const view = renderApp({ path, ...options });
  await screen.findByRole("heading", { level: 1, name: "Devices" });
  await screen.findByRole("table");
  return view;
}

const rowOf = (serial: string): HTMLElement =>
  screen.getByRole("link", { name: serial }).closest("tr") as HTMLElement;
const lastDevicesCall = (fake: ReturnType<typeof createFakeApi>) => fake.callsTo("GET", "/devices").at(-1);
const byStatus = (status: string) => devices.items.filter((d) => d.calibration_status === status);

describe("the list of devices", () => {
  it("shows every device with what it is, where it lives and when its calibration ran out", async () => {
    await list();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(devices.items.length);
    const dyn1 = rowOf("SN-DYN-01");
    expect(dyn1).toHaveTextContent("Dynamometer");
    expect(dyn1).toHaveTextContent("Acme Grip-100");
    expect(dyn1).toHaveTextContent("R01");
    expect(dyn1).toHaveTextContent("Calibrated");
    expect(
      screen.getByText(`${devices.items.length} devices, judged as of ${devices.as_of}.`),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "SN-DYN-01" })).toHaveAttribute(
      "href",
      `/devices/${at(devices.items, 0).device_id}`,
    );
  });

  it("says how late an overdue device is, and only an overdue one", async () => {
    await list();
    for (const device of byStatus("overdue")) {
      expect(rowOf(device.serial_no)).toHaveTextContent(`Overdue ${device.days_overdue} days late`);
    }
    // the API reports the gap for a retired device too, and a person would read it as a late calibration
    const retired = at(byStatus("retired"), 0);
    expect(retired.days_overdue).toBeGreaterThan(0);
    expect(rowOf(retired.serial_no)).toHaveTextContent("Retired");
    expect(rowOf(retired.serial_no)).not.toHaveTextContent("late");
    expect(screen.getAllByText(/days late/)).toHaveLength(byStatus("overdue").length);
  });

  it("shows a dash, not 'null', for a device that never had a calibration", async () => {
    await list();
    const never = at(byStatus("never_calibrated"), 0);
    const row = rowOf(never.serial_no);
    expect(row).toHaveTextContent("Never calibrated");
    expect(row).not.toHaveTextContent("null");
    expect(within(row).getAllByText("—")).toHaveLength(2);
  });

  it("never relies on colour alone: each state has its word and its mark", async () => {
    await list();
    const overdue = within(rowOf(at(byStatus("overdue"), 0).serial_no)).getByText("Overdue");
    expect(overdue.closest(".badge")).toHaveTextContent("✕ Overdue");
    const ok = within(rowOf(at(byStatus("ok"), 0).serial_no)).getByText("Calibrated");
    expect(ok.closest(".badge")).toHaveTextContent("✓ Calibrated");
  });

  it("says there is nothing when no device matches", async () => {
    const fake = createFakeApi().on("GET", "/devices", { items: [], as_of: "2026-11-27" });
    renderApp({ path: "/devices", fake });
    expect(await screen.findByText("No device matches these filters.")).toBeInTheDocument();
  });

  it("tells the API's words when it fails, and loads again on request", async () => {
    let failing = true;
    const fake = createFakeApi().on("GET", "/devices", () =>
      failing
        ? json(
            { type: "urn:labtrack-api:problem:query-timeout", title: "The query took too long", status: 503 },
            503,
          )
        : devices,
    );
    const { user } = renderApp({ path: "/devices", fake });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The query took too long");
    failing = false;
    await user.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("table")).toBeInTheDocument();
  });
});

describe("filtering the devices", () => {
  it("filters by kind through the API, and keeps the filter in the address", async () => {
    const { user, fake, where } = await list();
    await user.selectOptions(screen.getByLabelText("Kind"), "Dynamometer");
    expect(where()).toBe("/devices?kind=dynamometer");
    await waitFor(() => {
      expect(lastDevicesCall(fake)?.query.get("kind")).toBe("dynamometer");
    });
  });

  it("filters by state through the API", async () => {
    const { user, fake, where } = await list();
    await user.selectOptions(screen.getByLabelText("Calibration"), "Overdue");
    expect(where()).toBe("/devices?status=overdue");
    await waitFor(() => {
      expect(lastDevicesCall(fake)?.query.get("calibration_status")).toBe("overdue");
    });
  });

  it("has a choice for the devices that are overdue or never calibrated: the API cannot say both, so the page keeps both", async () => {
    const { user, fake } = await list();
    await user.selectOptions(screen.getByLabelText("Calibration"), "Overdue or never calibrated");
    await waitFor(() => {
      expect(screen.getByText(/devices, judged as of/)).toBeInTheDocument();
    });
    expect(lastDevicesCall(fake)?.query.has("calibration_status")).toBe(false);
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(byStatus("overdue").length + byStatus("never_calibrated").length);
    expect(rows.every((row) => /Overdue|Never calibrated/.test(row.textContent))).toBe(true);
  });

  it("starts from the address, with the form showing what the address says", async () => {
    const { fake } = await list("/devices?kind=stimulator&status=due_soon&as_of=2026-12-04");
    expect(screen.getByLabelText("Kind")).toHaveValue("stimulator");
    expect(screen.getByLabelText("Calibration")).toHaveValue("due_soon");
    expect(screen.getByLabelText("As of (day)")).toHaveValue("2026-12-04");
    const query = lastDevicesCall(fake)?.query;
    expect(query?.get("kind")).toBe("stimulator");
    expect(query?.get("calibration_status")).toBe("due_soon");
    expect(query?.get("as_of")).toBe("2026-12-04");
  });

  it("judges on another day when one is given, and only when it is a whole day", async () => {
    const { user, fake, where } = await list();
    const input = screen.getByLabelText("As of (day)");
    expect(input).toHaveAttribute("placeholder", "YYYY-MM-DD");
    await user.type(input, "2026-1");
    expect(input).toHaveAccessibleDescription("Write the day as YYYY-MM-DD, for example 2026-12-04.");
    expect(where()).toBe("/devices");
    expect(lastDevicesCall(fake)?.query.has("as_of")).toBe(false);

    await user.type(input, "2-04");
    await waitFor(() => {
      expect(lastDevicesCall(fake)?.query.get("as_of")).toBe("2026-12-04");
    });
    expect(where()).toBe("/devices?as_of=2026-12-04");
    expect(input).toHaveAccessibleDescription("Judge overdue and due soon on another day. Default: today.");

    await user.clear(input);
    expect(where()).toBe("/devices");
  });

  it("ignores what the address says that it does not know, instead of passing it on to the API", async () => {
    const { fake } = await list("/devices?kind=banana&status=nope&as_of=tomorrow");
    const query = lastDevicesCall(fake)?.query;
    expect(query?.has("kind")).toBe(false);
    expect(query?.has("calibration_status")).toBe(false);
    expect(query?.has("as_of")).toBe(false);
    expect(screen.getByLabelText("Kind")).toHaveValue("");
    expect(screen.getByLabelText("Calibration")).toHaveValue("");
  });
});

describe("a device", () => {
  async function device(path = "/devices/2", options: Parameters<typeof renderApp>[0] = {}) {
    const view = renderApp({ path, ...options });
    await screen.findByRole("heading", { level: 1, name: /^SN-/ });
    return view;
  }
  const fact = (label: string): HTMLElement =>
    screen.getByText(label, { selector: "dt" }).closest("div") as HTMLElement;

  it("says what it is and how late its calibration is", async () => {
    await device();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("SN-DYN-02");
    expect(screen.getByText("Dynamometer · Acme Grip-100")).toBeInTheDocument();
    expect(within(screen.getByRole("banner")).getByText("Overdue")).toBeInTheDocument();
    expect(fact("Home room")).toHaveTextContent("R02");
    expect(fact("Last passed")).toHaveTextContent("2026-05-01");
    expect(fact("Valid until")).toHaveTextContent("2026-08-29");
    expect(fact("Days overdue")).toHaveTextContent("90 (as of 2026-11-27)");
  });

  it("lists every calibration, newest first as the API gives them, with who did it", async () => {
    await device();
    const rows = within(screen.getByRole("table")).getAllByRole("row").slice(1);
    expect(rows).toHaveLength(deviceDetail.calibrations.length);
    expect(at(rows, 0)).toHaveTextContent("2026-05-01");
    expect(at(rows, 0)).toHaveTextContent("2026-08-29");
    expect(at(rows, 0)).toHaveTextContent("Passed");
    expect(at(rows, 0)).toHaveTextContent("Rafael Horta");
  });

  it("shows a failed calibration as failed, and the note that came with it", async () => {
    const [first, ...rest] = deviceDetail.calibrations;
    const failed = {
      ...deviceDetail,
      calibrations: [{ ...first, passed: false, notes: "drift above tolerance" }, ...rest],
    };
    const fake = createFakeApi().on("GET", "/devices/:id", failed);
    await device("/devices/2", { fake });
    const row = at(within(screen.getByRole("table")).getAllByRole("row"), 1);
    expect(row).toHaveTextContent("Failed");
    expect(row).toHaveTextContent("drift above tolerance");
  });

  it("says plainly that a device was never calibrated", async () => {
    const never = {
      ...deviceDetail,
      calibration_status: "never_calibrated",
      last_passed_on: null,
      valid_until: null,
      days_overdue: 0,
      calibrations: [],
    };
    const fake = createFakeApi().on("GET", "/devices/:id", never);
    await device("/devices/18", { fake });
    expect(screen.getByText("This device was never calibrated.")).toBeInTheDocument();
    expect(fact("Last passed")).toHaveTextContent("never");
    expect(fact("Valid until")).toHaveTextContent("—");
    expect(screen.queryByRole("table")).toBeNull();
  });

  it("does not call a retired device overdue, though the API counts the days", async () => {
    const retired = { ...deviceDetail, calibration_status: "retired", days_overdue: 223 };
    const fake = createFakeApi().on("GET", "/devices/:id", retired);
    await device("/devices/24", { fake });
    expect(fact("Days overdue")).toHaveTextContent("does not apply: retired");
    expect(fact("Days overdue")).not.toHaveTextContent("223");
  });

  it("says 'none' when a device is not overdue", async () => {
    const fine = { ...deviceDetail, calibration_status: "ok", days_overdue: 0 };
    const fake = createFakeApi().on("GET", "/devices/:id", fine);
    await device("/devices/1", { fake });
    expect(fact("Days overdue")).toHaveTextContent("none (as of 2026-11-27)");
  });

  it.each(["0", "abc", "01", "12345678901"])("does not ask the API about device '%s'", async (id) => {
    const { fake } = renderApp({ path: `/devices/${id}` });
    expect(
      await screen.findByRole("heading", { level: 1, name: "There is no such device" }),
    ).toBeInTheDocument();
    expect(fake.calls.some((call) => call.path.startsWith("/devices/"))).toBe(false);
  });
});
