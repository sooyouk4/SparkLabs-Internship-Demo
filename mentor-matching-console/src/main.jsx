import React from "react";
import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import SchedulePage from "./SchedulePage.jsx";

// /schedule/<token> is the mentor- and mentee-facing page reached from an email
// link. It renders on its own, without the console around it.
const m = window.location.pathname.match(/^\/schedule\/([\w-]+)/);

createRoot(document.getElementById("root")).render(
  m ? (
    <React.StrictMode>
      <SchedulePage token={m[1]} />
    </React.StrictMode>
  ) : (
    <React.StrictMode>
      <App />
    </React.StrictMode>
  )
);
