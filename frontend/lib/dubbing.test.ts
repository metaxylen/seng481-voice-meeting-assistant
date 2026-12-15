import { describe, expect, it } from "vitest";
import { DUCKED_VOLUME, dubbingVolume, voiceLabel } from "@/lib/dubbing";
import { parseServerMessage } from "@/lib/protocol";

describe("dubbing", () => {
  it("ducks the read-aloud while someone else is speaking", () => {
    expect(dubbingVolume(true)).toBe(DUCKED_VOLUME);
    expect(dubbingVolume(false)).toBe(1);
  });

  it("labels the voice from the server index", () => {
    expect(voiceLabel(0)).toBe("Voice 1");
    expect(voiceLabel(3)).toBe("Voice 4");
    expect(voiceLabel(null)).toBeNull();
    expect(voiceLabel(undefined)).toBeNull();
  });

  it("still parses tts_audio with and without the dubbing fields", () => {
    const base = { type: "tts_audio", utterance_id: "u1", mime_type: "audio/mpeg", audio_b64: "AA" };
    expect(parseServerMessage(JSON.stringify(base))?.type).toBe("tts_audio");
    expect(parseServerMessage(JSON.stringify({ ...base, speaker_id: "p_1", voice: 2 }))?.type).toBe("tts_audio");
  });
});
