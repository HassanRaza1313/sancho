import "@fontsource-variable/figtree";
import "@fontsource/sansita/800-italic.css";
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App.tsx";
import "./styles.css";

// Loaded only at /admin, so travellers never download it.
const Admin = lazy(() => import("./Admin.tsx").then((m) => ({ default: m.Admin })));

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {location.pathname.endsWith("/admin") ? <Suspense><Admin /></Suspense> : <App />}
  </StrictMode>,
);
