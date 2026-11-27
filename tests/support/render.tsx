/**
 * Renders the whole app (router, cache, connection) on top of a FakeApi, as a person would find it: either not
 * connected yet, or with a connection this tab already had.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, useLocation } from "react-router";
import { App } from "../../src/App";
import type { Scope } from "../../src/api/types";
import { ConnectionProvider } from "../../src/connection/ConnectionContext";
import { BASE, createFakeApi, WRITE_KEY, type FakeApi } from "./fakeApi";

export const STORAGE_KEY = "labtrack-web:connection";

type Keeper = NonNullable<Parameters<typeof ConnectionProvider>[0]["storage"]>;

export interface Options {
  /** Where the browser is when the app starts. */
  path?: string;
  fake?: FakeApi;
  /** The key this tab already had saved. `null`: nobody has connected yet. */
  key?: string | null;
  /** What the scope probe found out earlier in this tab. "ask": nothing saved, so the app asks the API again. */
  scope?: Scope | "ask";
  /** Where the connection is kept. Default: the sessionStorage of the test browser. */
  storage?: Keeper | null;
}

/** Prints the address the router is at, so a test can say where the app went. */
function Where() {
  const location = useLocation();
  return <p data-testid="where">{`${location.pathname}${location.search}`}</p>;
}

export function renderApp({
  path = "/",
  fake = createFakeApi(),
  key = WRITE_KEY,
  scope = "write",
  storage,
}: Options = {}) {
  if (key !== null) {
    const saved = scope === "ask" ? { baseUrl: BASE, apiKey: key } : { baseUrl: BASE, apiKey: key, scope };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(saved));
  }
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
  const user = userEvent.setup();
  const view = render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[path]}>
        <ConnectionProvider fetchImpl={fake.fetch} {...(storage === undefined ? {} : { storage })}>
          <App />
          <Where />
        </ConnectionProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  const where = (): string => view.getByTestId("where").textContent;
  return { ...view, fake, user, queryClient, where };
}
