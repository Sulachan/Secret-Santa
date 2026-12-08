"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import type Peer from "peerjs";
import type { DataConnection } from "peerjs";
import {
  CheckCircle2,
  Crown,
  Gift,
  Home,
  Loader2,
  Sparkles,
  UserPlus,
  Users,
  Wifi,
  X,
} from "lucide-react";
import { FlipRevealCard } from "@/components/FlipRevealCard";
import { QrCodeCard } from "@/components/QrCodeCard";
import {
  loadGuestSession,
  loadHostRoom,
  saveGuestSession,
  saveHostRoom,
  type GuestSession,
} from "@/lib/client-session";
import {
  PEER_RTC_CONFIG,
  type GuestMessage,
  type HostMessage,
} from "@/lib/p2p-protocol";
import {
  addParticipantToRoom,
  draftLocalRoom,
  hostPeerIdForCode,
  removeParticipantFromRoom,
  RoomEngineError,
  serializeRoomForViewer,
} from "@/lib/room-engine";
import type { Room, RoomStateResponse } from "@/lib/types";

const CONNECT_GRACE_MS = 60_000; // Wait at least 1 minute before showing "Room Not Found"
const RETRY_INTERVAL_MS = 2500;
const HEARTBEAT_INTERVAL_MS = 10_000;

interface GuestConnectionMeta {
  participantToken?: string;
}

export default function RoomPage() {
  const params = useParams<{ code: string }>();
  const roomCode = (params?.code ?? "").toUpperCase();

  const [role, setRole] = useState<"loading" | "host" | "guest">("loading");
  const [room, setRoom] = useState<RoomStateResponse | null>(null);
  const [hostPeerOnline, setHostPeerOnline] = useState(false);
  const [guestConnected, setGuestConnected] = useState(false);
  const [notFoundError, setNotFoundError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [retryTrigger, setRetryTrigger] = useState(0);

  // Join form state (guests scanning QR, or host joining later)
  const [joinName, setJoinName] = useState("");
  const [isJoining, setIsJoining] = useState(false);
  const [showHostSelfJoin, setShowHostSelfJoin] = useState(false);

  // Draft & remove UI states
  const [isDrafting, setIsDrafting] = useState(false);

  // Host-side authoritative refs
  const hostRoomRef = useRef<Room | null>(null);
  const hostGuestSessionRef = useRef<GuestSession>({});
  const hostConnectionsRef = useRef<Map<DataConnection, GuestConnectionMeta>>(new Map());

  // Guest-side refs
  const guestSessionRef = useRef<GuestSession>({});
  const guestConnRef = useRef<DataConnection | null>(null);

  const sendToGuest = useCallback((conn: DataConnection, msg: HostMessage) => {
    if (conn.open) {
      try {
        conn.send(msg);
      } catch {
        // Connection dropped mid-send; guest will reconnect
      }
    }
  }, []);

  const broadcastFromHost = useCallback(
    (updatedRoom: Room) => {
      hostRoomRef.current = updatedRoom;
      saveHostRoom(updatedRoom);

      // Update Host's own UI immediately
      const hostView = serializeRoomForViewer(updatedRoom, {
        isHost: true,
        participantToken: hostGuestSessionRef.current.participantToken ?? null,
      });
      setRoom(hostView);

      // Send personalized state to every connected guest
      for (const [conn, meta] of hostConnectionsRef.current.entries()) {
        if (!conn.open) continue;
        const guestView = serializeRoomForViewer(updatedRoom, {
          isHost: false,
          participantToken: meta.participantToken ?? null,
        });
        sendToGuest(conn, { type: "state", state: guestView });
      }
    },
    [sendToGuest]
  );

  // Determine whether this device is the Host or a Guest
  useEffect(() => {
    if (!roomCode) return;

    const existingHostRoom = loadHostRoom(roomCode);
    const savedGuest = loadGuestSession(roomCode);

    if (existingHostRoom) {
      hostRoomRef.current = existingHostRoom;
      hostGuestSessionRef.current = savedGuest;
      setRoom(
        serializeRoomForViewer(existingHostRoom, {
          isHost: true,
          participantToken: savedGuest.participantToken ?? null,
        })
      );
      setRole("host");
      return;
    }

    guestSessionRef.current = savedGuest;
    if (savedGuest.draftedSnapshot?.status === "drafted") {
      setRoom(savedGuest.draftedSnapshot);
    }
    setRole("guest");
  }, [roomCode]);

  // ============================================================================
  // HOST P2P SERVER: Opens PeerJS under `ssanta-v1-${roomCode}` on host's phone
  // ============================================================================
  useEffect(() => {
    if (role !== "host" || !roomCode) return;

    let cancelled = false;
    let peer: Peer | null = null;
    let wakeLock: { release: () => Promise<void> } | null = null;
    let retryTimer: number | null = null;

    const connections = hostConnectionsRef.current;

    const requestWakeLock = async () => {
      try {
        const nav = navigator as Navigator & {
          wakeLock?: { request: (type: "screen") => Promise<{ release: () => Promise<void> }> };
        };
        if (nav.wakeLock && !document.hidden) {
          wakeLock = await nav.wakeLock.request("screen");
        }
      } catch {
        // Wake Lock is optional; ignore if unsupported or denied
      }
    };

    const startHostPeer = async () => {
      const { default: PeerCtor } = await import("peerjs");
      if (cancelled) return;

      const peerId = hostPeerIdForCode(roomCode);
      const instance = new PeerCtor(peerId, { config: PEER_RTC_CONFIG });
      peer = instance;

      instance.on("open", () => {
        if (cancelled) return;
        setHostPeerOnline(true);
      });

      instance.on("connection", (conn: DataConnection) => {
        if (cancelled) return;
        connections.set(conn, {});

        conn.on("open", () => {
          if (cancelled) return;
          const currentRoom = hostRoomRef.current;
          if (!currentRoom) return;
          const meta = connections.get(conn) ?? {};
          const state = serializeRoomForViewer(currentRoom, {
            isHost: false,
            participantToken: meta.participantToken ?? null,
          });
          sendToGuest(conn, { type: "state", state });
        });

        conn.on("data", (raw: unknown) => {
          const currentRoom = hostRoomRef.current;
          if (!currentRoom || !raw || typeof raw !== "object") return;

          const msg = raw as GuestMessage;
          const meta = connections.get(conn) ?? {};

          if (msg.type === "ping") {
            sendToGuest(conn, { type: "pong" });
            return;
          }

          if (msg.type === "hello") {
            meta.participantToken = msg.participantToken;
            connections.set(conn, meta);
            const state = serializeRoomForViewer(currentRoom, {
              isHost: false,
              participantToken: msg.participantToken ?? null,
            });
            sendToGuest(conn, { type: "state", state });
            return;
          }

          if (msg.type === "join") {
            try {
              const { room: nextRoom, participant } = addParticipantToRoom(currentRoom, {
                name: msg.name,
                isHost: false,
              });
              meta.participantToken = participant.token;
              connections.set(conn, meta);

              const guestState = serializeRoomForViewer(nextRoom, {
                isHost: false,
                participantToken: participant.token,
              });
              sendToGuest(conn, {
                type: "joined",
                participantId: participant.id,
                participantToken: participant.token,
                state: guestState,
              });
              broadcastFromHost(nextRoom);
            } catch (err) {
              sendToGuest(conn, {
                type: "error",
                message:
                  err instanceof RoomEngineError
                    ? err.message
                    : "Could not join room.",
              });
            }
          }
        });

        conn.on("close", () => {
          connections.delete(conn);
        });

        conn.on("error", () => {
          connections.delete(conn);
        });
      });

      instance.on("disconnected", () => {
        if (cancelled) return;
        setHostPeerOnline(false);
        if (!instance.destroyed) {
          retryTimer = window.setTimeout(() => {
            if (!cancelled && !instance.destroyed) {
              instance.reconnect();
            }
          }, 1500);
        }
      });

      instance.on("error", (err) => {
        if (cancelled) return;
        const errType = (err as { type?: string }).type;
        // If host refreshed quickly and old peer ID hasn't expired on broker yet, retry smoothly
        if (errType === "unavailable-id") {
          setHostPeerOnline(false);
          instance.destroy();
          retryTimer = window.setTimeout(() => {
            if (!cancelled) startHostPeer();
          }, 2000);
        } else if (errType === "network" || errType === "server-error") {
          setHostPeerOnline(false);
        }
      });
    };

    const handleVisibility = () => {
      if (!document.hidden) {
        requestWakeLock();
        if (peer && peer.disconnected && !peer.destroyed) {
          peer.reconnect();
        }
      }
    };

    requestWakeLock();
    startHostPeer();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      if (wakeLock) {
        wakeLock.release().catch(() => {});
      }
      for (const conn of connections.keys()) {
        try {
          conn.close();
        } catch {
          // Ignore close errors
        }
      }
      connections.clear();
      if (peer && !peer.destroyed) {
        peer.destroy();
      }
      setHostPeerOnline(false);
    };
  }, [role, roomCode, broadcastFromHost, sendToGuest]);

  // ============================================================================
  // GUEST P2P CLIENT: Connects directly to host's phone with 60s grace retry
  // ============================================================================
  useEffect(() => {
    if (role !== "guest" || !roomCode) return;
    // If guest already received and saved their drafted Secret Santa card, no P2P needed!
    if (guestSessionRef.current.draftedSnapshot?.status === "drafted") return;

    let cancelled = false;
    let peer: Peer | null = null;
    let activeConn: DataConnection | null = null;
    let retryTimer: number | null = null;
    let heartbeatTimer: number | null = null;
    let hasReceivedRoom = false;
    const startedConnectingAt = Date.now();

    const clearTimers = () => {
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
        retryTimer = null;
      }
      if (heartbeatTimer !== null) {
        window.clearInterval(heartbeatTimer);
        heartbeatTimer = null;
      }
    };

    const scheduleReconnect = () => {
      if (cancelled) return;
      if (retryTimer !== null) return;

      const elapsed = Date.now() - startedConnectingAt;
      if (!hasReceivedRoom && elapsed >= CONNECT_GRACE_MS) {
        setNotFoundError(
          "Could not reach the host's phone. Make sure the host still has the QR screen open, then tap Try Again."
        );
        return;
      }

      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!cancelled) {
          connectToHost();
        }
      }, RETRY_INTERVAL_MS);
    };

    const connectToHost = () => {
      if (cancelled || !peer || peer.destroyed) return;
      if (peer.disconnected) {
        peer.reconnect();
        scheduleReconnect();
        return;
      }

      if (activeConn) {
        try {
          activeConn.close();
        } catch {
          // ignore
        }
        activeConn = null;
      }

      const conn = peer.connect(hostPeerIdForCode(roomCode), { reliable: true });
      activeConn = conn;
      guestConnRef.current = conn;

      // Guard against stuck ICE negotiation
      const openTimeout = window.setTimeout(() => {
        if (!cancelled && !conn.open) {
          try {
            conn.close();
          } catch {
            // ignore
          }
          scheduleReconnect();
        }
      }, 6000);

      conn.on("open", () => {
        window.clearTimeout(openTimeout);
        if (cancelled) return;
        setGuestConnected(true);
        setNotFoundError(null);

        const hello: GuestMessage = {
          type: "hello",
          participantToken: guestSessionRef.current.participantToken,
        };
        conn.send(hello);

        if (heartbeatTimer !== null) window.clearInterval(heartbeatTimer);
        heartbeatTimer = window.setInterval(() => {
          if (conn.open) {
            try {
              conn.send({ type: "ping" } satisfies GuestMessage);
            } catch {
              // ignore
            }
          }
        }, HEARTBEAT_INTERVAL_MS);
      });

      conn.on("data", (raw: unknown) => {
        if (cancelled || !raw || typeof raw !== "object") return;
        const msg = raw as HostMessage;

        if (msg.type === "pong") return;

        if (msg.type === "error") {
          setActionError(msg.message);
          setIsJoining(false);
          return;
        }

        if (msg.type === "joined") {
          hasReceivedRoom = true;
          const nextSession = saveGuestSession(roomCode, {
            participantId: msg.participantId,
            participantToken: msg.participantToken,
          });
          guestSessionRef.current = nextSession;
          setActionError(null);
          setNotFoundError(null);
          setJoinName("");
          setIsJoining(false);
          setRoom(msg.state);
          return;
        }

        if (msg.type === "state") {
          hasReceivedRoom = true;
          setNotFoundError(null);
          setRoom(msg.state);

          // Persist final Secret Santa card locally so guest keeps it even after host closes tab
          if (msg.state.status === "drafted" && msg.state.assignedTarget) {
            const nextSession = saveGuestSession(roomCode, {
              draftedSnapshot: msg.state,
            });
            guestSessionRef.current = nextSession;
          }
        }
      });

      conn.on("close", () => {
        window.clearTimeout(openTimeout);
        if (cancelled) return;
        setGuestConnected(false);
        if (guestSessionRef.current.draftedSnapshot?.status === "drafted") return;
        scheduleReconnect();
      });

      conn.on("error", () => {
        window.clearTimeout(openTimeout);
        if (cancelled) return;
        setGuestConnected(false);
        if (guestSessionRef.current.draftedSnapshot?.status === "drafted") return;
        scheduleReconnect();
      });
    };

    const startGuestPeer = async () => {
      const { default: PeerCtor } = await import("peerjs");
      if (cancelled) return;

      const instance = new PeerCtor({ config: PEER_RTC_CONFIG });
      peer = instance;

      instance.on("open", () => {
        if (!cancelled) connectToHost();
      });

      instance.on("disconnected", () => {
        if (!cancelled) {
          setGuestConnected(false);
          scheduleReconnect();
        }
      });

      instance.on("error", () => {
        if (!cancelled) {
          setGuestConnected(false);
          scheduleReconnect();
        }
      });
    };

    const handleVisibility = () => {
      if (!document.hidden && !cancelled) {
        if (guestSessionRef.current.draftedSnapshot?.status === "drafted") return;
        if (!activeConn || !activeConn.open) {
          connectToHost();
        }
      }
    };

    startGuestPeer();
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibility);
      clearTimers();
      if (activeConn) {
        try {
          activeConn.close();
        } catch {
          // ignore
        }
      }
      guestConnRef.current = null;
      if (peer && !peer.destroyed) {
        peer.destroy();
      }
      setGuestConnected(false);
    };
  }, [role, roomCode, retryTrigger]);

  // ============================================================================
  // USER ACTIONS
  // ============================================================================
  const handleJoin = (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);

    const trimmed = joinName.trim();
    if (!trimmed) {
      setActionError("Please enter your name.");
      return;
    }

    // Host adding themselves directly on their own phone
    if (role === "host" && hostRoomRef.current) {
      try {
        const { room: nextRoom, participant } = addParticipantToRoom(hostRoomRef.current, {
          name: trimmed,
          isHost: true,
        });
        const nextSession = saveGuestSession(roomCode, {
          participantId: participant.id,
          participantToken: participant.token,
        });
        hostGuestSessionRef.current = nextSession;
        broadcastFromHost(nextRoom);
        setJoinName("");
        setShowHostSelfJoin(false);
      } catch (err) {
        setActionError(
          err instanceof RoomEngineError ? err.message : "Could not join room."
        );
      }
      return;
    }

    // Guest sending join request over P2P to Host's phone
    const conn = guestConnRef.current;
    if (!conn || !conn.open) {
      setActionError("Reconnecting to host... please try again in a second.");
      return;
    }

    setIsJoining(true);
    try {
      conn.send({ type: "join", name: trimmed } satisfies GuestMessage);
    } catch {
      setActionError("Connection interrupted. Please try again.");
      setIsJoining(false);
    }
  };

  const handleRemoveParticipant = (participantId: string) => {
    if (role !== "host" || !hostRoomRef.current) return;
    setActionError(null);
    try {
      const nextRoom = removeParticipantFromRoom(hostRoomRef.current, participantId);
      if (hostGuestSessionRef.current.participantId === participantId) {
        const nextSession = saveGuestSession(roomCode, {
          participantId: undefined,
          participantToken: undefined,
        });
        hostGuestSessionRef.current = nextSession;
      }
      broadcastFromHost(nextRoom);
    } catch (err) {
      setActionError(
        err instanceof RoomEngineError ? err.message : "Could not remove participant."
      );
    }
  };

  const handleDraft = () => {
    if (role !== "host" || !hostRoomRef.current) return;
    setActionError(null);
    setIsDrafting(true);
    try {
      const draftedRoom = draftLocalRoom(hostRoomRef.current);
      broadcastFromHost(draftedRoom);
    } catch (err) {
      setActionError(
        err instanceof RoomEngineError ? err.message : "Could not complete the draft."
      );
    } finally {
      setIsDrafting(false);
    }
  };

  // Loading state (guest connecting to host's phone during 60s grace window)
  if (role === "loading" || (!room && !notFoundError)) {
    return (
      <section className="glass-card rounded-[32px] p-10 flex flex-col items-center justify-center gap-4 text-center">
        <Loader2 className="w-8 h-8 text-[#f3d58d] animate-spin" />
        <div className="space-y-1">
          <p className="text-sm font-medium text-[#fdf8ee]">
            Connecting to room {roomCode}...
          </p>
          <p className="text-xs text-[#9cb8aa]">
            Make sure the host has the QR code open on their phone
          </p>
        </div>
      </section>
    );
  }

  // Room not found state (only shown after 60s of trying)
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
          <p className="text-sm text-[#b6cfc2] leading-relaxed">
            {notFoundError || "This Secret Santa room is no longer open."}
          </p>
        </div>
        <div className="w-full flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              setNotFoundError(null);
              setRetryTrigger((n) => n + 1);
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

          <div className="flex flex-col items-center gap-2 pt-1 text-center">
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
              Every participant now sees a flipped card on their phone. Keep this screen open for a moment so everyone receives their card.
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
                    disabled={isDrafting}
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
          <div className="inline-flex items-center gap-2 text-[11px] font-semibold tracking-[0.2em] uppercase text-[#f3d58d]">
            <Users className="w-3.5 h-3.5" />
            <span>Room {room.code}</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] tracking-normal normal-case border ${
                hostPeerOnline
                  ? "bg-emerald-500/15 border-emerald-400/35 text-emerald-200"
                  : "bg-[#f3d58d]/15 border-[#f3d58d]/35 text-[#f3d58d]"
              }`}
            >
              <Wifi className="w-2.5 h-2.5" />
              {hostPeerOnline ? "Live" : "Connecting"}
            </span>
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
                className="btn-festive rounded-xl px-4 text-xs font-semibold text-[#fdf8ee] cursor-pointer shrink-0"
              >
                Join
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
          Keep this screen open — you&apos;ll move to Draft automatically once all {room.targetCount} people join.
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
          <span>
            {guestConnected
              ? "Waiting for host to draft..."
              : "Reconnecting to host..."}
          </span>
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
        <Link
          href="/"
          className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
        >
          <Home className="w-4 h-4" />
          <span>Back to Home</span>
        </Link>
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
