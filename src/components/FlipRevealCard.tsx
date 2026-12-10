"use client";

import { useState } from "react";
import { EyeOff, Gift, Sparkles } from "lucide-react";

interface FlipRevealCardProps {
  participantName: string;
  targetName: string;
}

export function FlipRevealCard({ participantName, targetName }: FlipRevealCardProps) {
  const [isFlipped, setIsFlipped] = useState(false);
  const [hasRevealedOnce, setHasRevealedOnce] = useState(false);

  const handleToggle = () => {
    setIsFlipped((prev) => {
      const next = !prev;
      if (next) setHasRevealedOnce(true);
      return next;
    });
  };

  return (
    <div className="w-full flex flex-col items-center">
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={isFlipped}
        aria-label={
          isFlipped
            ? `Giving a gift to ${targetName}. Tap to hide card.`
            : "Secret Santa card face down. Tap to flip and reveal your match."
        }
        className="flip-perspective w-full max-w-[330px] aspect-[3/4] max-h-[430px] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f3d58d] rounded-[28px] group"
      >
        <div className={`flip-card-inner ${isFlipped ? "is-flipped" : ""}`}>
          {/* FRONT FACE: Initially visible (face-down / hidden Secret Santa card) */}
          <div
            aria-hidden={isFlipped}
            className="flip-face flip-face-front rounded-[28px] overflow-hidden border-2 border-[#f3d58d]/50 bg-gradient-to-b from-[#9f1928] via-[#7c1220] to-[#4e0b15] shadow-[0_26px_60px_-12px_rgba(0,0,0,0.75)] flex flex-col items-center justify-between p-6 text-center"
          >
            {/* Subtle festive inner frame */}
            <div
              className="pointer-events-none absolute inset-3 rounded-[20px] border border-[#f3d58d]/35"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-[17px] rounded-[16px] border border-dashed border-[#f3d58d]/20"
              aria-hidden="true"
            />

            {/* Top decorative emblem */}
            <div className="relative z-10 flex items-center gap-2 text-[#f3d58d]/90 text-xs font-semibold tracking-[0.22em] uppercase pt-2">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Secret Santa</span>
              <Sparkles className="w-3.5 h-3.5" />
            </div>

            {/* Center golden wax-seal gift medallion (no transform animation inside 3D face so Safari never detaches its compositing layer) */}
            <div className="relative z-10 flex flex-col items-center gap-4 my-auto">
              <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[#fae29c] via-[#d9a848] to-[#9b6d1e] p-[3px] shadow-[0_12px_30px_rgba(0,0,0,0.45)]">
                <div className="w-full h-full rounded-full bg-gradient-to-b from-[#b72032] to-[#7c1220] flex items-center justify-center border border-[#fae29c]/60">
                  <Gift className="w-11 h-11 text-[#fae29c]" strokeWidth={1.7} />
                </div>
              </div>
              <div className="space-y-1">
                <p className="font-display text-2xl font-semibold text-[#fdf8ee] tracking-tight break-words max-w-[240px]">
                  For {participantName}
                </p>
                <p className="text-sm text-[#f7dca2]/85">
                  Your secret match is sealed inside
                </p>
              </div>
            </div>

            {/* Bottom tap cue */}
            <div className="relative z-10 pb-2">
              <span className="inline-flex items-center gap-2 rounded-full bg-[#fdf8ee]/12 border border-[#f3d58d]/35 px-4 py-2 text-xs font-semibold tracking-wide text-[#fdf8ee] uppercase">
                Tap card to reveal
              </span>
            </div>
          </div>

          {/* BACK FACE: Revealed gift recipient */}
          <div
            aria-hidden={!isFlipped}
            className="flip-face flip-face-back rounded-[28px] overflow-hidden border-2 border-[#d4a446] bg-gradient-to-b from-[#fffbf2] via-[#fbf2de] to-[#f2e2bf] shadow-[0_26px_60px_-12px_rgba(0,0,0,0.75)] flex flex-col items-center justify-between p-6 text-center text-[#1a2b22]"
          >
            {/* Ornate holiday stationery border */}
            <div
              className="pointer-events-none absolute inset-3 rounded-[20px] border-2 border-[#c89635]/45"
              aria-hidden="true"
            />
            <div
              className="pointer-events-none absolute inset-[18px] rounded-[15px] border border-[#b91c2c]/25"
              aria-hidden="true"
            />

            {/* Top header */}
            <div className="relative z-10 pt-2 flex flex-col items-center gap-1">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold tracking-[0.2em] uppercase text-[#a31626]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Secret Santa</span>
                <Sparkles className="w-3.5 h-3.5" />
              </span>
            </div>

            {/* Revealed recipient name */}
            <div className="relative z-10 my-auto px-3 flex flex-col items-center gap-3">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#466253]">
                You are giving a gift to
              </p>

              <div className="relative px-7 py-1">
                <p className="font-display text-4xl sm:text-[42px] leading-tight font-bold text-[#9f1928] break-words max-w-[230px]">
                  {targetName}
                </p>
                {hasRevealedOnce && isFlipped && (
                  <>
                    <Sparkles
                      className="animate-sparkle pointer-events-none absolute top-0 right-0 w-5 h-5 text-[#d4a446]"
                      aria-hidden="true"
                    />
                    <Sparkles
                      className="animate-sparkle pointer-events-none absolute bottom-0 left-0 w-4 h-4 text-[#b91c2c]"
                      aria-hidden="true"
                    />
                  </>
                )}
              </div>

              <div className="w-16 h-[2px] rounded-full bg-gradient-to-r from-transparent via-[#c89635] to-transparent my-1" />

              <p className="text-xs text-[#466253] max-w-[220px] leading-relaxed">
                Keep it a secret until gift time!
              </p>
            </div>

            {/* Bottom hide cue */}
            <div className="relative z-10 pb-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#1a2b22]/8 border border-[#1a2b22]/15 px-3.5 py-1.5 text-xs font-medium text-[#304a3d]">
                <EyeOff className="w-3.5 h-3.5" />
                <span>Tap card to hide</span>
              </span>
            </div>
          </div>
        </div>
      </button>
    </div>
  );
}
