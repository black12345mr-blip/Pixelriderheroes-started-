import React, { useEffect, useRef, useState } from 'react';
import {
  Cloud,
  HardDrive,
  Info,
  LogIn,
  MonitorSmartphone,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  User as UserIcon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import zzzArcadeRoomBg from '../assets/images/zzz_arcade_room_bg_1797244674661.jpg';
import { AuthSession } from '../services/authService';
import { getCurrentGraphicsSettings, subscribeGraphicsSettings } from '../utils/graphicsSettings';
import { soundFx } from '../utils/soundFx';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleScreenProps {
  session: AuthSession;
  authReady: boolean;
  soundEnabled: boolean;
  syncStatus: 'IDLE' | 'SYNCING' | 'SYNCED' | 'LOCAL_ONLY' | 'ERROR';
  onToggleSound: () => void;
  onOpenSoundSettings: () => void;
  onOpenGraphicsSettings: () => void;
  onOpenAuthModal: () => void;
  onStartGame: () => void;
}

const COVER_ARTWORK_URL = `${import.meta.env.BASE_URL}assets/aistudio/IMG_2652_3e8cb9f1.jpeg`;

export const TitleScreen: React.FC<TitleScreenProps> = ({
  session,
  authReady,
  soundEnabled,
  syncStatus,
  onToggleSound,
  onOpenSoundSettings,
  onOpenGraphicsSettings,
  onOpenAuthModal,
  onStartGame,
}) => {
  const bgRef = useRef<HTMLDivElement | null>(null);
  const cabinetRef = useRef<HTMLDivElement | null>(null);
  const parallaxRafRef = useRef<number>(0);
  const targetParallaxRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [entering, setEntering] = useState(false);
  const [stickTilt, setStickTilt] = useState<'center' | 'left' | 'right'>('center');
  const [pressedBtn, setPressedBtn] = useState<number | null>(null);
  const [showServerInfo, setShowServerInfo] = useState(false);

  const isAuthenticatedOrGuest = session.mode === 'FIREBASE' || session.mode === 'GUEST';

  const applyParallaxTransforms = (x: number, y: number) => {
    if (bgRef.current) {
      bgRef.current.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    }
    if (cabinetRef.current) {
      cabinetRef.current.style.transform = `translate3d(${x * -0.45}px, ${y * -0.35}px, 0)`;
    }
  };

  useEffect(() => {
    const unsubscribe = subscribeGraphicsSettings((next) => {
      if (!next.parallax) {
        targetParallaxRef.current = { x: 0, y: 0 };
        applyParallaxTransforms(0, 0);
      }
    });
    return () => {
      unsubscribe();
      if (parallaxRafRef.current) {
        window.cancelAnimationFrame(parallaxRafRef.current);
      }
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'touch' || !getCurrentGraphicsSettings().parallax) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
    const ny = ((e.clientY - rect.top) / rect.height - 0.5) * 2;
    targetParallaxRef.current = { x: nx * -10, y: ny * -6 };
    if (!parallaxRafRef.current) {
      parallaxRafRef.current = window.requestAnimationFrame(() => {
        parallaxRafRef.current = 0;
        const { x, y } = targetParallaxRef.current;
        applyParallaxTransforms(x, y);
      });
    }
  };

  const handlePointerLeave = () => {
    targetParallaxRef.current = { x: 0, y: 0 };
    if (parallaxRafRef.current) {
      window.cancelAnimationFrame(parallaxRafRef.current);
      parallaxRafRef.current = 0;
    }
    applyParallaxTransforms(0, 0);
  };

  const triggerPlayFlow = () => {
    if (entering) return;
    if (!isAuthenticatedOrGuest) {
      soundFx.tap();
      onOpenAuthModal();
      return;
    }
    setEntering(true);
    onStartGame();
    window.setTimeout(() => {
      setEntering(false);
    }, 500);
  };

  const handleArcadeButton = (index: number) => {
    setPressedBtn(index);
    soundFx.tap();
    window.setTimeout(() => setPressedBtn(null), 160);
    if (index === 0 || index === 3) {
      triggerPlayFlow();
    } else if (index === 1) {
      setStickTilt('left');
      window.setTimeout(() => setStickTilt('center'), 220);
    } else if (index === 2) {
      setStickTilt('right');
      window.setTimeout(() => setStickTilt('center'), 220);
    }
  };

  return (
    <div
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
      className="relative h-full w-full overflow-hidden bg-[#07080D] select-none"
    >
      {/* ZZZ Atmospheric Arcade Room Backdrop with Subtle Parallax */}
      <div
        ref={bgRef}
        className="absolute inset-[-24px] pointer-events-none transition-transform duration-300 ease-out"
        style={{ transform: 'translate3d(0px, 0px, 0)' }}
      >
        <img
          src={zzzArcadeRoomBg}
          alt="Retro Arcade Room"
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover object-center brightness-[0.82] contrast-[1.06]"
        />
      </div>

      {/* Atmospheric Depth Vignette & Ambient Glow */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 50% 44%, rgba(16,18,28,0.12) 0%, rgba(7,8,13,0.68) 66%, rgba(4,5,9,0.92) 100%)',
        }}
      />

      {/* Top Row: Account Chip (Left) & Edition Info (Right) */}
      <header className="relative z-20 flex items-center justify-between px-6 pt-3 pt-safe gap-3">
        <button
          type="button"
          onClick={() => {
            soundFx.tap();
            onOpenAuthModal();
          }}
          className="group min-h-[38px] max-w-xs px-3.5 py-1 rounded-full bg-[#11131B]/85 hover:bg-[#191D29] border border-white/15 hover:border-[#D8FF00]/60 backdrop-blur-md flex items-center gap-2.5 text-left transition-all cursor-pointer shadow-lg"
        >
          {session.photoURL ? (
            <img
              src={session.photoURL}
              alt={session.displayName}
              referrerPolicy="no-referrer"
              className="w-6 h-6 rounded-full object-cover border border-white/25 shrink-0"
            />
          ) : (
            <span className="w-6 h-6 rounded-full bg-[#222736] flex items-center justify-center shrink-0">
              {isAuthenticatedOrGuest ? (
                <UserIcon className="w-3.5 h-3.5 text-[#D8FF00]" />
              ) : (
                <LogIn className="w-3.5 h-3.5 text-cyan-300" />
              )}
            </span>
          )}
          <div className="min-w-0">
            <div className="text-xs font-bold text-white truncate">
              {!authReady
                ? 'กำลังตรวจสอบบัญชี...'
                : session.mode === 'FIREBASE'
                  ? session.displayName
                  : session.mode === 'GUEST'
                    ? 'Guest Commander'
                    : 'เข้าสู่ระบบ / Login'}
            </div>
            <div className="text-[10px] text-slate-400 truncate flex items-center gap-1">
              {session.mode === 'FIREBASE' ? (
                <>
                  <Cloud className="w-2.5 h-2.5 text-emerald-400 shrink-0" />
                  <span>{session.emailVerified ? 'Cloud Sync' : 'รอการยืนยันอีเมล'}</span>
                </>
              ) : session.mode === 'GUEST' ? (
                <>
                  <HardDrive className="w-2.5 h-2.5 text-amber-300 shrink-0" />
                  <span>Local Save · แตะเพื่อเชื่อมบัญชี</span>
                </>
              ) : (
                <span>แตะเพื่อเข้าสู่ระบบหรือเล่นแบบ Guest</span>
              )}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-2">
          <PWAInstallButton variant="title" />
          <div className="flex items-center gap-2 text-[11px] font-mono text-slate-300/90 bg-[#0D0F16]/75 border border-white/10 rounded-full px-3.5 py-1.5 backdrop-blur-md">
            <ShieldCheck className="w-3.5 h-3.5 text-[#D8FF00]" />
            <span className="whitespace-nowrap">PIXEL RIDER · MY-TH ARCADE</span>
          </div>
        </div>
      </header>

      {/* Centerpiece: Upright Arcade Cabinet Displaying Current Cover Artwork */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 pb-16 pt-1 h-[calc(100%-52px)]">
        <div
          ref={cabinetRef}
          className="relative flex flex-col items-center w-[335px] max-w-[44%] transition-transform duration-300 ease-out"
          style={{
            transform: 'translate3d(0px, 0px, 0)',
          }}
        >
          {/* Ambient Backlight Glow Behind Arcade Cabinet */}
          <div
            aria-hidden="true"
            className="absolute -inset-6 rounded-3xl opacity-55 blur-2xl pointer-events-none"
            style={{
              background:
                'radial-gradient(circle at 50% 32%, rgba(216,255,0,0.22), rgba(34,211,238,0.14) 48%, transparent 74%)',
            }}
          />

          {/* 1. CABINET TOP MARQUEE HEADER */}
          <div className="relative w-[94%] rounded-t-[16px] bg-gradient-to-b from-[#232734] via-[#151822] to-[#0E1017] p-[6px] border-2 border-[#08090D] shadow-[0_-6px_28px_rgba(216,255,0,0.18)]">
            <div className="relative overflow-hidden rounded-lg bg-[#090B11] border border-[#D8FF00]/65 px-3 py-1.5 flex items-center justify-between gap-1.5 shadow-[inset_0_0_22px_rgba(216,255,0,0.24)]">
              <div
                aria-hidden="true"
                className="absolute inset-0 opacity-20 pointer-events-none"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(-45deg, #D8FF00 0px, #D8FF00 6px, transparent 6px, transparent 14px)',
                }}
              />
              <div className="relative flex items-center gap-1.5 min-w-0">
                <span className="w-2 h-3.5 bg-[#D8FF00] skew-x-[-14deg] inline-block shrink-0" />
                <span
                  className="text-sm font-bold tracking-[0.14em] text-white drop-shadow-[0_0_10px_rgba(216,255,0,0.65)] whitespace-nowrap truncate"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  PIXEL <span className="text-[#D8FF00]">RIDER</span>
                </span>
              </div>
              <span className="relative text-[9.5px] font-mono font-bold tracking-wider text-[#22D3EE] whitespace-nowrap shrink-0">
                MY-TH VER.
              </span>
            </div>
          </div>

          {/* 2. CABINET MONITOR BEZEL & RECESSED CRT SCREEN (IMG_2652 COVER) */}
          <div className="relative w-full bg-gradient-to-b from-[#1A1D28] via-[#131620] to-[#0E1018] px-3 pt-2 pb-2.5 border-x-2 border-[#07080C] shadow-[0_18px_45px_rgba(0,0,0,0.85)]">
            {/* Inner Recessed Bezel */}
            <button
              type="button"
              onClick={triggerPlayFlow}
              aria-label="เปิดหน้าจอตู้เกม Pixel Rider"
              className="group relative block w-full aspect-[16/10] rounded-xl overflow-hidden bg-[#06070B] border-[4px] border-[#090B10] shadow-[inset_0_0_24px_rgba(0,0,0,0.95),0_0_0_1px_rgba(255,255,255,0.08)] cursor-pointer text-left"
            >
              {/* Cover Artwork Inside Cabinet Screen */}
              <img
                src={COVER_ARTWORK_URL}
                alt="Pixel Rider Kamen Rider My-th Cover"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover object-top transition-transform duration-300 group-hover:scale-[1.025]"
              />

              {/* Subtle CRT Scanlines & Glass Reflection */}
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none opacity-[0.16]"
                style={{
                  backgroundImage:
                    'repeating-linear-gradient(0deg, rgba(255,255,255,0.2) 0px, rgba(255,255,255,0.2) 1px, transparent 1px, transparent 4px)',
                }}
              />
              <div
                aria-hidden="true"
                className="absolute inset-0 pointer-events-none"
                style={{
                  background:
                    'linear-gradient(135deg, rgba(255,255,255,0.14) 0%, rgba(255,255,255,0.03) 26%, transparent 52%, rgba(0,0,0,0.35) 100%)',
                }}
              />

              {/* Inside-Screen Arcade Overlay Strip */}
              <div className="absolute inset-x-0 top-0 p-2 sm:p-2.5 flex items-center justify-between bg-gradient-to-b from-black/75 to-transparent">
                <span className="text-[10px] font-mono font-bold tracking-widest text-[#D8FF00]">
                  1P READY
                </span>
                <span className="text-[10px] font-mono tracking-wider text-cyan-300">
                  {isAuthenticatedOrGuest ? 'CARD LINKED' : 'INSERT COIN'}
                </span>
              </div>

              <div className="absolute inset-x-0 bottom-0 p-2 sm:p-3 bg-gradient-to-t from-black/85 via-black/45 to-transparent flex items-end justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[9px] sm:text-[10px] font-mono tracking-widest text-[#22D3EE] truncate">
                    KAMEN RIDER MY-TH
                  </div>
                  <div
                    className="text-xs sm:text-sm font-bold text-white tracking-wide truncate"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    PIXEL RIDER CHRONICLE
                  </div>
                </div>
                <span className="px-2 py-1 rounded bg-[#D8FF00] text-[#08090D] text-[10px] font-bold tracking-wider whitespace-nowrap shrink-0 group-hover:bg-[#E8FF66] transition-colors">
                  {isAuthenticatedOrGuest ? 'PLAY' : 'LOGIN'}
                </span>
              </div>
            </button>
          </div>

          {/* 3. PROJECTING ARCADE CONTROL DECK (JOYSTICK + 6 BUTTONS) */}
          <div
            className="relative w-[106%] bg-gradient-to-b from-[#262B3A] via-[#1A1E2A] to-[#11141D] border-2 border-[#07080C] rounded-b-lg px-4 sm:px-6 py-2.5 sm:py-3 shadow-[0_12px_28px_rgba(0,0,0,0.85)] landscape-compact-title-deck"
            style={{
              transform: 'perspective(460px) rotateX(14deg)',
              transformOrigin: 'top center',
            }}
          >
            <div className="flex items-center justify-between gap-3">
              {/* Tactile Joystick */}
              <button
                type="button"
                aria-label="โยกคันโยกอาเคด"
                onClick={() => {
                  soundFx.tap();
                  setStickTilt((prev) => (prev === 'left' ? 'right' : 'left'));
                  window.setTimeout(() => setStickTilt('center'), 220);
                }}
                className="relative flex items-center justify-center w-14 h-11 cursor-pointer group"
              >
                {/* Dust Washer Base */}
                <span className="w-10 h-5 rounded-full bg-[#0A0C12] border border-white/15 shadow-inner" />
                {/* Shaft & Ball Top */}
                <span
                  className={`absolute -top-2.5 flex flex-col items-center transition-transform duration-150 ${
                    stickTilt === 'left'
                      ? '-rotate-18 -translate-x-1.5'
                      : stickTilt === 'right'
                        ? 'rotate-18 translate-x-1.5'
                        : 'group-hover:-rotate-6'
                  }`}
                >
                  <span className="w-6 h-6 rounded-full bg-gradient-to-br from-rose-400 via-red-600 to-rose-900 border border-black/60 shadow-[0_3px_8px_rgba(244,63,94,0.5)]" />
                  <span className="w-1.5 h-3.5 bg-gradient-to-r from-slate-300 to-slate-500 -mt-1" />
                </span>
              </button>

              {/* Center Start / Coin Indicator */}
              <div className="hidden sm:flex flex-col items-center">
                <div className="w-16 h-1.5 rounded-full bg-[#D8FF00]/70 mb-1" />
                <span className="text-[9px] font-mono tracking-widest text-slate-400">1P START</span>
              </div>

              {/* 6-Button Arcade Layout */}
              <div className="grid grid-cols-3 gap-x-2.5 gap-y-1.5">
                {[
                  { color: 'from-[#E7FF52] to-[#9EBA00]', glow: 'rgba(216,255,0,0.45)', label: 'A' },
                  { color: 'from-cyan-300 to-cyan-600', glow: 'rgba(34,211,238,0.45)', label: 'B' },
                  { color: 'from-rose-400 to-rose-700', glow: 'rgba(244,63,94,0.45)', label: 'C' },
                  { color: 'from-amber-300 to-amber-600', glow: 'rgba(245,158,11,0.4)', label: 'X' },
                  { color: 'from-violet-400 to-purple-700', glow: 'rgba(168,85,247,0.4)', label: 'Y' },
                  { color: 'from-emerald-300 to-emerald-600', glow: 'rgba(16,185,129,0.4)', label: 'Z' },
                ].map((btn, idx) => (
                  <button
                    key={btn.label}
                    type="button"
                    aria-label={`ปุ่มอาเคด ${btn.label}`}
                    onClick={() => handleArcadeButton(idx)}
                    className={`w-6 h-5 sm:w-7 sm:h-5 rounded-full bg-gradient-to-b ${btn.color} border-2 border-[#08090D] transition-transform duration-100 cursor-pointer ${
                      pressedBtn === idx ? 'translate-y-0.5 scale-95' : 'hover:brightness-110'
                    }`}
                    style={{
                      boxShadow:
                        pressedBtn === idx
                          ? `0 0 8px ${btn.glow}`
                          : `0 3px 0 #07080C, 0 0 10px ${btn.glow}`,
                    }}
                  />
                ))}
              </div>
            </div>
          </div>

          {/* 4. LOWER CABINET BODY & COIN DOOR */}
          <div className="relative w-[94%] bg-gradient-to-b from-[#10131C] to-[#080A0F] border-x-2 border-b-2 border-[#06070A] rounded-b-xl px-4 py-2.5 sm:py-3.5 shadow-[0_20px_50px_rgba(0,0,0,0.95)] flex items-center justify-between gap-3 landscape-compact-title-coin">
            {/* Twin Glowing Coin Slots */}
            <div className="flex items-center gap-2">
              <div className="w-7 h-9 rounded bg-[#0A0C12] border border-white/12 flex flex-col items-center justify-center gap-1">
                <span className="w-3.5 h-1.5 rounded-xs bg-amber-500/80 shadow-[0_0_6px_rgba(245,158,11,0.8)]" />
                <span className="w-1 h-2.5 bg-black border border-white/15" />
              </div>
              <div className="w-7 h-9 rounded bg-[#0A0C12] border border-white/12 flex flex-col items-center justify-center gap-1">
                <span className="w-3.5 h-1.5 rounded-xs bg-amber-500/80 shadow-[0_0_6px_rgba(245,158,11,0.8)]" />
                <span className="w-1 h-2.5 bg-black border border-white/15" />
              </div>
            </div>

            <div className="text-right">
              <div className="text-[10px] font-mono text-slate-400 tracking-wider">ARCADE UNIT 01</div>
              <div className="text-[11px] font-mono font-bold text-[#D8FF00]">
                {isAuthenticatedOrGuest ? 'CREDIT 99' : 'FREE PLAY · LOGIN'}
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* ZZZ Bottom Bar: Subtle Version (Left), Press to Play (Center), Circular Tools (Right) */}
      <footer className="fixed inset-x-0 bottom-0 z-20 px-6 pb-3.5 pb-safe flex items-end justify-between gap-3 pointer-events-none">
        {/* Bottom Left: Quick Account / Edition */}
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onOpenAuthModal();
            }}
            title="ตั้งค่าบัญชี / Login"
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            <LogIn className="w-4 h-4 text-[#D8FF00]" />
          </button>
          <span className="text-[11px] font-mono text-slate-400/90">
            VER 2.4 · ARCADE EDITION
          </span>
        </div>

        {/* Bottom Center: ZZZ "PRESS TO PLAY" Primary Trigger */}
        <div className="pointer-events-auto flex flex-col items-center gap-0.5 min-w-0">
          <button
            type="button"
            onClick={triggerPlayFlow}
            className="group relative overflow-hidden min-h-[44px] px-10 py-2 rounded-full bg-[#10131C]/90 hover:bg-[#D8FF00] text-white hover:text-[#08090D] border-2 border-[#D8FF00]/80 shadow-[0_0_26px_rgba(216,255,0,0.26)] backdrop-blur-md font-bold text-base tracking-[0.14em] transition-all duration-150 active:scale-95 cursor-pointer whitespace-nowrap"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            <span className="inline-flex items-center gap-2">
              <Play className="w-4 h-4 fill-current" />
              <span>{isAuthenticatedOrGuest ? 'PRESS TO PLAY' : 'LOGIN TO PLAY'}</span>
            </span>
          </button>
          <span className="text-[10.5px] font-mono text-slate-300/90 tracking-widest text-center">
            {isAuthenticatedOrGuest ? 'กดที่ตู้เกมหรือปุ่มเพื่อเริ่มเล่น' : 'เข้าสู่ระบบหรือเลือกเล่นแบบ Guest'}
          </span>
        </div>

        {/* Bottom Right: ZZZ Circular Action Dock */}
        <div className="pointer-events-auto relative flex items-center gap-2">
          {showServerInfo && (
            <div className="absolute bottom-12 right-0 w-60 rounded-2xl bg-[#151822]/95 border border-white/15 p-3 shadow-2xl backdrop-blur-md text-xs space-y-1.5">
              <div className="font-bold text-white">สถานะการบันทึกข้อมูล</div>
              <div className="text-slate-300 leading-relaxed">
                {session.mode === 'FIREBASE'
                  ? syncStatus === 'SYNCED'
                    ? 'เชื่อมต่อ Firebase Firestore แล้ว บันทึกข้อมูลอัตโนมัติ'
                    : session.emailVerified
                      ? 'กำลังเตรียมการซิงค์คลาวด์ Firebase'
                      : 'รอยืนยันอีเมลเพื่อเปิดซิงค์คลาวด์ (บันทึกในเครื่องอยู่)'
                  : 'กำลังใช้บันทึกในเครื่อง (Local Save) คุณสามารถเชื่อมบัญชี Google ได้ทุกเมื่อ'}
              </div>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setShowServerInfo((v) => !v);
            }}
            aria-label="ข้อมูลการซิงค์เซฟ"
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            <Info className="w-4 h-4 text-cyan-300" />
          </button>

          <button
            type="button"
            onClick={() => {
              onToggleSound();
            }}
            aria-label={soundEnabled ? 'ปิดเสียง' : 'เปิดเสียง'}
            title={soundEnabled ? 'ปิดเสียงทั้งหมด' : 'เปิดเสียงทั้งหมด'}
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            {soundEnabled ? (
              <Volume2 className="w-4 h-4 text-[#D8FF00]" />
            ) : (
              <VolumeX className="w-4 h-4 text-slate-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onOpenGraphicsSettings();
            }}
            aria-label="ตั้งค่ากราฟิก"
            title="ตั้งค่ากราฟิกและความลื่นไหล"
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            <MonitorSmartphone className="w-4 h-4 text-sky-300" />
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onOpenSoundSettings();
            }}
            aria-label="ตั้งค่าเสียง"
            title="ตั้งค่าเสียง (Sound Settings)"
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            <SlidersHorizontal className="w-4 h-4 text-amber-300" />
          </button>

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onOpenAuthModal();
            }}
            aria-label="จัดการบัญชี"
            className="h-9 w-9 rounded-full bg-[#12151E]/85 hover:bg-[#1E2332] border border-white/15 text-slate-200 flex items-center justify-center backdrop-blur-md transition-colors cursor-pointer shadow-lg"
          >
            <UserIcon className="w-4 h-4 text-white" />
          </button>
        </div>
      </footer>
    </div>
  );
};
