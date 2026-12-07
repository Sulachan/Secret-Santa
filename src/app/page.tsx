"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Gift, Minus, Plus, QrCode, Sparkles, Users } from "lucide-react";
import { saveRoomSession } from "@/lib/client-session";

const MIN_PEOPLE = 2;
const MAX_PEOPLE = 30;

export default function HomePage() {
  const router = useRouter();
  const [step, setStep] = useState<"welcome" | "setup">("welcome");
  const [targetCount, setTargetCount] = useState<number>(6);
  const [hostIsPlaying, setHostIsPlaying] = useState<boolean>(true);
  const [hostName, setHostName] = useState<string>("");
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const sliderProgress = ((targetCount - MIN_PEOPLE) / (MAX_PEOPLE - MIN_PEOPLE)) * 100;

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (hostIsPlaying && !hostName.trim()) {
      setError("Enter your name to join the draw, or switch off \"I'm participating\".");
      nameInputRef.current?.focus();
      return;
    }

    setIsCreating(true);
    try {
      const response = await fetch("/api/rooms", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetCount,
          hostName: hostIsPlaying ? hostName.trim() : undefined,
        }),
      });

      const data = (await response.json()) as {
        code?: string;
        hostToken?: string;
        participantId?: string | null;
        participantToken?: string | null;
        error?: string;
      };

      if (!response.ok || !data.code || !data.hostToken) {
        setError(data.error || "Could not create room. Please try again.");
        setIsCreating(false);
        return;
      }

      saveRoomSession(data.code, {
        hostToken: data.hostToken,
        participantId: data.participantId ?? undefined,
        participantToken: data.participantToken ?? undefined,
      });

      router.push(`/room/${data.code}`);
    } catch {
      setError("Network error. Please check your connection and try again.");
      setIsCreating(false);
    }
  };

  if (step === "welcome") {
    return (
      <section className="glass-card rounded-[32px] px-7 py-10 text-center flex flex-col items-center gap-7">
        {/* Festive Christmas Emblem */}
        <div className="relative flex items-center justify-center">
          <div
            className="absolute inset-0 rounded-full bg-[#f3d58d]/20 blur-2xl scale-150"
            aria-hidden="true"
          />
          <div className="animate-float-slow relative w-20 h-20 rounded-full bg-gradient-to-b from-[#d12639] to-[#871220] border-2 border-[#f3d58d]/60 shadow-[0_14px_32px_rgba(0,0,0,0.5)] flex items-center justify-center">
            <Gift className="w-9 h-9 text-[#fae29c]" strokeWidth={1.8} />
          </div>
        </div>

        {/* Title & subtitle */}
        <div className="space-y-2.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-semibold tracking-[0.24em] uppercase text-[#f3d58d]/90">
            <Sparkles className="w-3.5 h-3.5" />
            <span>Holiday Gift Exchange</span>
            <Sparkles className="w-3.5 h-3.5" />
          </div>
          <h1 className="font-display text-4xl sm:text-[42px] font-bold tracking-tight text-[#fdf8ee] leading-[1.08]">
            Secret Santa
          </h1>
          <p className="text-sm text-[#c4d9ce] max-w-[260px] mx-auto leading-relaxed">
            Gather your friends, scan the QR code, and flip your card to reveal your match.
          </p>
        </div>

        {/* Single primary CTA button: "Host" */}
        <button
          type="button"
          onClick={() => setStep("setup")}
          className="btn-festive w-full min-h-[58px] rounded-2xl px-6 text-lg font-semibold tracking-wide text-[#fdf8ee] flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <span>Host</span>
        </button>
      </section>
    );
  }

  return (
    <section className="glass-card rounded-[32px] px-6 py-7 flex flex-col gap-6">
      {/* Header row with back button */}
      <div className="flex items-center justify-between">
        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep("welcome");
          }}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b6cfc2] hover:text-[#fdf8ee] transition py-1.5 pr-2 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back</span>
        </button>
        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f3d58d]/90">
          <Users className="w-3.5 h-3.5" />
          <span>Host Setup</span>
        </span>
      </div>

      <form onSubmit={handleCreateRoom} className="flex flex-col gap-6">
        {/* Participant count slider ("cursor") */}
        <div className="space-y-4">
          <div className="text-center space-y-1">
            <label
              htmlFor="participant-slider"
              className="block font-display text-2xl font-semibold text-[#fdf8ee]"
            >
              How many people?
            </label>
            <p className="text-xs text-[#b6cfc2]">
              Slide to select the total number of participants
            </p>
          </div>

          {/* Big animated count display with fine-tune controls */}
          <div className="flex items-center justify-center gap-5 pt-1">
            <button
              type="button"
              onClick={() => setTargetCount((c) => Math.max(MIN_PEOPLE, c - 1))}
              disabled={targetCount <= MIN_PEOPLE}
              aria-label="Decrease number of participants"
              className="w-11 h-11 rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/25 flex items-center justify-center text-[#fdf8ee] active:scale-95 disabled:opacity-35 transition cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>

            <div className="min-w-[84px] text-center">
              <div className="font-display text-6xl font-bold text-[#f5d88f] leading-none tabular-nums">
                {targetCount}
              </div>
              <div className="text-xs uppercase tracking-[0.18em] text-[#b6cfc2] mt-1">
                people
              </div>
            </div>

            <button
              type="button"
              onClick={() => setTargetCount((c) => Math.min(MAX_PEOPLE, c + 1))}
              disabled={targetCount >= MAX_PEOPLE}
              aria-label="Increase number of participants"
              className="w-11 h-11 rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/25 flex items-center justify-center text-[#fdf8ee] active:scale-95 disabled:opacity-35 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Slider Track */}
          <div className="px-1 pt-2">
            <input
              id="participant-slider"
              type="range"
              min={MIN_PEOPLE}
              max={MAX_PEOPLE}
              step={1}
              value={targetCount}
              onChange={(e) => setTargetCount(Number(e.target.value))}
              className="santa-slider"
              style={{
                background: `linear-gradient(90deg, #d12639 0%, #f3d58d ${sliderProgress}%, rgba(253,248,238,0.16) ${sliderProgress}%)`,
              }}
            />
            <div className="flex justify-between text-[11px] font-medium text-[#9cb8aa] mt-2 px-0.5 tabular-nums">
              <span>{MIN_PEOPLE}</span>
              <span>10</span>
              <span>20</span>
              <span>{MAX_PEOPLE}</span>
            </div>
          </div>
        </div>

        {/* Host participation toggle + name */}
        <div className="rounded-2xl bg-[#071812]/65 border border-[#f3d58d]/18 p-4 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-[#fdf8ee]">
                I&apos;m participating too
              </p>
              <p className="text-xs text-[#9cb8aa]">
                {hostIsPlaying
                  ? `You'll be 1 of ${targetCount} — ${targetCount - 1} more will scan the QR`
                  : `Host only — all ${targetCount} participants will scan the QR`}
              </p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={hostIsPlaying}
              onClick={() => {
                setHostIsPlaying((prev) => !prev);
                setError(null);
              }}
              className={`relative shrink-0 w-12 h-7 rounded-full transition-colors cursor-pointer ${
                hostIsPlaying ? "bg-[#c92335]" : "bg-[#fdf8ee]/20"
              }`}
            >
              <span
                className={`block w-5 h-5 rounded-full bg-[#fdf8ee] shadow transition-transform ${
                  hostIsPlaying ? "translate-x-6" : "translate-x-1"
                }`}
              />
            </button>
          </div>

          {hostIsPlaying && (
            <div>
              <label htmlFor="host-name" className="sr-only">
                Your name
              </label>
              <input
                ref={nameInputRef}
                id="host-name"
                type="text"
                value={hostName}
                onChange={(e) => {
                  setHostName(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="Your name"
                maxLength={40}
                autoComplete="given-name"
                className="w-full rounded-xl bg-[#0d271d] border border-[#f3d58d]/30 px-4 py-3 text-base text-[#fdf8ee] placeholder:text-[#86a697] focus:outline-none focus:border-[#f3d58d] focus:ring-2 focus:ring-[#f3d58d]/25 transition"
              />
            </div>
          )}
        </div>

        {error && (
          <p
            role="alert"
            className="text-xs text-center text-[#ffb4b4] bg-[#7f1d1d]/40 border border-[#f87171]/35 rounded-xl px-3.5 py-2.5"
          >
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={isCreating}
          className="btn-festive w-full min-h-[56px] rounded-2xl px-6 text-base font-semibold text-[#fdf8ee] flex items-center justify-center gap-2.5 cursor-pointer"
        >
          <QrCode className="w-5 h-5" />
          <span>{isCreating ? "Creating room..." : "Generate QR Code"}</span>
        </button>
      </form>
    </section>
  );
}
