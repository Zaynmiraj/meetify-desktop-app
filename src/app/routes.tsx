import { Route, Routes } from "react-router-dom";
import AppShell from "./AppShell";
import RecordScreen from "../screens/RecordScreen";
import LibraryScreen from "../screens/LibraryScreen";
import MeetingDetailScreen from "../screens/MeetingDetailScreen";
import SettingsScreen from "../screens/SettingsScreen";

export default function AppRoutes() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<RecordScreen />} />
        <Route path="library" element={<LibraryScreen />} />
        <Route path="library/:id" element={<MeetingDetailScreen />} />
        <Route path="settings" element={<SettingsScreen />} />
      </Route>
    </Routes>
  );
}
