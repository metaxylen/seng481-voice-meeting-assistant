"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { TTS_ENABLED } from "@/lib/config";
import { friendlyError, JOIN_ERROR_KEY } from "@/lib/errorMessages";
import { validateJoinInput, type JoinErrors } from "@/lib/joinValidation";
import { LANGUAGES } from "@/lib/languages";
import { loadJoinInfo, saveJoinInfo } from "@/lib/session";

const noopSubscribe = () => () => {};
const cannotRecord = () => typeof MediaRecorder === "undefined";

type Field = "room" | "name" | "language";

/** Which field a refused join is about, so its message sits under that field. */
function fieldFor(code: string): Field {
  if (code === "name_taken" || code === "invalid_name") return "name";
  if (code === "unsupported_language") return "language";
  return "room"; // invalid_room_id, room_full, meeting_ended
}

/** Reads and removes the join error the room page left behind (browser only). */
function takeJoinError(): string | null {
  try {
    const code = sessionStorage.getItem(JOIN_ERROR_KEY);
    sessionStorage.removeItem(JOIN_ERROR_KEY);
    return code;
  } catch {
    return null;
  }
}

const fieldClass =
  "h-12 w-full rounded-xl border border-line bg-ink-2 px-4 text-base text-fog " +
  "placeholder:text-fog-dim/60 transition-colors hover:border-violet/60 " +
  "aria-[invalid=true]:border-rose";

export function JoinForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<JoinErrors>({});
  const roomRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const languageRef = useRef<HTMLSelectElement>(null);
  // The server refused the last join: its message sits under that field until the next submit.
  const [serverError, setServerError] = useState<{ field: Field; text: string } | null>(null);
  // false on the server, real value in the browser, without a hydration mismatch.
  const noRecorder = useSyncExternalStore(noopSubscribe, cannotRecord, () => false);

  useEffect(() => {
    const code = takeJoinError();
    if (!code) return;
    // Put back what the user typed, so only the refused field needs a change.
    const last = loadJoinInfo();
    if (last) {
      if (roomRef.current) roomRef.current.value = last.roomId;
      if (nameRef.current) nameRef.current.value = last.name;
      if (languageRef.current) languageRef.current.value = last.language;
    }
    const field = fieldFor(code);
    // sessionStorage exists only in the browser, so this cannot happen during render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setServerError({ field, text: friendlyError(code) });
    ({ room: roomRef, name: nameRef, language: languageRef })[field].current?.focus();
  }, []);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setServerError(null);
    const form = new FormData(event.currentTarget);
    const roomId = String(form.get("room") ?? "").trim();
    const name = String(form.get("name") ?? "").trim();
    const language = String(form.get("language") ?? LANGUAGES[0].code);
    const tts = TTS_ENABLED && form.get("tts") === "on";

    const found = validateJoinInput(roomId, name);
    setErrors(found);
    if (found.roomId) return roomRef.current?.focus();
    if (found.name) return nameRef.current?.focus();

    saveJoinInfo({ roomId, name, language, tts });
    router.push("/room/" + encodeURIComponent(roomId));
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="flex w-full flex-col gap-5 rounded-3xl border border-line bg-ink-2/80 p-6 backdrop-blur sm:p-8"
    >
      {noRecorder ? (
        <p
          role="alert"
          className="rounded-xl border border-rose/60 bg-rose/10 px-4 py-3 text-sm text-fog"
        >
          This browser cannot record audio. Use Chrome, Edge, Firefox or Safari.
        </p>
      ) : null}

      <div className="flex flex-col gap-2">
        <label htmlFor="room" className="text-sm font-medium text-fog-dim">
          Room
        </label>
        <input
          ref={roomRef}
          id="room"
          name="room"
          placeholder="demo"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={40}
          aria-invalid={errors.roomId || serverError?.field === "room" ? true : undefined}
          aria-describedby={
            errors.roomId
              ? "room-error"
              : serverError?.field === "room"
                ? "room-server-error"
                : "room-hint"
          }
          className={fieldClass}
        />
        {errors.roomId ? (
          <p id="room-error" role="alert" className="text-sm text-rose">
            {errors.roomId}
          </p>
        ) : serverError?.field === "room" ? (
          <p id="room-server-error" role="alert" className="text-sm text-rose">
            {serverError.text}
          </p>
        ) : (
          <p id="room-hint" className="text-sm text-fog-dim">
            Share this name with the others. A new room is created if it does not exist.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="name" className="text-sm font-medium text-fog-dim">
          Name
        </label>
        <input
          ref={nameRef}
          id="name"
          name="name"
          placeholder="Serenay"
          autoComplete="given-name"
          maxLength={60}
          aria-invalid={errors.name || serverError?.field === "name" ? true : undefined}
          aria-describedby={
            errors.name
              ? "name-error"
              : serverError?.field === "name"
                ? "name-server-error"
                : undefined
          }
          className={fieldClass}
        />
        {errors.name ? (
          <p id="name-error" role="alert" className="text-sm text-rose">
            {errors.name}
          </p>
        ) : serverError?.field === "name" ? (
          <p id="name-server-error" role="alert" className="text-sm text-rose">
            {serverError.text}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="language" className="text-sm font-medium text-fog-dim">
          Your language
        </label>
        <select
          ref={languageRef}
          id="language"
          name="language"
          aria-invalid={serverError?.field === "language" ? true : undefined}
          aria-describedby={serverError?.field === "language" ? "language-server-error" : undefined}
          defaultValue={LANGUAGES[0].code}
          className={fieldClass + " appearance-none bg-no-repeat pr-10"}
          style={{
            backgroundImage:
              "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23a3a9c4' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m4 6 4 4 4-4'/%3E%3C/svg%3E\")",
            backgroundPosition: "right 1rem center",
          }}
        >
          {LANGUAGES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
        {serverError?.field === "language" ? (
          <p id="language-server-error" role="alert" className="text-sm text-rose">
            {serverError.text}
          </p>
        ) : null}
      </div>

      {TTS_ENABLED ? (
        <label className="flex min-h-11 items-center gap-3 text-base">
          <input
            type="checkbox"
            name="tts"
            className="size-5 accent-violet"
          />
          Read translations aloud
        </label>
      ) : null}

      <button
        type="submit"
        className="mt-1 h-12 min-h-11 rounded-xl bg-[#7c3aed] px-6 text-base font-semibold text-white transition-[background-color,transform] hover:bg-violet active:scale-[0.98]"
      >
        Join room
      </button>
    </form>
  );
}
