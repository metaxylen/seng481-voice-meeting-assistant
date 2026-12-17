const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

/** Mirrors the server: control characters, line and paragraph separators and bidi overrides. */
const UNSAFE_NAME_CHARS = /[\p{Cc}\u2028\u2029\u202A-\u202E\u2066-\u2069]/u;

export type JoinErrors = { roomId?: string; name?: string };

/** The errors without the one for `field`: typing (or the New button) in a field retires its message. */
export function withoutFieldError(errors: JoinErrors, field: keyof JoinErrors): JoinErrors {
  if (!(field in errors)) return errors;
  const rest = { ...errors };
  delete rest[field];
  return rest;
}

/** Returns one message per invalid field; an empty object means valid. */
export function validateJoinInput(roomId: string, name: string): JoinErrors {
  const errors: JoinErrors = {};
  if (!ROOM_ID_PATTERN.test(roomId)) {
    errors.roomId =
      "Use 1 to 40 letters, numbers, dashes or underscores. No spaces.";
  }
  const trimmed = name.trim();
  if (trimmed.length < 1) {
    errors.name = "Enter the name others will see.";
  } else if (trimmed.length > 30) {
    errors.name = "Keep the name to 30 characters or fewer.";
  } else if (UNSAFE_NAME_CHARS.test(name)) {
    errors.name = "Remove line breaks and other control characters from the name.";
  }
  return errors;
}
