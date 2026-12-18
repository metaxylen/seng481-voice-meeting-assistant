"use client";

import { useEffect, useReducer, useRef, useState, type CSSProperties } from "react";
import { speakerTint } from "@/components/SpeakerChip";
import { TINT_VAR } from "@/components/cinema/tint";
import { languageLabel } from "@/lib/languages";
import {
  initialLayers,
  layersReducer,
  layersShown,
  sameTarget,
  type Layer,
  type LayerSlot,
  type LayerTarget,
} from "@/lib/stageLayers";
import { useAttachStream } from "@/lib/useAttachStream";

/** Longest cross-fade (CSS `--st-fade`); the old layer is removed a little after it. */
const FADE_MS = 250;

function LayerView({
  layer,
  role,
  out,
  onPlaying,
}: {
  layer: Layer;
  role: "front" | "leaving" | "loading";
  out: boolean;
  onPlaying: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  useAttachStream(video, layer.stream);
  const tint = speakerTint(layer.name);
  return (
    <div
      className="st-vlayer"
      data-role={role}
      data-out={out}
      style={{ "--tint": TINT_VAR[tint] } as CSSProperties}
    >
      {/* No captions track: this is a live camera of a person in the room; the words are on screen below. */}
      <video
        ref={video}
        autoPlay
        playsInline
        muted
        disablePictureInPicture
        aria-hidden="true"
        className="st-vvideo"
        onPlaying={onPlaying}
      />
      <span className="st-vshade" aria-hidden="true" />
      <span className="st-vlabel" aria-hidden="true">
        <i className="st-vlive" />
        <span className="st-vname">{layer.name}</span>
        <span className="st-vlang" title={languageLabel(layer.language)}>
          {layer.language.toUpperCase()}
        </span>
      </span>
    </div>
  );
}

/**
 * The current speaker's video above the giant captions (T-51). Receive-only: it plays the stream
 * the camera mesh handed over and never asks for a camera. The box takes room on the page only
 * after the first frame played; until then the layer loads out of sight.
 */
export function StageVideo({ target }: { target: LayerTarget | null }) {
  const [state, dispatch] = useReducer(layersReducer, initialLayers);

  // Hand a changed target to the reducer while rendering (React's "adjust state on prop
  // change" pattern: no extra frame with the old person).
  const [seen, setSeen] = useState<LayerTarget | null>(null);
  if (!sameTarget(seen, target)) {
    setSeen(target);
    dispatch({ type: "target", target });
  }

  // After a fade the layer underneath is released, so its video element stops decoding.
  const { leaving } = state;
  useEffect(() => {
    if (leaving === null) return;
    const t = window.setTimeout(() => dispatch({ type: "settled" }), FADE_MS + 80);
    return () => window.clearTimeout(t);
  }, [leaving]);

  const shown = layersShown(state);
  const slots: LayerSlot[] = ["a", "b"];
  const present = slots.filter((s) => state[s] !== null);
  if (present.length === 0) return null;

  const frontLayer = state.front ? state[state.front] : null;
  const label = frontLayer ? `Current speaker: ${frontLayer.name}` : "Current speaker";

  return (
    <section className="st-video" data-shown={shown} aria-label={label}>
      {present.map((slot) => {
        const layer = state[slot] as Layer;
        const role = state.front === slot ? "front" : state.leaving === slot ? "leaving" : "loading";
        return (
          <LayerView
            key={`${slot}-${layer.seq}`}
            layer={layer}
            role={role}
            out={state.front === null}
            onPlaying={() => dispatch({ type: "played", slot })}
          />
        );
      })}
    </section>
  );
}
