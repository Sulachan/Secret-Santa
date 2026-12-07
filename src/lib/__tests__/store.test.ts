import { describe, expect, it } from "vitest";
import {
  createRoom,
  draftRoom,
  joinRoom,
  removeParticipant,
  serializeRoomState,
} from "../store";

describe("Secret Santa room lifecycle", () => {
  it("runs a full room flow with host participating and protects each participant's match", async () => {
    const created = await createRoom({ targetCount: 3, hostName: "Alice" });
    expect(created.room.participants).toHaveLength(1);
    expect(created.participant?.name).toBe("Alice");
    expect(created.participant?.isHost).toBe(true);

    // Reject duplicate name (case-insensitive)
    await expect(
      joinRoom({ code: created.room.code, name: "alice" })
    ).rejects.toThrow(/already joined/i);

    // Two guests scan QR and join
    const bob = await joinRoom({ code: created.room.code, name: "Bob" });
    const claire = await joinRoom({ code: created.room.code, name: "Claire" });

    expect(claire.room.participants).toHaveLength(3);

    // Room is now full — reject 4th guest
    await expect(
      joinRoom({ code: created.room.code, name: "David" })
    ).rejects.toThrow(/full/i);

    // Non-host cannot trigger draft
    await expect(
      draftRoom({ code: created.room.code, hostToken: "wrong-token" })
    ).rejects.toThrow(/only the host/i);

    // Host drafts
    const drafted = await draftRoom({
      code: created.room.code,
      hostToken: created.hostToken,
    });
    expect(drafted.status).toBe("drafted");

    // Verify each participant ONLY sees their own target, never themselves, and all 3 are unique
    const aliceView = serializeRoomState(drafted, {
      hostToken: created.hostToken,
      participantToken: created.participant!.token,
    });
    const bobView = serializeRoomState(drafted, {
      participantToken: bob.participant.token,
    });
    const claireView = serializeRoomState(drafted, {
      participantToken: claire.participant.token,
    });
    const strangerView = serializeRoomState(drafted, {});

    expect(strangerView.assignedTarget).toBeNull();
    expect(aliceView.assignedTarget).not.toBeNull();
    expect(bobView.assignedTarget).not.toBeNull();
    expect(claireView.assignedTarget).not.toBeNull();

    expect(aliceView.assignedTarget!.name).not.toBe("Alice");
    expect(bobView.assignedTarget!.name).not.toBe("Bob");
    expect(claireView.assignedTarget!.name).not.toBe("Claire");

    const allAssigned = new Set([
      aliceView.assignedTarget!.name,
      bobView.assignedTarget!.name,
      claireView.assignedTarget!.name,
    ]);
    expect(allAssigned).toEqual(new Set(["Alice", "Bob", "Claire"]));
  });

  it("allows host to remove a participant before draft and prevents drafting before full", async () => {
    const created = await createRoom({ targetCount: 2 });
    const p1 = await joinRoom({ code: created.room.code, name: "Leo" });

    // Cannot draft with only 1 of 2 joined
    await expect(
      draftRoom({ code: created.room.code, hostToken: created.hostToken })
    ).rejects.toThrow(/waiting for all participants/i);

    // Host removes Leo
    const afterRemove = await removeParticipant({
      code: created.room.code,
      hostToken: created.hostToken,
      participantId: p1.participant.id,
    });
    expect(afterRemove.participants).toHaveLength(0);
  });
});
