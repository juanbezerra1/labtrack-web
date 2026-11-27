import { Navigate, Outlet, Route, Routes, useLocation } from "react-router";
import { useConnection } from "./connection/ConnectionContext";
import { Loading } from "./components/ui";
import { Shell } from "./components/Shell";
import { ConnectPage } from "./pages/ConnectPage";
import { DevicePage, DevicesPage } from "./pages/Devices";
import { NotFoundPage } from "./pages/NotFound";
import { OverviewPage } from "./pages/Overview";
import { ParticipantPage, ParticipantsPage } from "./pages/Participants";
import { RecordingPage } from "./pages/Recording";
import { ReportsPage } from "./pages/Reports";
import { ScheduleSessionPage } from "./pages/ScheduleSession";
import { SessionPage } from "./pages/Session";
import { SessionsPage } from "./pages/Sessions";
import { StudyPage } from "./pages/Study";

/** Every page but the first one needs a connection: without one, go and make it, and come back. */
function RequireConnection() {
  const { state } = useConnection();
  const location = useLocation();
  if (state.phase === "connecting") return <Loading what="Connecting" />;
  if (state.phase !== "connected") {
    return <Navigate to="/connect" replace state={{ from: `${location.pathname}${location.search}` }} />;
  }
  return <Outlet />;
}

export function App() {
  return (
    <Routes>
      <Route path="/connect" element={<ConnectPage />} />
      <Route element={<RequireConnection />}>
        <Route element={<Shell />}>
          <Route index element={<OverviewPage />} />
          <Route path="sessions" element={<SessionsPage />} />
          <Route path="sessions/new" element={<ScheduleSessionPage />} />
          <Route path="sessions/:id" element={<SessionPage />} />
          <Route path="recordings/:id" element={<RecordingPage />} />
          <Route path="studies/:code" element={<StudyPage />} />
          <Route path="participants" element={<ParticipantsPage />} />
          <Route path="participants/:code" element={<ParticipantPage />} />
          <Route path="devices" element={<DevicesPage />} />
          <Route path="devices/:id" element={<DevicePage />} />
          <Route path="reports" element={<ReportsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
      </Route>
    </Routes>
  );
}
