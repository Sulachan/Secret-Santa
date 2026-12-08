/**
 * Cryptographically unbiased random integer in [0, maxExclusive) using Web Crypto.
 * Works natively in both mobile browsers and Node.js.
 */
export function cryptoRandomInt(maxExclusive: number): number {
  if (!Number.isInteger(maxExclusive) || maxExclusive <= 0) {
    throw new Error("maxExclusive must be a positive integer.");
  }
  if (maxExclusive === 1) return 0;

  const uint32Max = 0x100000000;
  const limit = uint32Max - (uint32Max % maxExclusive);
  const buffer = new Uint32Array(1);

  while (true) {
    globalThis.crypto.getRandomValues(buffer);
    if (buffer[0] < limit) {
      return buffer[0] % maxExclusive;
    }
  }
}

/**
 * Generates a uniformly random derangement of the given participant IDs:
 * - Every participant is assigned to give a gift to exactly one other participant.
 * - Nobody is ever assigned their own ID.
 * - Every participant receives from exactly one other participant (no duplicates, nobody left out).
 */
export function generateDerangement(participantIds: string[]): Record<string, string> {
  const n = participantIds.length;
  if (n < 2) {
    throw new Error("At least 2 participants are required for Secret Santa.");
  }

  const uniqueInput = new Set(participantIds);
  if (uniqueInput.size !== n) {
    throw new Error("Participant IDs must be unique.");
  }

  let receivers: string[] | null = null;

  // Uniform rejection sampling via Fisher-Yates shuffle.
  // Success probability per try is ~1/e (~36.8%), so expected tries is ~2.7.
  for (let attempt = 0; attempt < 128; attempt++) {
    const candidate = [...participantIds];
    for (let i = n - 1; i > 0; i--) {
      const j = cryptoRandomInt(i + 1);
      [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
    }

    let hasFixedPoint = false;
    for (let i = 0; i < n; i++) {
      if (candidate[i] === participantIds[i]) {
        hasFixedPoint = true;
        break;
      }
    }

    if (!hasFixedPoint) {
      receivers = candidate;
      break;
    }
  }

  // Deterministic guaranteed fallback: Sattolo's algorithm always produces a single n-cycle (zero fixed points).
  if (!receivers) {
    const candidate = [...participantIds];
    for (let i = n - 1; i > 0; i--) {
      const j = cryptoRandomInt(i);
      [candidate[i], candidate[j]] = [candidate[j], candidate[i]];
    }
    receivers = candidate;
  }

  const assignments: Record<string, string> = {};
  for (let i = 0; i < n; i++) {
    assignments[participantIds[i]] = receivers[i];
  }

  assertValidDerangement(participantIds, assignments);
  return assignments;
}

/**
 * Runtime invariant check verifying all Secret Santa constraints.
 */
export function assertValidDerangement(
  participantIds: string[],
  assignments: Record<string, string>
): void {
  const n = participantIds.length;
  const idSet = new Set(participantIds);
  const keys = Object.keys(assignments);

  if (keys.length !== n) {
    throw new Error(`Invalid assignment count: expected ${n}, got ${keys.length}.`);
  }

  const assignedTargets = new Set<string>();

  for (const giverId of participantIds) {
    const targetId = assignments[giverId];
    if (!targetId || !idSet.has(targetId)) {
      throw new Error(`Invalid target assigned for giver ${giverId}.`);
    }
    if (targetId === giverId) {
      throw new Error(`Self-assignment detected for participant ${giverId}.`);
    }
    if (assignedTargets.has(targetId)) {
      throw new Error(`Duplicate target detected: ${targetId} assigned more than once.`);
    }
    assignedTargets.add(targetId);
  }

  if (assignedTargets.size !== n) {
    throw new Error("Not all participants were attributed as targets.");
  }
}
