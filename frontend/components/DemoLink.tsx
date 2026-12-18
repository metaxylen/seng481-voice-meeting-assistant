"use client";

import { useRouter } from "next/navigation";
import { saveJoinInfo } from "@/lib/session";

export const DEMO_ROOM_ID = "canli-demo";

/** Reads the form's language (or the browser's) and name (or a guest name) and opens the demo room. */
export function DemoLink() {
  const router = useRouter();

  function open() {
    const nameInput = document.getElementById("name") as HTMLInputElement | null;
    const languageInput = document.getElementById("language") as HTMLSelectElement | null;
    const browser = navigator.language.slice(0, 2).toLowerCase();
    const language = languageInput?.value || (["tr", "de"].includes(browser) ? browser : "en");
    const name = nameInput?.value.trim() || `Guest ${Math.floor(100 + Math.random() * 900)}`;
    saveJoinInfo({ roomId: DEMO_ROOM_ID, name, language, tts: true });
    router.push("/room/" + DEMO_ROOM_ID);
  }

  return (
    <p className="demo-link-row">
      <button type="button" onClick={open} className="demo-link">
        <span aria-hidden="true" className="demo-link-dot" />
        Watch a live demo
        <span lang="tr" className="demo-link-alt">
          Canlı demoyu izle
        </span>
      </button>
    </p>
  );
}
