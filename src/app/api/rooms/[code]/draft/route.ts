import { NextResponse } from "next/server";
import { draftRoom, RoomError, serializeRoomState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function POST(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const hostToken = request.headers.get("x-host-token");
    const participantToken = request.headers.get("x-participant-token");

    const room = await draftRoom({ code, hostToken });
    const state = serializeRoomState(room, { hostToken, participantToken });

    return NextResponse.json(
      { room: state },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("POST /api/rooms/[code]/draft failed:", err);
    return NextResponse.json(
      { error: "Failed to draft names." },
      { status: 500 }
    );
  }
}
