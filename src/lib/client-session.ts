import type { Room, RoomStateResponse } from "./types";

export interface GuestSession {
  participantId?: string;
  participantToken?: string;
  /** Cached final room state once drafted so guests keep their card even after host closes tab */
  draftedSnapshot?: RoomStateResponse;
}

const HOST_ROOM_PREFIX = "secret-santa:host-room:";
const GUEST_SESSION_PREFIX = "secret-santa:guest-session:";

export function loadHostRoom(code: string): Room | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${HOST_ROOM_PREFIX}${code.toUpperCase()}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Room;
    if (!parsed || typeof parsed !== "object" || !parsed.code) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveHostRoom(room: Room): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      `${HOST_ROOM_PREFIX}${room.code.toUpperCase()}`,
      JSON.stringify(room)
    );
  } catch {
    // Ignore storage quota errors in private browsing
  }
}

export function loadGuestSession(code: string): GuestSession {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`${GUEST_SESSION_PREFIX}${code.toUpperCase()}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GuestSession;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveGuestSession(
  code: string,
  patch: Partial<GuestSession>
): GuestSession {
  if (typeof window === "undefined") return patch;
  const current = loadGuestSession(code);
  const next: GuestSession = { ...current, ...patch };
  try {
    window.localStorage.setItem(
      `${GUEST_SESSION_PREFIX}${code.toUpperCase()}`,
      JSON.stringify(next)
    );
  } catch {
    // Ignore storage quota errors in private browsing
  }
  return next;
}
