import { randomBytes, randomInt } from "crypto";
import fs from "fs";
import path from "path";
import { Redis as UpstashRedis } from "@upstash/redis";
import IoRedis from "ioredis";
import { generateDerangement } from "./derangement";
import type { Participant, Room, RoomStateResponse } from "./types";

const ROOM_TTL_SECONDS = 60 * 60 * 24; // 24 hours
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // Excludes 0/O/1/I for readability
const CODE_LENGTH = 6;

export const MIN_PARTICIPANTS = 2;
export const MAX_PARTICIPANTS = 30;
export const MAX_NAME_LENGTH = 40;

export class RoomError extends Error {
  status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.name = "RoomError";
    this.status = status;
  }
}

function generateRoomCode(): string {
  let code = "";
  for (let i = 0; i < CODE_LENGTH; i++) {
    code += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  }
  return code;
}

function generateSecretToken(): string {
  return randomBytes(24).toString("hex");
}

function generateParticipantId(): string {
  return randomBytes(12).toString("hex");
}

export function normalizeRoomCode(raw: string): string {
  return raw.trim().toUpperCase();
}

export function sanitizeName(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, " ");
  if (!cleaned) {
    throw new RoomError("Please enter your name.", 400);
  }
  if (cleaned.length > MAX_NAME_LENGTH) {
    throw new RoomError(`Name must be ${MAX_NAME_LENGTH} characters or fewer.`, 400);
  }
  return cleaned;
}

export type StorageMode = "upstash-rest" | "redis-url" | "memory";

interface RedisAdapter {
  mode: Exclude<StorageMode, "memory">;
  get(key: string): Promise<unknown>;
  setNxEx(key: string, value: string, ttlSeconds: number): Promise<boolean>;
  eval(script: string, keys: string[], args: string[]): Promise<unknown>;
  ping(): Promise<string>;
}

// Local development / fallback store persisted across Next.js HMR reloads
const globalForStore = globalThis as unknown as {
  __secretSantaRooms?: Map<string, Room>;
  __secretSantaLoaded?: boolean;
  __secretSantaIoRedis?: IoRedis;
};

function findRestRedisConfig(): { url: string; token: string } | null {
  const directPairs: Array<[string | undefined, string | undefined]> = [
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN],
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
  ];

  for (const [url, token] of directPairs) {
    if (url && token) return { url, token };
  }

  // Catch any custom-prefixed Vercel Storage / Upstash REST variable pairs
  for (const [key, value] of Object.entries(process.env)) {
    if (!value || !value.startsWith("https://")) continue;
    if (!key.endsWith("_URL")) continue;

    const looksLikeRedisRest =
      key.endsWith("_REST_API_URL") ||
      key.endsWith("_REST_URL") ||
      value.includes("upstash.io") ||
      /redis|kv|upstash/i.test(key);

    if (!looksLikeRedisRest) continue;

    const tokenKey = key.replace(/_URL$/, "_TOKEN");
    const token = process.env[tokenKey];
    if (token) return { url: value, token };
  }

  return null;
}

function findRedisUrl(): string | null {
  if (process.env.REDIS_URL) return process.env.REDIS_URL;
  if (process.env.KV_URL) return process.env.KV_URL;

  // Catch any Vercel Redis / Redis Cloud / custom-prefixed redis(s):// connection URL
  for (const [, value] of Object.entries(process.env)) {
    if (!value) continue;
    if (value.startsWith("redis://") || value.startsWith("rediss://")) {
      return value;
    }
  }

  return null;
}

function listDetectedRedisEnvKeys(): string[] {
  return Object.entries(process.env)
    .filter(
      ([key, value]) =>
        Boolean(value) &&
        (/redis|kv|upstash/i.test(key) ||
          value?.startsWith("redis://") ||
          value?.startsWith("rediss://") ||
          value?.includes("upstash.io"))
    )
    .map(([key]) => key)
    .sort();
}

function getRedisClient(): RedisAdapter | null {
  const restConfig = findRestRedisConfig();
  if (restConfig) {
    const client = new UpstashRedis({ url: restConfig.url, token: restConfig.token });
    return {
      mode: "upstash-rest",
      get: (key) => client.get(key),
      setNxEx: async (key, value, ttlSeconds) => {
        const res = await client.set(key, value, { ex: ttlSeconds, nx: true });
        return res === "OK";
      },
      eval: (script, keys, args) => client.eval(script, keys, args),
      ping: async () => String(await client.ping()),
    };
  }

  const redisUrl = findRedisUrl();
  if (redisUrl) {
    if (!globalForStore.__secretSantaIoRedis) {
      const client = new IoRedis(redisUrl, {
        maxRetriesPerRequest: 2,
        enableReadyCheck: false,
        connectTimeout: 8000,
      });
      client.on("error", (err) => {
        console.error("ioredis connection error:", err.message);
      });
      globalForStore.__secretSantaIoRedis = client;
    }
    const client = globalForStore.__secretSantaIoRedis;
    return {
      mode: "redis-url",
      get: (key) => client.get(key),
      setNxEx: async (key, value, ttlSeconds) => {
        const res = await client.set(key, value, "EX", ttlSeconds, "NX");
        return res === "OK";
      },
      eval: (script, keys, args) => client.eval(script, keys.length, ...keys, ...args),
      ping: () => client.ping(),
    };
  }

  return null;
}

function requireSharedStorageOnVercel(redis: RedisAdapter | null): void {
  if (!redis && process.env.VERCEL) {
    throw new RoomError(
      "Redis storage is not connected on Vercel yet. Open your Vercel project → Storage → Create Database → Upstash for Redis (or Redis), connect it to this project, and click Redeploy.",
      503
    );
  }
}

export async function checkStorageHealth(): Promise<{
  ok: boolean;
  storage: StorageMode;
  isVercel: boolean;
  vercelEnv: string | null;
  detectedEnvKeys: string[];
  error?: string;
}> {
  const isVercel = Boolean(process.env.VERCEL);
  const vercelEnv = process.env.VERCEL_ENV ?? null;
  const detectedEnvKeys = listDetectedRedisEnvKeys();
  const redis = getRedisClient();

  if (!redis) {
    if (isVercel) {
      return {
        ok: false,
        storage: "memory",
        isVercel,
        vercelEnv,
        detectedEnvKeys,
        error:
          "No Redis environment variables detected in this Vercel deployment. Check Settings → Environment Variables to confirm your Redis variables are enabled for this environment (Production/Preview), then Redeploy.",
      };
    }
    return { ok: true, storage: "memory", isVercel, vercelEnv, detectedEnvKeys };
  }

  try {
    await redis.ping();
    return { ok: true, storage: redis.mode, isVercel, vercelEnv, detectedEnvKeys };
  } catch (err) {
    return {
      ok: false,
      storage: redis.mode,
      isVercel,
      vercelEnv,
      detectedEnvKeys,
      error: err instanceof Error ? err.message : "Redis ping failed",
    };
  }
}

function roomKey(code: string): string {
  return `secret-santa:room:${code}`;
}

function getLocalFilePath(): string {
  if (process.env.VERCEL) {
    return "/tmp/secret-santa-rooms.json";
  }
  return path.join(process.cwd(), ".data", "rooms.json");
}

function getMemoryStore(): Map<string, Room> {
  if (!globalForStore.__secretSantaRooms) {
    globalForStore.__secretSantaRooms = new Map<string, Room>();
  }
  if (!globalForStore.__secretSantaLoaded) {
    globalForStore.__secretSantaLoaded = true;
    try {
      const filePath = getLocalFilePath();
      if (fs.existsSync(filePath)) {
        const raw = fs.readFileSync(filePath, "utf8");
        const parsed = JSON.parse(raw) as Record<string, Room>;
        const cutoff = Date.now() - ROOM_TTL_SECONDS * 1000;
        for (const [code, room] of Object.entries(parsed)) {
          if (room && room.createdAt > cutoff) {
            globalForStore.__secretSantaRooms.set(code, room);
          }
        }
      }
    } catch {
      // Ignore file read errors in ephemeral environments
    }
  }
  return globalForStore.__secretSantaRooms;
}

function persistMemoryStore(store: Map<string, Room>): void {
  try {
    const filePath = getLocalFilePath();
    const dir = path.dirname(filePath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const cutoff = Date.now() - ROOM_TTL_SECONDS * 1000;
    const obj: Record<string, Room> = {};
    for (const [code, room] of store.entries()) {
      if (room.createdAt > cutoff) {
        obj[code] = room;
      }
    }
    fs.writeFileSync(filePath, JSON.stringify(obj), "utf8");
  } catch {
    // Ignore file write errors in read-only environments
  }
}

// Atomic Redis Lua script for joining a room without race conditions
const REDIS_JOIN_LUA = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return cjson.encode({ err = "Room not found.", status = 404 })
end

local room = cjson.decode(raw)
if room.status ~= "waiting" then
  return cjson.encode({ err = "This Secret Santa has already been drafted.", status = 409 })
end

local participants = room.participants or {}
if #participants >= room.targetCount then
  return cjson.encode({ err = "This room is already full.", status = 409 })
end

local newParticipant = cjson.decode(ARGV[1])
local newNameLower = string.lower(newParticipant.name)

for _, p in ipairs(participants) do
  if string.lower(p.name) == newNameLower then
    return cjson.encode({ err = "Someone with that name has already joined.", status = 409 })
  end
end

table.insert(participants, newParticipant)
room.participants = participants

local updated = cjson.encode(room)
redis.call("SET", KEYS[1], updated, "EX", tonumber(ARGV[2]))
return cjson.encode({ ok = true, room = room })
`;

// Atomic Redis Lua script for removing a participant before draft
const REDIS_REMOVE_LUA = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return cjson.encode({ err = "Room not found.", status = 404 })
end

local room = cjson.decode(raw)
if room.hostToken ~= ARGV[1] then
  return cjson.encode({ err = "Only the host can remove participants.", status = 403 })
end

if room.status ~= "waiting" then
  return cjson.encode({ err = "Cannot remove participants after drafting.", status = 409 })
end

local targetId = ARGV[2]
local filtered = {}
local found = false
for _, p in ipairs(room.participants or {}) do
  if p.id == targetId then
    found = true
  else
    table.insert(filtered, p)
  end
end

if not found then
  return cjson.encode({ err = "Participant not found.", status = 404 })
end

room.participants = filtered
local updated = cjson.encode(room)
redis.call("SET", KEYS[1], updated, "EX", tonumber(ARGV[3]))
return cjson.encode({ ok = true, room = room })
`;

// Atomic Redis Lua script for committing a computed derangement
const REDIS_DRAFT_LUA = `
local raw = redis.call("GET", KEYS[1])
if not raw then
  return cjson.encode({ err = "Room not found.", status = 404 })
end

local room = cjson.decode(raw)
if room.hostToken ~= ARGV[1] then
  return cjson.encode({ err = "Only the host can start the draft.", status = 403 })
end

if room.status ~= "waiting" then
  return cjson.encode({ err = "This Secret Santa has already been drafted.", status = 409 })
end

local participants = room.participants or {}
if #participants ~= room.targetCount then
  return cjson.encode({ err = "Waiting for all participants to join before drafting.", status = 409 })
end

local expectedIds = cjson.decode(ARGV[2])
if #expectedIds ~= #participants then
  return cjson.encode({ err = "Participant list changed. Please try again.", status = 409 })
end

for i, p in ipairs(participants) do
  if p.id ~= expectedIds[i] then
    return cjson.encode({ err = "Participant list changed. Please try again.", status = 409 })
  end
end

room.status = "drafted"
room.assignments = cjson.decode(ARGV[3])
room.draftedAt = tonumber(ARGV[4])

local updated = cjson.encode(room)
redis.call("SET", KEYS[1], updated, "EX", tonumber(ARGV[5]))
return cjson.encode({ ok = true, room = room })
`;

function parseRedisRoom(raw: unknown): Room | null {
  if (!raw) return null;
  const parsed = typeof raw === "string" ? (JSON.parse(raw) as Room) : (raw as Room);
  // Lua cjson encodes empty tables as empty arrays or objects; normalize safely.
  return {
    ...parsed,
    participants: Array.isArray(parsed.participants) ? parsed.participants : [],
    assignments:
      parsed.assignments && !Array.isArray(parsed.assignments)
        ? parsed.assignments
        : {},
    draftedAt: parsed.draftedAt ?? null,
  };
}

export async function getRoom(code: string): Promise<Room | null> {
  const normalized = normalizeRoomCode(code);
  const redis = getRedisClient();
  requireSharedStorageOnVercel(redis);

  if (redis) {
    const raw = await redis.get(roomKey(normalized));
    return parseRedisRoom(raw);
  }

  const store = getMemoryStore();
  return store.get(normalized) ?? null;
}

export async function createRoom(options: {
  targetCount: number;
  hostName?: string;
}): Promise<{
  room: Room;
  hostToken: string;
  participant: Participant | null;
}> {
  const { targetCount, hostName } = options;

  if (!Number.isInteger(targetCount) || targetCount < MIN_PARTICIPANTS || targetCount > MAX_PARTICIPANTS) {
    throw new RoomError(
      `Number of participants must be between ${MIN_PARTICIPANTS} and ${MAX_PARTICIPANTS}.`,
      400
    );
  }

  const hostToken = generateSecretToken();
  const participants: Participant[] = [];
  let hostParticipant: Participant | null = null;

  if (hostName && hostName.trim().length > 0) {
    const cleanedName = sanitizeName(hostName);
    hostParticipant = {
      id: generateParticipantId(),
      name: cleanedName,
      token: generateSecretToken(),
      isHost: true,
      joinedAt: Date.now(),
    };
    participants.push(hostParticipant);
  }

  const redis = getRedisClient();
  requireSharedStorageOnVercel(redis);

  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateRoomCode();
    const room: Room = {
      code,
      hostToken,
      targetCount,
      status: "waiting",
      participants,
      assignments: {},
      createdAt: Date.now(),
      draftedAt: null,
    };

    if (redis) {
      const created = await redis.setNxEx(roomKey(code), JSON.stringify(room), ROOM_TTL_SECONDS);
      if (created) {
        return { room, hostToken, participant: hostParticipant };
      }
    } else {
      const store = getMemoryStore();
      if (!store.has(code)) {
        store.set(code, room);
        persistMemoryStore(store);
        return { room, hostToken, participant: hostParticipant };
      }
    }
  }

  throw new RoomError("Could not generate a unique room code. Please try again.", 500);
}

export async function joinRoom(options: {
  code: string;
  name: string;
  hostToken?: string | null;
}): Promise<{
  room: Room;
  participant: Participant;
}> {
  const normalized = normalizeRoomCode(options.code);
  const cleanedName = sanitizeName(options.name);
  const redis = getRedisClient();
  requireSharedStorageOnVercel(redis);

  if (redis) {
    const existing = await getRoom(normalized);
    if (!existing) {
      throw new RoomError("Room not found.", 404);
    }
    const isHostJoining = Boolean(options.hostToken && options.hostToken === existing.hostToken);
    const participant: Participant = {
      id: generateParticipantId(),
      name: cleanedName,
      token: generateSecretToken(),
      isHost: isHostJoining,
      joinedAt: Date.now(),
    };

    const evalResult = await redis.eval(
      REDIS_JOIN_LUA,
      [roomKey(normalized)],
      [JSON.stringify(participant), String(ROOM_TTL_SECONDS)]
    );

    const parsed =
      typeof evalResult === "string"
        ? (JSON.parse(evalResult) as { ok?: boolean; err?: string; status?: number; room?: Room })
        : (evalResult as { ok?: boolean; err?: string; status?: number; room?: Room });

    if (!parsed.ok || !parsed.room) {
      throw new RoomError(parsed.err || "Could not join room.", parsed.status || 400);
    }

    const room = parseRedisRoom(parsed.room)!;
    return { room, participant };
  }

  const store = getMemoryStore();
  const room = store.get(normalized);
  if (!room) {
    throw new RoomError("Room not found.", 404);
  }
  if (room.status !== "waiting") {
    throw new RoomError("This Secret Santa has already been drafted.", 409);
  }
  if (room.participants.length >= room.targetCount) {
    throw new RoomError("This room is already full.", 409);
  }

  const lower = cleanedName.toLowerCase();
  if (room.participants.some((p) => p.name.toLowerCase() === lower)) {
    throw new RoomError("Someone with that name has already joined.", 409);
  }

  const isHostJoining = Boolean(options.hostToken && options.hostToken === room.hostToken);
  const participant: Participant = {
    id: generateParticipantId(),
    name: cleanedName,
    token: generateSecretToken(),
    isHost: isHostJoining,
    joinedAt: Date.now(),
  };

  room.participants = [...room.participants, participant];
  store.set(normalized, room);
  persistMemoryStore(store);

  return { room, participant };
}

export async function removeParticipant(options: {
  code: string;
  hostToken: string | null;
  participantId: string;
}): Promise<Room> {
  const normalized = normalizeRoomCode(options.code);
  if (!options.hostToken) {
    throw new RoomError("Only the host can remove participants.", 403);
  }

  const redis = getRedisClient();
  requireSharedStorageOnVercel(redis);

  if (redis) {
    const evalResult = await redis.eval(
      REDIS_REMOVE_LUA,
      [roomKey(normalized)],
      [options.hostToken, options.participantId, String(ROOM_TTL_SECONDS)]
    );

    const parsed =
      typeof evalResult === "string"
        ? (JSON.parse(evalResult) as { ok?: boolean; err?: string; status?: number; room?: Room })
        : (evalResult as { ok?: boolean; err?: string; status?: number; room?: Room });

    if (!parsed.ok || !parsed.room) {
      throw new RoomError(parsed.err || "Could not remove participant.", parsed.status || 400);
    }

    return parseRedisRoom(parsed.room)!;
  }

  const store = getMemoryStore();
  const room = store.get(normalized);
  if (!room) {
    throw new RoomError("Room not found.", 404);
  }
  if (room.hostToken !== options.hostToken) {
    throw new RoomError("Only the host can remove participants.", 403);
  }
  if (room.status !== "waiting") {
    throw new RoomError("Cannot remove participants after drafting.", 409);
  }

  const before = room.participants.length;
  room.participants = room.participants.filter((p) => p.id !== options.participantId);
  if (room.participants.length === before) {
    throw new RoomError("Participant not found.", 404);
  }

  store.set(normalized, room);
  persistMemoryStore(store);
  return room;
}

export async function draftRoom(options: {
  code: string;
  hostToken: string | null;
}): Promise<Room> {
  const normalized = normalizeRoomCode(options.code);
  if (!options.hostToken) {
    throw new RoomError("Only the host can start the draft.", 403);
  }

  const redis = getRedisClient();
  requireSharedStorageOnVercel(redis);

  if (redis) {
    const room = await getRoom(normalized);
    if (!room) {
      throw new RoomError("Room not found.", 404);
    }
    if (room.hostToken !== options.hostToken) {
      throw new RoomError("Only the host can start the draft.", 403);
    }
    if (room.status !== "waiting") {
      throw new RoomError("This Secret Santa has already been drafted.", 409);
    }
    if (room.participants.length !== room.targetCount) {
      throw new RoomError("Waiting for all participants to join before drafting.", 409);
    }

    const participantIds = room.participants.map((p) => p.id);
    const assignments = generateDerangement(participantIds);
    const draftedAt = Date.now();

    const evalResult = await redis.eval(
      REDIS_DRAFT_LUA,
      [roomKey(normalized)],
      [
        options.hostToken,
        JSON.stringify(participantIds),
        JSON.stringify(assignments),
        String(draftedAt),
        String(ROOM_TTL_SECONDS),
      ]
    );

    const parsed =
      typeof evalResult === "string"
        ? (JSON.parse(evalResult) as { ok?: boolean; err?: string; status?: number; room?: Room })
        : (evalResult as { ok?: boolean; err?: string; status?: number; room?: Room });

    if (!parsed.ok || !parsed.room) {
      throw new RoomError(parsed.err || "Could not complete draft.", parsed.status || 400);
    }

    return parseRedisRoom(parsed.room)!;
  }

  const store = getMemoryStore();
  const room = store.get(normalized);
  if (!room) {
    throw new RoomError("Room not found.", 404);
  }
  if (room.hostToken !== options.hostToken) {
    throw new RoomError("Only the host can start the draft.", 403);
  }
  if (room.status !== "waiting") {
    throw new RoomError("This Secret Santa has already been drafted.", 409);
  }
  if (room.participants.length !== room.targetCount) {
    throw new RoomError("Waiting for all participants to join before drafting.", 409);
  }

  const participantIds = room.participants.map((p) => p.id);
  const assignments = generateDerangement(participantIds);

  room.status = "drafted";
  room.assignments = assignments;
  room.draftedAt = Date.now();
  store.set(normalized, room);
  persistMemoryStore(store);

  return room;
}

export function serializeRoomState(
  room: Room,
  auth: { hostToken?: string | null; participantToken?: string | null }
): RoomStateResponse {
  const isHost = Boolean(auth.hostToken && auth.hostToken === room.hostToken);
  const meParticipant = auth.participantToken
    ? room.participants.find((p) => p.token === auth.participantToken) ?? null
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
    isHost,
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
