import { screen, waitFor, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { BASE, createFakeApi, READ_KEY, WRITE_KEY } from "./support/fakeApi";
import { renderApp, STORAGE_KEY } from "./support/render";

const PROBE = "/sessions/9007199254740991";

function saved(): unknown {
  const text = window.sessionStorage.getItem(STORAGE_KEY);
  return text === null ? null : JSON.parse(text);
}

async function connectWith(user: ReturnType<typeof renderApp>["user"], key: string) {
  await user.type(await screen.findByLabelText("API key"), key);
  await user.click(screen.getByRole("button", { name: "Connect" }));
}

describe("connecting", () => {
  it("sends a visitor with no connection to the connect page, and keeps nothing yet", async () => {
    const { where, fake } = renderApp({ key: null });
    expect(await screen.findByRole("heading", { name: "LabTrack" })).toBeInTheDocument();
    expect(where()).toBe("/connect");
    expect(fake.calls).toHaveLength(0);
    expect(saved()).toBeNull();
  });

  it("does not offer to connect without a key", async () => {
    renderApp({ key: null });
    expect(await screen.findByRole("button", { name: "Connect" })).toBeDisabled();
  });

  it("checks the address, the key and then what the key may do, in that order, and lands on the overview", async () => {
    const { user, fake, where } = renderApp({ key: null });
    await connectWith(user, WRITE_KEY);
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(where()).toBe("/");
    expect(fake.calls.slice(0, 3).map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /health",
      "GET /studies",
      `PATCH ${PROBE}`,
    ]);
    expect(screen.getByText("Write key")).toBeInTheDocument();
    expect(screen.getByText(/API 0\.1\.0/)).toBeInTheDocument();
  });

  it("names the block that says what is connected, so that a screen reader can say it", async () => {
    const { user } = renderApp({ key: null });
    await connectWith(user, WRITE_KEY);
    // aria-label on a div that has no role is ignored by screen readers (axe: aria-prohibited-attr)
    const block = await screen.findByRole("group", { name: "Connection" });
    expect(block).toHaveTextContent("Write key");
    expect(block).toHaveTextContent(/at \/api/);
    expect(within(block).getByRole("button", { name: "Disconnect" })).toBeInTheDocument();
  });

  it("learns that a read key is read-only, and says so", async () => {
    const { user } = renderApp({ key: null });
    await connectWith(user, READ_KEY);
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(screen.getByText("Read-only key")).toBeInTheDocument();
    expect(saved()).toEqual({ baseUrl: "/api", apiKey: READ_KEY, scope: "read" });
  });

  it("keeps the connection and its scope for this tab, so a reload does not ask again", async () => {
    const { user } = renderApp({ key: null });
    await connectWith(user, WRITE_KEY);
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(saved()).toEqual({ baseUrl: "/api", apiKey: WRITE_KEY, scope: "write" });
  });

  it("refuses a key the API does not know, says why, and saves nothing", async () => {
    const { user, where, fake } = renderApp({ key: null });
    await connectWith(user, "not-a-key");
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The API key is not valid");
    expect(alert).toHaveTextContent("Check the key, or ask for a new one.");
    expect(where()).toBe("/connect");
    expect(saved()).toBeNull();
    // it never got as far as asking what the key may do
    expect(fake.callsTo("PATCH", PROBE)).toHaveLength(0);
  });

  it("says that the API does not answer, and where it looked", async () => {
    const { user } = renderApp({ key: null, fake: createFakeApi().goOffline() });
    await connectWith(user, WRITE_KEY);
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("The API does not answer");
    expect(alert).toHaveTextContent(/Could not reach the API at http:\/\/localhost(:\d+)?\/api/);
    expect(saved()).toBeNull();
  });

  it("can try again after a failure with another key", async () => {
    const { user } = renderApp({ key: null });
    await connectWith(user, "not-a-key");
    await screen.findByRole("alert");
    await user.clear(screen.getByLabelText("API key"));
    await user.type(screen.getByLabelText("API key"), READ_KEY);
    await user.click(screen.getByRole("button", { name: "Connect" }));
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
  });

  it("trims the key that was pasted with a space or a line break", async () => {
    const { user, fake } = renderApp({ key: null });
    await connectWith(user, `  ${WRITE_KEY}\n`);
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    expect(fake.callsTo("GET", "/studies")[0]?.headers.get("X-API-Key")).toBe(WRITE_KEY);
    expect(saved()).toEqual({ baseUrl: "/api", apiKey: WRITE_KEY, scope: "write" });
  });

  it("takes the person back to the page they asked for, once connected", async () => {
    const { user, where } = renderApp({ key: null, path: "/devices?status=overdue" });
    await connectWith(user, WRITE_KEY);
    expect(await screen.findByRole("heading", { level: 1, name: "Devices" })).toBeInTheDocument();
    expect(where()).toBe("/devices?status=overdue");
  });

  it("explains, on the page, the one request that the API is bound to refuse", async () => {
    renderApp({ key: null });
    expect(await screen.findByText(/one change request that the API is bound to refuse/)).toBeInTheDocument();
  });
});

describe("a connection this tab already had", () => {
  it("is picked up after a reload without showing the connect page and without asking what the key may do", async () => {
    const { fake, where } = renderApp({ scope: "write" });
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(where()).toBe("/");
    expect(fake.callsTo("PATCH", PROBE)).toHaveLength(0);
    expect(screen.getByText("Write key")).toBeInTheDocument();
  });

  it("asks what the key may do when the scope was never found out", async () => {
    const { fake } = renderApp({ key: READ_KEY, scope: "ask" });
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(fake.callsTo("PATCH", PROBE)).toHaveLength(1);
    expect(screen.getByText("Read-only key")).toBeInTheDocument();
  });

  it("opens the page that was asked for", async () => {
    renderApp({ path: "/reports" });
    expect(await screen.findByRole("heading", { level: 1, name: "Reports" })).toBeInTheDocument();
  });

  it("falls back to the connect page, with the reason, when the API no longer accepts the key", async () => {
    const { where } = renderApp({ key: "a-key-that-was-revoked", path: "/devices" });
    expect(await screen.findByRole("alert")).toHaveTextContent("The API key is not valid");
    expect(where()).toBe("/connect");
  });

  it("starts disconnected, and does not crash, when what is saved is not ours", async () => {
    window.sessionStorage.setItem(STORAGE_KEY, "{not json");
    const { where } = renderApp({ key: null });
    expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(where()).toBe("/connect");
  });

  it("ignores a saved scope it does not know, and asks again", async () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ baseUrl: BASE, apiKey: WRITE_KEY, scope: "admin" }),
    );
    const { fake } = renderApp({ key: null });
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    expect(fake.callsTo("PATCH", PROBE)).toHaveLength(1);
    expect(screen.getByText("Write key")).toBeInTheDocument();
  });
});

describe("disconnecting", () => {
  it("forgets the key and goes back to the connect page", async () => {
    const { user, where } = renderApp();
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(await screen.findByRole("button", { name: "Connect" })).toBeInTheDocument();
    expect(where()).toBe("/connect");
    expect(saved()).toBeNull();
  });

  it("does not show the answers of the old key to the next one", async () => {
    const { user, fake } = renderApp({ key: WRITE_KEY });
    await screen.findByRole("link", { name: "EMG-03" });
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await connectWith(user, READ_KEY);
    await screen.findByRole("heading", { level: 1, name: "Overview" });
    await screen.findByRole("link", { name: "EMG-03" });
    // the studies were asked for again with the new key, not taken from the cache of the old one
    const keys = fake.callsTo("GET", "/studies").map((call) => call.headers.get("X-API-Key"));
    expect(keys.at(-1)).toBe(READ_KEY);
  });

  it("works when the browser will not keep anything", async () => {
    const blocked = {
      getItem: (): string | null => {
        throw new Error("blocked");
      },
      setItem: (): void => {
        throw new Error("blocked");
      },
      removeItem: (): void => {
        throw new Error("blocked");
      },
    };
    const { user } = renderApp({ key: null, storage: blocked });
    await connectWith(user, WRITE_KEY);
    expect(await screen.findByRole("heading", { level: 1, name: "Overview" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Connect" })).toBeInTheDocument();
    });
  });
});
