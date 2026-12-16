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

  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [showHistoryModal, setShowHistoryModal] = useState(false);

  const bannerOptions: Array<{
    id: WishBannerId;
    title: string;
    tag: string;
    char: CharacterDefinition;
    badge?: string;
  }> = [
    {
      id: 'MYTHIC',
      title: 'My-th & Reiwa',
      tag: 'อีเวนต์พิเศษ',
      char: CHARACTER_MAP['PR-M01'] || featuredChar,
      badge: 'EVENT',
    },
    {
      id: 'EVENT_1',
      title: 'Kuuga',
      tag: 'Rate-Up I',
      char: CHARACTER_MAP['PR-001'] || CHARACTERS[0],
    },
    {
      id: 'EVENT_2',
      title: 'Agito',
      tag: 'Rate-Up II',
      char: CHARACTER_MAP['PR-002'] || CHARACTERS[1],
    },
    {
      id: 'STANDARD',
      title: 'อธิษฐานถาวร',
      tag: 'Standard',
      char: CHARACTER_MAP['PR-006'] || CHARACTERS[2],
    },
  ];

  return (
    <div className="h-full flex flex-col justify-between gap-3 sm:gap-4 min-h-0">
      {/* Main Horizontal Genshin Wish Layout: Left Banner Rail + Center Showcase */}
      <div className="flex-1 min-h-0 flex flex-col md:flex-row gap-3 sm:gap-5 items-stretch">
        {/* LEFT RAIL: Genshin-Style Vertical Banner Cards (Horizontal scroll on mobile) */}
        <nav
          aria-label="Wish Banners"
          className="flex md:flex-col gap-2 overflow-x-auto md:overflow-y-auto md:w-44 lg:w-48 shrink-0 no-scrollbar py-0.5"
        >
          {bannerOptions.map((opt) => {
            const active = bannerId === opt.id;
            return (
              <button
                key={opt.id}
                onClick={() => {
                  soundFx.tap();
                  setBannerId(opt.id);
                }}
                className={`relative shrink-0 md:w-full px-2.5 py-2 flex items-center gap-2.5 text-left transition-all cursor-pointer border-2 ${
                  active
                    ? 'bg-[#EDE5D4] text-[#222634] border-amber-300 shadow-[0_0_20px_rgba(250,204,21,0.35)] md:translate-x-1'
                    : 'bg-[#10162B]/80 hover:bg-[#192242]/90 text-slate-200 border-white/15 hover:border-amber-300/50'
                }`}
              >
                <div
                  className={`w-10 h-10 shrink-0 flex items-center justify-center border ${
                    active ? 'bg-[#1B2238] border-amber-500/60' : 'bg-[#090D1A] border-white/10'
                  }`}
                >
                  <PixelSprite character={opt.char} mode="FULL_BODY" anim="IDLE" size={34} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1">
                    <span className={`text-[10px] font-mono font-bold uppercase truncate ${active ? 'text-amber-700' : 'text-amber-300'}`}>
                      {opt.tag}
                    </span>
                  </div>
                  <div className="text-xs font-bold truncate">{opt.title}</div>
                </div>
                {opt.badge && (
                  <span className="px-1 py-0.5 bg-rose-600 text-white font-mono text-[8.5px] font-bold leading-none shrink-0">
                    {opt.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* CENTER WISH STAGE: Celestial Card Backdrop */}
        <section className="flex-1 min-h-0 flex flex-col gap-3 overflow-y-auto pr-0.5">
          {/* Tutorial Prompt when player has 0 heroes */}
          {tutorialStep === 'NEED_SUMMON' && (
            <div className="bg-gradient-to-r from-amber-950/90 via-[#1E1A3B]/95 to-amber-950/90 border-2 border-amber-400 px-4 py-3 flex flex-wrap items-center justify-between gap-3 shrink-0">
              <div className="space-y-0.5">
                <div
                  className="text-xs sm:text-sm font-bold text-amber-300 tracking-wide"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  TUTORIAL STEP 1/2 · GENSHIN WISH SYSTEM
                </div>
                <p className="text-xs text-slate-200">
                  ใช้ Gems เริ่มต้น <strong className="text-amber-300 font-mono">1,800 GEM</strong> กด{' '}
                  <strong className="text-white">Wish ×10</strong> การันตี 4★ (SR/SSR) ทันที!
                </p>
              </div>
              <button
                disabled={!canPull(10)}
                onClick={() => handleWish(10)}
                className="min-h-[40px] px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-45 text-[#090A0F] font-bold text-xs pixel-btn cursor-pointer whitespace-nowrap"
              >
                อธิษฐาน ×10 ทันที (1,600 GEM)
              </button>
            </div>
          )}

          {/* Main Celestial Banner Showcase */}
          <div className="relative flex-1 min-h-[280px] border-2 border-[#D9B675]/55 bg-[radial-gradient(ellipse_at_70%_35%,rgba(56,189,248,0.16),rgba(13,18,38,0.88)_58%,rgba(8,11,22,0.94)_100%)] backdrop-blur-md p-4 sm:p-6 flex flex-col justify-between gap-4 overflow-hidden shadow-[0_20px_60px_rgba(0,0,0,0.6)]">
            {isMythicBanner && (
              <img
                src={MYTHIC_EVENT_ASSETS.gachaBanner}
                alt="My-th & Reiwa Event Wish Banner"
                className="pointer-events-none absolute inset-0 w-full h-full object-cover object-[50%_20%] opacity-22 mix-blend-lighten"
              />
            )}

            {/* Banner Header Ribbon */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2">
                <span className="px-2.5 py-1 bg-[#4C5BD4] text-white text-xs font-bold border border-white/25">
                  {isMythicBanner
                    ? 'กิจกรรมอธิษฐาน · MY-TH & REIWA'
                    : isEventBanner
                      ? 'กิจกรรมอธิษฐาน · RATE-UP'
                      : 'อธิษฐานถาวร'}
                </span>
                {isMythicBanner && mythicTickets > 0 && (
                  <span className="px-2.5 py-1 bg-[#0B0D18]/90 border border-pink-400/70 text-xs font-mono font-bold text-pink-300 inline-flex items-center gap-1.5">
                    <Ticket className="w-3.5 h-3.5 text-pink-400" />
                    <span>{mythicTickets} ตั๋วอีเวนต์</span>
                  </span>
                )}
              </div>

              {/* Compact Pity Status Bar */}
              <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                <span className="bg-[#090D1A]/85 border border-white/15 px-2.5 py-1 text-slate-200">
                  5★ PITY:{' '}
                  <strong className={isSoftPity5 ? 'text-amber-300' : 'text-rose-300'}>
                    {pity5}/90
                  </strong>
                </span>
                <span className="bg-[#090D1A]/85 border border-white/15 px-2.5 py-1 text-slate-200">
                  4★ PITY: <strong className="text-violet-300">{pity4}/10</strong>
                </span>
                {isEventBanner && (
                  <span
                    className={`border px-2.5 py-1 font-bold inline-flex items-center gap-1 ${
                      save.eventGuaranteed5
                        ? 'bg-emerald-950/80 border-emerald-400/70 text-emerald-300'
                        : 'bg-[#090D1A]/85 border-amber-400/45 text-amber-300'
                    }`}
                  >
                    {save.eventGuaranteed5 && <ShieldCheck className="w-3 h-3" />}
                    <span>{save.eventGuaranteed5 ? 'GUARANTEED 5★' : '50/50'}</span>
                  </span>
                )}
              </div>
            </div>

            {/* Banner Body: Left Lore & Rules + Right Hero Artwork */}
            <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center my-auto py-2">
              <div className="lg:col-span-5 space-y-3">
                <div className="text-xs text-amber-300 font-semibold tracking-wide">
                  {banner.subtitle}
                </div>
                <h1
                  className="text-2xl sm:text-3xl font-bold text-[#F8F3E6] leading-tight drop-shadow-[0_3px_0_#090C14]"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {banner.title.toUpperCase()}
                </h1>

                <div className="bg-[#0B1022]/85 border-l-4 border-[#6366F1] px-3.5 py-2.5 text-xs text-slate-200 leading-relaxed space-y-1">
                  {isMythicBanner ? (
                    <>
                      <p>
                        พบกับ <strong className="text-amber-300">RID, Mao (MY-TH)</strong> และ{' '}
                        <strong className="text-cyan-300">7 ไรเดอร์ยุคเรวะ</strong> (Zero-One, Saber, Revi, Geats, Gotchard, Gavv, My-th)
                      </p>
                      <p className="text-amber-200/90">
                        สุ่มทุกครั้งรับ <strong>+20 Mythic Tokens</strong> สำหรับร้านค้ากิจกรรมทันที!
                      </p>
                    </>
                  ) : isEventBanner ? (
                    <p>
                      ตู้ Event การันตีตัวละครระดับ <strong className="text-amber-300">5★ (UR)</strong>{' '}
                      ภายใน 90 โรล พร้อมระบบ 50/50 และ Soft Pity ตั้งแต่โรลที่ 74+
                    </p>
                  ) : (
                    <p>
                      ตู้อธิษฐานถาวร รวม Kamen Rider พื้นฐานทั้งหมด การันตี 5★ ภายใน 90 โรล และ 4★ ทุก 10 โรล
                    </p>
                  )}
                </div>

                {/* Featured 4★ Badges */}
                {isEventBanner && featured4Chars.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] text-violet-300 font-semibold">
                      ★★★★ Rate-Up ประจำตู้:
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {featured4Chars.map((c) => (
                        <div
                          key={c.id}
                          className={`flex items-center gap-1.5 px-2 py-1 text-[11px] border ${
                            c.isLimited
                              ? 'bg-[#1B142E]/90 border-teal-400/70'
                              : 'bg-[#12182C]/90 border-violet-400/45'
                          }`}
                        >
                          <PixelSprite character={c} mode="FULL_BODY" anim="IDLE" size={24} />
                          <span className="font-bold text-[#F1EDE4]">{c.name}</span>
                          <span className={`font-mono text-[10px] ${RARITY_COLORS[c.rarity].text}`}>
                            {c.rarity}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right Showcase: Hero Pixel Figures */}
              <div className="lg:col-span-7 flex flex-col items-center justify-center">
                {isMythicBanner && featuredUrChars.length > 1 ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 w-full">
                    {featuredUrChars.map((ur) => (
                      <div
                        key={ur.id}
                        className="bg-[#0D1328]/85 border border-amber-400/55 p-2.5 flex flex-col items-center text-center shadow-lg"
                      >
                        <PixelSprite
                          character={ur}
                          mode="FULL_BODY"
                          anim="VICTORY"
                          size={76}
                          customImageUrl={save.heroes[ur.id]?.customFullBodyImage}
                        />
                        <span className="text-xs font-bold text-amber-200 truncate w-full mt-1">
                          {ur.name}
                        </span>
                        <span className="text-[10px] font-mono text-rose-300">
                          ★★★★★ · {ur.element}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="relative flex flex-col items-center justify-center py-2">
                    <div
                      className="pointer-events-none absolute w-48 h-48 rounded-full opacity-45 blur-2xl"
                      style={{
                        background:
                          'radial-gradient(circle, rgba(250,204,21,0.55) 0%, rgba(56,189,248,0.2) 55%, transparent 75%)',
                      }}
                    />
                    <PixelSprite
                      character={featuredChar}
                      mode="FULL_BODY"
                      anim="VICTORY"
                      size={168}
                      customImageUrl={save.heroes[featuredChar.id]?.customFullBodyImage}
                    />
                    <div className="mt-1 px-3 py-1 bg-[#090D1A]/85 border border-amber-400/60 text-center">
                      <span className="text-sm font-bold text-amber-200">{featuredChar.name}</span>
                      <span className="ml-2 text-xs font-mono text-amber-400">
                        {STAR_LABEL[featuredChar.rarity]}
                      </span>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Banner Footer Hint */}
            <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-slate-300">
              <span>ทุกการอธิษฐาน ×10 การันตีตัวละครระดับ 4★ (SR/SSR) ขึ้นไปอย่างน้อย 1 ตัว</span>
              {tutorialStep === 'NEED_TEAM' && onGoToTeam && (
                <button
                  onClick={() => {
                    soundFx.tap();
                    onGoToTeam();
                  }}
                  className="min-h-[32px] px-3 bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] font-bold text-xs pixel-btn cursor-pointer"
                >
                  ไปจัดทีม (TEAM) →
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* BOTTOM GENSHIN WISH ACTION BAR */}
      <footer className="shrink-0 flex flex-wrap items-center justify-between gap-3 pt-1">
        {/* Left: Shop / Details / History / Last Results */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={save.starglitter < 5}
            onClick={() => {
              soundFx.buff();
              onExchangeStarglitter();
            }}
            title="Masterless Starglitter: แลก 5 ✦ เป็น 160 Gems"
            className="min-h-[42px] px-3.5 bg-[#EDE5D4] hover:bg-white disabled:opacity-65 text-[#222634] border-2 border-[#C8B899] font-bold text-xs cursor-pointer transition-colors"
          >
            ร้านค้า · ✦ {save.starglitter} {save.starglitter >= 5 ? '(5✦→160)' : ''}
          </button>

          <button
            onClick={() => {
              soundFx.tap();
              setShowDetailsModal(true);
            }}
            className="min-h-[42px] px-3.5 bg-[#EDE5D4] hover:bg-white text-[#222634] border-2 border-[#C8B899] font-bold text-xs cursor-pointer transition-colors"
          >
            รายละเอียด &amp; เรทสุ่ม
          </button>

          <button
            onClick={() => {
              soundFx.tap();
              setShowHistoryModal(true);
            }}
            className="min-h-[42px] px-3.5 bg-[#EDE5D4] hover:bg-white text-[#222634] border-2 border-[#C8B899] font-bold text-xs inline-flex items-center gap-1.5 cursor-pointer transition-colors"
          >
            <History className="w-3.5 h-3.5" />
            <span>ประวัติ ({save.summonHistory.length})</span>
          </button>

          {lastResults && summonPhase === null && (
            <button
              onClick={() => {
                soundFx.tap();
                setRevealedCount(lastResults.length);
                setSummonPhase('REVEAL');
              }}
              className="min-h-[42px] px-3.5 bg-[#1B2340] hover:bg-[#253056] text-amber-300 border-2 border-amber-400/70 font-bold text-xs cursor-pointer transition-colors"
            >
              ผลสุ่มล่าสุด ({lastResults.length})
            </button>
          )}
        </div>

        {/* Right: Genshin Cream-Gold Wish x1 & Wish x10 */}
        <div className="flex items-center gap-2.5 sm:gap-3 ml-auto">
          <button
            disabled={!canPull(1)}
            onClick={() => handleWish(1)}
            className="min-h-[48px] min-w-[148px] sm:min-w-[176px] px-4 py-1.5 bg-[#EDE5D4] hover:bg-white disabled:opacity-45 text-[#222634] border-2 border-[#D4B475] shadow-[0_4px_14px_rgba(0,0,0,0.45)] flex flex-col items-center justify-center cursor-pointer transition-all"
          >
            <span className="text-xs sm:text-sm font-bold leading-tight">อธิษฐาน ×1</span>
            <span className="text-[11px] font-mono font-bold text-sky-700 tabular-nums inline-flex items-center gap-1">
              <Star className="w-3 h-3 text-amber-500" />
              <span>{isMythicBanner && mythicTickets >= 1 ? '× 1 ตั๋ว' : '× 160 GEM'}</span>
            </span>
          </button>

          <button
            disabled={!canPull(10)}
            onClick={() => handleWish(10)}
            className={`min-h-[48px] min-w-[164px] sm:min-w-[196px] px-4 py-1.5 bg-gradient-to-b from-[#FFF6D6] via-[#F6DF9B] to-[#E6C265] hover:brightness-105 disabled:opacity-45 text-[#1F2330] border-2 border-amber-300 shadow-[0_6px_18px_rgba(245,158,11,0.35)] flex flex-col items-center justify-center cursor-pointer transition-all ${
              tutorialStep === 'NEED_SUMMON' ? 'ring-2 ring-yellow-200 animate-pulse' : ''
            }`}
          >
            <span className="text-xs sm:text-sm font-black leading-tight inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5 text-amber-700" />
              <span>อธิษฐาน ×10</span>
            </span>
            <span className="text-[11px] font-mono font-bold text-amber-900 tabular-nums">
              {isMythicBanner && mythicTickets >= 10 ? '× 10 ตั๋ว' : '× 1,600 GEM'}
            </span>
          </button>
        </div>
      </footer>

      {/* DETAILS & DROP RATES MODAL */}
      {showDetailsModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-2xl bg-[#111626] border-2 border-[#D9B675] p-4 sm:p-6 space-y-4 max-h-[88dvh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-white/15 pb-3">
              <h2 className="text-sm sm:text-base font-bold text-amber-300 inline-flex items-center gap-2">
                <ShieldCheck className="w-4 h-4" />
                <span>รายละเอียด &amp; อัตราการันตีกาชา</span>
              </h2>
              <button
                onClick={() => {
                  soundFx.tap();
                  setShowDetailsModal(false);
                }}
                className="w-8 h-8 bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                aria-label="ปิดรายละเอียด"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <ul className="text-xs text-slate-200 space-y-2 bg-[#0B0E1A] border border-white/10 p-3.5 leading-relaxed">
              <li>• <strong className="text-amber-300">5★ (UR):</strong> โอกาสฐาน 0.6% · <strong>Soft Pity โรล 74+</strong> (+6%/ครั้ง) · การันตี <strong>90 โรล</strong></li>
              <li>• <strong className="text-emerald-300">ระบบ 50/50:</strong> ตู้ Event ลุ้นตัวหน้าตู้ 50% หากหลุดเรต ตัว UR ถัดไป<strong>การันตีหน้าตู้ 100%</strong> (Pity นับร่วมกันทุกตู้ Event)</li>
              <li>• <strong className="text-violet-300">4★ (SSR/SR):</strong> รวม 5.1% · การันตีทุก <strong>10 โรล</strong> พร้อม 50/50 หน้าตู้</li>
              <li>• <strong className="text-pink-300">My-th &amp; Reiwa Event:</strong> ใช้ Event Ticket สุ่มฟรีได้ + สุ่มทุกครั้งรับ <strong>+20 Tokens</strong> สำหรับร้านค้ากิจกรรม</li>
              <li>• <strong className="text-sky-300">Starglitter (✦):</strong> สุ่มได้ SR+ รับ ✦ ไปแลก Gem เพิ่มได้</li>
            </ul>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {(['UR', 'SSR', 'SR', 'R'] as const).map((rarity) => (
                <div key={rarity} className="flex items-center justify-between bg-[#0B0E1A] border border-white/10 px-3 py-2">
                  <span className={`font-mono font-bold ${RARITY_COLORS[rarity].text}`}>{rarity}</span>
                  <span className="font-mono tabular-nums text-[#F1EDE4] font-bold">
                    {DEFAULT_GACHA_RATES[rarity]}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* WISH HISTORY MODAL */}
      {showHistoryModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
          <div className="w-full max-w-3xl bg-[#111626] border-2 border-[#D9B675] p-4 sm:p-6 space-y-3 max-h-[88dvh] flex flex-col">
            <div className="flex items-center justify-between border-b border-white/15 pb-3 shrink-0">
              <h2 className="text-sm sm:text-base font-bold text-amber-300 inline-flex items-center gap-2">
                <History className="w-4 h-4" />
                <span>ประวัติการอธิษฐาน ({save.summonHistory.length} รายการ)</span>
              </h2>
              <button
                onClick={() => {
                  soundFx.tap();
                  setShowHistoryModal(false);
                }}
                className="w-8 h-8 bg-rose-700 hover:bg-rose-600 text-white flex items-center justify-center cursor-pointer"
                aria-label="ปิดประวัติ"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {save.summonHistory.length === 0 ? (
              <div className="text-xs text-slate-400 py-8 text-center">ยังไม่มีประวัติการอธิษฐาน</div>
            ) : (
              <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-white/10 text-xs pr-1">
                {save.summonHistory.slice(0, 60).map((entry) => (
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
          </div>
        </div>
      )}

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
