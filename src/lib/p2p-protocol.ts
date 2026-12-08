import type { RoomStateResponse } from "./types";

export type GuestMessage =
  | { type: "hello"; participantToken?: string }
  | { type: "join"; name: string }
  | { type: "ping" };

export type HostMessage =
  | { type: "state"; state: RoomStateResponse }
  | {
      type: "joined";
      participantId: string;
      participantToken: string;
      state: RoomStateResponse;
    }
  | { type: "error"; message: string }
  | { type: "pong" };

export const PEER_RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun.cloudflare.com:3478" },
  ],
};
