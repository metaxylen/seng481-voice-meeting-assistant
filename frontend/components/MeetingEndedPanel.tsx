"use client";

import { useEffect, useRef } from "react";
import type { SummaryMessage } from "@/lib/protocol";
import { summaryLabel } from "@/lib/summaryLabel";

type Props = {
  summary: SummaryMessage | null;
  transcriptUrl: string;
  onLeave: () => void;
};

export function MeetingEndedPanel({ summary, transcriptUrl, onLeave }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const label = summary ? summaryLabel(summary.backend) : null;

  // The controls disappear when the meeting ends: move focus to the panel so keyboard
  // and screen reader users land on it instead of on nothing.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-5 py-10 sm:px-8">
      <section
        aria-labelledby="meeting-ended-title"
        className="flex flex-col gap-6 rounded-2xl border border-line bg-ink-2/80 p-6 backdrop-blur sm:p-8"
      >
        <h1
          id="meeting-ended-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-3xl font-semibold tracking-tight outline-none sm:text-4xl"
        >
          Meeting ended
        </h1>

        <div aria-live="polite" aria-busy={summary === null} className="flex flex-col gap-5">
          {summary ? (
            <>
              <div className="flex flex-col gap-2">
                <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <h2 className="text-lg font-semibold text-violet-soft">Summary</h2>
                  {label ? (
                    <span className="rounded border border-amber/60 px-2 py-0.5 text-xs text-amber">
                      {label}
                    </span>
                  ) : null}
                </div>
                <p className="text-lg leading-relaxed sm:text-xl">{summary.text}</p>
              </div>
              <div className="flex flex-col gap-2">
                <h2 className="text-lg font-semibold text-violet-soft">Action items</h2>
                {summary.action_items.length > 0 ? (
                  <ul className="list-disc space-y-1.5 pl-6 text-base text-fog-dim marker:text-violet sm:text-lg">
                    {summary.action_items.map((item, i) => (
                      <li key={i}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-fog-dim">No action items.</p>
                )}
              </div>
            </>
          ) : (
            <p className="text-lg text-fog-dim">Writing the summary...</p>
          )}
        </div>

        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href={transcriptUrl}
            download
            className="flex min-h-11 items-center justify-center rounded-xl border border-line px-5 font-semibold text-fog transition-colors hover:border-fog/40 hover:bg-fog/5"
          >
            Download transcript
          </a>
          <button
            type="button"
            onClick={onLeave}
            className="min-h-11 rounded-xl bg-[#7c3aed] px-6 font-semibold text-white transition-colors hover:bg-violet"
          >
            Leave
          </button>
        </div>
      </section>
    </main>
  );
}
