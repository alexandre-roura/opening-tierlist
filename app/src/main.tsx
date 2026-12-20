import "@fontsource/hanken-grotesk/400.css";
import "@fontsource/hanken-grotesk/600.css";
import "@fontsource/hanken-grotesk/700.css";
import "./styles/tokens.css";
import "./styles/base.css";
import { registerSW } from "virtual:pwa-register";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { startAutosave } from "./autosave/autosave";
import { routes } from "./routes";
import { startTheme } from "./theme/theme";

const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL });

const root = document.getElementById("root");
if (!root) throw new Error("#root introuvable");

// autoUpdate : le nouveau service worker prend la main et la page se recharge sur la nouvelle version.
registerSW({ immediate: true });

startTheme();
startAutosave();

createRoot(root).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
