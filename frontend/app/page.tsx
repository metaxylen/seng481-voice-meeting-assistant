import { Geist } from "next/font/google";
import { BrandMark } from "@/components/BrandMark";
import { DemoLink } from "@/components/DemoLink";
import { HeroDemo } from "@/components/HeroDemo";
import { JoinForm } from "@/components/JoinForm";
import "./home.css";

// The home screen uses a single family, Geist; hierarchy comes from weight and size.
// latin-ext is required for Turkish letters (ğ, ş, ı, İ).
const geist = Geist({
  variable: "--font-geist",
  subsets: ["latin", "latin-ext"],
  display: "swap",
});

export default function Home() {
  return (
    <div
      className={`home ${geist.className} flex min-h-dvh flex-1 flex-col`}
    >
      <header className="mx-auto flex w-full max-w-[68rem] items-center gap-2.5 px-5 py-3 sm:px-8 sm:py-5">
        <BrandMark />
        <span className="text-lg font-semibold tracking-tight">Meeting Translate</span>
      </header>
      <main className="mx-auto flex w-full max-w-[68rem] flex-1 flex-col justify-center gap-5 px-5 pb-8 pt-1 sm:gap-7 sm:px-8 sm:pb-10 lg:gap-9 lg:pb-14">
        <div className="flex flex-col items-center gap-3 text-center">
          <h1 className="home-title">Speak your language. Read theirs.</h1>
          <p className="home-sub hidden sm:block">Live translated subtitles in Turkish, English and German.</p>
        </div>
        <HeroDemo />
        <JoinForm />
        <DemoLink />
      </main>
    </div>
  );
}
