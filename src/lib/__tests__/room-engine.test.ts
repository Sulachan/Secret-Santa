import { describe, expect, it } from "vitest";
import {
  addParticipantToRoom,
  createLocalRoom,
  draftLocalRoom,
  removeParticipantFromRoom,
  serializeRoomForViewer,
} from "../room-engine";

describe("Local P2P Secret Santa room engine", () => {
  it("runs a full room flow with host participating and isolates each participant's target", () => {
    const { room: initial, hostParticipant } = createLocalRoom({
      targetCount: 3,
      hostName: "Alice",
    });

    expect(initial.participants).toHaveLength(1);
    expect(hostParticipant?.name).toBe("Alice");
    expect(hostParticipant?.isHost).toBe(true);

    // Reject case-insensitive duplicate name
    expect(() => addParticipantToRoom(initial, { name: "alice" })).toThrow(
      /already joined/i
    );

    const { room: afterBob, participant: bob } = addParticipantToRoom(initial, {
      name: "Bob",
    });
    const { room: afterClaire, participant: claire } = addParticipantToRoom(
      afterBob,
      { name: "Claire" }
    );

    expect(afterClaire.participants).toHaveLength(3);

    // Room is full — reject 4th participant
    expect(() => addParticipantToRoom(afterClaire, { name: "David" })).toThrow(
      /full/i
    );

    const drafted = draftLocalRoom(afterClaire);
    expect(drafted.status).toBe("drafted");

    const aliceView = serializeRoomForViewer(drafted, {
      isHost: true,
      participantToken: hostParticipant!.token,
    });
    const bobView = serializeRoomForViewer(drafted, {
      isHost: false,
      participantToken: bob.token,
    });
    const claireView = serializeRoomForViewer(drafted, {
      isHost: false,
      participantToken: claire.token,
    });
    const strangerView = serializeRoomForViewer(drafted, { isHost: false });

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

  it("blocks drafting until full and allows removing a participant before draft", () => {
    const { room: initial } = createLocalRoom({ targetCount: 2 });
    const { room: withLeo, participant: leo } = addParticipantToRoom(initial, {
      name: "Leo",
    });

    expect(() => draftLocalRoom(withLeo)).toThrow(/waiting for all participants/i);

    const afterRemove = removeParticipantFromRoom(withLeo, leo.id);
    expect(afterRemove.participants).toHaveLength(0);
  });
});
