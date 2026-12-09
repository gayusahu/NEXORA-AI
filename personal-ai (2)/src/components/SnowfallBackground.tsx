import React, { useEffect, useRef } from 'react';
import type { SnowfallSettings } from '../types/persona';

interface Flake {
  x: number;
  y: number;
  radius: number;
  speedY: number;
  driftX: number;
  phase: number;
  opacity: number;
  tint: 'white' | 'cyan';
  glow: boolean;
}

const INTENSITY_COUNTS: Record<SnowfallSettings['intensity'], number> = {
  subtle: 46,
  normal: 84,
  dense: 132,
};

const SPEED_MULTIPLIERS: Record<SnowfallSettings['speed'], number> = {
  slow: 0.52,
  medium: 0.98,
  brisk: 1.6,
};

/**
 * Pre-renders a crisp soft-glow particle sprite onto a tiny offscreen canvas so
 * every frame uses cheap drawImage() calls instead of costly per-flake shadowBlur.
 */
function createGlowSprite(rgb: string): HTMLCanvasElement {
  const size = 24;
  const off = document.createElement('canvas');
  off.width = size;
  off.height = size;
  const c = off.getContext('2d');
  if (c) {
    const half = size / 2;
    const grad = c.createRadialGradient(half, half, 0.5, half, half, half);
    grad.addColorStop(0, `rgba(${rgb}, 0.95)`);
    grad.addColorStop(0.35, `rgba(${rgb}, 0.42)`);
    grad.addColorStop(1, `rgba(${rgb}, 0)`);
    c.fillStyle = grad;
    c.fillRect(0, 0, size, size);
  }
  return off;
}

export function SnowfallBackground({
  settings,
  reducedMotion,
  isDark,
}: {
  settings: SnowfallSettings;
  reducedMotion: boolean;
  isDark: boolean;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    if (!settings.enabled || reducedMotion) return;
    if (typeof window === 'undefined') return;

    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (mq?.matches) return;

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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
    window.addEventListener('resize', resize);

    const whiteSprite = createGlowSprite(isDark ? '244, 247, 255' : '148, 163, 184');
    const cyanSprite = createGlowSprite(isDark ? '56, 217, 255' : '56, 189, 248');

    const count = INTENSITY_COUNTS[settings.intensity] ?? 46;
    const speedMult = SPEED_MULTIPLIERS[settings.speed] ?? 0.52;

    const flakes: Flake[] = Array.from({ length: count }, () => {
      const radius = 0.85 + Math.random() * 2.1;
      const isCyan = Math.random() < 0.38;
      return {
        x: Math.random() * width,
        y: Math.random() * height,
        radius,
        speedY: (0.24 + Math.random() * 0.56) * speedMult,
        driftX: 0.12 + Math.random() * 0.28,
        phase: Math.random() * Math.PI * 2,
        opacity: isDark ? 0.22 + Math.random() * 0.48 : 0.2 + Math.random() * 0.34,
        tint: isCyan ? 'cyan' : 'white',
        glow: radius > 1.55,
      };
    });

    let rafId = 0;
    let tick = 0;

    const render = () => {
      tick += 0.0075;
      ctx.clearRect(0, 0, width, height);

      for (const f of flakes) {
        f.y += f.speedY;
        f.x += Math.sin(tick + f.phase) * f.driftX;

        if (f.y > height + 8) {
          f.y = -8;
          f.x = Math.random() * width;
        }
        if (f.x > width + 8) f.x = -8;
        if (f.x < -8) f.x = width + 8;

        if (f.glow) {
          const drawSize = f.radius * 5.2;
          ctx.globalAlpha = f.opacity;
          ctx.drawImage(
            f.tint === 'cyan' ? cyanSprite : whiteSprite,
            f.x - drawSize / 2,
            f.y - drawSize / 2,
            drawSize,
            drawSize
          );
          ctx.globalAlpha = 1;
        } else {
          ctx.beginPath();
          ctx.arc(f.x, f.y, f.radius, 0, Math.PI * 2);
          ctx.fillStyle =
            f.tint === 'cyan'
              ? isDark
                ? `rgba(147, 233, 255, ${f.opacity})`
                : `rgba(56, 189, 248, ${f.opacity * 0.7})`
              : isDark
                ? `rgba(244, 247, 255, ${f.opacity})`
                : `rgba(148, 163, 184, ${f.opacity * 0.7})`;
          ctx.fill();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, [settings.enabled, settings.intensity, settings.speed, reducedMotion, isDark]);

  if (!settings.enabled || reducedMotion) return null;

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="fixed inset-0 z-0 pointer-events-none select-none"
    />
  );
}
