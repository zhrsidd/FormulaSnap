import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { isTauri } from "@tauri-apps/api/core";

const root = ReactDOM.createRoot(document.getElementById("root")!);
if (import.meta.env.MODE === "production" || isTauri()) {
  root.render(<React.StrictMode><App /></React.StrictMode>);
} else {
  document.documentElement.classList.add("browser-document");
  void import("./components/BrowserSite").then(({ BrowserSite }) => {
    root.render(<React.StrictMode><BrowserSite><App /></BrowserSite></React.StrictMode>);
  });
}
