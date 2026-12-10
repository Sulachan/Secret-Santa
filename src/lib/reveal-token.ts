import { generateDerangement } from "./derangement";

export const MIN_PARTICIPANTS = 2;
export const MAX_PARTICIPANTS = 30;
export const MAX_NAME_LENGTH = 40;

const TOKEN_VERSION = 1;
const SALT_LENGTH = 4;

export interface RevealPayload {
  giver: string;
  target: string;
}

export interface SecretSantaLinkItem {
  id: string;
  giver: string;
  token: string;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlToBytes(input: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(input)) return null;
  const base64 = input.replace(/-/g, "+").replace(/_/g, "/");
  const padLen = (4 - (base64.length % 4)) % 4;
  const padded = base64 + "=".repeat(padLen);

  try {
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function maskByte(salt: Uint8Array, index: number): number {
  const s = salt[index % salt.length];
  return (s ^ ((index * 31 + 17) & 0xff)) & 0xff;
}

/**
 * Encodes a giver -> target Secret Santa match into a compact, URL-safe,
 * salted opaque token so names are never readable in chat/SMS link previews.
 */
export function encodeRevealToken(payload: RevealPayload): string {
  const giver = payload.giver.trim();
  const target = payload.target.trim();
  if (!giver || !target) {
    throw new Error("Both giver and target names are required.");
  }

  const encoder = new TextEncoder();
  const jsonBytes = encoder.encode(JSON.stringify({ g: giver, t: target }));

  const salt = new Uint8Array(SALT_LENGTH);
  globalThis.crypto.getRandomValues(salt);

  const output = new Uint8Array(1 + SALT_LENGTH + jsonBytes.length);
  output[0] = TOKEN_VERSION;
  output.set(salt, 1);

  for (let i = 0; i < jsonBytes.length; i++) {
    output[1 + SALT_LENGTH + i] = jsonBytes[i] ^ maskByte(salt, i);
  }

  return bytesToBase64Url(output);
}

/**
 * Decodes a reveal token back into { giver, target }, or returns null if invalid.
 */
export function decodeRevealToken(token: string): RevealPayload | null {
  if (!token || typeof token !== "string") return null;

  const bytes = base64UrlToBytes(token.trim());
  if (!bytes || bytes.length <= 1 + SALT_LENGTH) return null;
  if (bytes[0] !== TOKEN_VERSION) return null;

  const salt = bytes.slice(1, 1 + SALT_LENGTH);
  const cipher = bytes.slice(1 + SALT_LENGTH);
  const plain = new Uint8Array(cipher.length);

  for (let i = 0; i < cipher.length; i++) {
    plain[i] = cipher[i] ^ maskByte(salt, i);
  }

  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    const parsed = JSON.parse(decoder.decode(plain)) as { g?: unknown; t?: unknown };
    if (
      typeof parsed.g !== "string" ||
      typeof parsed.t !== "string" ||
      !parsed.g.trim() ||
      !parsed.t.trim()
    ) {
      return null;
    }
    return { giver: parsed.g.trim(), target: parsed.t.trim() };
  } catch {
    return null;
  }
}

/**
 * Validates participant names, performs a cryptographically fair derangement,
 * and returns one opaque reveal link token per participant.
 */
export function createSecretSantaLinks(rawNames: string[]): SecretSantaLinkItem[] {
  if (rawNames.length < MIN_PARTICIPANTS || rawNames.length > MAX_PARTICIPANTS) {
    throw new Error(
      `Please choose between ${MIN_PARTICIPANTS} and ${MAX_PARTICIPANTS} participants.`
    );
  }

  const cleanedNames = rawNames.map((n) => n.trim().replace(/\s+/g, " "));
  const emptyIndex = cleanedNames.findIndex((n) => n.length === 0);
  if (emptyIndex !== -1) {
    throw new Error(`Please enter a name for participant ${emptyIndex + 1}.`);
  }

  const tooLong = cleanedNames.find((n) => n.length > MAX_NAME_LENGTH);
  if (tooLong) {
    throw new Error(`Names must be ${MAX_NAME_LENGTH} characters or fewer.`);
  }

  const seen = new Set<string>();
  for (const name of cleanedNames) {
    const key = name.toLowerCase();
    if (seen.has(key)) {
      throw new Error(`Duplicate name "${name}" — each participant needs a unique name.`);
    }
    seen.add(key);
  }

  const ids = cleanedNames.map((_, index) => `p-${index}`);
  const idToName = new Map(ids.map((id, index) => [id, cleanedNames[index]]));
  const assignments = generateDerangement(ids);

  return ids.map((id) => {
    const giver = idToName.get(id)!;
    const target = idToName.get(assignments[id])!;
    return {
      id,
      giver,
      token: encodeRevealToken({ giver, target }),
    };
  });
}
