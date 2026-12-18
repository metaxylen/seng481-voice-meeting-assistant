// How good the camera video is (pure, no browser): what we ask the camera for and how many bits
// each connection may use. A 4-person room is a mesh, so every extra link multiplies the upload.

/** Ask for 720p at 30 fps; "ideal" never fails, the browser picks the closest the camera has. */
export const CAMERA_VIDEO_CONSTRAINTS: MediaTrackConstraints = {
  facingMode: "user",
  width: { ideal: 1280 },
  height: { ideal: 720 },
  frameRate: { ideal: 30 },
};

/** Used when the camera refuses the constraints above (OverconstrainedError): anything it has. */
export const FALLBACK_VIDEO_CONSTRAINTS: MediaTrackConstraints = { facingMode: "user" };

/** People talking: smooth motion matters more than still-image sharpness. */
export const CAMERA_CONTENT_HINT = "motion";

/** Upload budget in bits per second for each connection, by how many connections send video. */
export function videoBitrateForPeers(peerCount: number): number {
  if (peerCount <= 1) return 2_500_000;
  if (peerCount === 2) return 2_000_000;
  if (peerCount === 3) return 1_200_000;
  return 900_000;
}
