"use client";

import { useEffect, useRef, useState } from "react";
import { CameraOffIcon, CameraOnIcon } from "@/components/cinema/CameraIcons";
import { MicIcon, MicOffIcon } from "@/components/cinema/icons";
import { SpeakerChip } from "@/components/SpeakerChip";
import { toBars } from "@/lib/levelMeter";
import type { LobbyPreview as LobbyPreviewApi, LobbyState } from "@/lib/useLobbyPreview";

const BARS = 5;

/** The mic level as five bars; re-renders only itself on every level tick. */
function LevelBars({ preview, active }: { preview: LobbyPreviewApi; active: boolean }) {
  const [lit, setLit] = useState(0);
  useEffect(() => preview.subscribeLevel((level) => setLit(toBars(level, BARS))), [preview]);
  const shown = active ? lit : 0;
  return (
    <span className="lobby-bars" aria-hidden="true" data-lit={shown}>
      {Array.from({ length: BARS }, (_, i) => (
        <span key={i} className="lobby-bar" data-on={i < shown} style={{ height: `${40 + i * 15}%` }} />
      ))}
    </span>
  );
}

function statusText(state: LobbyState): string {
  if (state.camera === "asking") return "Starting camera\u2026";
  if (state.camera === "on") return "";
  if (state.cameraLocked) return "Camera unavailable";
  return "Camera is off";
}

/**
 * Meet-style lobby on the ready page (T-57): your own video, mirrored like a mirror (peers get the
 * unmirrored picture), a mic level meter, and two toggles whose state the room starts with.
 */
export function LobbyPreview({ preview, state, name }: { preview: LobbyPreviewApi; state: LobbyState; name: string }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const stream = state.videoStream;
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.srcObject = stream;
    if (stream) void video.play().catch(() => {});
  }, [stream]);

  const cameraLive = state.camera === "on";
  const micLive = state.mic === "on";
  const cameraBusy = state.camera === "asking";
  const micBusy = state.mic === "asking";
  const status = statusText(state);

  return (
    <section className="lobby" aria-label="Camera and microphone preview">
      <div className="lobby-box" data-live={cameraLive}>
        <video ref={videoRef} className="lobby-video" autoPlay muted playsInline aria-label="Your camera preview, mirrored" hidden={!cameraLive} />
        {cameraLive ? null : (
          <div className="lobby-off">
            <SpeakerChip name={name} own size="lg" className="lobby-avatar" />
            <p className="lobby-status">{status}</p>
          </div>
        )}
        <p className="lobby-name">{name}</p>
      </div>

      <div className="lobby-controls">
        <div className="lobby-control">
          <button
            type="button"
            className="lobby-btn"
            aria-pressed={state.micOn && !state.micLocked}
            aria-describedby="lobby-mic-label"
            disabled={state.micLocked || micBusy}
            onClick={() => void preview.toggleMic()}
          >
            {state.micOn && !state.micLocked ? <MicIcon /> : <MicOffIcon />}
            <span className="sr-only">Microphone</span>
          </button>
          <span id="lobby-mic-label" className="lobby-label">
            {state.micLocked ? "Mic unavailable" : state.micOn ? "Mic on" : "Mic off"}
          </span>
          <LevelBars preview={preview} active={micLive} />
        </div>

        <div className="lobby-control">
          <button
            type="button"
            className="lobby-btn"
            aria-pressed={state.cameraOn && !state.cameraLocked}
            aria-describedby="lobby-cam-label"
            disabled={state.cameraLocked || cameraBusy}
            onClick={() => void preview.toggleCamera()}
          >
            {state.cameraOn && !state.cameraLocked ? <CameraOnIcon /> : <CameraOffIcon />}
            <span className="sr-only">Camera</span>
          </button>
          <span id="lobby-cam-label" className="lobby-label">
            {state.cameraLocked ? "Camera unavailable" : state.cameraOn ? "Camera on" : "Camera off"}
          </span>
        </div>
      </div>

      {state.note ? (
        <p role="status" className="lobby-note">
          {state.note}
        </p>
      ) : null}
    </section>
  );
}
