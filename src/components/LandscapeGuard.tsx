import React, { useEffect, useState } from 'react';
import { Maximize2, Monitor, RotateCw, Smartphone } from 'lucide-react';
import { soundFx } from '../utils/soundFx';

interface LandscapeGuardProps {
  children: React.ReactNode;
}

const LOGICAL_LANDSCAPE_W = 1080;
const LOGICAL_LANDSCAPE_H = 608; // 16:9 landscape frame

export const LandscapeGuard: React.FC<LandscapeGuardProps> = ({ children }) => {
  const [viewport, setViewport] = useState(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
    isTouch:
      typeof window !== 'undefined'
        ? window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0
        : false,
  }));
  const [rotateHint, setRotateHint] = useState<string | null>(null);

  useEffect(() => {
    const update = () => {
      setViewport({
        w: window.innerWidth,
        h: window.innerHeight,
        isTouch:
          window.matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints || 0) > 0,
      });
    };
    window.addEventListener('resize', update);
    window.addEventListener('orientationchange', update);
    return () => {
      window.removeEventListener('resize', update);
      window.removeEventListener('orientationchange', update);
    };
  }, []);

  const isPortrait = viewport.h > viewport.w;

  const handleRequestLandscapeFullscreen = async () => {
    soundFx.tap();
    try {
      const rootEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void>;
      };
      if (!document.fullscreenElement) {
        if (rootEl.requestFullscreen) {
          await rootEl.requestFullscreen();
        } else if (rootEl.webkitRequestFullscreen) {
          await rootEl.webkitRequestFullscreen();
        }
      }
      const orientation = screen.orientation as ScreenOrientation & {
        lock?: (orientation: 'landscape' | 'portrait') => Promise<void>;
      };
      if (orientation?.lock) {
        await orientation.lock('landscape');
      }
      setRotateHint('กำลังสลับเป็นแนวนอน...');
    } catch {
      setRotateHint('กรุณาหมุนตัวเครื่องเป็นแนวนอน (ปลดล็อก Auto-Rotate ที่อุปกรณ์)');
    }
  };

  // Strict Landscape Lock on Touch Devices (Mobile / Tablet in Portrait)
  if (isPortrait && viewport.isTouch) {
    return (
      <div className="fixed inset-0 z-[999] bg-[#070910] text-[#F1EDE4] flex flex-col items-center justify-center p-6 text-center select-none overflow-hidden">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(217,182,117,0.14),transparent_65%)] pointer-events-none" />

        <div className="relative z-10 max-w-sm w-full bg-[#0F1322] pixel-frame-gold p-6 space-y-5">
          <div className="flex items-center justify-center gap-3">
            <div className="w-16 h-16 bg-[#171D34] border-2 border-[#D9B675]/70 flex items-center justify-center">
              <Smartphone className="w-8 h-8 text-amber-300 animate-[spin_2.6s_ease-in-out_infinite]" />
            </div>
            <RotateCw className="w-6 h-6 text-amber-400 animate-pulse" />
          </div>

          <div className="space-y-2">
            <div className="inline-block px-2.5 py-0.5 bg-amber-500/20 border border-amber-400/70 text-[10px] font-mono font-bold text-amber-300 tracking-wider">
              LANDSCAPE REQUIRED
            </div>
            <h1
              className="text-lg font-bold text-white leading-snug"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              บังคับเล่นแนวนอน
            </h1>
            <p className="text-xs text-slate-300 leading-relaxed">
              Pixel Rider และโหมด Rider Chess ออกแบบมาสำหรับหน้าจอแนวนอน
              กรุณาหมุนโทรศัพท์หรือแท็บเล็ตของคุณเป็นแนวนอนเพื่อแสดงกระดานและปุ่มควบคุมครบทุกส่วน
            </p>
          </div>

          <button
            onClick={handleRequestLandscapeFullscreen}
            className="w-full min-h-[46px] px-4 py-2.5 bg-gradient-to-r from-[#FDE047] via-[#F59E0B] to-[#D97706] text-[#090B14] font-bold text-xs pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Maximize2 className="w-4 h-4" />
            <span>เปิดโหมดแนวนอนเต็มจอ</span>
          </button>

          {rotateHint && (
            <p className="text-[11px] font-mono text-amber-200 bg-amber-950/50 border border-amber-500/40 px-3 py-2">
              {rotateHint}
            </p>
          )}
        </div>
      </div>
    );
  }

  // On narrow desktop/preview windows (portrait aspect, non-touch),
  // keep the entire game locked cleanly inside a proportional 16:9 landscape stage
  if (isPortrait && !viewport.isTouch) {
    const availW = Math.max(280, viewport.w - 16);
    const availH = Math.max(200, viewport.h - 44);
    const scale = Math.min(availW / LOGICAL_LANDSCAPE_W, availH / LOGICAL_LANDSCAPE_H);
    const scaledW = Math.floor(LOGICAL_LANDSCAPE_W * scale);
    const scaledH = Math.floor(LOGICAL_LANDSCAPE_H * scale);

    return (
      <div className="w-full h-[100dvh] bg-[#05070C] flex flex-col items-center justify-center gap-2 overflow-hidden select-none p-2">
        <div className="flex items-center gap-2 px-3 py-1 bg-[#111526] border border-[#D9B675]/50 text-[10px] font-mono text-amber-200 shrink-0">
          <Monitor className="w-3.5 h-3.5 text-amber-300 shrink-0" />
          <span>LANDSCAPE 16:9 LOCKED · ขยายหน้าต่างแนวนอนเพื่อภาพเต็มจอ</span>
        </div>

        <div
          className="relative border-2 border-[#D9B675]/60 shadow-[0_12px_40px_rgba(0,0,0,0.85)] overflow-hidden bg-[#090B10] shrink-0"
          style={{ width: scaledW, height: scaledH }}
        >
          <div
            className="relative overflow-hidden bg-[#090B10]"
            style={{
              width: LOGICAL_LANDSCAPE_W,
              height: LOGICAL_LANDSCAPE_H,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
            }}
          >
            {children}
          </div>
        </div>
      </div>
    );
  }

  return <div className="w-full h-[100dvh] overflow-hidden">{children}</div>;
};
