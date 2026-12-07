"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { Check, Copy, Share2 } from "lucide-react";

interface QrCodeCardProps {
  roomCode: string;
}

export function QrCodeCard({ roomCode }: QrCodeCardProps) {
  const [joinUrl, setJoinUrl] = useState("");
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const url = `${window.location.origin}/room/${roomCode}`;
    setJoinUrl(url);

    let cancelled = false;
    QRCode.toDataURL(url, {
      width: 520,
      margin: 2,
      errorCorrectionLevel: "M",
      color: {
        dark: "#0c241b",
        light: "#ffffff",
      },
    })
      .then((dataUrl) => {
        if (!cancelled) setQrDataUrl(dataUrl);
      })
      .catch((err) => {
        console.error("Failed to generate QR code:", err);
      });

    return () => {
      cancelled = true;
    };
  }, [roomCode]);

  const handleCopy = async () => {
    if (!joinUrl) return;
    try {
      await navigator.clipboard.writeText(joinUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback for older mobile webviews
      const input = document.createElement("input");
      input.value = joinUrl;
      document.body.appendChild(input);
      input.select();
      document.execCommand("copy");
      document.body.removeChild(input);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleShare = async () => {
    if (!joinUrl) return;
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share({
          title: "Join our Secret Santa!",
          text: `Scan or tap this link to join our Secret Santa (Room ${roomCode})`,
          url: joinUrl,
        });
        return;
      } catch {
        // User cancelled or share failed; fall back to copy
      }
    }
    await handleCopy();
  };

  return (
    <div className="flex flex-col items-center gap-3.5">
      {/* Bright crisp white card with generous quiet zone for effortless phone scanning */}
      <div className="w-[232px] h-[232px] rounded-3xl bg-white p-3.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.65)] ring-4 ring-[#f3d58d]/30 flex items-center justify-center">
        {qrDataUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={qrDataUrl}
            alt={`QR code to join Secret Santa room ${roomCode}`}
            className="w-full h-full object-contain rounded-xl"
          />
        ) : (
          <div className="w-full h-full rounded-xl bg-[#eef3f0] animate-pulse" />
        )}
      </div>

      {/* Room code & quick share/copy actions */}
      <div className="w-full flex items-center justify-center gap-2">
        <button
          type="button"
          onClick={handleShare}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf8ee]/10 hover:bg-[#fdf8ee]/16 active:scale-95 transition border border-[#f3d58d]/25 px-3.5 py-2 text-xs font-medium text-[#fdf8ee]"
        >
          <Share2 className="w-3.5 h-3.5 text-[#f3d58d]" />
          <span>Share Link</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex items-center gap-1.5 rounded-full bg-[#fdf8ee]/10 hover:bg-[#fdf8ee]/16 active:scale-95 transition border border-[#f3d58d]/25 px-3.5 py-2 text-xs font-medium text-[#fdf8ee]"
        >
          {copied ? (
            <>
              <Check className="w-3.5 h-3.5 text-emerald-300" />
              <span className="text-emerald-200">Copied!</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5 text-[#f3d58d]" />
              <span>Copy Link</span>
            </>
          )}
        </button>
      </div>
    </div>
  );
}
