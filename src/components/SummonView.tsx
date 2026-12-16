import React, { useEffect, useState } from 'react';
import { FastForward, History, ShieldCheck, Sparkles, Star, Ticket, Users, X } from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { MYTHIC_EVENT_ASSETS } from '../data/mythicEventData';
import {
  CharacterDefinition,
  PlayerSaveState,
  Rarity,
  TutorialStep,
  WishBannerId,
} from '../types/game';
import {
  DEFAULT_GACHA_RATES,
  RARITY_COLORS,
  WISH_BANNERS,
  WishResultItem,
} from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { PixelSprite } from './PixelSprite';

interface SummonViewProps {
  save: PlayerSaveState;
  initialBannerId?: WishBannerId;
  tutorialStep?: TutorialStep;
  onSummon: (count: 1 | 10, bannerId: WishBannerId) => WishResultItem[] | null;
  onExchangeStarglitter: () => void;
  onGoToTeam?: () => void;
}

const RARITY_RANK: Record<Rarity, number> = {
  R: 1,
  SR: 2,
  SSR: 3,
  UR: 4,
  SECRET: 5,
};

const STAR_LABEL: Record<Rarity, string> = {
  SECRET: '★★★★★★',
  UR: '★★★★★',
  SSR: '★★★★',
  SR: '★★★★',
  R: '★★★',
};

const METEOR_THEME: Record<Rarity, { core: string; trail: string; flash: string; text: string; title: string }> = {
  SECRET: {
    core: 'bg-gradient-to-br from-fuchsia-200 via-rose-500 to-black border-fuchsia-200 shadow-[0_0_65px_rgba(232,121,249,0.95)]',
    trail: 'from-fuchsia-300/90 via-rose-500/50 to-transparent',
    flash: 'bg-fuchsia-400/60',
    text: 'text-fuchsia-200',
    title: '✦ SECRET SINGULARITY!',
  },
  UR: {
    core: 'bg-gradient-to-br from-yellow-200 via-amber-400 to-orange-500 border-yellow-100 shadow-[0_0_55px_rgba(251,191,36,0.95)]',
    trail: 'from-yellow-200/90 via-amber-400/50 to-transparent',
    flash: 'bg-amber-300/60',
    text: 'text-amber-300',
    title: '★★★★★ GOLDEN WISH!',
  },
  SSR: {
    core: 'bg-gradient-to-br from-fuchsia-200 via-purple-500 to-indigo-600 border-purple-200 shadow-[0_0_45px_rgba(192,132,252,0.9)]',
    trail: 'from-fuchsia-300/90 via-purple-500/45 to-transparent',
    flash: 'bg-purple-400/50',
    text: 'text-violet-300',
    title: '★★★★ PURPLE COMET!',
  },
  SR: {
    core: 'bg-gradient-to-br from-fuchsia-200 via-purple-500 to-indigo-600 border-purple-200 shadow-[0_0_45px_rgba(192,132,252,0.85)]',
    trail: 'from-fuchsia-300/90 via-purple-500/45 to-transparent',
    flash: 'bg-purple-400/45',
    text: 'text-violet-300',
    title: '★★★★ PURPLE COMET!',
  },
  R: {
    core: 'bg-gradient-to-br from-sky-100 via-sky-400 to-blue-600 border-sky-200 shadow-[0_0_32px_rgba(56,189,248,0.8)]',
    trail: 'from-sky-200/80 via-blue-400/35 to-transparent',
    flash: 'bg-sky-300/35',
    text: 'text-sky-300',
    title: '★★★ SHOOTING STAR',
  },
};

export const SummonView: React.FC<SummonViewProps> = ({
  save,
  initialBannerId = 'MYTHIC',
  tutorialStep,
  onSummon,
  onExchangeStarglitter,
  onGoToTeam,
}) => {
  const [bannerId, setBannerId] = useState<WishBannerId>(initialBannerId);
  const [lastResults, setLastResults] = useState<WishResultItem[] | null>(null);
  const [summonPhase, setSummonPhase] = useState<'METEOR' | 'REVEAL' | null>(null);
  const [revealedCount, setRevealedCount] = useState(0);

  useEffect(() => {
    setBannerId(initialBannerId);
  }, [initialBannerId]);

  const banner = WISH_BANNERS[bannerId] || WISH_BANNERS.MYTHIC;
  const isEventBanner = banner.type === 'EVENT';
  const isMythicBanner = bannerId === 'MYTHIC';
  const mythicTickets = save.mythicEvent?.summonTickets || 0;

  const featuredUrChars: CharacterDefinition[] = (
    banner.featuredUrIds?.length
      ? banner.featuredUrIds
      : banner.featuredUrId
        ? [banner.featuredUrId]
        : []
  )
    .map((id) => CHARACTER_MAP[id])
    .filter((c): c is CharacterDefinition => Boolean(c));

  const featuredChar: CharacterDefinition =
    featuredUrChars[0] ||
    (banner.featuredUrId ? CHARACTER_MAP[banner.featuredUrId] : undefined) ||
    CHARACTER_MAP['PR-001'] ||
    CHARACTERS[0];

  const featured4Chars: CharacterDefinition[] = (banner.featured4Ids || [])
    .map((id) => CHARACTER_MAP[id])
    .filter((c): c is CharacterDefinition => Boolean(c));

  const pity5 = isEventBanner ? save.eventPity5 : save.standardPity5;
  const pity4 = isEventBanner ? save.eventPity4 : save.standardPity4;
  const isSoftPity5 = pity5 >= 74;

  // Phase 1 -> Phase 2 meteor timing
  useEffect(() => {
    if (summonPhase !== 'METEOR' || !lastResults) return;
    const timer = window.setTimeout(() => {
      const hasHigh = lastResults.some((r) => r.char.rarity === 'SSR' || r.char.rarity === 'UR');
      soundFx.summon(hasHigh);
      setRevealedCount(1);
      setSummonPhase('REVEAL');
    }, 1080);
    return () => window.clearTimeout(timer);
  }, [summonPhase, lastResults]);

  // Sequential card reveal
  useEffect(() => {
    if (summonPhase !== 'REVEAL' || !lastResults) return;
    if (revealedCount >= lastResults.length) return;
    const timer = window.setTimeout(() => {
      const item = lastResults[revealedCount];
      if (item && (item.char.rarity === 'UR' || item.char.rarity === 'SSR')) {
        soundFx.buff();
      } else {
        soundFx.tap();
      }
      setRevealedCount((c) => Math.min(lastResults.length, c + 1));
    }, 145);
    return () => window.clearTimeout(timer);
  }, [summonPhase, revealedCount, lastResults]);

  const canPull = (count: 1 | 10) => {
    const cost = count === 1 ? 160 : 1600;
    if (isMythicBanner && mythicTickets >= count) return true;
    return save.gems >= cost;
  };

  const handleWish = (count: 1 | 10) => {
    if (!canPull(count)) return;
    const pulled = onSummon(count, bannerId);
    if (!pulled) return;
    soundFx.skill();
    setLastResults(pulled);
    setRevealedCount(0);
    setSummonPhase('METEOR');
  };

  const highestRarity: Rarity = lastResults
    ? lastResults.reduce<Rarity>(
        (best, item) => (RARITY_RANK[item.char.rarity] > RARITY_RANK[best] ? item.char.rarity : best),
        'R'
      )
    : 'R';

  const meteorTheme = METEOR_THEME[highestRarity];

  return (
    <div className="space-y-4">
      {/* Event Notification Banner inside SUMMON */}
      <div className="bg-gradient-to-r from-[#2D0E26] via-[#1C123A] to-[#2B1708] border-2 border-amber-400/90 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shadow-[0_0_24px_rgba(245,158,11,0.22)]">
        <div className="flex items-start gap-2.5 min-w-0">
          <div className="w-9 h-9 bg-gradient-to-br from-amber-400 to-rose-500 text-[#090A0F] flex items-center justify-center shrink-0 border border-yellow-200">
            <Sparkles className="w-5 h-5 animate-pulse" />
          </div>
          <div className="space-y-0.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-1.5 py-0.5 bg-rose-600 text-white font-mono text-[10px] font-black tracking-wider">
                EVENT NOTICE
              </span>
              <span className="text-xs sm:text-sm font-bold text-amber-300">
                ตู้กาชาอีเวนต์ &amp; ยุคเรวะ ย้ายมาอยู่ที่นี่แล้ว!
              </span>
            </div>
            <p className="text-[11px] sm:text-xs text-slate-200 leading-snug">
              พบกับ <strong className="text-amber-300">RID, Mao (MY-TH)</strong> และ{' '}
              <strong className="text-cyan-300">7 ไรเดอร์ยุคเรวะ (Zero-One, Saber, Revi, Geats, Gotchard, Gavv, My-th)</strong>{' '}
              เฉพาะตู้ <strong className="text-rose-300">MYTHIC &amp; REIWA</strong> เท่านั้น (ใช้ Event Ticket หรือ Gems สุ่มได้ทันที!)
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!isMythicBanner && (
            <button
              onClick={() => {
                soundFx.sparkle();
                setBannerId('MYTHIC');
              }}
              className="min-h-[38px] px-3 bg-gradient-to-r from-amber-400 to-rose-500 hover:brightness-110 text-[#090A0F] font-black text-xs pixel-btn cursor-pointer whitespace-nowrap"
            >
              เปิดตู้อีเวนต์ &amp; เรวะ →
            </button>
          )}
          {mythicTickets > 0 && (
            <div className="bg-[#0B0D14] border border-pink-400/70 px-2.5 py-1.5 text-xs font-mono font-bold text-pink-300 inline-flex items-center gap-1.5">
              <Ticket className="w-3.5 h-3.5 text-pink-400" />
              <span>{mythicTickets} ตั๋วอีเวนต์</span>
            </div>
          )}
        </div>
      </div>

      {/* Tutorial Prompt Banner when player has 0 heroes */}
      {tutorialStep === 'NEED_SUMMON' && (
        <div className="bg-gradient-to-r from-amber-950/90 via-[#1E1A3B] to-amber-950/90 border-2 border-amber-400 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div
              className="text-xs sm:text-sm font-bold text-amber-300 tracking-wide"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              TUTORIAL STEP 1/2 · GENSHIN WISH SYSTEM
            </div>
            <p className="text-xs text-slate-200">
              ใช้ Gems เริ่มต้น <strong className="text-amber-300 font-mono">1,800 GEM</strong> กด{' '}
              <strong className="text-white">Wish x10 (1,600 GEM)</strong> การันตี 4★ (SR/SSR) ทันที!
            </p>
          </div>
          <button
            disabled={!canPull(10)}
            onClick={() => handleWish(10)}
            className="min-h-[44px] px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#090A0F] font-bold text-xs pixel-btn cursor-pointer whitespace-nowrap"
          >
            Wish x10 ทันที (1,600 GEM)
          </button>
        </div>
      )}

      {/* Main Wish Altar + Genshin Rules */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-[#131620] border-2 border-[#B5892E] p-4 sm:p-5 flex flex-col justify-between gap-4">
          {/* Top Row: 4 Banner Tabs + Currencies */}
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-1.5 bg-[#0D0F16] p-1 border border-[#282F42]">
              {(['MYTHIC', 'EVENT_1', 'EVENT_2', 'STANDARD'] as WishBannerId[]).map((id) => {
                const active = bannerId === id;
                return (
                  <button
                    key={id}
                    onClick={() => {
                      soundFx.tap();
                      setBannerId(id);
                    }}
                    className={`relative min-h-[38px] px-3 text-xs font-bold cursor-pointer whitespace-nowrap transition-colors inline-flex items-center gap-1.5 ${
                      active
                        ? id === 'MYTHIC'
                          ? 'bg-gradient-to-r from-amber-400 via-rose-500 to-fuchsia-600 text-white font-black shadow-lg'
                          : 'bg-amber-500 text-[#0B0C10]'
                        : id === 'MYTHIC'
                          ? 'bg-rose-950/70 text-amber-300 border border-amber-400/70 hover:bg-rose-900/80'
                          : 'text-slate-300 hover:bg-[#1A2032]'
                    }`}
                  >
                    <span>
                      {id === 'MYTHIC'
                        ? '✦ EVENT: MY-TH & REIWA'
                        : id === 'EVENT_1'
                          ? 'Event I: Kuuga'
                          : id === 'EVENT_2'
                            ? 'Event II: Agito'
                            : 'Standard Wish'}
                    </span>
                    {id === 'MYTHIC' && (
                      <span className="px-1 py-0.5 bg-amber-300 text-[#090A0F] font-mono text-[9px] font-black leading-none">
                        10 NEW
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="bg-[#0B0D14] border border-pink-500/40 px-2.5 py-1 font-mono tabular-nums text-pink-300 inline-flex items-center gap-1">
                <Ticket className="w-3.5 h-3.5 text-pink-400" />
                <span>{mythicTickets}</span>
              </span>
              <span className="bg-[#0B0D14] border border-[#2B334B] px-2.5 py-1 font-mono tabular-nums text-sky-300">
                {save.gems.toLocaleString()} GEM
              </span>
              <button
                disabled={save.starglitter < 5}
                onClick={() => {
                  soundFx.buff();
                  onExchangeStarglitter();
                }}
                title="Masterless Starglitter: แลก 5 ✦ เป็น 160 Gems"
                className="min-h-[34px] px-2.5 py-1 bg-[#1B1836] hover:bg-[#27224C] disabled:opacity-55 border border-amber-500/50 text-amber-200 font-mono tabular-nums text-xs cursor-pointer whitespace-nowrap"
              >
                ✦ {save.starglitter} {save.starglitter >= 5 ? '(แลก 5✦ → 160)' : ''}
              </button>
            </div>
          </div>

          {/* MYTHIC Banner Artwork Strip */}
          {isMythicBanner && (
            <div className="relative rounded overflow-hidden border border-amber-400/60 bg-[#0B0D14]">
              <img
                src={MYTHIC_EVENT_ASSETS.gachaBanner}
                alt="My-th & Reiwa Event Wish Banner"
                className="w-full h-32 sm:h-40 object-cover object-[50%_24%] opacity-90"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0B0D14]/90 via-[#0B0D14]/45 to-transparent flex items-center p-3 sm:p-4">
                <div className="space-y-1 max-w-md">
                  <div className="inline-flex items-center gap-1.5 px-2 py-0.5 bg-rose-600/90 text-white font-mono text-[10px] font-black">
                    LIMITED EVENT · 3 MY-TH + 7 REIWA RIDERS
                  </div>
                  <div className="text-sm sm:text-base font-black text-amber-200 drop-shadow">
                    สืบทอดพลังไรเดอร์ยุคเรวะ &amp; ตำนาน 12 จักรราศี!
                  </div>
                  <div className="text-[11px] text-slate-200 drop-shadow">
                    การันตีสุ่มตู้ Event นี้รับ <strong className="text-amber-300">+20 Mythic Tokens/ครั้ง</strong> เพื่อไปแลกของในร้านค้ากิจกรรมได้ด้วย!
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Genshin Banner Showcase */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center bg-[radial-gradient(circle_at_left,rgba(245,158,11,0.12),rgba(12,14,21,0.98))] border border-[#262C3D] p-4 sm:p-5">
            <div className="sm:col-span-4 flex flex-col items-center justify-center">
              <div className="text-[10px] font-mono font-bold text-amber-300 mb-1">
                {isEventBanner ? '★★★★★ RATE-UP 50/50' : '★★★★★ STANDARD POOL'}
              </div>
              {isMythicBanner && featuredUrChars.length > 1 ? (
                <div className="grid grid-cols-2 gap-1.5 w-full">
                  {featuredUrChars.map((ur) => (
                    <div
                      key={ur.id}
                      className="bg-[#111528] border border-amber-400/50 p-1.5 flex flex-col items-center text-center"
                    >
                      <PixelSprite
                        character={ur}
                        mode="FULL_BODY"
                        anim="VICTORY"
                        size={58}
                        customImageUrl={save.heroes[ur.id]?.customFullBodyImage}
                      />
                      <span className="text-[10px] font-bold text-amber-200 truncate w-full mt-0.5">
                        {ur.name}
                      </span>
                      <span className="text-[9px] font-mono text-rose-300">UR · {ur.element}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <PixelSprite
                  character={featuredChar}
                  mode="FULL_BODY"
                  anim="VICTORY"
                  size={128}
                  customImageUrl={save.heroes[featuredChar.id]?.customFullBodyImage}
                />
              )}
            </div>

            <div className="sm:col-span-8 space-y-2.5">
              <div className="text-xs text-amber-400 font-semibold">{banner.subtitle}</div>
              <h1 className="text-xl sm:text-2xl font-bold text-[#F1EDE4]" style={{ fontFamily: 'var(--font-display)' }}>
                {banner.title.toUpperCase()}
              </h1>

              {isEventBanner && featured4Chars.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="text-[11px] text-slate-300">
                    <span className="text-violet-300 font-semibold">
                      {isMythicBanner
                        ? '★★★★ Featured Reiwa & My-th Rate-Up (SSR / SR):'
                        : '★★★★ Featured 4-Star Rate-Up:'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {featured4Chars.map((c) => (
                      <div
                        key={c.id}
                        className={`flex items-center gap-1.5 px-2 py-1 text-[11px] border ${
                          c.isLimited ? 'bg-[#1D162E] border-teal-400/70' : 'bg-[#151A2A] border-violet-500/40'
                        }`}
                      >
                        <PixelSprite character={c} mode="FULL_BODY" anim="IDLE" size={26} />
                        <span className="font-bold text-[#F1EDE4]">{c.name}</span>
                        <span className={`font-mono text-[10px] ${RARITY_COLORS[c.rarity].text}`}>{c.rarity}</span>
                        {c.isLimited && (
                          <span className="px-1 py-0.5 bg-teal-400/20 border border-teal-400/60 text-teal-200 font-mono text-[9px] font-bold">
                            {c.id.startsWith('PR-R') ? 'REIWA' : 'EVENT'}
                          </span>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="text-xs text-slate-300 leading-relaxed">
                  ตู้อธิษฐานมาตรฐาน รวม Kamen Rider พื้นฐานทั้งหมด พร้อมระบบ Pity 90 โรล (5★ UR) และ 10 โรล (4★ SR/SSR) แบบ Genshin Impact
                </p>
              )}

              {/* Live Genshin Pity & Guarantee Readout */}
              <div className="pt-2 border-t border-[#242A3E] grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs font-mono tabular-nums">
                <div className="bg-[#0B0D14] border border-[#23293B] px-2.5 py-1.5">
                  <div className="text-[10px] text-slate-400">5★ (UR) PITY</div>
                  <div className={isSoftPity5 ? 'text-amber-300 font-bold' : 'text-rose-300 font-bold'}>
                    {pity5} / 90 {isSoftPity5 ? '· SOFT!' : ''}
                  </div>
                </div>

                <div className="bg-[#0B0D14] border border-[#23293B] px-2.5 py-1.5">
                  <div className="text-[10px] text-slate-400">4★ (SR/SSR) PITY</div>
                  <div className="text-violet-300 font-bold">{pity4} / 10</div>
                </div>

                {isEventBanner ? (
                  <div
                    className={`col-span-2 sm:col-span-1 border px-2.5 py-1.5 ${
                      save.eventGuaranteed5
                        ? 'bg-emerald-950/50 border-emerald-500/70'
                        : 'bg-[#0B0D14] border-[#23293B]'
                    }`}
                  >
                    <div className="text-[10px] text-slate-400">5★ RATE-UP</div>
                    <div
                      className={`font-bold flex items-center gap-1 ${
                        save.eventGuaranteed5 ? 'text-emerald-300' : 'text-amber-300'
                      }`}
                    >
                      {save.eventGuaranteed5 && <ShieldCheck className="w-3.5 h-3.5 shrink-0" />}
                      <span>{save.eventGuaranteed5 ? 'GUARANTEED!' : '50 / 50'}</span>
                    </div>
                  </div>
                ) : (
                  <div className="col-span-2 sm:col-span-1 bg-[#0B0D14] border border-[#23293B] px-2.5 py-1.5">
                    <div className="text-[10px] text-slate-400">SOFT PITY</div>
                    <div className="text-sky-300 font-bold">PULL 74+</div>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Wish x1 / x10 Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              disabled={!canPull(1)}
              onClick={() => handleWish(1)}
              className="min-h-[50px] px-5 py-3 bg-[#1A2030] hover:bg-[#242D42] disabled:opacity-45 text-[#F1EDE4] pixel-btn font-semibold text-sm flex items-center justify-between cursor-pointer"
            >
              <span className="inline-flex items-center gap-2">
                <Star className="w-4 h-4 text-sky-300" />
                <span>Wish ×1</span>
              </span>
              <span className="font-mono tabular-nums text-sky-300">
                {isMythicBanner && mythicTickets >= 1 ? '1 Event Ticket' : '160 Gems'}
              </span>
            </button>

            <button
              disabled={!canPull(10)}
              onClick={() => handleWish(10)}
              className={`min-h-[50px] px-5 py-3 bg-gradient-to-r from-amber-400 to-amber-500 hover:brightness-105 disabled:opacity-45 text-[#0B0C10] pixel-btn font-bold text-sm flex items-center justify-between cursor-pointer ${
                tutorialStep === 'NEED_SUMMON' ? 'ring-2 ring-yellow-200 animate-pulse' : ''
              }`}
            >
              <span className="inline-flex items-center gap-2">
                <Sparkles className="w-4 h-4" />
                <span>Wish ×10 (การันตี 4★+)</span>
              </span>
              <span className="font-mono tabular-nums">
                {isMythicBanner && mythicTickets >= 10 ? '10 Event Tickets' : '1,600 Gems'}
              </span>
            </button>
          </div>
        </div>

        {/* Right: Official Wish Drop Rates & Pity Rules */}
        <div className="lg:col-span-4 bg-[#131620] border border-[#2A3042] p-4 sm:p-5 space-y-3.5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-amber-300 inline-flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" />
              <span>กติกา &amp; อัตราการันตีกาชา</span>
            </h2>
          </div>

          <ul className="text-[11px] text-slate-300 space-y-1.5 bg-[#0C0F17] border border-[#22283A] p-3 leading-relaxed">
            <li>• <strong className="text-amber-300">5★ (UR):</strong> โอกาสฐาน 0.6% · <strong>Soft Pity โรล 74+</strong> (+6%/ครั้ง) · การันตี <strong>90 โรล</strong></li>
            <li>• <strong className="text-emerald-300">ระบบ 50/50:</strong> ตู้ Event ลุ้นตัวหน้าตู้ 50% หากหลุดเรต ตัว UR ถัดไป<strong>การันตีหน้าตู้ 100%</strong> (Pity นับร่วมกันทุกตู้ Event)</li>
            <li>• <strong className="text-violet-300">4★ (SSR/SR):</strong> รวม 5.1% · การันตีทุก <strong>10 โรล</strong> พร้อม 50/50 หน้าตู้</li>
            <li>• <strong className="text-pink-300">My-th &amp; Reiwa Event:</strong> ใช้ Event Ticket สุ่มฟรีได้ + สุ่มทุกครั้งรับ <strong>+20 Tokens</strong> สำหรับร้านค้ากิจกรรม!</li>
            <li>• <strong className="text-sky-300">Starglitter (✦):</strong> สุ่มได้ SR+ รับ ✦ ไปแลก Gem เพิ่มได้</li>
          </ul>

          <div className="grid grid-cols-2 gap-2 text-xs">
            {(['UR', 'SSR', 'SR', 'R'] as const).map((rarity) => (
              <div key={rarity} className="flex items-center justify-between bg-[#0D0F16] border border-[#242938] px-3 py-2">
                <span className={`font-mono font-bold ${RARITY_COLORS[rarity].text}`}>{rarity}</span>
                <span className="font-mono tabular-nums text-[#F1EDE4] font-bold">
                  {DEFAULT_GACHA_RATES[rarity]}%
                </span>
              </div>
            ))}
          </div>

          <div className="bg-[#0B0D14] border border-[#22283A] px-3 py-2.5 text-[11px] text-slate-400">
            ไรเดอร์ยุคเรวะทั้ง 7 (Zero-One, Saber, Revi, Geats, Gotchard, Gavv, My-th) และทีม MY-TH (RID, Mao) อยู่ครบในตู้ EVENT: MY-TH &amp; REIWA
          </div>
        </div>
      </section>

      {/* Last Wish Results Showcase */}
      {lastResults && summonPhase === null && (
        <section className="bg-[#131620] border-2 border-amber-500/80 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-amber-300" style={{ fontFamily: 'var(--font-display)' }}>
              LAST WISH RESULTS
            </h2>
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  soundFx.tap();
                  setRevealedCount(lastResults.length);
                  setSummonPhase('REVEAL');
                }}
                className="min-h-[34px] px-3 bg-[#1E2438] text-amber-300 border border-[#38415A] text-xs cursor-pointer"
              >
                เปิดหน้าต่างผลลัพธ์อีกครั้ง
              </button>
              {tutorialStep === 'NEED_TEAM' && onGoToTeam && (
                <button
                  onClick={() => {
                    soundFx.tap();
                    onGoToTeam();
                  }}
                  className="min-h-[34px] px-3 bg-emerald-500 text-[#090A0F] font-bold text-xs pixel-btn cursor-pointer"
                >
                  ไปจัดทีม (TEAM) →
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            {lastResults.map((item, idx) => {
              const rc = RARITY_COLORS[item.char.rarity];
              return (
                <div
                  key={`${item.char.id}-${idx}`}
                  className={`p-3 border ${rc.border} bg-[#0D1018] flex flex-col items-center text-center`}
                >
                  <div className="w-full flex items-center justify-between text-[10px]">
                    <span className={`font-mono font-bold ${rc.text}`}>{item.char.rarity}</span>
                    <span className={item.isNew ? 'text-emerald-300 font-semibold' : 'text-amber-300 font-mono'}>
                      {item.isNew ? 'NEW' : `+${item.shardsGained}`}
                    </span>
                  </div>
                  <div className="my-1.5">
                    <PixelSprite
                      character={item.char}
                      mode="FULL_BODY"
                      anim="VICTORY"
                      size={74}
                      customImageUrl={save.heroes[item.char.id]?.customFullBodyImage}
                    />
                  </div>
                  <div className="text-xs font-bold text-[#F1EDE4] truncate w-full">{item.char.name}</div>
                  <div className="text-[10px] font-mono text-slate-400">
                    {STAR_LABEL[item.char.rarity]}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Wish History */}
      <section className="bg-[#131620] border border-[#272D3D] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-[#F1EDE4] inline-flex items-center gap-2">
            <History className="w-4 h-4 text-amber-400" />
            <span>Wish History</span>
          </h3>
          <span className="text-xs font-mono text-slate-400">{save.summonHistory.length} records</span>
        </div>

        {save.summonHistory.length === 0 ? (
          <div className="text-xs text-slate-400 py-4 text-center">ยังไม่มีประวัติการอธิษฐาน</div>
        ) : (
          <div className="max-h-52 overflow-y-auto divide-y divide-[#222736] text-xs">
            {save.summonHistory.slice(0, 40).map((entry) => (
              <div key={entry.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className={`font-mono font-bold mr-2 ${RARITY_COLORS[entry.rarity].text}`}>
                    [{entry.rarity}]
                  </span>
                  <span className="text-[#F1EDE4] font-medium">{entry.charName}</span>
                  <span className="text-slate-400 ml-2">· {entry.bannerName}</span>
                  {entry.pityOutcome && entry.pityOutcome !== 'STANDARD' && (
                    <span
                      className={`ml-2 text-[10px] font-mono px-1.5 py-0.5 border ${
                        entry.pityOutcome === 'LOST_50_50'
                          ? 'border-rose-500/60 text-rose-300'
                          : 'border-emerald-500/60 text-emerald-300'
                      }`}
                    >
                      {entry.pityOutcome === 'GUARANTEED'
                        ? 'GUARANTEED'
                        : entry.pityOutcome === 'WON_50_50'
                          ? 'WON 50/50'
                          : '50/50 LOST'}
                    </span>
                  )}
                </div>
                <div className="font-mono text-slate-400">
                  {entry.isNew ? 'NEW UNLOCK' : `Dup (+${entry.shardsGained} Shards)`}
                  {entry.starglitterGained ? ` · +${entry.starglitterGained}✦` : ''}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* GENSHIN SHOOTING STAR WISH MODAL */}
      {summonPhase && lastResults && (
        <div className="fixed inset-0 z-50 bg-black/90 backdrop-blur-sm flex items-center justify-center p-2 sm:p-5">
          <div className="w-full max-w-4xl bg-[#0B0E1A] pixel-frame-gold overflow-hidden flex flex-col max-h-[96dvh]">
            <div className="px-4 sm:px-5 py-3 bg-[#15182E] border-b-2 border-[#090A0F] flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Star className={`w-4 h-4 ${meteorTheme.text}`} />
                <span
                  className="text-sm sm:text-base font-bold text-amber-300 tracking-wider"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {summonPhase === 'METEOR' ? 'CELESTIAL WISH' : 'WISH COMPLETE'}
                </span>
              </div>

              {summonPhase === 'METEOR' ? (
                <button
                  onClick={() => {
                    soundFx.tap();
                    setRevealedCount(lastResults.length);
                    setSummonPhase('REVEAL');
                  }}
                  className="min-h-[36px] px-3 bg-[#262C44] text-slate-200 text-xs font-bold pixel-btn inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>SKIP</span>
                </button>
              ) : (
                <button
                  onClick={() => {
                    soundFx.tap();
                    setSummonPhase(null);
                  }}
                  className="min-h-[36px] px-3 bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold pixel-btn inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>ปิด</span>
                </button>
              )}
            </div>

            {/* Phase 1: Genshin Shooting Star Meteor */}
            {summonPhase === 'METEOR' && (
              <div className="relative h-52 sm:h-72 md:h-88 overflow-hidden flex flex-col items-center justify-center bg-[radial-gradient(ellipse_at_top,#1D254F_0%,#090C18_70%,#05060C_100%)]">
                {/* Starfield */}
                <div className="absolute inset-0 opacity-60 pointer-events-none">
                  <div className="absolute top-8 left-12 w-1 h-1 bg-white" />
                  <div className="absolute top-16 right-20 w-1.5 h-1.5 bg-amber-200" />
                  <div className="absolute top-28 left-1/4 w-1 h-1 bg-sky-200" />
                  <div className="absolute bottom-20 right-1/3 w-1.5 h-1.5 bg-white" />
                  <div className="absolute bottom-14 left-24 w-1 h-1 bg-violet-200" />
                </div>

                {/* Sky Impact Flash */}
                <div className={`absolute inset-0 pointer-events-none animate-wish-flash ${meteorTheme.flash}`} />

                {/* Shooting Star Meteor */}
                <div className="relative animate-wish-meteor flex items-center justify-center">
                  <div
                    className={`absolute -top-24 -right-24 w-48 h-3 -rotate-45 bg-gradient-to-l ${meteorTheme.trail} blur-[1px]`}
                  />
                  <div className={`w-14 h-14 border-4 ${meteorTheme.core} flex items-center justify-center rotate-45`}>
                    <Sparkles className="w-7 h-7 text-white -rotate-45" />
                  </div>
                </div>

                <div
                  className={`relative z-10 mt-10 text-base sm:text-xl font-bold tracking-widest ${meteorTheme.text}`}
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {meteorTheme.title}
                </div>
              </div>
            )}

            {/* Phase 2: Sequential Reveal */}
            {summonPhase === 'REVEAL' && (
              <div className="flex-1 overflow-y-auto p-2.5 sm:p-5 space-y-3 sm:space-y-5">
                <div
                  className={`grid gap-2 sm:gap-3 ${
                    lastResults.length === 1
                      ? 'grid-cols-1 max-w-xs mx-auto'
                      : 'grid-cols-2 sm:grid-cols-5'
                  }`}
                >
                  {lastResults.map((item, idx) => {
                    const isRevealed = idx < revealedCount;
                    const rc = RARITY_COLORS[item.char.rarity];
                    const isHigh = item.char.rarity === 'UR' || item.char.rarity === 'SSR';

                    if (!isRevealed) {
                      return (
                        <div
                          key={`hidden-${idx}`}
                          className="min-h-[136px] sm:min-h-[176px] border-2 border-[#313A55] bg-[#141827] flex flex-col items-center justify-center p-2.5 sm:p-3"
                        >
                          <Star className="w-6 h-6 text-slate-500 animate-pulse" />
                          <span className="text-[10px] font-mono text-slate-500 mt-2">WISHING...</span>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={`reveal-${item.char.id}-${idx}`}
                        className={`animate-summon-card min-h-[136px] sm:min-h-[176px] p-2.5 sm:p-3 border-2 ${rc.border} ${
                          isHigh
                            ? 'bg-gradient-to-b from-[#241B38] to-[#0D101B] shadow-[0_0_20px_rgba(251,191,36,0.35)]'
                            : 'bg-[#0D1018]'
                        } flex flex-col items-center justify-between text-center`}
                      >
                        <div className="w-full flex items-center justify-between text-[10px]">
                          <span className={`font-mono font-bold ${rc.text}`}>{item.char.rarity}</span>
                          <span
                            className={`font-mono font-bold ${
                              item.isNew ? 'text-emerald-300' : 'text-amber-300'
                            }`}
                          >
                            {item.isNew ? 'NEW!' : `+${item.shardsGained}`}
                          </span>
                        </div>

                        <div className="my-1">
                          <PixelSprite
                            character={item.char}
                            mode="FULL_BODY"
                            anim="VICTORY"
                            size={lastResults.length === 1 ? 114 : 80}
                            customImageUrl={save.heroes[item.char.id]?.customFullBodyImage}
                          />
                        </div>

                        <div className="w-full space-y-0.5">
                          <div className="text-xs font-bold text-[#F1EDE4] truncate flex items-center justify-center gap-1">
                            <span>{item.char.name}</span>
                            {item.char.isLimited && (
                              <span className="px-1 bg-teal-400/20 border border-teal-400/60 text-teal-200 font-mono text-[9px]">
                                LTD
                              </span>
                            )}
                          </div>
                          <div className={`text-[10px] font-mono ${rc.text}`}>
                            {STAR_LABEL[item.char.rarity]}
                            {item.starglitterGained ? ` · +${item.starglitterGained}✦` : ''}
                          </div>
                          {item.pityOutcome && item.pityOutcome !== 'STANDARD' && item.char.rarity === 'UR' && (
                            <div
                              className={`text-[9px] font-mono font-bold ${
                                item.pityOutcome === 'LOST_50_50' ? 'text-rose-300' : 'text-emerald-300'
                              }`}
                            >
                              {item.pityOutcome === 'GUARANTEED'
                                ? 'GUARANTEED 5★!'
                                : item.pityOutcome === 'WON_50_50'
                                  ? 'WON 50/50!'
                                  : '50/50 LOST · NEXT GUARANTEED'}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2 border-t border-[#23293D]">
                  {revealedCount < lastResults.length ? (
                    <button
                      onClick={() => {
                        soundFx.tap();
                        setRevealedCount(lastResults.length);
                      }}
                      className="min-h-[44px] px-5 py-2 bg-[#232A42] text-amber-300 text-xs font-bold pixel-btn cursor-pointer"
                    >
                      เปิดทั้งหมด (REVEAL ALL)
                    </button>
                  ) : (
                    <>
                      {tutorialStep === 'NEED_TEAM' && onGoToTeam && (
                        <button
                          onClick={() => {
                            soundFx.buff();
                            setSummonPhase(null);
                            onGoToTeam();
                          }}
                          className="min-h-[46px] px-6 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] font-bold text-sm pixel-btn inline-flex items-center gap-2 cursor-pointer"
                        >
                          <Users className="w-4 h-4" />
                          <span>ไปจัดทีมต่อสู้ (TEAM STEP 2/2) →</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          soundFx.tap();
                          setSummonPhase(null);
                        }}
                        className="min-h-[46px] px-5 py-2 bg-amber-500 hover:bg-amber-400 text-[#090A0F] font-bold text-sm pixel-btn cursor-pointer"
                      >
                        ตกลง
                      </button>
                    </>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
