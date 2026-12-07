import type { Metadata, Viewport } from "next";
import { Fraunces, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { Snowfall } from "@/components/Snowfall";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Secret Santa — Festive Gift Exchange",
  description:
    "Organize a Secret Santa right from your phone. Scan the QR code, join with your name, and tap your card to reveal your festive match.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  themeColor: "#081712",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${fraunces.variable} ${jakarta.variable}`}>
      <body className="font-sans antialiased text-[#fdf8ee] bg-[#081712] selection:bg-[#b91c2c] selection:text-[#fdf8ee]">
        <div className="festive-bg fixed inset-0 -z-20" aria-hidden="true" />
        <Snowfall />
        <main className="relative z-10 min-h-[100dvh] w-full flex flex-col items-center justify-center px-4 py-6 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))]">
          <div className="w-full max-w-[420px]">{children}</div>
        </main>
      </body>
    </html>
  );
}
