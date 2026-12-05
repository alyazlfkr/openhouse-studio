import "./lib/font-loader.ts";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import { initPwaListeners, registerOpenHouseServiceWorker } from "./lib/pwa.ts";
import "./index.css";

initPwaListeners();
if (import.meta.env.PROD) {
  void registerOpenHouseServiceWorker();
}

const rootElement = document.getElementById("root");
if (rootElement) {
  createRoot(rootElement).render(
    <StrictMode>
      <App />
    </StrictMode>
  );
}
