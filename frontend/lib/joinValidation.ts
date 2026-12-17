const ROOM_ID_PATTERN = /^[A-Za-z0-9_-]{1,40}$/;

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
  }
  return errors;
}
