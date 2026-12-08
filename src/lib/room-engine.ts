import { cryptoRandomInt, generateDerangement } from "./derangement";
import type { Participant, Room, RoomStateResponse } from "./types";

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0/O/1/I
const CODE_LENGTH = 6;

export const MIN_PARTICIPANTS = 2;
export const MAX_PARTICIPANTS = 30;
export const MAX_NAME_LENGTH = 40;

export class RoomEngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RoomEngineError";
  }
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function hostPeerIdForCode(code: string): string {
  return `ssanta-v1-${normalizeRoomCode(code)}`;
}

function randomHex(byteLength: number): string {
  const bytes = new Uint8Array(byteLength);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[cryptoRandomInt(CODE_ALPHABET.length)];
  }
  return code;
}

export function sanitizeName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    throw new RoomEngineError("Please enter your name.");
  }
  if (cleaned.length > MAX_NAME_LENGTH) {
    throw new RoomEngineError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`);
  }
  return cleaned;
}

export function createLocalRoom(options: {
  targetCount: number;
  hostName?: string;
}): {
  room: Room;
  hostParticipant: Participant | null;
} {
  const { targetCount, hostName } = options;
  if (
    !Number.isInteger(targetCount) ||
    targetCount < MIN_PARTICIPANTS ||
    targetCount > MAX_PARTICIPANTS
  ) {
    throw new RoomEngineError(
      `Number of participants must be between ${MIN_PARTICIPANTS} and ${MAX_PARTICIPANTS}.`
    );
  }

  const participants: Participant[] = [];
  let hostParticipant: Participant | null = null;

  if (hostName && hostName.trim().length > 0) {
    const cleanedName = sanitizeName(hostName);
    hostParticipant = {
      id: randomHex(12),
      name: cleanedName,
      token: randomHex(24),
      isHost: true,
      joinedAt: Date.now(),
    };
    participants.push(hostParticipant);
  }

  const room: Room = {
    code: generateRoomCode(),
    hostToken: randomHex(24),
    targetCount,
    status: "waiting",
    participants,
    assignments: {},
    createdAt: Date.now(),
    draftedAt: null,
  };

  return { room, hostParticipant };
}

export function addParticipantToRoom(
  room: Room,
  options: { name: string; isHost?: boolean }
): {
  room: Room;
  participant: Participant;
} {
  if (room.status !== "waiting") {
    throw new RoomEngineError("This Secret Santa has already been drafted.");
  }
  if (room.participants.length >= room.targetCount) {
    throw new RoomEngineError("This room is already full.");
  }

  const cleanedName = sanitizeName(options.name);
  const lower = cleanedName.toLowerCase();
  if (room.participants.some((p) => p.name.toLowerCase() === lower)) {
    throw new RoomEngineError("Someone with that name has already joined.");
  }

  const participant: Participant = {
    id: randomHex(12),
    name: cleanedName,
    token: randomHex(24),
    isHost: Boolean(options.isHost),
    joinedAt: Date.now(),
  };

  const updatedRoom: Room = {
    ...room,
    participants: [...room.participants, participant],
  };

  return { room: updatedRoom, participant };
}

export function removeParticipantFromRoom(room: Room, participantId: string): Room {
  if (room.status !== "waiting") {
    throw new RoomEngineError("Cannot remove participants after drafting.");
  }
  const filtered = room.participants.filter((p) => p.id !== participantId);
  if (filtered.length === room.participants.length) {
    throw new RoomEngineError("Participant not found.");
  }
  return {
    ...room,
    participants: filtered,
  };
}

export function draftLocalRoom(room: Room): Room {
  if (room.status !== "waiting") {
    throw new RoomEngineError("This Secret Santa has already been drafted.");
  }
  if (room.participants.length !== room.targetCount) {
    throw new RoomEngineError("Waiting for all participants to join before drafting.");
  }

  const participantIds = room.participants.map((p) => p.id);
  const assignments = generateDerangement(participantIds);

  return {
    ...room,
    status: "drafted",
    assignments,
    draftedAt: Date.now(),
  };
}

export function serializeRoomForViewer(
  room: Room,
  viewer: { isHost: boolean; participantToken?: string | null }
): RoomStateResponse {
  const meParticipant = viewer.participantToken
    ? room.participants.find((p) => p.token === viewer.participantToken) ?? null
    : null;

  let assignedTarget: { id: string; name: string } | null = null;
  if (room.status === "drafted" && meParticipant) {
    const targetId = room.assignments[meParticipant.id];
    const target = room.participants.find((p) => p.id === targetId);
    if (target) {
      assignedTarget = { id: target.id, name: target.name };
    }
  }

  return {
    code: room.code,
    targetCount: room.targetCount,
    status: room.status,
    participants: room.participants.map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      joinedAt: p.joinedAt,
    })),
    isFull: room.participants.length >= room.targetCount,
    isHost: viewer.isHost,
    me: meParticipant
      ? {
          id: meParticipant.id,
          name: meParticipant.name,
          isHost: meParticipant.isHost,
        }
      : null,
    assignedTarget,
  };
}
