import React from "react";
import ReactDOM from "react-dom/client";
import { HashRouter } from "react-router-dom";
import AppRoutes from "./app/routes";
import { getTheme, setTheme } from "./lib/theme";
import "./styles/tokens.css";
import "./styles/global.css";

// Apply the persisted (or OS-preferred) theme before the first paint so
// there is no flash of the wrong theme.
setTheme(getTheme());

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <HashRouter>
      <AppRoutes />
    </HashRouter>
  </React.StrictMode>,
);
