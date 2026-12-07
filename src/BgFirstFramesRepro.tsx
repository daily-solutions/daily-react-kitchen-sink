import { useCallback, useRef, useState } from "react";
import { DailyEventObject, DailyEventObjectTrack } from "@daily-co/daily-js";
import { useDaily, useDailyEvent } from "@daily-co/daily-react";

// T-6787 repro: on a pre-join "hair check", the first frames of the processed
// camera track show the real background, even though inputSettings are passed
// straight to startCamera(). This page never calls join(): it only starts the
// camera with a background processor, then captures every frame of the local
// track for the first few seconds so you can see exactly when the effect kicks in.
//
// URL: /?repro=t6787&mode=blur   (or mode=image)
// Reload the page for each run, so every run is a cold start like the customer's.

const urlParams = new URLSearchParams(window.location.search);
const mode = urlParams.get("mode") === "image" ? "image" : "blur";

// An opaque solid-green PNG, so any real-background pixel stands out.
// (A transparent PNG would let the room show through and hide the bug.)
const makeBgImage = async (): Promise<ArrayBuffer> => {
  const canvas = new OffscreenCanvas(1280, 720);
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = "#00b050";
    ctx.fillRect(0, 0, 1280, 720);
  }
  const blob = await canvas.convertToBlob({ type: "image/png" });
  return blob.arrayBuffer();
};

const CAPTURE_MS = 3000;
const THUMB_W = 160;
const THUMB_H = 90;

interface FrameShot {
  index: number;
  ms: number; // ms since "Start camera" was clicked
  dataUrl: string;
}

interface Mark {
  label: string;
  ms: number;
}

export const BgFirstFramesRepro = () => {
  const callObject = useDaily();
  const t0 = useRef(0);
  const capturing = useRef(false);
  const [marks, setMarks] = useState<Mark[]>([]);
  const [frames, setFrames] = useState<FrameShot[]>([]);
  const [running, setRunning] = useState(false);

  const since = () => Math.round(performance.now() - t0.current);

  const mark = useCallback((label: string) => {
    const m = { label, ms: since() };
    console.log(`[T-6787] ${m.ms}ms ${label}`);
    setMarks((prev) => [...prev, m]);
  }, []);

  // Capture every frame of the processed local video track for CAPTURE_MS.
  const captureFrames = useCallback(
    (track: MediaStreamTrack) => {
      if (capturing.current) return;
      capturing.current = true;
      mark(`capture attached to track ${track.id.slice(0, 8)}`);

      const video = document.createElement("video");
      video.muted = true;
      video.playsInline = true;
      video.srcObject = new MediaStream([track]);
      const canvas = document.createElement("canvas");
      canvas.width = THUMB_W;
      canvas.height = THUMB_H;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      let index = 0;
      const captureStart = performance.now();
      const onFrame: VideoFrameRequestCallback = (now) => {
        const ms = Math.round(now - t0.current);
        ctx.drawImage(video, 0, 0, THUMB_W, THUMB_H);
        const shot: FrameShot = {
          index: ++index,
          ms,
          dataUrl: canvas.toDataURL("image/jpeg", 0.7),
        };
        setFrames((prev) => [...prev, shot]);
        if (now - captureStart < CAPTURE_MS) {
          video.requestVideoFrameCallback(onFrame);
        } else {
          mark("capture finished");
          setRunning(false);
        }
      };
      video.requestVideoFrameCallback(onFrame);
      video.play().catch((err: unknown) => console.error(err));
    },
    [mark]
  );

  useDailyEvent(
    "track-started",
    useCallback(
      (evt: DailyEventObjectTrack) => {
        if (!evt.participant?.local || evt.type !== "video") return;
        mark("track-started (local video)");
        captureFrames(evt.track);
      },
      [captureFrames, mark]
    )
  );

  useDailyEvent(
    "input-settings-updated",
    useCallback(
      (evt: DailyEventObject) => {
        console.log("logEvent: input-settings-updated", evt);
        mark("input-settings-updated");
      },
      [mark]
    )
  );

  const start = useCallback(async () => {
    if (!callObject) return;
    setRunning(true);
    const bgImage = mode === "image" ? await makeBgImage() : undefined;
    t0.current = performance.now();
    mark(`startCamera() called, mode=${mode}`);
    callObject
      .startCamera({
        startAudioOff: true,
        inputSettings: {
          video: {
            processor:
              mode === "image"
                ? { type: "background-image", config: { source: bgImage } }
                : { type: "background-blur", config: { strength: 1 } },
          },
        },
      })
      .then(() => {
        mark("startCamera() resolved");
        // Fallback in case track-started fired before our listener saw it.
        const track = callObject.participants().local?.tracks.video.persistentTrack;
        if (track) captureFrames(track);
      })
      .catch((err: unknown) => {
        console.error(err);
        setRunning(false);
      });
  }, [callObject, captureFrames, mark]);

  return (
    <div style={{ padding: 16, fontFamily: "sans-serif" }}>
      <h2>T-6787: first processed frames on a hair check (no join)</h2>
      <p>
        Mode: <b>{mode}</b> (switch with <code>?repro=t6787&amp;mode=blur</code>{" "}
        or <code>mode=image</code>). Reload the page between runs.
      </p>
      <button disabled={running || frames.length > 0} onClick={() => void start()}>
        Start camera
      </button>{" "}
      <button onClick={() => window.location.reload()}>Reload for new run</button>

      <h3>Timeline</h3>
      <ul>
        {marks.map((m, i) => (
          <li key={i}>
            <code>{m.ms}ms</code> {m.label}
          </li>
        ))}
      </ul>

      <h3>
        Captured frames ({frames.length}): look for frames that show the real
        background
      </h3>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {frames.map((f) => (
          <figure key={f.index} style={{ margin: 0, fontSize: 11 }}>
            <img src={f.dataUrl} width={THUMB_W} height={THUMB_H} />
            <figcaption>
              #{f.index} @ {f.ms}ms
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
};
