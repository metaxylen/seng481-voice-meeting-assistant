import type { Metadata, Viewport } from "next";
import { Atkinson_Hyperlegible, IBM_Plex_Mono, Newsreader } from "next/font/google";
import "./globals.css";

// Three voices (see the token notes at the top of globals.css):
//   Newsreader, a serif drawn for reading on screens: the captions and every heading;
//   Atkinson Hyperlegible, drawn for low vision: buttons, forms and body text;
//   IBM Plex Mono: the cue sheet (room names, language codes, timers, section labels).
// latin-ext is required for Turkish letters (ğ, ş, ı, İ).
const newsreader = Newsreader({
  variable: "--font-newsreader",
  subsets: ["latin", "latin-ext"],
  style: ["normal", "italic"],
  axes: ["opsz"],
  display: "swap",
});

const atkinson = Atkinson_Hyperlegible({
  variable: "--font-atkinson",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "700"],
  display: "swap",
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-plex-mono",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Meeting Translate",
  description:
    "Speak in your language, read the meeting in yours. Live translated subtitles.",
};

export const viewport: Viewport = {
  themeColor: "#0d0e16",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${newsreader.variable} ${atkinson.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
