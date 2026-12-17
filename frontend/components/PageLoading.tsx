import { BrandMark } from "@/components/BrandMark";

/**
 * The one loading state for full-page waits (joining, getting ready, opening the audience page):
 * the brand mark, five caption bars and one plain sentence. The status text is announced to
 * screen readers; the bars are decoration and stand still under reduced motion. The container is
 * not `aria-busy`: a busy region can hold back the very announcement this status makes.
 */
export function PageLoading({ label }: { label: string }) {
  return (
    <main className="page-loading">
      <div role="status" className="page-loading-card">
        <BrandMark className="size-10" />
        <span className="page-loading-bars" aria-hidden="true">
          <i />
          <i />
          <i />
          <i />
          <i />
        </span>
        <p className="page-loading-text">{label}</p>
      </div>
    </main>
  );
}
