"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { DEMO_ENABLED, TTS_ENABLED } from "@/lib/config";
import { friendlyError, JOIN_ERROR_KEY } from "@/lib/errorMessages";
import { parseInviteRoom } from "@/lib/invite";
import { validateJoinInput, withoutFieldError, type JoinErrors } from "@/lib/joinValidation";
import { LANGUAGES } from "@/lib/languages";
import { newRoomCode } from "@/lib/roomCode";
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
  "h-12 w-full rounded-xl border border-line bg-page px-4 text-base font-medium text-fg " +
  "placeholder:font-normal placeholder:text-muted hover:border-muted " +
  "focus-visible:border-amber focus-visible:outline-offset-1 " +
  "aria-[invalid=true]:border-danger transition-colors";
const selectClass = fieldClass + " appearance-none bg-no-repeat pr-10";

const errorClass = "mt-1.5 text-sm text-danger";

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
    if (!code) {
      const invitedRoom = parseInviteRoom(window.location.search);
      if (invitedRoom && roomRef.current && !roomRef.current.value) {
        roomRef.current.value = invitedRoom;
        nameRef.current?.focus();
      }
      return;
    }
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

  // Typing in a field (or the New button, which fires the same event) retires that field's message.
  function clearFieldError(error: keyof JoinErrors, field: "room" | "name") {
    setErrors((e) => withoutFieldError(e, error));
    setServerError((s) => (s?.field === field ? null : s));
  }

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
    router.push("/ready/" + encodeURIComponent(roomId));
  }

  return (
    <form
      onSubmit={onSubmit}
      noValidate
      aria-label="Join a room"
      className="join-bar"
    >
      {noRecorder ? (
        <p
          role="alert"
          className="mb-4 rounded-lg border border-danger/60 bg-danger/10 px-4 py-3 text-base text-fg"
        >
          This browser cannot record audio. Use Chrome, Edge, Firefox or Safari.
        </p>
      ) : null}

      <div className="join-grid">
        <div className="join-room min-w-0">
          <label htmlFor="room" className="join-label">
            Room
          </label>
          <div className="relative">
            <input
              ref={roomRef}
              id="room"
              name="room"
              placeholder="demo"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={40}
              onInput={() => clearFieldError("roomId", "room")}
              aria-invalid={errors.roomId || serverError?.field === "room" ? true : undefined}
              aria-describedby={
                errors.roomId
                  ? "room-error"
                  : serverError?.field === "room"
                    ? "room-server-error"
                    : undefined
              }
              className={fieldClass + " pr-24"}
            />
            <button
              type="button"
              onClick={() => {
                if (!roomRef.current) return;
                roomRef.current.value = newRoomCode();
                roomRef.current.dispatchEvent(new Event("input", { bubbles: true }));
                nameRef.current?.focus();
              }}
              className="absolute right-1.5 top-1/2 flex h-9 -translate-y-1/2 items-center gap-1.5 rounded-lg bg-white/8 px-3 text-sm font-bold text-soft transition-colors hover:bg-white/14 hover:text-fg"
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M10 4v12M4 10h12" />
              </svg>
              New
              <span className="sr-only"> room name</span>
            </button>
          </div>
          {errors.roomId ? (
            <p id="room-error" role="alert" className={errorClass}>
              {errors.roomId}
            </p>
          ) : serverError?.field === "room" ? (
            <p id="room-server-error" role="alert" className={errorClass}>
              {serverError.text}
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <label htmlFor="name" className="join-label">
            Name
          </label>
          <input
            ref={nameRef}
            id="name"
            name="name"
            placeholder="Serenay"
            autoComplete="given-name"
            maxLength={60}
            onInput={() => clearFieldError("name", "name")}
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
            <p id="name-error" role="alert" className={errorClass}>
              {errors.name}
            </p>
          ) : serverError?.field === "name" ? (
            <p id="name-server-error" role="alert" className={errorClass}>
              {serverError.text}
            </p>
          ) : null}
        </div>

        <div className="min-w-0">
          <label htmlFor="language" className="join-label">
            Your language
          </label>
          <select
            ref={languageRef}
            id="language"
            name="language"
            aria-invalid={serverError?.field === "language" ? true : undefined}
            aria-describedby={
              serverError?.field === "language" ? "language-server-error" : undefined
            }
            defaultValue={LANGUAGES[0].code}
            className={selectClass}
            style={{
              backgroundImage:
                "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='16' height='16' fill='none' stroke='%23a6a29a' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m4 6 4 4 4-4'/%3E%3C/svg%3E\")",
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
            <p id="language-server-error" role="alert" className={errorClass}>
              {serverError.text}
            </p>
          ) : null}
        </div>

        <div className="join-go">
          {/* Same height as a label, so the button lines up with the inputs. */}
          <span aria-hidden="true" className="join-spacer">
            &nbsp;
          </span>
          <button
            type="submit"
            className="group flex h-12 w-full items-center justify-center gap-2.5 rounded-xl bg-amber px-7 text-base font-semibold text-page transition-[background-color,transform] hover:bg-[#f5b752] active:scale-[0.98] md:w-auto"
          >
            Join room
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-5 transition-transform group-hover:translate-x-0.5" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10h12M11 5l5 5-5 5" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        {TTS_ENABLED ? (
          <label className="flex min-h-11 w-fit items-center gap-3 text-base text-soft">
            <input type="checkbox" name="tts" className="size-5 accent-amber" />
            Read translations aloud
          </label>
        ) : (
          <span />
        )}
        {DEMO_ENABLED ? (
          <Link
            href="/room/demo?demo=1"
            className="flex min-h-11 items-center gap-1.5 rounded-md text-base font-bold text-soft transition-colors hover:text-fg"
          >
            Just looking? Open the demo room
            <svg aria-hidden="true" viewBox="0 0 20 20" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round">
              <path d="M4 10h12M11 5l5 5-5 5" />
            </svg>
          </Link>
        ) : null}
      </div>
    </form>
  );
}
