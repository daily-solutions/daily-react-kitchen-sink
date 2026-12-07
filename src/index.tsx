import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Prebuilt } from "./Prebuilt";
import { DailyProvider } from "@daily-co/daily-react";
import App from "./App";
import { BgFirstFramesRepro } from "./BgFirstFramesRepro";

const container = document.getElementById("root");

if (!container) {
  throw new Error("No root element found");
}

const root = createRoot(container);

// Get the value from the url
const urlParams = new URLSearchParams(window.location.search);
const isPrebuilt = urlParams.get("prebuilt") ?? false;
// T-6787 repro: /?repro=t6787&mode=blur|image
const isT6787Repro = urlParams.get("repro") === "t6787";

root.render(
  <StrictMode>
    {isPrebuilt ? (
      <Prebuilt />
    ) : isT6787Repro ? (
      <DailyProvider>
        <BgFirstFramesRepro />
      </DailyProvider>
    ) : (
      <DailyProvider
        subscribeToTracksAutomatically={false}
        dailyConfig={{ useDevicePreferenceCookies: true }}
      >
        <App />
      </DailyProvider>
    )}
  </StrictMode>
);
