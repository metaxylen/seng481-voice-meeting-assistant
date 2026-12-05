"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { TTS_ENABLED } from "@/lib/config";
import { validateJoinInput, type JoinErrors } from "@/lib/joinValidation";
import { LANGUAGES } from "@/lib/languages";
import { saveJoinInfo } from "@/lib/session";

const noopSubscribe = () => () => {};
const cannotRecord = () => typeof MediaRecorder === "undefined";

const fieldClass =
  "h-12 w-full rounded-xl border border-line bg-ink-2 px-4 text-base text-fog " +
  "placeholder:text-fog-dim/60 transition-colors hover:border-violet/60 " +
  "aria-[invalid=true]:border-rose";

export function JoinForm() {
  const router = useRouter();
  const [errors, setErrors] = useState<JoinErrors>({});
  const roomRef = useRef<HTMLInputElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);
  // false on the server, real value in the browser, without a hydration mismatch.
  const noRecorder = useSyncExternalStore(noopSubscribe, cannotRecord, () => false);

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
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
          aria-invalid={errors.roomId ? true : undefined}
          aria-describedby={errors.roomId ? "room-error" : "room-hint"}
          className={fieldClass}
        />
        {errors.roomId ? (
          <p id="room-error" role="alert" className="text-sm text-rose">
            {errors.roomId}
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
          aria-invalid={errors.name ? true : undefined}
          aria-describedby={errors.name ? "name-error" : undefined}
          className={fieldClass}
        />
        {errors.name ? (
          <p id="name-error" role="alert" className="text-sm text-rose">
            {errors.name}
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <label htmlFor="language" className="text-sm font-medium text-fog-dim">
          Your language
        </label>
        <select
          id="language"
          name="language"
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
