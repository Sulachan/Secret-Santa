"use client";

import { useEffect, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Gift,
  Minus,
  Plus,
  RefreshCw,
  Share2,
  Sparkles,
  Users,
} from "lucide-react";
import {
  createSecretSantaLinks,
  MAX_NAME_LENGTH,
  MAX_PARTICIPANTS,
  MIN_PARTICIPANTS,
  type SecretSantaLinkItem,
} from "@/lib/reveal-token";

type Step = "count" | "names" | "links";

export default function HomePage() {
  const [step, setStep] = useState<Step>("count");
  const [count, setCount] = useState<number>(6);
  const [names, setNames] = useState<string[]>(() => Array(6).fill(""));
  const [links, setLinks] = useState<SecretSantaLinkItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sentIds, setSentIds] = useState<Record<string, boolean>>({});
  const [canShare, setCanShare] = useState(false);

  useEffect(() => {
    setCanShare(typeof navigator !== "undefined" && typeof navigator.share === "function");
  }, []);

  const sliderProgress =
    ((count - MIN_PARTICIPANTS) / (MAX_PARTICIPANTS - MIN_PARTICIPANTS)) * 100;

  const syncNamesToCount = (nextCount: number) => {
    setCount(nextCount);
    setNames((prev) => {
      if (nextCount === prev.length) return prev;
      if (nextCount > prev.length) {
        return [...prev, ...Array(nextCount - prev.length).fill("")];
      }
      return prev.slice(0, nextCount);
    });
  };

  const handleNameChange = (index: number, value: string) => {
    setNames((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
    if (error) setError(null);
  };

  const handleGenerateLinks = (e?: React.FormEvent) => {
    e?.preventDefault();
    setError(null);

    try {
      const generated = createSecretSantaLinks(names);
      setLinks(generated);
      setSentIds({});
      setCopiedId(null);
      setStep("links");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not generate links.");
    }
  };

  const buildRevealUrl = (token: string): string => {
    if (typeof window === "undefined") return `/reveal/${token}`;
    return `${window.location.origin}/reveal/${token}`;
  };

  const handleCopyLink = async (item: SecretSantaLinkItem) => {
    const url = buildRevealUrl(item.token);
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      const input = document.createElement("input");
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
    }

    setCopiedId(item.id);
    setSentIds((prev) => ({ ...prev, [item.id]: true }));
    window.setTimeout(() => {
      setCopiedId((curr) => (curr === item.id ? null : curr));
    }, 2000);
  };

  const handleShareLink = async (item: SecretSantaLinkItem) => {
    const url = buildRevealUrl(item.token);
    if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
      try {
        await navigator.share({
          title: "Secret Santa",
          text: `Hi ${item.giver}! Open your Secret Santa link to reveal who you're gifting to:`,
          url,
        });
        setSentIds((prev) => ({ ...prev, [item.id]: true }));
        return;
      } catch {
        // User dismissed share sheet; do nothing
        return;
      }
    }
    await handleCopyLink(item);
  };

  const handleRedraw = () => {
    handleGenerateLinks();
  };

  const handleStartOver = () => {
    setError(null);
    setLinks([]);
    setSentIds({});
    setCopiedId(null);
    setStep("count");
  };

  // ============================================================================
  // STEP 1: SELECT NUMBER OF PARTICIPANTS
  // ============================================================================
  if (step === "count") {
    return (
      <section className="glass-card rounded-[32px] px-6 py-8 flex flex-col gap-7">
        {/* Festive Christmas Emblem & Title */}
        <div className="flex flex-col items-center text-center gap-4">
          <div className="relative flex items-center justify-center">
            <div
              className="absolute inset-0 rounded-full bg-[#f3d58d]/20 blur-2xl scale-150"
              aria-hidden="true"
            />
            <div className="animate-float-slow relative w-18 h-18 rounded-full bg-gradient-to-b from-[#d12639] to-[#871220] border-2 border-[#f3d58d]/60 shadow-[0_14px_32px_rgba(0,0,0,0.5)] flex items-center justify-center">
              <Gift className="w-8 h-8 text-[#fae29c]" strokeWidth={1.8} />
            </div>
          </div>

          <div className="space-y-1.5">
            <h1 className="font-display text-4xl font-bold tracking-tight text-[#fdf8ee] leading-[1.08]">
              Secret Santa
            </h1>
            <p className="text-sm text-[#c4d9ce] max-w-[270px] mx-auto leading-relaxed">
              Pick how many people are playing, enter their names, and send each person their secret reveal link.
            </p>
          </div>
        </div>

        {/* Participant count slider */}
        <div className="space-y-4">
          <div className="text-center">
            <label
              htmlFor="participant-slider"
              className="block text-xs font-semibold uppercase tracking-[0.18em] text-[#f3d58d]"
            >
              Number of Participants
            </label>
          </div>

          <div className="flex items-center justify-center gap-5">
            <button
              type="button"
              onClick={() => syncNamesToCount(Math.max(MIN_PARTICIPANTS, count - 1))}
              disabled={count <= MIN_PARTICIPANTS}
              aria-label="Decrease number of participants"
              className="w-11 h-11 rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/25 flex items-center justify-center text-[#fdf8ee] active:scale-95 disabled:opacity-35 transition cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>

            <div className="min-w-[84px] text-center">
              <div className="font-display text-6xl font-bold text-[#f5d88f] leading-none tabular-nums">
                {count}
              </div>
              <div className="text-xs uppercase tracking-[0.18em] text-[#b6cfc2] mt-1">
                people
              </div>
            </div>

            <button
              type="button"
              onClick={() => syncNamesToCount(Math.min(MAX_PARTICIPANTS, count + 1))}
              disabled={count >= MAX_PARTICIPANTS}
              aria-label="Increase number of participants"
              className="w-11 h-11 rounded-full bg-[#fdf8ee]/10 border border-[#f3d58d]/25 flex items-center justify-center text-[#fdf8ee] active:scale-95 disabled:opacity-35 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="px-1 pt-1">
            <input
              id="participant-slider"
              type="range"
              min={MIN_PARTICIPANTS}
              max={MAX_PARTICIPANTS}
              step={1}
              value={count}
              onChange={(e) => syncNamesToCount(Number(e.target.value))}
              className="santa-slider"
              style={{
                background: `linear-gradient(90deg, #d12639 0%, #f3d58d ${sliderProgress}%, rgba(253,248,238,0.16) ${sliderProgress}%)`,
              }}
            />
            <div className="flex justify-between text-[11px] font-medium text-[#9cb8aa] mt-2 px-0.5 tabular-nums">
              <span>{MIN_PARTICIPANTS}</span>
              <span>10</span>
              <span>20</span>
              <span>{MAX_PARTICIPANTS}</span>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => {
            setError(null);
            setStep("names");
          }}
          className="btn-festive w-full min-h-[56px] rounded-2xl px-6 text-base font-semibold text-[#fdf8ee] flex items-center justify-center gap-2 cursor-pointer"
        >
          <span>Choose Names</span>
          <ArrowRight className="w-4 h-4" />
        </button>
      </section>
    );
  }

  // ============================================================================
  // STEP 2: ENTER PARTICIPANT NAMES
  // ============================================================================
  if (step === "names") {
    return (
      <section className="glass-card rounded-[32px] px-6 py-7 flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setError(null);
              setStep("count");
            }}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#b6cfc2] hover:text-[#fdf8ee] transition py-1.5 pr-2 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back</span>
          </button>
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#f3d58d]/90">
            <Users className="w-3.5 h-3.5" />
            <span>{count} Participants</span>
          </span>
        </div>

        <div className="text-center space-y-1">
          <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
            Who&apos;s Playing?
          </h1>
          <p className="text-xs text-[#b6cfc2]">
            Enter everyone&apos;s name to generate their private reveal links
          </p>
        </div>

        <form onSubmit={handleGenerateLinks} className="flex flex-col gap-4">
          <div className="space-y-2.5 max-h-[44dvh] overflow-y-auto pr-1 -mr-1">
            {names.map((value, index) => (
              <div key={index} className="flex items-center gap-2.5">
                <span className="w-7 h-7 rounded-full bg-[#f3d58d]/15 border border-[#f3d58d]/30 text-xs font-bold text-[#f3d58d] flex items-center justify-center shrink-0 tabular-nums">
                  {index + 1}
                </span>
                <label htmlFor={`participant-name-${index}`} className="sr-only">
                  Participant {index + 1} name
                </label>
                <input
                  id={`participant-name-${index}`}
                  type="text"
                  value={value}
                  onChange={(e) => handleNameChange(index, e.target.value)}
                  placeholder={`Person ${index + 1}`}
                  maxLength={MAX_NAME_LENGTH}
                  autoComplete="off"
                  className="w-full rounded-xl bg-[#0d271d] border border-[#f3d58d]/28 px-3.5 py-3 text-base text-[#fdf8ee] placeholder:text-[#7e9e8f] focus:outline-none focus:border-[#f3d58d] focus:ring-2 focus:ring-[#f3d58d]/25 transition"
                />
              </div>
            ))}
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
            className="btn-gold w-full min-h-[56px] rounded-2xl px-6 text-base font-bold tracking-wide flex items-center justify-center gap-2 cursor-pointer mt-1"
          >
            <Sparkles className="w-5 h-5" />
            <span>Draft &amp; Create Links</span>
          </button>
        </form>
      </section>
    );
  }

  // ============================================================================
  // STEP 3: COPY & SEND REVEAL LINKS
  // ============================================================================
  const sentCount = Object.values(sentIds).filter(Boolean).length;

  return (
    <section className="glass-card rounded-[32px] px-6 py-7 flex flex-col gap-5">
      <div className="text-center space-y-2">
        <div className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 px-3.5 py-1 text-xs font-semibold text-emerald-200 tabular-nums">
          <Check className="w-3.5 h-3.5" />
          <span>
            {sentCount} / {links.length} Sent
          </span>
        </div>
        <h1 className="font-display text-3xl font-bold text-[#fdf8ee]">
          Reveal Links Ready
        </h1>
        <p className="text-xs text-[#c4d9ce] max-w-[280px] mx-auto leading-relaxed">
          Copy and send each person their own link. Matches stay hidden here so nobody gets spoiled.
        </p>
      </div>

      {/* Per-participant link rows */}
      <ul className="space-y-2.5 max-h-[46dvh] overflow-y-auto pr-1 -mr-1">
        {links.map((item) => {
          const isCopiedNow = copiedId === item.id;
          const wasSent = Boolean(sentIds[item.id]);

          return (
            <li
              key={item.id}
              className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-2.5 transition ${
                wasSent
                  ? "bg-emerald-950/35 border-emerald-400/30"
                  : "bg-[#071812]/70 border-[#f3d58d]/20"
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                    wasSent
                      ? "bg-emerald-500/25 border-emerald-400/50 text-emerald-200"
                      : "bg-[#f3d58d]/12 border-[#f3d58d]/30 text-[#f3d58d]"
                  }`}
                >
                  {wasSent ? (
                    <Check className="w-3.5 h-3.5" />
                  ) : (
                    <Gift className="w-3.5 h-3.5" />
                  )}
                </span>
                <span className="text-sm font-semibold text-[#fdf8ee] truncate">
                  {item.giver}
                </span>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleCopyLink(item)}
                  className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition active:scale-95 cursor-pointer ${
                    isCopiedNow
                      ? "bg-emerald-500/25 border border-emerald-400/50 text-emerald-200"
                      : "btn-festive text-[#fdf8ee]"
                  }`}
                >
                  {isCopiedNow ? (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      <span>Copy Link</span>
                    </>
                  )}
                </button>

                {canShare && (
                  <button
                    type="button"
                    onClick={() => handleShareLink(item)}
                    aria-label={`Share ${item.giver}'s reveal link`}
                    className="w-9 h-9 rounded-xl bg-[#fdf8ee]/10 hover:bg-[#fdf8ee]/16 border border-[#f3d58d]/25 flex items-center justify-center text-[#f3d58d] active:scale-95 transition cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {/* Footer controls */}
      <div className="grid grid-cols-2 gap-2.5 pt-1">
        <button
          type="button"
          onClick={handleRedraw}
          className="min-h-[46px] rounded-xl bg-[#fdf8ee]/10 hover:bg-[#fdf8ee]/15 border border-[#f3d58d]/25 px-4 text-xs font-semibold text-[#fdf8ee] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-[#f3d58d]" />
          <span>Redraw</span>
        </button>

        <button
          type="button"
          onClick={handleStartOver}
          className="min-h-[46px] rounded-xl bg-[#fdf8ee]/10 hover:bg-[#fdf8ee]/15 border border-[#f3d58d]/25 px-4 text-xs font-semibold text-[#fdf8ee] flex items-center justify-center gap-1.5 active:scale-95 transition cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#f3d58d]" />
          <span>Start Over</span>
        </button>
      </div>
    </section>
  );
}
