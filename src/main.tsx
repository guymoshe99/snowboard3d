import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { SnowGame } from "@/components/game/SnowGame";
import "./styles.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SnowGame />
  </StrictMode>,
);
