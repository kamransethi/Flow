// Replaces upstream src/index.tsx (see the build plugin). pixi's eval-free build must load before pixi.
import "pixi.js/unsafe-eval";
import "./installGuards";
import "./zodJitless";
import React from "react";
import ReactDOM from "react-dom/client";
import "@/index.css";
import "../ofk-canvas.css";
import App from "./OfkApp";

const rootElement = document.getElementById("root");
if (!rootElement) throw new Error("Could not find root element to mount to");
ReactDOM.createRoot(rootElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
