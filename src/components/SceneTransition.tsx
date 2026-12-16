import React, { useEffect, useMemo, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { HEISEI_RIDER_EMBLEMS } from '../data/heiseiRiderEmblems';

export interface SceneTransitionConfig {
  id: number;
  title?: string;
  subtitle?: string;
  durationMs?: number;
  startRiderIndex?: number;
}

interface SceneTransitionProps {
  config: SceneTransitionConfig | null;
  onMidpoint: () => void;
  onComplete: () => void;
}

const TOTAL_SEGMENTS = 24;

function getSegmentPalette(index: number): { top: string; base: string; glow: string } {
  const ratio = index / (TOTAL_SEGMENTS - 1);
  if (ratio < 0.22) {
    return { top: '#FCA5A5', base: '#EF4444', glow: 'rgba(239, 68, 68, 0.65)' };
  }
  if (ratio < 0.42) {
    return { top: '#FDBA74', base: '#F97316', glow: 'rgba(249, 115, 22, 0.65)' };
  }
  if (ratio < 0.62) {
    return { top: '#FEF08A', base: '#EAB308', glow: 'rgba(234, 179, 8, 0.65)' };
  }
  if (ratio < 0.82) {
    return { top: '#86EFAC', base: '#22C55E', glow: 'rgba(34, 197, 94, 0.65)' };
  }
  return { top: '#A5F3FC', base: '#22D3EE', glow: 'rgba(34, 211, 238, 0.85)' };
}

export const SceneTransition: React.FC<SceneTransitionProps> = ({
  config,
  onMidpoint,
  onComplete,
}) => {
  const [phase, setPhase] = useState<'ENTER' | 'ACTIVE' | 'EXIT'>('ENTER');
  const [progress, setProgress] = useState(0);

  const onMidpointRef = useRef(onMidpoint);
  const onCompleteRef = useRef(onComplete);
  onMidpointRef.current = onMidpoint;
  onCompleteRef.current = onComplete;

  const midpointFiredRef = useRef(false);
  const finishedRef = useRef(false);
  const canSkipRef = useRef(false);
  const skipTimersRef = useRef<number[]>([]);

  useEffect(() => {
    if (!config) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const totalDuration = prefersReducedMotion ? 480 : config.durationMs ?? 1260;
    const midpointMs = Math.min(240, Math.round(totalDuration * 0.24));
    const exitStartMs = Math.max(midpointMs + 120, totalDuration - 200);

    midpointFiredRef.current = false;
    finishedRef.current = false;
    canSkipRef.current = false;
    skipTimersRef.current = [];
    setPhase('ENTER');
    setProgress(0);

    let rafId = 0;
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();

    const enterTimer = window.setTimeout(() => {
      setPhase('ACTIVE');
    }, 20);

    const midpointTimer = window.setTimeout(() => {
      if (!midpointFiredRef.current) {
        midpointFiredRef.current = true;
        onMidpointRef.current();
      }
      canSkipRef.current = true;
    }, midpointMs);

    const exitTimer = window.setTimeout(() => {
      setPhase('EXIT');
    }, exitStartMs);

    const doneTimer = window.setTimeout(() => {
      if (!midpointFiredRef.current) {
        midpointFiredRef.current = true;
        onMidpointRef.current();
      }
      if (!finishedRef.current) {
        finishedRef.current = true;
        onCompleteRef.current();
      }
    }, totalDuration);

    const barRunMs = Math.max(240, exitStartMs - 50);
    const tick = (nowTs: number) => {
      const elapsed = nowTs - startedAt;
      const rawRatio = Math.min(1, Math.max(0, elapsed / barRunMs));
      const eased =
        rawRatio < 0.5
          ? 2 * rawRatio * rawRatio
          : 1 - Math.pow(-2 * rawRatio + 2, 2) / 2;
      setProgress(eased);
      if (rawRatio < 1 && !finishedRef.current) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      window.clearTimeout(enterTimer);
      window.clearTimeout(midpointTimer);
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      skipTimersRef.current.forEach((id) => window.clearTimeout(id));
      skipTimersRef.current = [];
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [config]);

  const handleQuickFinish = () => {
    if (!canSkipRef.current || finishedRef.current) return;
    setProgress(1);
    setPhase('EXIT');
    const t = window.setTimeout(() => {
      if (!finishedRef.current) {
        finishedRef.current = true;
        onCompleteRef.current();
      }
    }, 160);
    skipTimersRef.current.push(t);
  };

  const filledSegments = useMemo(() => {
    return Math.max(1, Math.min(TOTAL_SEGMENTS, Math.round(progress * TOTAL_SEGMENTS)));
  }, [progress]);

  const activeRiderIndex = useMemo(() => {
    const total = HEISEI_RIDER_EMBLEMS.length;
    const offset = config?.startRiderIndex ?? 0;
    const rawIdx = Math.min(total - 1, Math.floor(progress * total));
    return (rawIdx + offset) % total;
  }, [progress, config?.startRiderIndex]);

  const activeRider = HEISEI_RIDER_EMBLEMS[activeRiderIndex] || HEISEI_RIDER_EMBLEMS[0];

  if (!config) return null;

  const isVisible = phase === 'ACTIVE';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={config.title || 'Loading scene'}
      onClick={handleQuickFinish}
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center overflow-hidden select-none transition-opacity duration-200 ${
        isVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
      style={{
        backgroundColor: '#070C14',
        backgroundImage: [
          'radial-gradient(circle at 50% 44%, rgba(20, 40, 68, 0.52) 0%, rgba(7, 12, 20, 0.92) 64%, #05080F 100%)',
          'linear-gradient(to right, rgba(71, 132, 184, 0.085) 1px, transparent 1px)',
          'linear-gradient(to bottom, rgba(71, 132, 184, 0.085) 1px, transparent 1px)',
        ].join(', '),
        backgroundSize: '100% 100%, 34px 34px, 34px 34px',
      }}
    >
      {/* Tactical Pixel Corner Frames & Circuit Traces */}
      <div className="pointer-events-none absolute inset-4 sm:inset-7 border border-sky-400/15">
        {/* Top-left bracket */}
        <span className="absolute -top-[2px] -left-[2px] w-7 h-7 border-t-2 border-l-2 border-sky-300/60" />
        <span className="absolute top-3 left-10 hidden sm:block w-16 h-[1px] bg-sky-400/25" />
        <span className="absolute top-3 left-[104px] hidden sm:block w-2 h-2 border border-sky-300/40 rotate-45" />
        {/* Top-right bracket */}
        <span className="absolute -top-[2px] -right-[2px] w-7 h-7 border-t-2 border-r-2 border-sky-300/60" />
        <span className="absolute top-3 right-10 hidden sm:block w-20 h-[1px] bg-sky-400/25" />
        {/* Bottom-left bracket */}
        <span className="absolute -bottom-[2px] -left-[2px] w-7 h-7 border-b-2 border-l-2 border-sky-300/60" />
        {/* Bottom-right bracket */}
        <span className="absolute -bottom-[2px] -right-[2px] w-7 h-7 border-b-2 border-r-2 border-sky-300/60" />
        <span className="absolute bottom-3 right-10 hidden sm:block w-20 h-[1px] bg-sky-400/25" />
      </div>

      {/* Center Stage: 20 Heisei Kamen Rider Emblems + Loading Title + Rainbow Pixel Bar */}
      <div className="relative z-10 w-full max-w-6xl px-4 sm:px-8 flex flex-col items-center justify-center gap-6 sm:gap-8">
        {/* Subtle Scene Context Pill-free Plaque */}
        {config.subtitle && (
          <div className="px-3 py-1 bg-[#0C1422]/90 border border-sky-400/35 text-[10px] sm:text-xs font-mono font-bold tracking-[0.18em] text-sky-200 uppercase shadow-[0_2px_0_#04070D]">
            {config.subtitle}
          </div>
        )}

        {/* Row of All 20 Heisei Kamen Rider Crests */}
        <div
          className="grid grid-cols-10 sm:flex sm:flex-nowrap items-center justify-center gap-1.5 sm:gap-1.5 md:gap-2 lg:gap-2.5 w-full max-w-[980px] py-3"
          aria-label="Heisei Kamen Rider emblems"
        >
          {HEISEI_RIDER_EMBLEMS.map((emblem, idx) => {
            const isActive = idx === activeRiderIndex;
            const totalOffset = (activeRiderIndex - (config.startRiderIndex ?? 0) + 20) % 20;
            const itemOffset = (idx - (config.startRiderIndex ?? 0) + 20) % 20;
            const isIlluminated = itemOffset <= totalOffset;

            return (
              <div
                key={emblem.id}
                title={emblem.name}
                className={`relative flex items-center justify-center w-7 h-7 sm:w-6 sm:h-6 md:w-8 md:h-8 lg:w-10 lg:h-10 transition-all duration-150 ${
                  isActive
                    ? 'scale-125 sm:scale-[1.32] z-20'
                    : isIlluminated
                      ? 'scale-100 opacity-95'
                      : 'scale-95 opacity-30 grayscale brightness-75'
                }`}
                style={{
                  filter: isActive
                    ? `drop-shadow(0 0 10px ${emblem.glowColor}) drop-shadow(0 0 4px rgba(254, 240, 138, 0.85))`
                    : isIlluminated
                      ? `drop-shadow(0 0 6px ${emblem.glowColor})`
                      : undefined,
                }}
              >
                {/* Golden Pixel Halo + 4-Point Pixel Sparkles around the Active Rider Emblem */}
                {isActive && (
                  <>
                    <span
                      className="pointer-events-none absolute -inset-1.5 sm:-inset-2 border-2 border-amber-300/90 bg-amber-400/10"
                      style={{
                        boxShadow:
                          '0 0 14px rgba(250, 204, 21, 0.75), inset 0 0 8px rgba(250, 204, 21, 0.35)',
                      }}
                    />
                    {/* Corner Pixel Sparkles */}
                    <span className="pointer-events-none absolute -top-2.5 -right-2 text-[10px] leading-none font-mono font-bold text-amber-200">
                      +
                    </span>
                    <span className="pointer-events-none absolute -bottom-2.5 -left-2 text-[9px] leading-none font-mono font-bold text-amber-300">
                      +
                    </span>
                    <span className="pointer-events-none absolute -top-2 left-0 w-1 h-1 bg-amber-200" />
                    <span className="pointer-events-none absolute -bottom-2 right-0 w-1 h-1 bg-amber-200" />
                  </>
                )}

                <img
                  src={emblem.iconUrl}
                  alt={emblem.name}
                  draggable={false}
                  className="w-full h-full object-contain pixelated relative z-10 pointer-events-none"
                />
              </div>
            );
          })}
        </div>

        {/* Golden Pixel LOADING Header + Segmented Rainbow Bar */}
        <div className="w-full max-w-[600px] flex flex-col items-center gap-3.5">
          <div className="flex flex-col items-center gap-1">
            <h2
              className="text-2xl sm:text-4xl font-bold tracking-[0.14em] uppercase"
              style={{
                fontFamily: 'var(--font-display)',
                background: 'linear-gradient(180deg, #FEF9C3 0%, #FACC15 52%, #D97706 100%)',
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                filter: 'drop-shadow(0 3px 0 #090C14) drop-shadow(0 0 12px rgba(250, 204, 21, 0.35))',
              }}
            >
              {config.title || 'LOADING...'}
            </h2>
            <div className="text-[11px] font-mono tracking-[0.16em] text-amber-200/85 uppercase">
              CREST #{String(activeRider.codexIndex).padStart(2, '0')} · {activeRider.label}
            </div>
          </div>

          {/* Pixel Beveled Frame + Segmented Rainbow Progress Bar */}
          <div
            className="relative w-full h-11 sm:h-12 p-1.5 bg-[#090E17] border-2 border-[#B8C7D9] shadow-[0_0_0_2px_#05070B,0_8px_24px_rgba(0,0,0,0.75)] flex items-stretch gap-1"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress * 100)}
          >
            {Array.from({ length: TOTAL_SEGMENTS }).map((_, idx) => {
              const isLit = idx < filledSegments;
              const isLead = idx === filledSegments - 1;
              const isTrailingEcho = !isLit && idx <= filledSegments + 2;
              const colors = getSegmentPalette(idx);

              return (
                <div
                  key={idx}
                  className="relative flex-1 h-full transition-opacity duration-75"
                  style={
                    isLit
                      ? {
                          background: `linear-gradient(180deg, ${colors.top} 0%, ${colors.base} 68%, #0F172A 100%)`,
                          border: '1px solid rgba(255, 255, 255, 0.25)',
                          boxShadow: isLead
                            ? `0 0 16px ${colors.glow}, inset 0 1px 0 rgba(255,255,255,0.75)`
                            : `0 0 6px ${colors.glow}`,
                        }
                      : {
                          backgroundColor: '#0D1420',
                          border: '1px solid rgba(71, 85, 105, 0.22)',
                        }
                  }
                >
                  {/* Pixel Sparkles Ahead of the Active Lead Segment */}
                  {isTrailingEcho && (
                    <span
                      className="pointer-events-none absolute bottom-1.5 left-1/2 -translate-x-1/2 w-1.5 h-1.5"
                      style={{
                        backgroundColor: idx === filledSegments ? '#67E8F9' : '#38BDF8',
                        opacity: idx === filledSegments ? 0.85 : 0.4,
                      }}
                    />
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom-left Stage Loading Footer (Matching Prototype Layout cleanly without fake telemetry) */}
      <div className="pointer-events-none absolute bottom-6 sm:bottom-9 left-6 sm:left-10 flex items-center gap-2.5 text-[11px] font-mono tracking-[0.14em] text-slate-300/85 uppercase">
        <RefreshCw className="w-3.5 h-3.5 text-sky-300 animate-spin" />
        <span>STAGE LOADING...</span>
        <span className="text-amber-300/90 tabular-nums">{Math.round(progress * 100)}%</span>
      </div>
    </div>
  );
};
