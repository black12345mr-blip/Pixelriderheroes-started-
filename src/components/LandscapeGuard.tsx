import React, { useEffect, useState } from 'react';
import { Maximize2, RotateCw, Smartphone } from 'lucide-react';

interface LandscapeGuardProps {
  children: React.ReactNode;
}

const MIN_VIRTUAL_W = 1040;
const MIN_VIRTUAL_H = 620;

interface ViewportInfo {
  width: number;
  height: number;
  isTouch: boolean;
}

function readViewport(): ViewportInfo {
  if (typeof window === 'undefined') {
    return { width: 1280, height: 720, isTouch: false };
  }
  const width = window.visualViewport?.width ?? window.innerWidth;
  const height = window.visualViewport?.height ?? window.innerHeight;
  const isTouch =
    window.matchMedia?.('(pointer: coarse)').matches ||
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0;
  return {
    width: Math.max(1, Math.round(width)),
    height: Math.max(1, Math.round(height)),
    isTouch,
  };
}

/**
 * Forces landscape orientation on mobile/portrait viewports and scales the
 * widescreen stage proportionally on compact landscape phones/tablets so HUD panels,
 * Summon showcases, and Team grids never crowd or overlap.
 */
export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ children }) => {
  const [vp, setVp] = useState<ViewportInfo>(readViewport);

  useEffect(() => {
    const sync = () => setVp(readViewport());
    window.addEventListener('resize', sync);
    window.addEventListener('orientationchange', sync);
    window.visualViewport?.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      window.removeEventListener('orientationchange', sync);
      window.visualViewport?.removeEventListener('resize', sync);
    };
  }, []);

  const isPortraitBlocked = vp.height > vp.width && (vp.isTouch || vp.width < 820);

  const handleRequestLandscapeFullscreen = async () => {
    try {
      const el = document.documentElement;
      if (!document.fullscreenElement && el.requestFullscreen) {
        await el.requestFullscreen();
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (o: string) => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
    } catch {
      // Safari / iOS may disallow programmatic orientation lock; user rotates device manually
    }
  };

  if (isPortraitBlocked) {
    return (
      <div className="fixed inset-0 z-[120] bg-[#070910] text-[#F1EDE4] flex flex-col items-center justify-center p-6 text-center select-none overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30"
          style={{
            background:
              'radial-gradient(circle at 50% 42%, rgba(216,255,0,0.22), rgba(56,189,248,0.12) 45%, transparent 72%)',
          }}
        />
        <div className="relative z-10 w-full max-w-sm bg-[#0F1322]/95 pixel-frame-gold p-6 space-y-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)]">
          <div className="relative w-20 h-20 mx-auto flex items-center justify-center bg-[#181E36] border-2 border-[#D8FF00]/70">
            <Smartphone className="w-10 h-10 text-[#D8FF00] -rotate-90 transition-transform duration-700" />
            <RotateCw className="w-5 h-5 text-cyan-300 absolute -top-2 -right-2 bg-[#090B14] border border-cyan-400 p-0.5 animate-spin" />
          </div>
          <div className="space-y-2">
            <div className="inline-block px-2.5 py-0.5 bg-[#D8FF00]/15 border border-[#D8FF00]/60 text-[10px] font-mono font-bold tracking-widest text-[#D8FF00] uppercase">
              LANDSCAPE MODE REQUIRED
            </div>
            <h1
              className="text-lg font-bold text-white leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              กรุณาหมุนหน้าจอเป็นแนวนอน
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              ตัวเกมบังคับเล่นในแนวนอน (16:9 Arcade) เพื่อให้สนามรบ ปุ่มสกิล และหน้าจอ Summon / จัดทีมกว้างสบายตาเหมือนเกมบน PC &amp; Roblox
            </p>
          </div>
          <button
            type="button"
            onClick={handleRequestLandscapeFullscreen}
            className="w-full min-h-[44px] px-4 py-2 bg-gradient-to-r from-[#D8FF00] to-amber-300 hover:brightness-105 text-[#090B14] text-xs font-bold pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>เปิดเต็มจอแนวนอน (Fullscreen)</span>
          </button>
          <p className="text-[10px] font-mono text-slate-400">
            * หากใช้ iPhone / iPad กรุณาปลดล็อก Rotation Lock และเอียงเครื่องเป็นแนวนอน
          </p>
        </div>
      </div>
    );
  }

  const scale = Math.min(1, vp.width / MIN_VIRTUAL_W, vp.height / MIN_VIRTUAL_H);
  const needsScale = scale < 0.999;

  if (!needsScale) {
    return (
      <div id="landscape-stage" className="relative w-full h-[100dvh] overflow-hidden bg-[#090B10]">
        {children}
      </div>
    );
  }

  const virtualW = Math.ceil(vp.width / scale);
  const virtualH = Math.ceil(vp.height / scale);

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#090B10]">
      <div
        id="landscape-stage"
        className="relative overflow-hidden bg-[#090B10]"
        style={{
          width: `${virtualW}px`,
          height: `${virtualH}px`,
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          willChange: 'transform',
        }}
      >
        {children}
      </div>
    </div>
  );
};
