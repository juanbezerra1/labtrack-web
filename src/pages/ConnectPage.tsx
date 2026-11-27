import { useState, type SubmitEvent } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { ErrorNotice, Field } from "../components/ui";
import { useConnection } from "../connection/ConnectionContext";

const DEFAULT_BASE = import.meta.env.VITE_LABTRACK_API_BASE ?? "/api";

export function ConnectPage() {
  const { state, connect } = useConnection();
  const navigate = useNavigate();
  const location = useLocation();
  const [baseUrl, setBaseUrl] = useState(DEFAULT_BASE);
  const [apiKey, setApiKey] = useState("");
  const from = (location.state as { from?: string } | null)?.from ?? "/";

  if (state.phase === "connected") return <Navigate to={from} replace />;

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (await connect({ baseUrl, apiKey: apiKey.trim() })) void navigate(from, { replace: true });
  }

  const busy = state.phase === "connecting";
  return (
    <main className="connect" id="main">
      <h1>LabTrack</h1>
      <p className="subtitle">A dashboard for the studies, sessions and recordings of the lab.</p>
      <form onSubmit={(event) => void submit(event)} noValidate>
        <Field
          id="base-url"
          label="API address"
          hint="/api is this app's own address, which forwards to the API."
        >
          {(control) => (
            <input
              {...control}
              name="baseUrl"
              value={baseUrl}
              onChange={(e) => setBaseUrl(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>
        <Field
          id="api-key"
          label="API key"
          hint="A read key to look around, a write key to also schedule and change things."
        >
          {(control) => (
            <input
              {...control}
              name="apiKey"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              autoComplete="off"
              spellCheck={false}
            />
          )}
        </Field>
        <button type="submit" className="primary" disabled={busy || apiKey.trim() === ""}>
          {busy ? "Connecting…" : "Connect"}
        </button>
      </form>
      {state.phase === "failed" && <ErrorNotice error={state.error} />}
      <p className="small muted">
        The key stays in this browser tab (it is forgotten when the tab closes) and goes only to the address
        above.
      </p>
      <p className="small muted">
        Connecting makes one change request that the API is bound to refuse (a 404 or 403 shows in the browser
        console). That is how the app learns whether the key can write, and it changes nothing.
      </p>
    </main>
  );
}
