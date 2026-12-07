"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import {
  CheckCircle2,
  Crown,
  Gift,
  Home,
  Loader2,
  Sparkles,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { FlipRevealCard } from "@/components/FlipRevealCard";
import { QrCodeCard } from "@/components/QrCodeCard";
import {
  buildAuthHeaders,
  loadRoomSession,
  saveRoomSession,
  type RoomSession,
} from "@/lib/client-session";
import type { RoomStateResponse } from "@/lib/types";

const POLL_INTERVAL_MS = 1500;
const NOT_FOUND_GRACE_MS = 60_000; // Wait at least 1 minute before showing "Room Not Found"

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params?.code ?? "").toUpperCase();

  const [sessionReady, setSessionReady] = useState(false);
  const [room, setRoom] = useState<RoomStateResponse | null>(null);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  // Join form state (used by guests scanning QR, or host if joining later)
  const [joinName, setJoinName] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [showHostSelfJoin, setShowHostSelfJoin] = useState(false);

  // Draft & remove loading states
  const [isDrafting, setIsDrafting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

  const sessionRef = useRef<RoomSession>({});
  const notFoundSinceRef = useRef<number | null>(null);
  const roomLoadedRef = useRef<boolean>(false);

  useEffect(() => {
    if (!roomCode) return;
    notFoundSinceRef.current = null;
    roomLoadedRef.current = false;
    const loaded = loadRoomSession(roomCode);
    sessionRef.current = loaded;
    setSessionReady(true);
  }, [roomCode]);

  const fetchRoomState = useCallback(async () => {
    if (!roomCode) return;
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}`, {
        method: "GET",
        headers: buildAuthHeaders(sessionRef.current),
        cache: "no-store",
      });

      if (response.status === 404) {
        if (notFoundSinceRef.current === null) {
          notFoundSinceRef.current = Date.now();
        }
        const elapsed = Date.now() - notFoundSinceRef.current;
        if (elapsed >= NOT_FOUND_GRACE_MS) {
          const data = (await response.json().catch(() => ({}))) as { error?: string };
          setNotFoundError(data.error || "Room not found.");
          setRoom(null);
        }
        return;
      }

      if (!response.ok) {
        const data = (await response.json().catch(() => ({}))) as { error?: string };
        if (response.status === 503 || !roomLoadedRef.current) {
          setServerError(data.error || "Unable to connect to the server. Please try again.");
        }
        return;
      }

      const data = (await response.json()) as RoomStateResponse;
      notFoundSinceRef.current = null;
      roomLoadedRef.current = true;
      setNotFoundError(null);
      setServerError(null);
      setRoom(data);
    } catch {
      // Transient network hiccup on mobile — next poll will recover
    }
  }, [roomCode]);

  // Initial fetch + smart polling while room is waiting
  useEffect(() => {
    if (!sessionReady || !roomCode) return;

    fetchRoomState();

    // Stop polling once drafted, timed out, or blocked by a server config error
    if (room?.status === "drafted" || notFoundError || serverError) return;

    const timer = window.setInterval(() => {
      if (!document.hidden) {
        fetchRoomState();
      }
    }, POLL_INTERVAL_MS);

    const handleVisibility = () => {
      if (!document.hidden) {
        fetchRoomState();
      }
    };

    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [sessionReady, roomCode, room?.status, notFoundError, serverError, fetchRoomState]);

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const trimmed = joinName.trim();
    if (!trimmed) {
      setActionError("Please enter your name.");
      return;
    }

    setIsJoining(true);
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/join`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...buildAuthHeaders(sessionRef.current),
        },
        body: JSON.stringify({ name: trimmed }),
      });

      const data = (await response.json()) as {
        participantId?: string;
        participantToken?: string;
        room?: RoomStateResponse;
        error?: string;
      };

      if (!response.ok || !data.participantToken || !data.room) {
        setActionError(data.error || "Could not join the room.");
        setIsJoining(false);
        return;
      }

      const nextSession = saveRoomSession(roomCode, {
        participantId: data.participantId,
        participantToken: data.participantToken,
      });
      sessionRef.current = nextSession;
      setRoom(data.room);
      setJoinName("");
      setShowHostSelfJoin(false);
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setIsJoining(false);
    }
  };

  const handleRemoveParticipant = async (participantId: string) => {
    setActionError(null);
    setRemovingId(participantId);
    try {
      const response = await fetch(
        `/api/rooms/${encodeURIComponent(roomCode)}/participants/${encodeURIComponent(participantId)}`,
        {
          method: "DELETE",
          headers: buildAuthHeaders(sessionRef.current),
        }
      );

      const data = (await response.json()) as {
        room?: RoomStateResponse;
        error?: string;
      };

      if (!response.ok || !data.room) {
        setActionError(data.error || "Could not remove participant.");
        return;
      }

      // If host removed themselves, clear their participantToken locally
      if (sessionRef.current.participantId === participantId) {
        const nextSession = saveRoomSession(roomCode, {
          participantId: undefined,
          participantToken: undefined,
        });
        sessionRef.current = nextSession;
      }

      setRoom(data.room);
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setRemovingId(null);
    }
  };

  const handleDraft = async () => {
    setActionError(null);
    setIsDrafting(true);
    try {
      const response = await fetch(`/api/rooms/${encodeURIComponent(roomCode)}/draft`, {
        method: "POST",
        headers: buildAuthHeaders(sessionRef.current),
      });

      const data = (await response.json()) as {
        room?: RoomStateResponse;
        error?: string;
      };

      if (!response.ok || !data.room) {
        setActionError(data.error || "Could not complete the draft.");
        setIsDrafting(false);
        return;
      }

      setRoom(data.room);
    } catch {
      setActionError("Network error. Please try again.");
    } finally {
      setIsDrafting(false);
    }
  };

  // Server / storage configuration error state (e.g. Redis not connected on Vercel)
  if (serverError && !room) {
    return (
      <section className="glass-card rounded-[32px] p-8 text-center flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#b91c2c]/25 border border-[#f87171]/35 flex items-center justify-center">
          <Gift className="w-7 h-7 text-[#f3d58d]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#fdf8ee]">
            Connection Error
          </h1>
          <p className="text-sm text-[#b6cfc2] leading-relaxed">{serverError}</p>
        </div>
        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              setServerError(null);
              notFoundSinceRef.current = null;
              fetchRoomState();
            }}
            className="btn-gold w-full min-h-[52px] rounded-2xl px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </section>
    );
  }

  // Loading state
  if (!sessionReady || (!room && !notFoundError)) {
    return (
      <section className="glass-card rounded-[32px] p-10 flex flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="w-8 h-8 text-[#f3d58d] animate-spin" />
        <p className="text-sm text-[#c4d9ce]">Loading your Secret Santa room...</p>
      </section>
    );
  }

  // Room not found state
  if (notFoundError || !room) {
    return (
      <section className="glass-card rounded-[32px] p-8 text-center flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#b91c2c]/25 border border-[#f87171]/35 flex items-center justify-center">
          <Gift className="w-7 h-7 text-[#f3d58d]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#fdf8ee]">
            Room Not Found
          </h1>
          <p className="text-sm text-[#b6cfc2]">
            {notFoundError || "This Secret Santa link may have expired."}
          </p>
        </div>
        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              notFoundSinceRef.current = null;
              setNotFoundError(null);
              fetchRoomState();
            }}
            className="btn-gold w-full min-h-[52px] rounded-2xl px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </section>
    );
  }

  const joinedCount = room.participants.length;
  const progressPct = Math.min(100, Math.round((joinedCount / room.targetCount) * 100));

  // ============================================================================
  // STATE 1: DRAFTED — Everyone with a seat gets their own 3D Flip Reveal Card
  // ============================================================================
  if (room.status === "drafted") {
    if (room.me && room.assignedTarget) {
      return (
        <section className="flex flex-col items-center gap-5 w-full">
          <div className="text-center space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.22em] uppercase text-[#f3d58d]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Names Drafted</span>
              <Sparkles className="w-3.5 h-3.5" />
            </div>
            <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
              Your Secret Card
            </h1>
            <p className="text-xs text-[#b6cfc2]">
              Make sure nobody is peeking at your screen!
            </p>
          </div>

          <FlipRevealCard
            participantName={room.me.name}
            targetName={room.assignedTarget.name}
          />

          <div className="flex flex-col items-center gap-2 pt-1">
            <p className="text-xs text-[#9cb8aa]">
              All {room.targetCount} names were matched privately.
            </p>
            {room.isHost && (
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f3d58d] hover:underline py-1"
              >
                <Home className="w-3.5 h-3.5" />
                <span>Organize another Secret Santa</span>
              </Link>
            )}
          </div>
        </section>
      );
    }

    // Host-only mode (host didn't participate) after drafting
    if (room.isHost) {
      return (
        <section className="glass-card rounded-[32px] p-7 text-center flex flex-col items-center gap-6">
          <div className="w-16 h-16 rounded-full bg-gradient-to-br from-[#fae29c] to-[#c79332] flex items-center justify-center shadow-lg">
            <CheckCircle2 className="w-9 h-9 text-[#1c1208]" />
          </div>
          <div className="space-y-2">
            <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
              All Names Drafted!
            </h1>
            <p className="text-sm text-[#c4d9ce] leading-relaxed">
              Every participant now sees a flipped card on their phone. Nobody got their own name and no name was given twice.
            </p>
          </div>

          <div className="w-full rounded-2xl bg-[#071812]/65 border border-[#f3d58d]/18 p-4">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#f3d58d] mb-3">
              {room.participants.length} Participants Matched
            </p>
            <div className="flex flex-wrap justify-center gap-2">
              {room.participants.map((p) => (
                <span
                  key={p.id}
                  className="rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/20 px-3 py-1 text-xs font-medium text-[#fdf8ee]"
                >
                  {p.name}
                </span>
              ))}
            </div>
          </div>

          <Link
            href="/"
            className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Start New Secret Santa</span>
          </Link>
        </section>
      );
    }

    // Late visitor opening a drafted room
    return (
      <section className="glass-card rounded-[32px] p-8 text-center flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#f3d58d]/15 border border-[#f3d58d]/35 flex items-center justify-center">
          <Gift className="w-7 h-7 text-[#f3d58d]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#fdf8ee]">
            Already Drafted
          </h1>
          <p className="text-sm text-[#b6cfc2]">
            This Secret Santa exchange has already been drafted. If you joined on another browser, open the link there to see your card.
          </p>
        </div>
        <Link
          href="/"
          className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
        >
          <Home className="w-4 h-4" />
          <span>Host Your Own</span>
        </Link>
      </section>
    );
  }

  // ============================================================================
  // STATE 2: HOST VIEW WHILE WAITING (QR Code -> Auto-switches to Host Draft Page)
  // ============================================================================
  if (room.isHost) {
    // 2A: All participants joined -> HOST DRAFT PAGE
    if (room.isFull) {
      return (
        <section className="glass-card rounded-[32px] px-6 py-7 flex flex-col gap-6">
          <div className="text-center space-y-2">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-1 text-xs font-semibold text-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />
              <span>
                {joinedCount} / {room.targetCount} Ready
              </span>
            </div>
            <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
              Everyone&apos;s Here!
            </h1>
            <p className="text-sm text-[#b6cfc2]">
              Press Draft to randomly match everyone and send each person their secret card.
            </p>
          </div>

          {/* Participant roster */}
          <div className="rounded-2xl bg-[#071812]/65 border border-[#f3d58d]/20 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[#9cb8aa]">
              <span className="font-semibold uppercase tracking-[0.14em] text-[#f3d58d]">
                Participants
              </span>
              <span>Room {room.code}</span>
            </div>

            <ul className="divide-y divide-[#fdf8ee]/8 max-h-[240px] overflow-y-auto pr-1">
              {room.participants.map((p, index) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-2.5 gap-2"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="w-6 h-6 rounded-full bg-[#f3d58d]/15 border border-[#f3d58d]/30 text-[11px] font-bold text-[#f3d58d] flex items-center justify-center shrink-0">
                      {index + 1}
                    </span>
                    <span className="text-sm font-medium text-[#fdf8ee] truncate">
                      {p.name}
                    </span>
                    {p.isHost && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#f3d58d]/15 px-2 py-0.5 text-[10px] font-semibold text-[#f3d58d] shrink-0">
                        <Crown className="w-3 h-3" />
                        Host
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleRemoveParticipant(p.id)}
                    disabled={removingId === p.id || isDrafting}
                    aria-label={`Remove ${p.name}`}
                    className="p-1.5 rounded-full text-[#9cb8aa] hover:text-[#ffb4b4] hover:bg-[#fdf8ee]/10 transition cursor-pointer shrink-0"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          </div>

          {actionError && (
            <p
              role="alert"
              className="text-xs text-center text-[#ffb4b4] bg-[#7f1d1d]/40 border border-[#f87171]/35 rounded-xl px-3.5 py-2.5"
            >
              {actionError}
            </p>
          )}

          <button
            type="button"
            onClick={handleDraft}
            disabled={isDrafting}
            className="btn-gold w-full min-h-[58px] rounded-2xl px-6 text-lg font-bold tracking-wide flex items-center justify-center gap-2.5 cursor-pointer"
          >
            {isDrafting ? (
              <>
                <Loader2 className="w-5 h-5 animate-spin" />
                <span>Drafting...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-5 h-5" />
                <span>Draft</span>
              </>
            )}
          </button>
        </section>
      );
    }

    // 2B: Waiting for participants to scan QR code
    return (
      <section className="glass-card rounded-[32px] px-6 py-7 flex flex-col gap-5">
        <div className="text-center space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#f3d58d]">
            <Users className="w-3.5 h-3.5" />
            <span>Room {room.code}</span>
          </div>
          <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
            Scan to Join
          </h1>
          <p className="text-xs text-[#b6cfc2]">
            Have everyone scan this QR code with their phone camera
          </p>
        </div>

        {/* QR Code */}
        <QrCodeCard roomCode={room.code} />

        {/* Live Progress Bar */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[#c4d9ce]">Participants joined</span>
            <span className="text-[#f5d88f] tabular-nums">
              {joinedCount} / {room.targetCount}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#fdf8ee]/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#d12639] to-[#f3d58d] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Live participant chips */}
        <div className="rounded-2xl bg-[#071812]/65 border border-[#f3d58d]/18 p-3.5 space-y-2.5">
          {room.participants.length === 0 ? (
            <p className="text-xs text-center text-[#9cb8aa] py-1">
              Waiting for the first person to scan...
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {room.participants.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/25 pl-3 pr-1.5 py-1 text-xs font-medium text-[#fdf8ee]"
                >
                  {p.isHost && <Crown className="w-3 h-3 text-[#f3d58d]" />}
                  <span>{p.name}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveParticipant(p.id)}
                    disabled={removingId === p.id}
                    aria-label={`Remove ${p.name}`}
                    className="p-0.5 rounded-full text-[#9cb8aa] hover:text-[#ffb4b4] transition cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Optional quick self-join if host initially chose host-only */}
          {!room.me && !showHostSelfJoin && (
            <div className="pt-1 text-center">
              <button
                type="button"
                onClick={() => setShowHostSelfJoin(true)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[#f3d58d] hover:underline cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Add myself as a participant</span>
              </button>
            </div>
          )}

          {!room.me && showHostSelfJoin && (
            <form onSubmit={handleJoin} className="flex gap-2 pt-1">
              <input
                type="text"
                value={joinName}
                onChange={(e) => setJoinName(e.target.value)}
                placeholder="Your name"
                maxLength={40}
                className="flex-1 min-w-0 rounded-xl bg-[#0d271d] border border-[#f3d58d]/30 px-3 py-2 text-base text-[#fdf8ee] placeholder:text-[#86a697] focus:outline-none focus:border-[#f3d58d]"
              />
              <button
                type="submit"
                disabled={isJoining}
                className="btn-festive rounded-xl px-4 text-xs font-semibold text-[#fdf8ee] cursor-pointer shrink-0"
              >
                {isJoining ? "..." : "Join"}
              </button>
            </form>
          )}
        </div>

        {actionError && (
          <p
            role="alert"
            className="text-xs text-center text-[#ffb4b4] bg-[#7f1d1d]/40 border border-[#f87171]/35 rounded-xl px-3.5 py-2.5"
          >
            {actionError}
          </p>
        )}

        <p className="text-[11px] text-center text-[#9cb8aa]">
          You&apos;ll automatically move to the Draft page as soon as all {room.targetCount} people join.
        </p>
      </section>
    );
  }

  // ============================================================================
  // STATE 3: GUEST VIEW — Already joined & waiting for host to press Draft
  // ============================================================================
  if (room.me) {
    return (
      <section className="glass-card rounded-[32px] px-6 py-8 text-center flex flex-col items-center gap-6">
        <div className="w-16 h-16 rounded-full bg-emerald-500/20 border border-emerald-400/40 flex items-center justify-center">
          <CheckCircle2 className="w-8 h-8 text-emerald-300" />
        </div>

        <div className="space-y-2">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#f3d58d]">
            You&apos;re Confirmed
          </p>
          <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
            Welcome, {room.me.name}!
          </h1>
          <p className="text-sm text-[#c4d9ce] max-w-[270px] mx-auto leading-relaxed">
            {room.isFull
              ? "Everyone has joined! Waiting for the host to press Draft..."
              : "Keep this page open. Your Secret Santa card will appear automatically once the host drafts."}
          </p>
        </div>

        {/* Live counter & progress */}
        <div className="w-full space-y-2">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[#b6cfc2]">Participants joined</span>
            <span className="text-[#f5d88f] tabular-nums">
              {joinedCount} / {room.targetCount}
            </span>
          </div>
          <div className="w-full h-2.5 rounded-full bg-[#fdf8ee]/12 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-[#d12639] to-[#f3d58d] transition-all duration-500"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Joined friends */}
        <div className="w-full rounded-2xl bg-[#071812]/65 border border-[#f3d58d]/18 p-4">
          <div className="flex flex-wrap justify-center gap-2">
            {room.participants.map((p) => (
              <span
                key={p.id}
                className={`rounded-full px-3 py-1 text-xs font-medium border ${
                  p.id === room.me?.id
                    ? "bg-[#d12639]/30 border-[#f3d58d]/50 text-[#fdf8ee]"
                    : "bg-[#fdf8ee]/8 border-[#f3d58d]/18 text-[#c4d9ce]"
                }`}
              >
                {p.name}
              </span>
            ))}
          </div>
        </div>

        <div className="inline-flex items-center gap-2 text-xs text-[#9cb8aa]">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[#f3d58d]" />
          <span>Waiting for host to draft...</span>
        </div>
      </section>
    );
  }

  // ============================================================================
  // STATE 4: GUEST VIEW — Scanned QR code, prompted to enter Name & Confirm
  // ============================================================================
  if (room.isFull) {
    return (
      <section className="glass-card rounded-[32px] p-8 text-center flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#f3d58d]/15 border border-[#f3d58d]/35 flex items-center justify-center">
          <Users className="w-7 h-7 text-[#f3d58d]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#fdf8ee]">
            Room is Full
          </h1>
          <p className="text-sm text-[#b6cfc2]">
            All {room.targetCount} spots in this Secret Santa have been taken.
          </p>
        </div>
        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              notFoundSinceRef.current = null;
              setNotFoundError(null);
              fetchRoomState();
            }}
            className="btn-gold w-full min-h-[52px] rounded-2xl px-6 text-sm font-bold flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>Try Again</span>
          </button>
          <Link
            href="/"
            className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section className="glass-card rounded-[32px] px-6 py-8 flex flex-col gap-6">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-[#f3d58d]/15 border border-[#f3d58d]/30 px-3 py-1 text-[11px] font-semibold tracking-[0.16em] uppercase text-[#f3d58d]">
          <Gift className="w-3.5 h-3.5" />
          <span>
            {joinedCount} / {room.targetCount} Joined
          </span>
        </div>
        <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
          Join Secret Santa
        </h1>
        <p className="text-sm text-[#c4d9ce]">
          Enter your name and confirm to join the gift exchange.
        </p>
      </div>

      <form onSubmit={handleJoin} className="flex flex-col gap-4">
        <div className="space-y-2">
          <label
            htmlFor="guest-name"
            className="block text-xs font-semibold uppercase tracking-[0.14em] text-[#f3d58d]"
          >
            Your Name
          </label>
          <input
            id="guest-name"
            type="text"
            value={joinName}
            onChange={(e) => {
              setJoinName(e.target.value);
              if (actionError) setActionError(null);
            }}
            placeholder="e.g. Sophie"
            maxLength={40}
            autoComplete="given-name"
            autoFocus
            className="w-full rounded-2xl bg-[#0d271d] border border-[#f3d58d]/35 px-4 py-3.5 text-base text-[#fdf8ee] placeholder:text-[#86a697] focus:outline-none focus:border-[#f3d58d] focus:ring-2 focus:ring-[#f3d58d]/25 transition"
          />
        </div>

        {actionError && (
          <p
            role="alert"
            className="text-xs text-center text-[#ffb4b4] bg-[#7f1d1d]/40 border border-[#f87171]/35 rounded-xl px-3.5 py-2.5"
          >
            {actionError}
          </p>
        )}

        <button
          type="submit"
          disabled={isJoining}
          className="btn-festive w-full min-h-[56px] rounded-2xl px-6 text-base font-semibold text-[#fdf8ee] flex items-center justify-center gap-2 cursor-pointer"
        >
          {isJoining ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" />
              <span>Confirming...</span>
            </>
          ) : (
            <span>Confirm</span>
          )}
        </button>
      </form>
    </section>
  );
}
