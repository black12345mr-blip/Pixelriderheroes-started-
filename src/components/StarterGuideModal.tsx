import React, { useState } from 'react';
import {
  ArrowRight,
  Backpack,
  BookOpen,
  CheckCircle2,
  Compass,
  HelpCircle,
  Shield,
  Sparkles,
  Swords,
  Users,
  X,
  Zap,
} from 'lucide-react';
import { PlayerSaveState } from '../types/game';
import { getCommanderLevel } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';

export type GuideTargetPanel = 'BATTLE' | 'SUMMON' | 'TEAM' | 'HEROES' | 'MODES';

export interface RookieStepInfo {
  id: string;
  stepNumber: number;
  title: string;
  detail: string;
  ctaLabel: string;
  targetPanel: GuideTargetPanel;
  done: boolean;
}

export function getRookieRoadmap(save: PlayerSaveState): {
  steps: RookieStepInfo[];
  completedCount: number;
  nextStep: RookieStepInfo | null;
  allDone: boolean;
} {
  const unlockedCount = Object.values(save.heroes).filter((h) => h.unlocked).length;
  const hasTeam = save.teamIds.some(Boolean);
  const hasWonBattle = save.totalBattlesWon > 0 || save.infiniteBestFloor >= 1;
  const hasUpgradedHero =
    Object.values(save.heroes).some((h) => h.unlocked && (h.level > 1 || h.evolution > 0 || h.skillLevel > 1)) ||
    save.inventory.some((item) => Boolean(item.equippedToCharId));
  const cmdLv = getCommanderLevel(save);
  const unlockedFirstMode = cmdLv >= 2;

  const steps: RookieStepInfo[] = [
    {
      id: 'summon',
      stepNumber: 1,
      title: 'อัญเชิญไรเดอร์กลุ่มแรก',
      detail: 'ใช้ Gems เริ่มต้น 1,800 เม็ด กดสุ่ม Wish ×10 เพื่อรับตัวละครชุดแรกฟรี',
      ctaLabel: 'ไปหน้า SUMMON',
      targetPanel: 'SUMMON',
      done: unlockedCount > 0,
    },
    {
      id: 'team',
      stepNumber: 2,
      title: 'จัดทีมลงสนาม (สูงสุด 3 คน)',
      detail: 'เลือกไรเดอร์ที่สุ่มได้เข้าทีม หรือกดปุ่ม Auto-Form Best เพื่อจัดทีมแกร่งสุดทันที',
      ctaLabel: 'ไปหน้า TEAM',
      targetPanel: 'TEAM',
      done: hasTeam,
    },
    {
      id: 'battle',
      stepNumber: 3,
      title: 'ชนะการต่อสู้ด่านแรก (Floor 1)',
      detail: 'เปิด AUTO ให้ตัวละครสู้เอง หรือสลับเป็น MANUAL เพื่อกดการ์ดสกิลและท่าไม้ตาย',
      ctaLabel: 'ไปลุยสนามรบ',
      targetPanel: 'BATTLE',
      done: hasWonBattle,
    },
    {
      id: 'upgrade',
      stepNumber: 4,
      title: 'อัปเลเวลหรือสวมใส่ Relic',
      detail: 'เข้าหน้า HEROES เพื่อใช้ EXP อัปเลเวลไรเดอร์ หรือกด Auto-Equip ใส่ Relic เพิ่มพลัง',
      ctaLabel: 'ไปหน้า HEROES',
      targetPanel: 'HEROES',
      done: hasUpgradedHero,
    },
    {
      id: 'modes',
      stepNumber: 5,
      title: 'ถึง Commander LV 2 เปิดโหมดพิเศษ',
      detail: 'สู้เก็บ EXP เพื่อเปิด Rider Crisis, Rider Chess, หอคอย 100 ชั้น และ Raid Boss',
      ctaLabel: 'ดูโหมดทั้งหมด',
      targetPanel: 'MODES',
      done: unlockedFirstMode,
    },
  ];

  const completedCount = steps.filter((s) => s.done).length;
  const nextStep = steps.find((s) => !s.done) || null;
  return {
    steps,
    completedCount,
    nextStep,
    allDone: completedCount === steps.length,
  };
}

interface StarterGuideModalProps {
  open: boolean;
  save: PlayerSaveState;
  onClose: () => void;
  onNavigate: (panel: GuideTargetPanel) => void;
}

export const StarterGuideModal: React.FC<StarterGuideModalProps> = ({
  open,
  save,
  onClose,
  onNavigate,
}) => {
  const [tab, setTab] = useState<'ROADMAP' | 'BASICS'>('ROADMAP');

  if (!open) return null;

  const roadmap = getRookieRoadmap(save);
  const pct = Math.round((roadmap.completedCount / roadmap.steps.length) * 100);

  return (
    <div className="fixed inset-0 z-[75] bg-black/80 backdrop-blur-xs flex items-center justify-center p-2.5 sm:p-4">
      <div className="w-full max-w-xl max-h-[92%] bg-[#0F1322] pixel-frame-gold flex flex-col overflow-hidden shadow-[0_20px_55px_rgba(0,0,0,0.9)]">
        {/* Header */}
        <div className="px-4 py-3 bg-[#171C33] border-b border-white/15 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 bg-amber-500/20 border border-amber-400 flex items-center justify-center shrink-0">
              <HelpCircle className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <div className="text-[10px] font-mono text-amber-300 uppercase tracking-wider">
                ROOKIE COMMANDER GUIDE
              </div>
              <h2
                className="text-sm sm:text-base font-bold text-white truncate"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                คู่มือเริ่มต้น · เล่นยังไงให้เก่งไว
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              onClose();
            }}
            aria-label="ปิดคู่มือ"
            className="min-h-[36px] min-w-[36px] px-2.5 bg-rose-700 hover:bg-rose-600 text-white text-xs font-bold pixel-btn inline-flex items-center justify-center gap-1 cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
            <span className="hidden sm:inline">ปิด</span>
          </button>
        </div>

        {/* Sub-Tabs */}
        <div className="grid grid-cols-2 bg-[#0A0D18] border-b border-white/10 shrink-0">
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setTab('ROADMAP');
            }}
            className={`py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'ROADMAP'
                ? 'bg-[#D9B675] text-[#090B14]'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            1. ภารกิจมือใหม่ ({roadmap.completedCount}/{roadmap.steps.length})
          </button>
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setTab('BASICS');
            }}
            className={`py-2.5 px-3 text-xs font-bold transition-colors cursor-pointer ${
              tab === 'BASICS'
                ? 'bg-[#D9B675] text-[#090B14]'
                : 'text-slate-300 hover:bg-white/5'
            }`}
          >
            2. วิธีสู้ &amp; หน้าที่ของทุกเมนู
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3">
          {tab === 'ROADMAP' ? (
            <>
              <div className="bg-[#0A0E1B] border border-amber-400/35 p-3 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-amber-200">
                    {roadmap.allDone
                      ? '🎉 ยินดีด้วย! คุณผ่านพื้นฐานทั้งหมดแล้ว'
                      : `ขั้นตอนถัดไป: ${roadmap.nextStep?.title}`}
                  </span>
                  <span className="font-mono font-bold text-emerald-300">{pct}%</span>
                </div>
                <div className="h-2 bg-[#06080F] border border-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-amber-400 to-emerald-400 transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>

              <div className="space-y-2">
                {roadmap.steps.map((step) => {
                  const isCurrent = roadmap.nextStep?.id === step.id;
                  return (
                    <div
                      key={step.id}
                      className={`p-3 border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                        step.done
                          ? 'bg-emerald-950/25 border-emerald-500/40 opacity-85'
                          : isCurrent
                            ? 'bg-[#191E36] border-amber-400 shadow-[0_0_16px_rgba(251,191,36,0.2)]'
                            : 'bg-[#111629] border-white/10'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div
                          className={`w-6 h-6 shrink-0 flex items-center justify-center font-mono text-xs font-bold border ${
                            step.done
                              ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300'
                              : isCurrent
                                ? 'bg-amber-400 text-[#090B14] border-amber-200'
                                : 'bg-[#090C16] border-slate-600 text-slate-400'
                          }`}
                        >
                          {step.done ? <CheckCircle2 className="w-4 h-4" /> : step.stepNumber}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs sm:text-sm font-bold text-white flex items-center gap-1.5 flex-wrap">
                            <span>{step.title}</span>
                            {isCurrent && (
                              <span className="px-1.5 py-0.5 bg-amber-400 text-[#090B14] text-[9px] font-mono font-bold">
                                ทำขั้นนี้!
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] sm:text-xs text-slate-300 leading-relaxed mt-0.5">
                            {step.detail}
                          </p>
                        </div>
                      </div>

                      {!step.done && (
                        <button
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            onClose();
                            onNavigate(step.targetPanel);
                          }}
                          className={`min-h-[36px] px-3 py-1.5 text-xs font-bold pixel-btn inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer whitespace-nowrap ${
                            isCurrent
                              ? 'bg-amber-400 hover:bg-amber-300 text-[#090B14]'
                              : 'bg-[#1D2542] hover:bg-[#273259] text-slate-200'
                          }`}
                        >
                          <span>{step.ctaLabel}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            <div className="space-y-3 text-xs">
              <div className="bg-[#11162B] border border-cyan-500/35 p-3 space-y-2">
                <div className="font-bold text-cyan-300 flex items-center gap-1.5 text-sm">
                  <Zap className="w-4 h-4" />
                  <span>วิธีต่อสู้ในสนามรบ (Combat)</span>
                </div>
                <ul className="space-y-1.5 text-slate-200 leading-relaxed">
                  <li>
                    • <strong className="text-emerald-300">AUTO / MANUAL:</strong> ปุ่ม AUTO ให้ตัวละครสู้เองอัตโนมัติ เหมาะสำหรับฟาร์มไว (กด <strong className="text-sky-300">2x</strong> เร่งความเร็วได้) หรือกดปิดเป็น MANUAL เพื่อเลือกการ์ดโจมตีเอง
                  </li>
                  <li>
                    • <strong className="text-cyan-300">แต้ม AP (สูงสุด 3):</strong> ใช้ท่า Basic เพื่อเพิ่ม +1 AP และใช้ Active Skill (-1 AP) หรือ Guard (-1 AP) เพื่อลด Stress
                  </li>
                  <li>
                    • <strong className="text-amber-300">ท่าไม้ตาย (Energy 100):</strong> เมื่อหลอดสีฟ้าใต้ HP เต็ม 100 จะใช้ท่าไม้ตายประจำตัวพร้อมคัทซีนพิเศษโดยไม่เสีย AP!
                  </li>
                </ul>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {[
                  { icon: Swords, color: 'text-orange-300', name: 'PLAY / INFINITE', desc: 'โหมดลุยด่านไม่สิ้นสุด เก็บ Gold & EXP ไต่ชั้นพบบอสทุก 3 ชั้น' },
                  { icon: Sparkles, color: 'text-pink-300', name: 'SUMMON', desc: 'สุ่มกาชาหาไรเดอร์ใหม่ด้วย Gems หรือตั๋วกิจกรรม (การันตีทุก 10 โรล)' },
                  { icon: Users, color: 'text-emerald-300', name: 'TEAM', desc: 'จัดตำแหน่ง 3 ไรเดอร์ (หน้า-กลาง-หลัง) หรือกดจัดทีมอัตโนมัติ' },
                  { icon: Shield, color: 'text-indigo-300', name: 'HEROES', desc: 'อัปเลเวล อัปสกิล ปลดล็อกร่าง Final Form และสวมใส่ Relic' },
                  { icon: Backpack, color: 'text-amber-300', name: 'BAG', desc: 'จัดการ Relic ย่อยของเหลือใช้ และคราฟต์ Relic ระดับสูง' },
                  { icon: Compass, color: 'text-violet-300', name: 'MODES & CODEX', desc: 'เข้าเล่น Rider Chess, เนื้อเรื่อง Crisis, หอคอย 100 ชั้น, ฐานทัพ และ Raid' },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <div key={item.name} className="bg-[#0B0E1A] border border-white/10 p-2.5 flex items-start gap-2.5">
                      <Icon className={`w-4 h-4 shrink-0 mt-0.5 ${item.color}`} />
                      <div>
                        <div className={`font-mono font-bold text-[11px] ${item.color}`}>{item.name}</div>
                        <div className="text-[11px] text-slate-300 leading-snug mt-0.5">{item.desc}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="bg-[#0B0E1A] border border-white/10 p-2.5 flex items-center gap-2 text-[11px] text-slate-300">
                <BookOpen className="w-4 h-4 text-sky-300 shrink-0" />
                <span>กด <strong className="text-amber-300">CHEST</strong> มุมขวาบนเพื่อรับรางวัลฟาร์มออฟไลน์ได้ทุกเมื่อ!</span>
              </div>
            </div>
          )}
        </div>

        {/* Footer CTA */}
        <div className="px-4 py-2.5 bg-[#14182B] border-t border-white/15 flex items-center justify-between gap-2 shrink-0">
          <span className="text-[11px] text-slate-400 hidden sm:inline">
            เปิดดูคู่มือนี้ใหม่ได้ตลอดที่ปุ่ม <strong className="text-amber-300">?</strong> ด้านบน
          </span>
          <div className="flex items-center gap-2 ml-auto w-full sm:w-auto">
            {roadmap.nextStep && (
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  onClose();
                  onNavigate(roadmap.nextStep!.targetPanel);
                }}
                className="flex-1 sm:flex-initial min-h-[40px] px-4 bg-gradient-to-r from-[#D9B675] to-[#FDE68A] hover:brightness-105 text-[#090B14] text-xs font-bold pixel-btn inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <span>{roadmap.nextStep.ctaLabel}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                soundFx.tap();
                onClose();
              }}
              className="min-h-[40px] px-4 bg-[#1E2540] hover:bg-[#2A3357] text-slate-200 text-xs font-bold pixel-btn cursor-pointer"
            >
              เข้าใจแล้ว
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
