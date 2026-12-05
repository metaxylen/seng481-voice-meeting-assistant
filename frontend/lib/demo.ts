import type { ServerMessage } from "@/lib/protocol";

export const DEMO_SELF_ID = "p_2";

type Step = { at: number; build: (ts: number) => ServerMessage };

const timings = { stt: 900, translate: 400, total: 1400 };

function heard(id: string, speaker: string, sourceLang: string, src: string, text: string) {
  return (ts: number): ServerMessage => ({
    type: "translation",
    utterance_id: id,
    speaker_id: speaker === "Serenay" ? "p_1" : "p_3",
    speaker_name: speaker,
    source_language: sourceLang,
    target_language: "en",
    source_text: src,
    text,
    translated: true,
    ts,
    timings_ms: timings,
  });
}

function said(id: string, text: string) {
  return (ts: number): ServerMessage => ({
    type: "transcript",
    utterance_id: id,
    speaker_id: DEMO_SELF_ID,
    speaker_name: "Doruk",
    language: "en",
    text,
    ts,
  });
}

const serenay = { participant_id: "p_1", name: "Serenay", language: "tr" };
const doruk = { participant_id: DEMO_SELF_ID, name: "Doruk", language: "en" };
const elif = { participant_id: "p_3", name: "Elif", language: "tr" };

/**
 * Scripted conversation for demo mode. The viewer is Doruk (English); Serenay
 * and Elif speak Turkish. Every step is a real protocol message and goes through
 * the same parser and reducer as live traffic.
 */
export const DEMO_SCRIPT: Step[] = [
  {
    at: 200,
    build: () => ({
      type: "joined",
      participant_id: DEMO_SELF_ID,
      room_id: "demo",
      participants: [serenay, doruk],
    }),
  },
  {
    at: 700,
    build: heard("d1", "Serenay", "tr", "Merhaba, toplantıyı başlatalım.", "Hello, let's start the meeting."),
  },
  { at: 1300, build: said("d2", "Sure, I can take the first topic.") },
  {
    at: 1700,
    build: () => ({ type: "participants", participants: [serenay, doruk, elif] }),
  },
  {
    at: 1900,
    build: heard(
      "d3",
      "Serenay",
      "tr",
      "Harika. Geçen haftanın rakamlarını bize anlatır mısın?",
      "Great. Can you walk us through last week's numbers?",
    ),
  },
  {
    at: 2600,
    build: said("d4", "Revenue is up twelve percent, mostly from the new Dutch customers."),
  },
  {
    at: 3300,
    build: heard(
      "d5",
      "Elif",
      "tr",
      "Bence odayı Perşembe için ayırmalıyız.",
      "I think we should book the room for Thursday.",
    ),
  },
  {
    at: 4000,
    build: heard(
      "d6",
      "Serenay",
      "tr",
      "Güzel! Slaytları Cuma'dan önce herkese gönderir misin?",
      "Nice! Can you send the slides to everyone before Friday?",
    ),
  },
  { at: 4700, build: said("d7", "Will do. I'll add the churn chart as well.") },
];

export const DEMO_SUMMARY = {
  type: "summary",
  language: "en",
  text: "The team reviewed last week's numbers: revenue is up twelve percent, driven by new Dutch customers.",
  action_items: ["Doruk: send the slides before Friday", "Elif: book the room for Thursday"],
  backend: "extractive",
} as const satisfies ServerMessage;
