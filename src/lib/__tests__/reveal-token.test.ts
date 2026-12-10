import { describe, expect, it } from "vitest";
import {
  createSecretSantaLinks,
  decodeRevealToken,
  encodeRevealToken,
} from "../reveal-token";

describe("reveal-token", () => {
  it("round-trips Unicode and accented names while keeping tokens opaque", () => {
    const token1 = encodeRevealToken({ giver: "Chloé", target: "François" });
    const token2 = encodeRevealToken({ giver: "Chloé", target: "François" });

    // Random salt ensures tokens aren't predictable or plaintext
    expect(token1).not.toBe(token2);
    expect(token1.toLowerCase()).not.toContain("chlo");
    expect(token1.toLowerCase()).not.toContain("fran");

    expect(decodeRevealToken(token1)).toEqual({
      giver: "Chloé",
      target: "François",
    });
    expect(decodeRevealToken(token2)).toEqual({
      giver: "Chloé",
      target: "François",
    });
  });

  it("returns null for invalid or corrupted tokens", () => {
    expect(decodeRevealToken("")).toBeNull();
    expect(decodeRevealToken("not-a-valid-token!!")).toBeNull();
    expect(decodeRevealToken("AAAA")).toBeNull();
  });

  it("creates valid Secret Santa reveal links where nobody gets themselves and every name is assigned once", () => {
    const names = ["Alice", "Bob", "Claire", "David", "Emma"];
    const items = createSecretSantaLinks(names);

    expect(items).toHaveLength(names.length);

    const targets = new Set<string>();
    for (const item of items) {
      const decoded = decodeRevealToken(item.token);
      expect(decoded).not.toBeNull();
      expect(decoded!.giver).toBe(item.giver);
      expect(decoded!.target).not.toBe(item.giver);
      targets.add(decoded!.target);
    }

    expect(targets).toEqual(new Set(names));
  });

  it("rejects empty or duplicate names", () => {
    expect(() => createSecretSantaLinks(["Alice", ""])).toThrow(/participant 2/i);
    expect(() => createSecretSantaLinks(["Alice", "alice"])).toThrow(/duplicate/i);
    expect(() => createSecretSantaLinks(["OnlyOne"])).toThrow(/between 2 and 30/i);
  });
});
