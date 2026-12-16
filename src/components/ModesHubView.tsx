import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Castle,
  CheckCircle2,
  Compass,
  Crown,
  Flame,
  LayoutGrid,
  Lock,
  ShieldAlert,
  Sparkles,
  Swords,
} from 'lucide-react';
import { getArenaLeague } from '../data/modesData';
import {
  MODE_UNLOCK_MAP,
  isModeUnlocked,
} from '../data/modeUnlocks';
import { GameModeId, PlayerSaveState } from '../types/game';
import {
  calculateBaseOfflineProduction,
  getCommanderProgress,
  getTotalCommanderExpForLevel,
} from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { ModeBattleConfig } from './ModeBattleModal';
import { ArenaView } from './modes/ArenaView';
import { BaseView } from './modes/BaseView';
import { CrisisView } from './modes/CrisisView';
import { DimensionView } from './modes/DimensionView';
import { RaidView } from './modes/RaidView';
import { RiderChessView } from './modes/RiderChessView';
import { TowerView } from './modes/TowerView';

interface ModesHubViewProps {
  save: PlayerSaveState;
  initialMode?: GameModeId | 'OVERVIEW';
  forcedTutorialMode?: GameModeId | null;
  forcedGuideStep?: 0 | 1;
  onAdvanceTutorialStep?: () => void;
  onCompleteTutorial?: (modeId: GameModeId) => void;
  onGoToBattle?: () => void;
  onUpdateSave: (updater: (prev: PlayerSaveState) => PlayerSaveState) => void;
  onLaunchBattle: (config: ModeBattleConfig) => void;
  onGoToTeam: () => void;
}

const MODE_TABS: Array<{
  id: 'OVERVIEW' | GameModeId;
  shortLabel: string;
  title: string;
  thTitle: string;
  accent: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: 'OVERVIEW',
    shortLabel: 'ศูนย์รวม 7 โหมด',
    title: 'MODE HUB',
    thTitle: 'เลือกโหมดการเล่น',
    accent: 'from-amber-500/20 to-slate-900 border-[#D9B675]/60 text-[#FDE68A]',
    icon: LayoutGrid,
  },
  {
    id: 'CRISIS',
    shortLabel: '1. Crisis',
    title: 'Rider Crisis',
    thTitle: 'ภารกิจวิกฤต',
    accent: 'from-cyan-600/25 to-slate-900 border-cyan-400/60 text-cyan-200',
    icon: ShieldAlert,
  },
  {
    id: 'CHESS',
    shortLabel: '2. Rider Chess',
    title: 'Rider Chess',
    thTitle: 'TFT / Golden Spatula',
    accent: 'from-yellow-500/25 to-slate-900 border-yellow-400/70 text-yellow-200',
    icon: Crown,
  },
  {
    id: 'BASE',
    shortLabel: '3. Base',
    title: 'Rider Base',
    thTitle: 'ฐานบัญชาการ',
    accent: 'from-emerald-600/25 to-slate-900 border-emerald-400/60 text-emerald-200',
    icon: Building2,
  },
  {
    id: 'TOWER',
    shortLabel: '4. Tower',
    title: 'Rider Tower',
    thTitle: 'หอคอยไรเดอร์',
    accent: 'from-amber-600/25 to-slate-900 border-amber-400/60 text-amber-200',
    icon: Castle,
  },
  {
    id: 'DIMENSION',
    shortLabel: '5. Dimension',
    title: 'Rider Dimension',
    thTitle: 'สำรวจมิติ',
    accent: 'from-violet-600/25 to-slate-900 border-violet-400/60 text-violet-200',
    icon: Compass,
  },
  {
    id: 'ARENA',
    shortLabel: '6. Arena',
    title: 'Rider Arena',
    thTitle: 'สนามประลอง',
    accent: 'from-orange-600/25 to-slate-900 border-orange-400/60 text-orange-200',
    icon: Swords,
  },
  {
    id: 'RAID',
    shortLabel: '7. Raid',
    title: 'Rider Raid',
    thTitle: 'ศึกบอส Evolto',
    accent: 'from-rose-600/25 to-slate-900 border-rose-400/60 text-rose-200',
    icon: Flame,
  },
];

export const ModesHubView: React.FC<ModesHubViewProps> = ({
  save,
  initialMode = 'OVERVIEW',
  forcedTutorialMode = null,
  forcedGuideStep = 0,
  onAdvanceTutorialStep,
  onCompleteTutorial,
  onGoToBattle,
  onUpdateSave,
  onLaunchBattle,
  onGoToTeam,
}) => {
  const [selectedMode, setSelectedMode] = useState<'OVERVIEW' | GameModeId>(
    forcedTutorialMode || initialMode
  );

  useEffect(() => {
    setSelectedMode(forcedTutorialMode || initialMode);
  }, [forcedTutorialMode, initialMode]);

  const commanderProgress = getCommanderProgress(save);
  const commanderLevel = commanderProgress.level;
  const effectiveCmdExp = commanderProgress.totalExp;
  const prod = calculateBaseOfflineProduction(save.base);
  const arenaLeague = getArenaLeague(save.arena.rating);
  const crisisClearedCount = Object.values(save.crisis.cleared).filter((arr) => arr.length > 0).length;

  const modeCards: Array<{
    id: GameModeId;
    num: string;
    title: string;
    thTitle: string;
    inspiration: string;
    summary: string;
    rewards: string;
    statusText: string;
    badgeClass: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'CRISIS',
      num: '01',
      title: 'Rider Crisis',
      thTitle: 'ภารกิจวิกฤต',
      inspiration: 'Story & Farm · Normal / Hard / Extreme',
      summary: 'ด่านเนื้อเรื่อง, Training, Material, Equipment และ Skill Trial พร้อมเงื่อนไขพิเศษและ Auto Farm ×3',
      rewards: 'Gold · EXP · Core Crystal · Skill Module · Gear Alloy',
      statusText: `เคลียร์แล้ว ${crisisClearedCount} ภารกิจ`,
      badgeClass: 'text-cyan-300 border-cyan-500/50 bg-cyan-950/50',
      icon: ShieldAlert,
    },
    {
      id: 'CHESS',
      num: '02',
      title: 'Rider Chess',
      thTitle: 'ไรเดอร์เชส · Auto-Battler',
      inspiration: 'TFT & Golden Spatula · 6×7 Hex Board · 8 Players',
      summary: 'วางหมากไรเดอร์ 29 ตัวบนกระดาน 6 เหลี่ยม ผสมดาว 1★→3★ ร่าง Final Form เปิด 9 Synergy และคราฟต์ Golden Spatula',
      rewards: 'Gems · Gold · Core Crystal · Chess Points · TB EXP',
      statusText:
        (save.riderChess?.matchesPlayed || 0) > 0
          ? `Best #${save.riderChess?.bestPlacement} · ${save.riderChess?.wins || 0} Wins`
          : 'NEW! พร้อมเล่นทันที',
      badgeClass: 'text-yellow-300 border-yellow-400/60 bg-yellow-950/50',
      icon: Crown,
    },
    {
      id: 'BASE',
      num: '03',
      title: 'Rider Base',
      thTitle: 'ฐานบัญชาการ',
      inspiration: 'Idle Management · 6 Buildings + Tech + Dispatch',
      summary: 'อัปเกรด 6 อาคาร วิจัยบัฟถาวรทั้งทีม คราฟต์เกียร์ SR/SSR/UR และส่งไรเดอร์ออกภารกิจรับของแม้ออฟไลน์',
      rewards: 'Gold · EXP · Research Data · Base Energy · Gear Alloy',
      statusText: `Command Lv.${save.base.buildings.commandCenter} · สะสม +${prod.gold}G`,
      badgeClass: 'text-emerald-300 border-emerald-500/50 bg-emerald-950/50',
      icon: Building2,
    },
    {
      id: 'TOWER',
      num: '04',
      title: 'Rider Tower',
      thTitle: 'หอคอยไรเดอร์',
      inspiration: '100-Floor Challenge · Zone Boss Every 10 Floors',
      summary: 'ไต่หอคอย 100 ชั้น ศัตรูแกร่งขึ้นทุกชั้น ทุก 10 ชั้นพบบอส Evolto ประจำเขต พร้อมร้าน Hyper Form Catalyst',
      rewards: 'Tower Medal · Gems · Core Crystal · Form Catalyst',
      statusText: `สูงสุดชั้น ${save.tower.highestFloor}/100`,
      badgeClass: 'text-amber-300 border-amber-500/50 bg-amber-950/50',
      icon: Castle,
    },
    {
      id: 'DIMENSION',
      num: '05',
      title: 'Rider Dimension',
      thTitle: 'สำรวจมิติ',
      inspiration: 'Roguelike Branching Map · Simulated Universe',
      summary: 'สุ่มแผนที่ 5 ขั้นตอน เลือกเส้นทางต่อสู้ ร้านค้า จุดพัก ห้องสมบัติ และบอส Evolto พร้อมสะสม Blessing & Relic',
      rewards: 'Dimension Coin · Relic · Core Crystal · อันดับรายสัปดาห์',
      statusText: save.dimension.activeRun?.active
        ? `กำลังสำรวจขั้น ${save.dimension.activeRun.currentStep + 1}/5`
        : `Weekly ${save.dimension.weeklyScore.toLocaleString()} แต้ม`,
      badgeClass: 'text-violet-300 border-violet-500/50 bg-violet-950/50',
      icon: Compass,
    },
    {
      id: 'ARENA',
      num: '06',
      title: 'Rider Arena',
      thTitle: 'สนามประลอง',
      inspiration: '3v3 Tactical Squad PvP · 5 Leagues',
      summary: 'จัดทีมโจมตีและทีมป้องกัน 3 คน แข่งขันสะสมคะแนนไต่แรงก์ Bronze → Champion ชิงรางวัลซีซันและกรอบโปรไฟล์',
      rewards: 'Arena Point · Season Gems · กรอบ/ฉายาพิเศษ',
      statusText: `${arenaLeague.league} · ${save.arena.rating} pts`,
      badgeClass: 'text-orange-300 border-orange-500/50 bg-orange-950/50',
      icon: Swords,
    },
    {
      id: 'RAID',
      num: '07',
      title: 'Rider Raid',
      thTitle: 'ศึกบอส Evolto',
      inspiration: 'Total Assault · Daily / Weekly / Season / Co-op',
      summary: 'ปะทะบอส Evolto HP สูงที่มีกลไกเฉพาะตัว จัดอันดับตามดาเมจ และร่วมตี World Boss ออนไลน์ทั้งเซิร์ฟเวอร์',
      rewards: 'Raid Coin · อุปกรณ์ SSR/UR · Milestone Co-op',
      statusText: `Best Score ${Math.max(save.raid.dailyBestScore, save.raid.weeklyBestScore, save.raid.seasonBestScore).toLocaleString()}`,
      badgeClass: 'text-rose-300 border-rose-500/50 bg-rose-950/50',
      icon: Flame,
    },
  ];

  const forcedDef = forcedTutorialMode ? MODE_UNLOCK_MAP[forcedTutorialMode] : null;
  const forcedStepDef = forcedDef ? forcedDef.tutorialSteps[forcedGuideStep] : null;
  const selectedUnlocked = selectedMode === 'OVERVIEW' || isModeUnlocked(selectedMode, commanderLevel);
  const lockedDef = selectedMode !== 'OVERVIEW' ? MODE_UNLOCK_MAP[selectedMode] : null;

  return (
    <div className="space-y-4">
      {/* Top Navigation & Mode Currency Bar */}
      <section className="bg-[#0B0E1A] border border-[#D9B675]/40 p-2.5 sm:p-3 space-y-2.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = selectedMode === tab.id;
            const isLocked = tab.id !== 'OVERVIEW' && !isModeUnlocked(tab.id, commanderLevel);
            const reqLv = tab.id !== 'OVERVIEW' ? MODE_UNLOCK_MAP[tab.id].requiredLevel : 1;
            const isForcedTarget = forcedTutorialMode === tab.id;
            const blockedByTutorial = Boolean(forcedTutorialMode && tab.id !== forcedTutorialMode);

            return (
              <button
                key={tab.id}
                disabled={blockedByTutorial}
                onClick={() => {
                  if (blockedByTutorial) return;
                  soundFx.tap();
                  setSelectedMode(tab.id);
                }}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-bold border inline-flex items-center gap-1.5 shrink-0 whitespace-nowrap transition-all ${
                  blockedByTutorial
                    ? 'bg-[#0F1322] text-slate-500 border-[#1F2740] opacity-40 cursor-not-allowed'
                    : active
                      ? 'bg-[#D9B675] text-[#090B14] border-[#FDE68A] cursor-pointer'
                      : isLocked
                        ? 'bg-[#0F1324] hover:bg-[#161B31] text-slate-400 border-[#28314D] cursor-pointer'
                        : 'bg-[#12172B] hover:bg-[#19203A] text-slate-200 border-[#28314D] cursor-pointer'
                }`}
              >
                {isLocked ? (
                  <Lock className="w-3.5 h-3.5 shrink-0 text-amber-400/80" />
                ) : (
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                )}
                <span>{tab.shortLabel}</span>
                {isForcedTarget && (
                  <span className="px-1.5 py-0.2 bg-amber-950 text-amber-300 border border-amber-400/60 text-[9px] font-mono">
                    TUTORIAL
                  </span>
                )}
                {isLocked && !isForcedTarget && (
                  <span className="px-1 py-0.2 bg-black/50 text-amber-300/90 border border-amber-500/40 text-[9px] font-mono">
                    LV {reqLv}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono tabular-nums pt-1 border-t border-white/10">
          <span className="px-2 py-0.5 bg-[#1B1836] border border-amber-400/50 text-amber-300 font-bold">
            COMMANDER LV {commanderLevel} · {commanderProgress.currentLevelExp.toLocaleString()}/{commanderProgress.nextLevelExp.toLocaleString()} TB EXP
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-violet-500/35 text-violet-300">
            DIM COIN: <strong>{save.dimensionCoins.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-rose-500/35 text-rose-300">
            RAID COIN: <strong>{save.raidCoins.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-amber-500/35 text-amber-300">
            TOWER MEDAL: <strong>{save.towerMedals.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-orange-500/35 text-orange-300">
            ARENA PT: <strong>{save.arenaPoints.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-emerald-500/35 text-emerald-300">
            RESEARCH: <strong>{save.researchData.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-cyan-500/35 text-cyan-300">
            ENERGY: <strong>{save.baseEnergy.toLocaleString()}</strong>
          </span>
          <span className="px-2 py-0.5 bg-[#12172B] border border-sky-500/35 text-sky-300">
            CORE {save.materials.coreCrystal} · SKILL {save.materials.skillModule} · ALLOY {save.materials.gearAlloy}
          </span>
        </div>
      </section>

      {/* FORCED MODE TUTORIAL COACH PANEL */}
      {forcedTutorialMode && selectedMode === forcedTutorialMode && forcedDef && forcedStepDef && (
        <section className="bg-gradient-to-r from-[#1A1636] via-[#171B35] to-[#112432] border-2 border-amber-400 p-4 shadow-[0_0_24px_rgba(251,191,36,0.25)] space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-amber-300 shrink-0 animate-pulse" />
              <span className="text-[11px] font-mono font-bold text-amber-300 tracking-wider">
                FORCE MODE TUTORIAL · UNLOCKED AT LV {forcedDef.requiredLevel}
              </span>
            </div>
            <span className="px-2 py-0.5 bg-amber-500/20 border border-amber-400/60 text-amber-200 text-[10px] font-mono font-bold">
              ขั้นตอนที่ {forcedGuideStep + 1} / 2 · +{forcedDef.rewardGems} GEMS
            </span>
          </div>

          <div className="space-y-1.5">
            <h3
              className="text-base sm:text-lg font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {forcedDef.title} ({forcedDef.thTitle}) — {forcedStepDef.title}
            </h3>
            <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">{forcedStepDef.body}</p>
            <div className="text-xs font-medium text-cyan-200 bg-cyan-950/60 border border-cyan-500/40 px-3 py-2">
              💡 คำแนะนำ: {forcedStepDef.highlightHint}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <span className="text-[11px] font-mono text-slate-300">
              กรุณาอ่านคำแนะนำโหมดให้ครบ 2 ขั้นตอนเพื่อเปิดใช้งานโหมดนี้อย่างสมบูรณ์
            </span>
            {forcedGuideStep === 0 ? (
              <button
                onClick={() => {
                  soundFx.tap();
                  onAdvanceTutorialStep?.();
                }}
                className="min-h-[42px] px-5 py-2 bg-gradient-to-r from-amber-400 to-yellow-300 hover:brightness-105 text-[#090B14] font-bold text-xs sm:text-sm pixel-btn inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>เข้าใจแล้ว · ดูขั้นตอนถัดไป (1/2) →</span>
              </button>
            ) : (
              <button
                onClick={() => {
                  soundFx.buff();
                  onCompleteTutorial?.(forcedTutorialMode);
                }}
                className="min-h-[42px] px-5 py-2 bg-gradient-to-r from-emerald-500 to-teal-400 hover:brightness-105 text-[#06120E] font-bold text-xs sm:text-sm pixel-btn inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>เสร็จสิ้นการสอน &amp; เปิดใช้งานโหมด (+{forcedDef.rewardGems} Gems) ✓</span>
              </button>
            )}
          </div>
        </section>
      )}

      {/* Active Mode Content: OVERVIEW */}
      {selectedMode === 'OVERVIEW' && (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {modeCards.map((card) => {
            const Icon = card.icon;
            const unlocked = isModeUnlocked(card.id, commanderLevel);
            const unlockDef = MODE_UNLOCK_MAP[card.id];
            const reqExp = getTotalCommanderExpForLevel(unlockDef.requiredLevel);
            const expLeft = Math.max(0, reqExp - effectiveCmdExp);
            const expPct = reqExp > 0 ? Math.min(100, Math.round((effectiveCmdExp / reqExp) * 100)) : 100;

            return (
              <div
                key={card.id}
                className={`border p-4 flex flex-col justify-between gap-3 transition-colors ${
                  unlocked
                    ? 'bg-[#0B0E1A]/95 border-[#2C3654] hover:border-[#D9B675]/70'
                    : 'bg-[#080B14]/95 border-slate-800/90 opacity-90'
                }`}
              >
                <div className="space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div
                        className={`w-10 h-10 border flex items-center justify-center shrink-0 ${
                          unlocked
                            ? 'bg-[#141A30] border-[#D9B675]/50'
                            : 'bg-[#111524] border-slate-700'
                        }`}
                      >
                        {unlocked ? (
                          <Icon className="w-5 h-5 text-[#FDE68A]" />
                        ) : (
                          <Lock className="w-5 h-5 text-amber-400/80" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono text-[#D9B675]">MODE {card.num}</div>
                        <h3
                          className="text-base font-bold text-[#F1EDE4] truncate"
                          style={{ fontFamily: 'var(--font-display)' }}
                        >
                          {card.title}
                        </h3>
                        <div className="text-xs font-semibold text-sky-300">{card.thTitle}</div>
                      </div>
                    </div>

                    <span
                      className={`px-2 py-0.5 text-[10px] font-mono font-bold border shrink-0 ${
                        unlocked
                          ? 'bg-emerald-950/70 border-emerald-500/50 text-emerald-300'
                          : 'bg-amber-950/70 border-amber-500/50 text-amber-300'
                      }`}
                    >
                      {unlocked ? `UNLOCKED · LV ${unlockDef.requiredLevel}` : `LOCKED · LV ${unlockDef.requiredLevel}`}
                    </span>
                  </div>

                  {unlocked ? (
                    <div className={`inline-block text-[10px] font-mono px-2 py-0.5 border tabular-nums ${card.badgeClass}`}>
                      {card.statusText}
                    </div>
                  ) : (
                    <div className="bg-[#111526] border border-amber-500/30 p-2 space-y-1">
                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-amber-300 font-bold">
                          ปลดล็อกที่ LV {unlockDef.requiredLevel}
                        </span>
                        <span className="text-slate-300 tabular-nums">
                          LV {commanderLevel}/{unlockDef.requiredLevel} · อีก {expLeft.toLocaleString()} EXP
                        </span>
                      </div>
                      <div className="w-full h-1.5 bg-black/70 overflow-hidden border border-slate-800">
                        <div className="h-full bg-amber-400" style={{ width: `${expPct}%` }} />
                      </div>
                    </div>
                  )}

                  <div className="text-[10px] font-mono text-slate-400">{card.inspiration}</div>
                  <p className="text-xs text-slate-300 leading-relaxed">{card.summary}</p>
                </div>

                <div className="space-y-2.5 pt-2 border-t border-white/10">
                  <div className="text-[11px] text-amber-200">
                    <span className="text-slate-400">รางวัล: </span>
                    {card.rewards}
                  </div>

                  {unlocked ? (
                    <button
                      onClick={() => {
                        soundFx.tap();
                        setSelectedMode(card.id);
                      }}
                      className="w-full min-h-[42px] px-4 py-2 bg-gradient-to-r from-[#D9B675] to-[#F3CF86] hover:brightness-105 text-[#090B14] font-bold text-xs pixel-btn flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <span>เข้าสู่ {card.title}</span>
                      <ArrowRight className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      disabled
                      className="w-full min-h-[42px] px-4 py-2 bg-[#161B2E] border border-slate-700 text-slate-400 font-bold text-xs flex items-center justify-center gap-1.5 cursor-not-allowed"
                    >
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>ปลดล็อกที่ Commander LV {unlockDef.requiredLevel}</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* LOCKED MODE GATE SCREEN */}
      {selectedMode !== 'OVERVIEW' && !selectedUnlocked && lockedDef && (
        <section className="bg-[#0B0E1A] border-2 border-amber-500/40 p-6 sm:p-8 text-center max-w-xl mx-auto space-y-4">
          <div className="w-14 h-14 mx-auto bg-[#151A30] border border-amber-400/50 flex items-center justify-center">
            <Lock className="w-7 h-7 text-amber-300" />
          </div>
          <div className="space-y-1.5">
            <div className="text-xs font-mono font-bold text-amber-300">
              MODE LOCKED · REQUIREMENT NOT MET
            </div>
            <h3
              className="text-xl font-bold text-white"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {lockedDef.title} ({lockedDef.thTitle})
            </h3>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              โหมดนี้จะปลดล็อกเมื่อถึง <strong className="text-amber-300">Commander LV {lockedDef.requiredLevel}</strong>{' '}
              (ปัจจุบัน LV {commanderLevel} — ต้องการอีก{' '}
              <strong className="text-cyan-300 tabular-nums">
                {Math.max(0, getTotalCommanderExpForLevel(lockedDef.requiredLevel) - effectiveCmdExp).toLocaleString()}
              </strong>{' '}
              Trailblaze EXP เพื่อปลดล็อกพร้อมการสอนบังคับและโบนัส +{lockedDef.rewardGems} Gems)
            </p>
          </div>

          <div className="w-full max-w-sm mx-auto bg-[#111526] border border-slate-700 p-2.5 space-y-1">
            <div className="flex justify-between text-[11px] font-mono text-slate-300 tabular-nums">
              <span>TRAILBLAZE EXP</span>
              <span className="text-amber-300">
                LV {commanderLevel}/{lockedDef.requiredLevel} ({effectiveCmdExp.toLocaleString()}/
                {getTotalCommanderExpForLevel(lockedDef.requiredLevel).toLocaleString()})
              </span>
            </div>
            <div className="w-full h-2 bg-black overflow-hidden border border-slate-800">
              <div
                className="h-full bg-gradient-to-r from-amber-500 to-yellow-300"
                style={{
                  width: `${
                    getTotalCommanderExpForLevel(lockedDef.requiredLevel) > 0
                      ? Math.min(
                          100,
                          Math.round((effectiveCmdExp / getTotalCommanderExpForLevel(lockedDef.requiredLevel)) * 100)
                        )
                      : 100
                  }%`,
                }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              onClick={() => {
                soundFx.tap();
                setSelectedMode('OVERVIEW');
              }}
              className="min-h-[42px] px-4 py-2 bg-[#1B223B] hover:bg-[#263052] text-slate-200 font-bold text-xs pixel-btn cursor-pointer"
            >
              ← กลับหน้าเลือกโหมด
            </button>
            {onGoToBattle && (
              <button
                onClick={() => {
                  soundFx.tap();
                  onGoToBattle();
                }}
                className="min-h-[42px] px-5 py-2 bg-gradient-to-r from-[#D9B675] to-[#F3CF86] text-[#090B14] font-bold text-xs pixel-btn cursor-pointer"
              >
                ไปลุย Infinite Mode เพื่อเก็บเลเวล →
              </button>
            )}
          </div>
        </section>
      )}

      {selectedMode === 'DIMENSION' && selectedUnlocked && (
        <DimensionView
          save={save}
          onUpdateSave={onUpdateSave}
          onLaunchBattle={onLaunchBattle}
          onGoToTeam={onGoToTeam}
        />
      )}

      {selectedMode === 'CRISIS' && selectedUnlocked && (
        <CrisisView
          save={save}
          onUpdateSave={onUpdateSave}
          onLaunchBattle={onLaunchBattle}
          onGoToTeam={onGoToTeam}
        />
      )}

      {selectedMode === 'RAID' && selectedUnlocked && (
        <RaidView
          save={save}
          onUpdateSave={onUpdateSave}
          onLaunchBattle={onLaunchBattle}
          onGoToTeam={onGoToTeam}
        />
      )}

      {selectedMode === 'TOWER' && selectedUnlocked && (
        <TowerView
          save={save}
          onUpdateSave={onUpdateSave}
          onLaunchBattle={onLaunchBattle}
          onGoToTeam={onGoToTeam}
        />
      )}

      {selectedMode === 'BASE' && selectedUnlocked && (
        <BaseView save={save} onUpdateSave={onUpdateSave} />
      )}

      {selectedMode === 'CHESS' && selectedUnlocked && (
        <RiderChessView save={save} onUpdateSave={onUpdateSave} />
      )}

      {selectedMode === 'ARENA' && selectedUnlocked && (
        <ArenaView
          save={save}
          onUpdateSave={onUpdateSave}
          onLaunchBattle={onLaunchBattle}
          onGoToTeam={onGoToTeam}
        />
      )}
    </div>
  );
};
