import { CaptionSample } from "@/components/CaptionSample";
import { JoinForm } from "@/components/JoinForm";

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-5xl flex-1 flex-col justify-center gap-10 px-5 py-10 sm:px-8 lg:flex-row lg:items-center lg:gap-16">
      <section className="flex flex-col gap-8 lg:flex-1">
        <div className="flex flex-col gap-4">
          <h1 className="text-5xl font-semibold leading-[0.95] tracking-tight sm:text-7xl">
            Meeting Translate
          </h1>
          <p className="max-w-md text-lg text-fog sm:text-xl">
            Everyone reads the meeting in their own language.
          </p>
          <p className="max-w-md text-base text-fog-dim">
            Hold to talk in Turkish, English or German. The others see your words as live subtitles in
            theirs, with your name above them.
          </p>
        </div>
        <CaptionSample />
      </section>
      <section className="w-full lg:w-[26rem] lg:shrink-0">
        <JoinForm />
      </section>
    </main>
  );
}
