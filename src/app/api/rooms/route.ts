import { NextResponse } from "next/server";
import { createRoom, RoomError, serializeRoomState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as {
      targetCount?: unknown;
      hostName?: unknown;
    };

    const targetCount =
      typeof body.targetCount === "number" ? body.targetCount : Number(body.targetCount);
    const hostName = typeof body.hostName === "string" ? body.hostName : undefined;

    const { room, hostToken, participant } = await createRoom({
      targetCount,
      hostName,
    });

    const state = serializeRoomState(room, {
      hostToken,
      participantToken: participant?.token ?? null,
    });

    return NextResponse.json(
      {
        code: room.code,
        hostToken,
        participantId: participant?.id ?? null,
        participantToken: participant?.token ?? null,
        room: state,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/rooms failed:", err);
    return NextResponse.json(
      { error: "Failed to create Secret Santa room." },
      { status: 500 }
    );
  }
}
