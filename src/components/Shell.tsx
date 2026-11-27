import { NavLink, Outlet } from "react-router";
import { useConnection, useLink } from "../connection/ConnectionContext";
import { Badge } from "./ui";

const NAV = [
  { to: "/", label: "Overview", end: true },
  { to: "/sessions", label: "Sessions" },
  { to: "/participants", label: "Participants" },
  { to: "/devices", label: "Devices" },
  { to: "/reports", label: "Reports" },
];

const SCOPE_LABEL = { read: "Read-only key", write: "Write key", unknown: "Key" } as const;

export function Shell() {
  const { health, scope, connection } = useLink();
  const { disconnect } = useConnection();
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to the content
      </a>
      <aside className="sidebar">
        <p className="brand">LabTrack</p>
        <nav aria-label="Main">
          <ul>
            {NAV.map((item) => (
              <li key={item.to}>
                <NavLink to={item.to} end={item.end ?? false}>
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <div className="connection" role="group" aria-label="Connection">
          <p>
            <Badge tone={scope === "write" ? "good" : "neutral"}>{SCOPE_LABEL[scope]}</Badge>
          </p>
          <p className="small">
            API {health.api_version}
            <br />
            database <code>{health.database}</code>
            <br />
            at <code>{connection.baseUrl}</code>
          </p>
          <button type="button" onClick={disconnect}>
            Disconnect
          </button>
        </div>
      </aside>
      <main id="main" tabIndex={-1}>
        <Outlet />
      </main>
    </div>
  );
}
