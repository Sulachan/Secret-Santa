export interface RoomSession {
  hostToken?: string;
  participantId?: string;
  participantToken?: string;
}

const STORAGE_PREFIX = "secret-santa:session:";

export function loadRoomSession(code: string): RoomSession {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${code.toUpperCase()}`);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as RoomSession;
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

export function saveRoomSession(code: string, patch: Partial<RoomSession>): RoomSession {
  if (typeof window === "undefined") return patch;
  const current = loadRoomSession(code);
  const next: RoomSession = { ...current, ...patch };
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${code.toUpperCase()}`, JSON.stringify(next));
  } catch {
    // Ignore private browsing storage quota errors
  }
  return next;
}

export function buildAuthHeaders(session: RoomSession): Record<string, string> {
  const headers: Record<string, string> = {};
  if (session.hostToken) {
    headers["x-host-token"] = session.hostToken;
  }
  if (session.participantToken) {
    headers["x-participant-token"] = session.participantToken;
  }
  return headers;
}
