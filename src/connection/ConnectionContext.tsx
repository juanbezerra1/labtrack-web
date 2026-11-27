import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createApi, type Api, type Connection, type FetchLike } from "../api/client";
import type { Health, Scope } from "../api/types";

/** A connection that works: the API answered, the key was accepted, and we know what the key may do. */
export interface Link {
  api: Api;
  connection: Connection;
  health: Health;
  scope: Scope;
  /** Changes with every new connection, so the cached answers of another key are never shown. */
  id: number;
}

export type ConnectionState =
  | { phase: "disconnected" }
  | { phase: "connecting" }
  | { phase: "failed"; error: unknown }
  | { phase: "connected"; link: Link };

interface ConnectionValue {
  state: ConnectionState;
  connect: (connection: Connection) => Promise<boolean>;
  disconnect: () => void;
}

const ConnectionContext = createContext<ConnectionValue | null>(null);

const STORAGE_KEY = "labtrack-web:connection";

interface Props {
  children: ReactNode;
  /** Tests give the app a fake network here. */
  fetchImpl?: FetchLike;
  /** Where to keep the connection for this tab. Default: sessionStorage, which the browser clears when the tab closes. */
  storage?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null;
}

interface Saved {
  connection: Connection;
  /** What the probe found out about the key earlier in this tab. Not asked again after a reload. */
  scope: Scope | undefined;
}

function readSaved(storage: Props["storage"]): Saved | null {
  try {
    const text = storage?.getItem(STORAGE_KEY);
    if (!text) return null;
    const value = JSON.parse(text) as Partial<Connection> & { scope?: unknown };
    if (typeof value.baseUrl !== "string" || typeof value.apiKey !== "string") return null;
    const scope = value.scope === "read" || value.scope === "write" ? value.scope : undefined;
    return { connection: { baseUrl: value.baseUrl, apiKey: value.apiKey }, scope };
  } catch {
    return null; // storage that is blocked, or text that is not ours: start disconnected
  }
}

export function ConnectionProvider({ children, fetchImpl, storage = window.sessionStorage }: Props) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<ConnectionState>(() =>
    readSaved(storage) ? { phase: "connecting" } : { phase: "disconnected" },
  );
  const counter = useRef(0);

  /** Find out whether this address is the API and the key a good one, and what the key may do. Changes no state. */
  const settle = useCallback(
    async (connection: Connection, knownScope?: Scope): Promise<ConnectionState> => {
      try {
        const api = createApi(connection, fetchImpl);
        const health = await api.health(); // needs no key: is this address the API?
        await api.studies(); // needs a read key: is the key good?
        const scope = knownScope ?? (await api.probeScope());
        counter.current += 1;
        queryClient.clear();
        try {
          // "unknown" is not kept: the next load asks again
          storage?.setItem(
            STORAGE_KEY,
            JSON.stringify(scope === "unknown" ? connection : { ...connection, scope }),
          );
        } catch {
          // a tab that cannot keep it still works; the person types the key again after a reload
        }
        return { phase: "connected", link: { api, connection, health, scope, id: counter.current } };
      } catch (error) {
        return { phase: "failed", error };
      }
    },
    [fetchImpl, queryClient, storage],
  );

  /** A new connection from the form: always finds out what the key may do. */
  const connect = useCallback(
    async (connection: Connection): Promise<boolean> => {
      setState({ phase: "connecting" });
      const next = await settle(connection);
      setState(next);
      return next.phase === "connected";
    },
    [settle],
  );

  const disconnect = useCallback(() => {
    try {
      storage?.removeItem(STORAGE_KEY);
    } catch {
      // nothing to forget
    }
    queryClient.clear();
    setState({ phase: "disconnected" });
  }, [queryClient, storage]);

  // After a reload, pick up the connection this tab already had. The state starts as "connecting" when there is one,
  // so nothing is set until the answer is in.
  const restored = useRef(false);
  useEffect(() => {
    if (restored.current) return;
    restored.current = true;
    const saved = readSaved(storage);
    if (saved) void settle(saved.connection, saved.scope).then(setState);
  }, [settle, storage]);

  const value = useMemo(() => ({ state, connect, disconnect }), [state, connect, disconnect]);
  return <ConnectionContext.Provider value={value}>{children}</ConnectionContext.Provider>;
}

export function useConnection(): ConnectionValue {
  const value = useContext(ConnectionContext);
  if (!value) throw new Error("useConnection needs a ConnectionProvider above it");
  return value;
}

/** The connection of a page that only exists while connected (the route guard makes sure of it). */
export function useLink(): Link {
  const { state } = useConnection();
  if (state.phase !== "connected") throw new Error("useLink was used while not connected");
  return state.link;
}
