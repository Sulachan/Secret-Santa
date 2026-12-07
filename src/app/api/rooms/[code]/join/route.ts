import { NextResponse } from "next/server";
import { joinRoom, RoomError, serializeRoomState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const body = (await request.json().catch(() => ({}))) as { name?: unknown };
    const name = typeof body.name === "string" ? body.name : "";
    const hostToken = request.headers.get("x-host-token");

    const { room, participant } = await joinRoom({
      code,
      name,
      hostToken,
    });

    const state = serializeRoomState(room, {
      hostToken,
      participantToken: participant.token,
    });

    return NextResponse.json(
      {
        participantId: participant.id,
        participantToken: participant.token,
        room: state,
      },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/rooms/[code]/join failed:", err);
    return NextResponse.json(
      { error: "Failed to join room." },
      { status: 500 }
    );
  }
}
