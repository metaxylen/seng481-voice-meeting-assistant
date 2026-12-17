"use client";

import { useEffect, useState } from "react";
import { BrandMark } from "@/components/BrandMark";

/**
 * The one loading state for full-page waits (joining, getting ready, opening the audience page):
 * the brand mark, five caption bars and one plain sentence. The bars are decoration and stand
 * still under reduced motion. The container is not `aria-busy`: a busy region can hold back the
 * very announcement the status makes.
 *
 * Screen readers announce changes inside a live region that already exists, not one that appears
 * together with its text. So the `role="status"` region is rendered empty first and receives the
 * sentence a moment later; the visible sentence is hidden from them to avoid reading it twice.
 */
export function PageLoading({ label }: { label: string }) {
  const [announced, setAnnounced] = useState("");

  useEffect(() => {
    const id = setTimeout(() => setAnnounced(label), 100);
    return () => clearTimeout(id);
  }, [label]);

  return (
    <main className="page-loading">
      <div className="page-loading-card">
        <div role="status" className="sr-only">
          {announced}
        </div>
        <BrandMark className="size-10" />
        <span className="page-loading-bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <p className="page-loading-text" aria-hidden="true">
          {label}
        </p>
      </div>
    </main>
  );
}
