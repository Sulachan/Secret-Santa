"use client";

import { useMemo } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Gift, Home, Sparkles } from "lucide-react";
import { FlipRevealCard } from "@/components/FlipRevealCard";
import { decodeRevealToken } from "@/lib/reveal-token";

export default function RevealPage() {
  const params = useParams<{ token: string }>();
  const rawToken = typeof params?.token === "string" ? params.token : "";

  const payload = useMemo(() => decodeRevealToken(rawToken), [rawToken]);

  if (!payload) {
    return (
      <section className="glass-card rounded-[32px] p-8 text-center flex flex-col items-center gap-5">
        <div className="w-14 h-14 rounded-full bg-[#b91c2c]/25 border border-[#f87171]/35 flex items-center justify-center">
          <Gift className="w-7 h-7 text-[#f3d58d]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-[#fdf8ee]">
            Invalid Reveal Link
          </h1>
          <p className="text-sm text-[#b6cfc2] leading-relaxed">
            This Secret Santa link looks incomplete. Ask the organizer to copy and send it again.
          </p>
        </div>
        <Link
          href="/"
          className="btn-festive w-full min-h-[52px] rounded-2xl px-6 text-sm font-semibold text-[#fdf8ee] flex items-center justify-center gap-2"
        >
          <Home className="w-4 h-4" />
          <span>Organize a Secret Santa</span>
        </Link>
      </section>
    );
  }

  return (
    <section className="flex flex-col items-center gap-5 w-full">
      <div className="text-center space-y-1">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.22em] uppercase text-[#f3d58d]">
          <Sparkles className="w-3.5 h-3.5" />
          <span>Secret Santa</span>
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
        participantName={payload.giver}
        targetName={payload.target}
      />
    </section>
  );
}
