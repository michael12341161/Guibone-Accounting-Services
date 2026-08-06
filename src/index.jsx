import React from "react";
import { createRoot } from "react-dom/client";
import "./assets/styles/index.css";
import App from "./app";
import { scheduleLoginBackgroundPreload } from "./utils/login_background_preload";

const container = document.getElementById("root");
if (!container) {
  throw new Error('Root element with id "root" not found in public/index.html');
}

const root = createRoot(container);
root.render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);

// Keep the login background warm so logging out never waits on it.
scheduleLoginBackgroundPreload();
