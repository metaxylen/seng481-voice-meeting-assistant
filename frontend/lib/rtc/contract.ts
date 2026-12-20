// frontend/lib/rtc/contract.ts
// The only interface between the camera engine (T-49), the room tiles (T-50) and the stage (T-51).
// Change it only in one PR that also updates the three task sections in docs/PLAN.md.

/** What the camera button shows. */
export type CameraStatus =
  | "off" //          not started, or stopped by the person
  | "starting" //     getUserMedia is pending (the browser permission prompt may be open)
  | "on" //           local video is live and announced to the room
  | "denied" //       permission blocked (NotAllowedError, SecurityError)
  | "unavailable" //  no camera, no mediaDevices, or an insecure page (NotFoundError, OverconstrainedError, http on a phone)
  | "busy" //         another app holds the camera (NotReadableError, AbortError)
  | "limit"; //       the room already has the maximum number of cameras (server error camera_limit)

export type CameraErrorKind = "denied" | "no_camera" | "insecure_context" | "busy" | "limit" | "unknown";
/** `message` is one English sentence for logs and tests; the UI writes its own wording. */
export type CameraError = { kind: CameraErrorKind; message: string };
export type PeerState = "connecting" | "connected" | "reconnecting" | "failed";

/** Messages the camera engine sends to the room socket (wire format, snake_case). */
export type CameraClientMessage =
  | { type: "camera"; on: boolean }
  | { type: "rtc_offer" | "rtc_answer"; to: string; sdp: string; channel?: "voice" }
  | { type: "rtc_ice"; to: string; candidate: RTCIceCandidateInit; channel?: "voice" };

/** Messages the room socket hands to the camera engine. `camera` state arrives as `CameraChannel.cameras`. */
export type RtcServerEvent =
  | { type: "rtc_offer" | "rtc_answer"; from: string; sdp: string; channel?: "voice" }
  | { type: "rtc_ice"; from: string; candidate: RTCIceCandidateInit; channel?: "voice" }
  | { type: "rtc_close"; participant_id: string }
  /** The server refused your camera because the room already has the maximum number on (error camera_limit). */
  | { type: "camera_limit" };

/** The socket side of the camera: `RoomApi.camera` (speakers) and the stage viewer's `camera`. */
export type CameraChannel = {
  /** Participant ids whose camera is on (yourself included), oldest first: the server's view. */
  cameras: readonly string[];
  /** False when the socket is not open. Never throws. */
  send(message: CameraClientMessage): boolean;
  /** Called for every rtc_* event, in arrival order. Returns the unsubscribe function. */
  subscribe(listener: (event: RtcServerEvent) => void): () => void;
};

export type CameraRoomInput = {
  selfId: string | null;
  status: "connecting" | "open" | "closed";
  participants: readonly { participant_id: string; name: string; language: string }[];
  /** The meeting ended: the engine closes everything. */
  ended: boolean;
  camera: CameraChannel;
};

/** One line per remote person, for `window.__cameraDebug()` and docs/CAMERA-CHECK.md. */
export type PeerDebug = {
  peerId: string;
  state: PeerState;
  iceConnectionState: string;
  /** Type of the selected candidate pair: relay means TURN carries the video. */
  candidateType: "host" | "srflx" | "prflx" | "relay" | null;
  rttMs: number | null;
  frameWidth: number | null;
  frameHeight: number | null;
  framesPerSecond: number | null;
  packetsLost: number | null;
  bitrateKbps: number | null;
};

export type CameraMesh = {
  status: CameraStatus;
  error: CameraError | null;
  /** Your own camera, video only. Not null exactly when status is "on". Show it mirrored. */
  localStream: MediaStream | null;
  /** Remote video by participant id. An entry exists only once a video track has arrived. */
  remoteStreams: ReadonlyMap<string, MediaStream>;
  /** One entry per remote person the mesh is connected or connecting to. */
  peerStates: ReadonlyMap<string, PeerState>;
  /** Everyone whose camera is on (yourself included), oldest first. Drives placeholder tiles. */
  camerasOn: readonly string[];
  /** False on an insecure page or in a browser without getUserMedia. */
  supported: boolean;
  /** The room is at its camera limit and yours is off. */
  roomFull: boolean;
  start(): Promise<void>;
  stop(): void;
  /** start() when off or in an error state, stop() when on, nothing while "starting". */
  toggle(): Promise<void>;
  /** Same as start(); named for the "Try again" buttons after denied, busy and unavailable. */
  retry(): Promise<void>;
  /** Tear down and rebuild the connection to one remote person (a tile's "Reconnect"). */
  reconnectPeer(participantId: string): void;
  /** Connection statistics for every peer (webrtc getStats, summarised). */
  debug(): Promise<PeerDebug[]>;
};

export type CameraMeshOptions = {
  /** false: do nothing at all (no socket subscription, no timers). Default true. */
  enabled?: boolean;
};

/** The room's camera hook. T-49 implements it (`useCameraMesh`), T-50 adds a fake (`useFakeCameraMesh`). */
export type UseCameraMesh = (room: CameraRoomInput, options?: CameraMeshOptions) => CameraMesh;

/** What the projector stage needs: it only receives. */
export type StageCameraMesh = Pick<CameraMesh, "remoteStreams" | "peerStates" | "camerasOn" | "debug">;
export type StageCameraInput = Omit<CameraRoomInput, "status"> & {
  status: "connecting" | "open" | "reconnecting" | "closed";
};
export type UseStageCameraMesh = (viewer: StageCameraInput, options?: CameraMeshOptions) => StageCameraMesh;
