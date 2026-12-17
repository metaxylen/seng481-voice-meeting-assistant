const ADJECTIVES = ["calm", "bright", "quick", "gentle", "bold", "sunny", "brave", "clever", "swift", "warm"];
const NOUNS = ["otter", "falcon", "maple", "harbor", "comet", "willow", "lantern", "meadow", "summit", "river"];

function pick<T>(items: readonly T[], roll: number): T {
  return items[Math.floor(roll * items.length) % items.length];
}

/**
 * A short, speakable room name such as `calm-otter-42`. It only uses letters, digits and hyphens,
 * so it always passes the room-name check. `random` returns a number in [0, 1) (default Math.random).
 */
export function newRoomCode(random: () => number = Math.random): string {
  const number = 10 + Math.floor(random() * 90);
  return `${pick(ADJECTIVES, random())}-${pick(NOUNS, random())}-${number}`;
}
