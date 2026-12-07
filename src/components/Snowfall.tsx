"use client";

import { useEffect, useRef } from "react";

interface Snowflake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  swayPhase: number;
  swaySpeed: number;
  opacity: number;
}

export function Snowfall() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = window.innerWidth;
    let height = window.innerHeight;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    resize();

    // Adaptive count: lush yet battery-friendly on mobile phones
    const count = Math.min(95, Math.max(48, Math.floor((width * height) / 10500)));

    const createFlake = (randomY: boolean): Snowflake => {
      const depth = Math.random(); // 0 = far, 1 = close
      return {
        x: Math.random() * width,
        y: randomY ? Math.random() * height : -10 - Math.random() * 20,
        radius: 1.1 + depth * 2.8,
        speedY: 0.45 + depth * 1.15,
        driftX: (Math.random() - 0.5) * 0.35,
        swayPhase: Math.random() * Math.PI * 2,
        swaySpeed: 0.008 + Math.random() * 0.018,
        opacity: 0.25 + depth * 0.65,
      };
    };

    const flakes: Snowflake[] = Array.from({ length: count }, () => createFlake(true));

    const drawStatic = () => {
      ctx.clearRect(0, 0, width, height);
      for (const f of flakes) {
        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 240, ${f.opacity})`;
        ctx.fill();
      }
    };

    if (reducedMotion) {
      drawStatic();
      window.addEventListener("resize", () => {
        resize();
        drawStatic();
      });
      return () => {};
    }

    let rafId = 0;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min((now - lastTime) / 16.6667, 2.5);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.swayPhase += f.swaySpeed * dt;
        f.y += f.speedY * dt;
        f.x += (Math.sin(f.swayPhase) * 0.45 + f.driftX) * dt;

        if (f.y > height + 12) {
          f.y = -10;
          f.x = Math.random() * width;
        } else if (f.x < -12) {
          f.x = width + 10;
        } else if (f.x > width + 12) {
          f.x = -10;
        }

        ctx.beginPath();
        ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255, 250, 242, ${f.opacity})`;
        ctx.fill();
      }

      rafId = window.requestAnimationFrame(tick);
    };

    const handleVisibility = () => {
      if (document.hidden) {
        window.cancelAnimationFrame(rafId);
      } else {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", handleVisibility);
    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.cancelAnimationFrame(rafId);
      window.removeEventListener("resize", resize);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0"
    />
  );
}
