import { NextResponse } from "next/server";
import { removeParticipant, RoomError, serializeRoomState } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function DELETE(
  request: Request,
  context: { params: Promise<{ code: string; participantId: string }> }
) {
  try {
    const { code, participantId } = await context.params;
    const hostToken = request.headers.get("x-host-token");
    const participantToken = request.headers.get("x-participant-token");

    const room = await removeParticipant({
      code,
      hostToken,
      participantId,
    });

    const state = serializeRoomState(room, { hostToken, participantToken });
    return NextResponse.json(
      { room: state },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof RoomError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    console.error("DELETE participant failed:", err);
    return NextResponse.json(
      { error: "Failed to remove participant." },
      { status: 500 }
    );
  }
}
