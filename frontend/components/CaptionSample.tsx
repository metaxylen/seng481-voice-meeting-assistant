// Static illustration of what the product does: one sentence, said in one
// language, read in another. It is decorative, so it is hidden from screen readers.
export function CaptionSample() {
  return (
    <div aria-hidden="true" className="flex flex-col gap-5 border-l-2 border-violet/50 pl-5">
      <div className="line-in" style={{ animationDelay: "150ms" }}>
        <p className="text-sm font-medium text-amber">Serenay says</p>
        <p className="text-lg text-fog-dim">Merhaba, toplantıyı başlatalım.</p>
      </div>
      <div className="line-in" style={{ animationDelay: "700ms" }}>
        <p className="text-sm font-medium text-violet-soft">Doruk reads</p>
        <p className="text-2xl font-semibold leading-snug sm:text-3xl">
          Hello, let&apos;s start the meeting.
        </p>
      </div>
    </div>
  );
}
