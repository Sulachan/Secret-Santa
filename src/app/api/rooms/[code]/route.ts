import { NextResponse } from "next/server";
import { getRoom, RoomError, serializeRoomState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ code: string }> }
) {
  try {
    const { code } = await context.params;
    const room = await getRoom(code);

    if (!room) {
      return NextResponse.json(
        { error: "Room not found. Double-check the QR code or ask your host." },
        { status: 404, headers: { "Cache-Control": "no-store" } }
      );
    }

    const hostToken = request.headers.get("x-host-token");
    const participantToken = request.headers.get("x-participant-token");
    const state = serializeRoomState(room, { hostToken, participantToken });

    return NextResponse.json(state, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.status, headers: { "Cache-Control": "no-store" } }
      );
    }
    console.error("GET /api/rooms/[code] failed:", err);
    return NextResponse.json(
      { error: "Failed to load room." },
      { status: 500, headers: { "Cache-Control": "no-store" } }
    );
  }
}
