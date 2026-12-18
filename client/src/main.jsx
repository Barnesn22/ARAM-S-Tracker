import React from "react";
import "./index.css"
import { createRoot } from "react-dom/client";
import App from "./App.jsx";

if (__STATIC__ && !window.location.hash) {
  window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}#/`);
}

const container = document.getElementById("root");
const root = createRoot(container);
root.render(<App />);
