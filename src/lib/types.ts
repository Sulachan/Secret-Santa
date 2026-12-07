export type RoomStatus = "waiting" | "drafted";

export interface Participant {
  id: string;
  name: string;
  token: string;
  isHost: boolean;
  joinedAt: number;
}

export interface Room {
  code: string;
  hostToken: string;
  targetCount: number;
  status: RoomStatus;
  participants: Participant[];
  assignments: Record<string, string>;
  createdAt: number;
  draftedAt: number | null;
}

export interface PublicParticipant {
  id: string;
  name: string;
  isHost: boolean;
  joinedAt: number;
}

export interface RoomStateResponse {
  code: string;
  targetCount: number;
  status: RoomStatus;
  participants: PublicParticipant[];
  isFull: boolean;
  isHost: boolean;
  me: {
    id: string;
    name: string;
    isHost: boolean;
  } | null;
  assignedTarget: {
    id: string;
    name: string;
  } | null;
}
