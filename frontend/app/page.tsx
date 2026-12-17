import { BrandMark } from "@/components/BrandMark";
import { HeroDemo } from "@/components/HeroDemo";
import { JoinForm } from "@/components/JoinForm";
import "./home.css";

export default function Home() {
  return (
    <div className="home flex min-h-dvh flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-[74rem] items-center gap-2.5 px-5 py-3 sm:px-8 sm:py-5">
        <BrandMark />
        <span className="font-display text-sm font-medium tracking-tight">Meeting Translate</span>
      </header>
      <main className="home-main mx-auto max-w-[74rem] px-5 sm:px-8">
        <section aria-labelledby="home-title">
          <p className="home-eyebrow">
            <b>Live</b> surtitles for meetings
          </p>
          <h1 id="home-title" className="home-title">
            Speak your language.
            <em>Read theirs.</em>
          </h1>
          <p className="home-sub">Live translated subtitles in Turkish, English and German.</p>
          <JoinForm />
        </section>
        <HeroDemo />
      </main>
    </div>
  );
}
