"use client";

import { useEffect, useState } from "react";
import { BACKEND_HTTP_URL } from "@/lib/config";

export type PeekPerson = { name: string; language: string };
export type Peek = {
  /** "loading" until the first answer; "error" when the server could not be asked. */
  status: "loading" | "ok" | "error";
  people: PeekPerson[];
  ended: boolean;
};

const REFRESH_MS = 4000;

/** Reads `GET /rooms/{id}/peek` and asks again every few seconds, so the list stays true. */
export function usePeek(roomId: string): Peek {
  const [peek, setPeek] = useState<Peek>({ status: "loading", people: [], ended: false });

  useEffect(() => {
    let disposed = false;
    async function load() {
      try {
        const res = await fetch(`${BACKEND_HTTP_URL}/rooms/${encodeURIComponent(roomId)}/peek`, {
          cache: "no-store",
        });
        if (!res.ok) throw new Error(String(res.status));
        const body = (await res.json()) as { participants?: PeekPerson[]; ended?: boolean };
        if (disposed) return;
        const people = Array.isArray(body.participants)
          ? body.participants.filter(
              (p) => typeof p?.name === "string" && typeof p?.language === "string",
            )
          : [];
        setPeek({ status: "ok", people, ended: body.ended === true });
      } catch {
        if (!disposed) setPeek((prev) => ({ ...prev, status: "error" }));
      }
    }
    void load();
    const timer = setInterval(() => void load(), REFRESH_MS);
    return () => {
      disposed = true;
      clearInterval(timer);
    };
  }, [roomId]);

  return peek;
}
