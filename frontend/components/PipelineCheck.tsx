"use client";

import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { blobToBase64 } from "@/lib/audio";
import { languageLabel } from "@/lib/languages";
import {
  initialPrecheck,
  micFailureMessage,
  precheckPassed,
  precheckProblem,
  precheckReducer,
  suggestedSentence,
  type StepStatus,
} from "@/lib/precheck";
import { buildTestUtteranceMessage, type ServerMessage } from "@/lib/protocol";
import { useHandsFreeMic } from "@/lib/useHandsFreeMic";
import type { RecordedAudio } from "@/lib/useRecorder";
import { useTestSocket } from "@/lib/useTestSocket";

const BARS = 48;
/** The translation appears a beat after the words, so the eye can follow the sentence along. */
const TRANSLATE_DELAY_MS = 550;

type Props = {
  /** The language this person speaks and reads. */
  language: string;
  /** The language to show the sentence in. */
  targetLanguage: string;
  /** Tells the screen whether all three steps lit (it relaxes the "Skip test" wording). */
  onPassedChange(passed: boolean): void;
};

/** Microphones the browser can list. Labels appear only after the permission was given. */
function useMicrophones(enabled: boolean): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    if (!enabled || !navigator.mediaDevices?.enumerateDevices) return;
    let disposed = false;
    const load = () =>
      void navigator.mediaDevices.enumerateDevices().then((all) => {
        if (!disposed) setDevices(all.filter((d) => d.kind === "audioinput" && d.deviceId));
      });
    load();
    navigator.mediaDevices.addEventListener?.("devicechange", load);
    return () => {
      disposed = true;
      navigator.mediaDevices.removeEventListener?.("devicechange", load);
    };
  }, [enabled]);
  return devices;
}

export function PipelineCheck({ language, targetLanguage, onPassedChange }: Props) {
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);
  // A new key starts a fresh microphone and fresh steps for the chosen device.
  return (
    <CheckBody
      key={deviceId ?? "default"}
      language={language}
      targetLanguage={targetLanguage}
      deviceId={deviceId}
      onDevice={setDeviceId}
      onPassedChange={onPassedChange}
    />
  );
}

function CheckBody({
  language,
  targetLanguage,
  deviceId,
  onDevice,
  onPassedChange,
}: Props & { deviceId: string | undefined; onDevice(id: string): void }) {
  const [state, dispatch] = useReducer(precheckReducer, initialPrecheck);
  const [slow, setSlow] = useState(false);
  const pendingId = useRef<string | null>(null);
  const translateTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const targetRef = useRef(targetLanguage);
  useEffect(() => {
    targetRef.current = targetLanguage;
  });

  const socket = useTestSocket(
    useCallback((msg: ServerMessage) => {
      if (msg.type === "test_result" && msg.utterance_id === pendingId.current) {
        pendingId.current = null;
        dispatch({ type: "written", text: msg.text, timings: msg.timings_ms });
        translateTimer.current = setTimeout(() => {
          const target = Object.keys(msg.translations)[0] ?? targetRef.current;
          dispatch({
            type: "translated",
            targetLanguage: target,
            translation: msg.translations[target] ?? null,
          });
        }, TRANSLATE_DELAY_MS);
      } else if (msg.type === "error" && msg.utterance_id === pendingId.current) {
        pendingId.current = null;
        dispatch({ type: "failed", code: msg.code });
      }
    }, []),
  );
  const socketSend = socket.send;

  const onSegment = useCallback(
    async (audio: RecordedAudio) => {
      if (translateTimer.current) clearTimeout(translateTimer.current);
      const id = crypto.randomUUID();
      const b64 = await blobToBase64(audio.blob);
      pendingId.current = id;
      dispatch({ type: "sent" });
      const sent = socketSend(
        buildTestUtteranceMessage(id, audio.mimeType, b64, audio.durationMs, language, [
          targetRef.current,
        ]),
      );
      if (!sent) {
        pendingId.current = null;
        dispatch({ type: "failed", code: "no_connection" });
      }
    },
    [language, socketSend],
  );

  const mic = useHandsFreeMic(onSegment, false, { deviceId });
  const { phase, speaking, toggle, subscribeLevel, suspended, resume } = mic;

  // Ask for the microphone as soon as the screen opens: that is the point of this screen.
  const toggleRef = useRef(toggle);
  useEffect(() => {
    toggleRef.current = toggle;
  });
  useEffect(() => {
    toggleRef.current();
  }, []);

  // After a reload the browser holds the audio engine until the first tap or key press.
  useEffect(() => {
    if (!suspended) return;
    const go = () => resume();
    window.addEventListener("pointerdown", go);
    window.addEventListener("keydown", go);
    return () => {
      window.removeEventListener("pointerdown", go);
      window.removeEventListener("keydown", go);
    };
  }, [suspended, resume]);

  useEffect(() => {
    if (speaking) dispatch({ type: "speech" });
  }, [speaking]);

  // The first sentence after a backend start loads the models: say so after a few seconds.
  const waiting = state.write === "active";
  useEffect(() => {
    if (!waiting) return;
    const timer = setTimeout(() => setSlow(true), 4000);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [waiting]);

  useEffect(
    () => () => {
      if (translateTimer.current) clearTimeout(translateTimer.current);
    },
    [],
  );

  const passed = precheckPassed(state);
  useEffect(() => onPassedChange(passed), [passed, onPassedChange]);

  // A lost connection while a sentence is on its way is a failed step, not a silent spinner.
  useEffect(() => {
    if (socket.status === "closed" && pendingId.current) {
      pendingId.current = null;
      dispatch({ type: "failed", code: "no_connection" });
    }
  }, [socket.status]);

  // The level goes straight to the bars: a re-render every 50 ms would be wasteful.
  const barRefs = useRef<(HTMLElement | null)[]>([]);
  useEffect(() => {
    const history = new Array<number>(BARS).fill(0);
    return subscribeLevel((level) => {
      history.push(Math.min(1, Math.sqrt(level) * 1.7));
      history.shift();
      history.forEach((v, i) => {
        barRefs.current[i]?.style.setProperty("transform", `scaleY(${Math.max(0.14, v).toFixed(3)})`);
      });
    });
  }, [subscribeLevel]);

  const listening = phase === "listening" && !suspended;
  const devices = useMicrophones(listening);
  const selectedId =
    deviceId ??
    (devices.find((d) => d.deviceId === "default") ?? devices[0])?.deviceId ??
    "";

  const blocked = phase === "denied";
  const unsupported = phase === "unsupported";
  const failure = micFailureMessage(mic.failure);

  return (
    <section aria-labelledby="check-title" className="ready-card ready-check">
      <div className="ready-check-head">
        <h2 id="check-title" className="ready-h2">
          Try it before you join
        </h2>
        <MicPill
          phase={suspended ? "suspended" : phase}
          speaking={speaking}
          devices={devices}
          selectedId={selectedId}
          onDevice={onDevice}
        />
      </div>

      {blocked || unsupported ? (
        <div role="alert" className="ready-problem" data-testid="mic-problem">
          <p className="ready-problem-title">
            {unsupported ? "This browser cannot record audio" : failure.title}
          </p>
          <p className="ready-problem-help">
            {unsupported
              ? "Use Chrome, Edge, Firefox or Safari over https or localhost. You can still join and read the meeting."
              : failure.help}
          </p>
          {blocked ? (
            <button type="button" className="ready-btn ready-btn-line" onClick={toggle}>
              Try again
            </button>
          ) : null}
        </div>
      ) : (
        <>
          <div className="ready-say">
            <p className="ready-say-label">
              {phase === "starting"
                ? "Allow the microphone in your browser"
                : suspended
                  ? "Tap anywhere to start listening"
                  : `Say this in ${languageLabel(language)}`}
            </p>
            <p lang={language} className="ready-say-text">
              “{suggestedSentence(language)}”
            </p>
          </div>

          <div
            aria-hidden="true"
            data-testid="level-meter"
            className="ready-wave"
            data-live={listening ? "true" : "false"}
            data-speaking={speaking ? "true" : "false"}
          >
            {Array.from({ length: BARS }, (_, i) => (
              <i key={i} ref={(el) => void (barRefs.current[i] = el)} />
            ))}
          </div>
        </>
      )}

      <ol className="ready-steps" aria-label="Pipeline check">
        <Step
          n={1}
          status={state.hear}
          title="We hear you"
          idle={listening ? "Waiting for your voice" : "Needs the microphone"}
          done="Your voice is coming through"
          testId="step-hear"
        />
        <Step
          n={2}
          status={state.write}
          title="We wrote it"
          idle="Your words will appear here"
          active={slow ? "The first sentence wakes the speech model. This can take 10 seconds." : "Writing it down"}
          done={null}
          testId="step-write"
          problem={state.write === "error" ? precheckProblem(state.problem ?? "") : null}
        >
          {state.text ? (
            <p lang={language} className="ready-line" data-testid="heard-text">
              {state.text}
            </p>
          ) : null}
          {state.timings && state.write === "done" ? (
            <p className="ready-meta">Heard and written in {seconds(state.timings.stt)}</p>
          ) : null}
        </Step>
        <Step
          n={3}
          status={state.translate}
          title="We translated it"
          idle="The same sentence in another language"
          active="Translating"
          done={null}
          testId="step-translate"
          problem={state.translate === "error" ? precheckProblem(state.problem ?? "") : null}
        >
          {state.translation ? (
            <p lang={state.targetLanguage ?? undefined} className="ready-line ready-line-big" data-testid="translated-text">
              <span className="ready-lang">{(state.targetLanguage ?? "").toUpperCase()}</span>
              {state.translation}
            </p>
          ) : null}
          {state.timings && state.translate === "done" ? (
            <p className="ready-meta">
              {languageLabel(language)} → {languageLabel(state.targetLanguage ?? "")} in{" "}
              {seconds(state.timings.translate)}
            </p>
          ) : null}
        </Step>
      </ol>

      {socket.status === "closed" ? (
        <p role="alert" className="ready-conn" data-testid="no-server">
          We cannot reach the server.{" "}
          <button type="button" className="ready-link" onClick={socket.reconnect}>
            Try again
          </button>
        </p>
      ) : null}
      {passed ? (
        <p className="ready-pass" role="status" data-testid="check-passed">
          Everything works, from your voice to their screen.
        </p>
      ) : null}
    </section>
  );
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

function MicPill({
  phase,
  speaking,
  devices,
  selectedId,
  onDevice,
}: {
  phase: string;
  speaking: boolean;
  devices: MediaDeviceInfo[];
  selectedId: string;
  onDevice(id: string): void;
}) {
  const live = phase === "listening";
  const label = phase === "suspended"
    ? "Tap to start"
    : live
    ? speaking
      ? "Hearing you"
      : "Listening"
    : phase === "starting"
      ? "Waiting for permission"
      : phase === "denied"
        ? "Microphone blocked"
        : phase === "unsupported"
          ? "No recording here"
          : "Microphone off";
  return (
    <div className="ready-mic">
      <span className="ready-mic-state" data-on={live} data-bad={phase === "denied" || phase === "unsupported"}>
        <span aria-hidden="true" className="ready-dot" />
        {label}
      </span>
      {devices.length > 1 ? (
        <label className="ready-select">
          <span className="sr-only">Microphone</span>
          <select value={selectedId} onChange={(e) => onDevice(e.target.value)}>
            {devices.map((d, i) => (
              <option key={d.deviceId} value={d.deviceId}>
                {cleanLabel(d.label) || `Microphone ${i + 1}`}
              </option>
            ))}
          </select>
        </label>
      ) : devices.length === 1 ? (
        <span className="ready-device" title={devices[0].label}>
          {cleanLabel(devices[0].label) || "Microphone"}
        </span>
      ) : null}
    </div>
  );
}

/** "Default - MacBook Pro Microphone (Built-in)" reads better without the browser's prefix. */
function cleanLabel(label: string): string {
  return label.replace(/^Default\s*-\s*/i, "");
}

function Step({
  n,
  status,
  title,
  idle,
  active,
  done,
  problem,
  testId,
  children,
}: {
  n: number;
  status: StepStatus;
  title: string;
  idle: string;
  active?: string;
  done?: string | null;
  problem?: string | null;
  testId: string;
  children?: React.ReactNode;
}) {
  const hint =
    status === "idle" ? idle : status === "active" ? (active ?? idle) : status === "done" ? done : null;
  return (
    <li className="ready-step" data-status={status} data-testid={testId}>
      <span className="ready-badge" aria-hidden="true">
        {status === "done" ? (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="m5 10.5 3.2 3.2L15 6.8" />
          </svg>
        ) : status === "error" ? (
          <svg viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round">
            <path d="M10 5.5v5.5M10 14.4v.1" />
          </svg>
        ) : (
          n
        )}
      </span>
      <div className="ready-step-body">
        <p className="ready-step-title">
          {title}
          <span className="sr-only">
            {status === "done" ? ", done" : status === "error" ? ", failed" : status === "active" ? ", in progress" : ""}
          </span>
        </p>
        {hint ? <p className="ready-step-hint">{hint}</p> : null}
        {problem ? (
          <p role="alert" className="ready-step-problem">
            {problem}
          </p>
        ) : null}
        {children}
      </div>
    </li>
  );
}
