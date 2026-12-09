import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./styles/standalone-ui.css";
import "./agent-run/agent-run.css";
import "./agent-run/console.css";
import "./story/story.css";
import "./top-menu/top-menu.css";
import "./evidence/evidence.css";
import "./diagram-kit/diagram-kit.css";
import "./components/JsonPane.css";
import "./components/VerifyMark.css";
import "./app.css";

createRoot(document.getElementById("root")).render(<App />);
