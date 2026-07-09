import { useEffect, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { Library, Mic, Moon, Settings, Sun } from "lucide-react";
import { getTheme, setTheme, type Theme } from "../lib/theme";
import { useStore } from "../store";
import ToastHost from "../components/Toast";
import "./AppShell.css";

const NAV_ITEMS = [
  { to: "/", label: "Record", icon: Mic, end: true },
  { to: "/library", label: "Library", icon: Library, end: false },
  { to: "/settings", label: "Settings", icon: Settings, end: false },
] as const;

export default function AppShell() {
  const [theme, setThemeState] = useState<Theme>(() => getTheme());
  const loaded = useStore((s) => s.loaded);
  const load = useStore((s) => s.load);
  const location = useLocation();

  useEffect(() => {
    if (!loaded) load();
  }, []);

  function toggleTheme() {
    const next: Theme = theme === "dark" ? "light" : "dark";
    setTheme(next);
    setThemeState(next);
  }

  return (
    <div className="shell">
      <aside className="shell__sidebar">
        <div className="shell__brand">
          <span className="shell__brand-mark" aria-hidden="true" />
          <span className="shell__brand-word">meetify</span>
        </div>

        <nav className="shell__nav" aria-label="Primary">
          {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
            <NavLink
              key={to}
              to={to}
              end={end}
              aria-label={label}
              className={({ isActive }) => `shell__nav-link${isActive ? " is-active" : ""}`}
            >
              <Icon className="shell__nav-icon" size={18} strokeWidth={2} aria-hidden="true" />
              <span className="shell__nav-label">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="shell__footer">
          <button
            type="button"
            className="shell__theme-toggle"
            onClick={toggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
          >
            {theme === "dark" ? (
              <Sun size={16} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Moon size={16} strokeWidth={2} aria-hidden="true" />
            )}
            <span className="shell__theme-label">{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
        </div>
      </aside>

      <main className="shell__main">
        {/* Keying on pathname remounts the page wrapper on every navigation,
            which retriggers the CSS enter animation below (a subtle,
            reduced-motion-respecting cue that the route changed). */}
        <div className="shell__page" key={location.pathname}>
          <Outlet />
        </div>
      </main>

      <ToastHost />
    </div>
  );
}
