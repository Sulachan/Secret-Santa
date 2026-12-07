import { describe, expect, it } from "vitest";
import { assertValidDerangement, generateDerangement } from "../derangement";

describe("generateDerangement", () => {
  it("throws when fewer than 2 participants are provided", () => {
    expect(() => generateDerangement([])).toThrow();
    expect(() => generateDerangement(["only-one"])).toThrow();
  });

  it("throws when duplicate participant IDs are provided", () => {
    expect(() => generateDerangement(["a", "a"])).toThrow();
  });

  it("always produces a valid derangement for N = 2", () => {
    for (let i = 0; i < 100; i++) {
      const result = generateDerangement(["alice", "bob"]);
      expect(result).toEqual({ alice: "bob", bob: "alice" });
      assertValidDerangement(["alice", "bob"], result);
    }
  });

  it("guarantees no self-assignment, no duplicate targets, and full coverage across sizes", () => {
    const sizes = [2, 3, 4, 5, 6, 10, 20, 30];

    for (const size of sizes) {
      const ids = Array.from({ length: size }, (_, i) => `p-${i + 1}`);
      for (let trial = 0; trial < 200; trial++) {
        const assignments = generateDerangement(ids);

        // Every participant gives to exactly one person
        expect(Object.keys(assignments)).toHaveLength(size);

        // No self-assignments
        for (const id of ids) {
          expect(assignments[id]).not.toBe(id);
        }

        // Every name is attributed and no name is given twice
        const targets = Object.values(assignments);
        expect(new Set(targets).size).toBe(size);
        for (const id of ids) {
          expect(targets).toContain(id);
        }

        expect(() => assertValidDerangement(ids, assignments)).not.toThrow();
      }
    }
  });

  it("produces genuinely varied random outcomes for N = 6", () => {
    const ids = ["a", "b", "c", "d", "e", "f"];
    const uniquePermutations = new Set<string>();
    for (let i = 0; i < 60; i++) {
      uniquePermutations.add(JSON.stringify(generateDerangement(ids)));
    }
    expect(uniquePermutations.size).toBeGreaterThan(20);
  });
});
