"use client";

import { CameraBlockedIcon, CameraOffIcon, CameraOnIcon } from "@/components/cinema/CameraIcons";
import { CloseIcon } from "@/components/cinema/icons";
import type { CameraButtonModel } from "@/lib/cameraButton";

/**
 * The camera button in the dock, next to the microphone. Problem states (blocked, no camera, in
 * use, limit) keep the button enabled: pressing it explains the problem in the note above the dock.
 */
export function CameraButton({ model, onPress }: { model: CameraButtonModel; onPress: () => void }) {
  const Icon = model.icon === "on" ? CameraOnIcon : model.icon === "blocked" ? CameraBlockedIcon : CameraOffIcon;
  return (
    <button
      type="button"
      onClick={onPress}
      aria-pressed={model.pressed}
      aria-label={model.label}
      aria-keyshortcuts="V"
      title={model.title}
      data-problem={model.problem}
      data-starting={model.spinner}
      className="dock-btn cam-btn relative"
    >
      <Icon />
      {model.spinner ? <span aria-hidden="true" className="cam-spinner" /> : null}
      {model.live ? <span aria-hidden="true" className="cam-live" /> : null}
      {model.problem ? <span aria-hidden="true" className="cam-alert">!</span> : null}
    </button>
  );
}

/** The small note above the dock that explains a camera problem. Never blocks anything else. */
export function CameraNote({
  model,
  onAction,
  onClose,
}: {
  model: CameraButtonModel;
  onAction: () => void;
  onClose: () => void;
}) {
  if (!model.note) return null;
  return (
    <div role="status" aria-live="polite" className="glass cam-note panel-up">
      <CameraBlockedIcon className="size-5 shrink-0 text-amber" />
      <p className="cam-note-text">{model.note}</p>
      {model.action === "retry" ? (
        <button type="button" onClick={onAction} className="cam-note-action">
          Try again
        </button>
      ) : null}
      <button type="button" onClick={onClose} aria-label="Close camera note" className="cam-note-close">
        <CloseIcon />
      </button>
    </div>
  );
}
