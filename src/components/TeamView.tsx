import React, { useState } from 'react';
import { Check, Flame, Layers, RefreshCw, Shield, Swords, Trash2, Users } from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import { PlayerSaveState, RiderFormMode } from '../types/game';
import { computeHeroStats, computeTeamPower, RARITY_COLORS } from '../utils/gameLogic';
import { getConflictingTeamHeroId } from '../utils/mutekiUnlock';
import { soundFx } from '../utils/soundFx';
import { getActiveSkillApCost } from '../utils/combatBuffEngine';
import { PixelSprite } from './PixelSprite';

interface TeamViewProps {
  save: PlayerSaveState;
  onUpdateTeam: (nextTeam: (string | null)[]) => void;
  onStartBattle: () => void;
}

const SLOT_LABELS = [
  { code: '01', name: 'VANGUARD', desc: 'แนวหน้า · รับแรงปะทะ & เปิดคอมโบ' },
  { code: '02', name: 'CENTER', desc: 'แกนกลาง · สร้างจังหวะการ์ดสกิล' },
  { code: '03', name: 'REAR', desc: 'แนวหลัง · ซัพพอร์ต & ลด Stress' },
];

export const TeamView: React.FC<TeamViewProps> = ({ save, onUpdateTeam, onStartBattle }) => {
  const [selectedSlot, setSelectedSlot] = useState<number>(0);
  const [teamNotice, setTeamNotice] = useState<string | null>(null);

  const unlockedChars = CHARACTERS.filter((c) => save.heroes[c.id]?.unlocked);
  const teamPower = computeTeamPower(save);
  const activeCount = save.teamIds.filter(Boolean).length;

  const activeChars = save.teamIds
    .map((id) => (id ? CHARACTER_MAP[id] : null))
    .filter((c): c is NonNullable<typeof c> => Boolean(c));

  const hasStressRelief = activeChars.some(
    (c) => c.activeSkill.target === 'TEAM_HEAL' || c.activeSkill.target === 'TEAM_DEF_BUFF'
  );

  const showNotice = (msg: string) => {
    setTeamNotice(msg);
    window.setTimeout(() => setTeamNotice(null), 3600);
  };

  const assignHeroToSlot = (charId: string) => {
    soundFx.tap();
    const next = [...save.teamIds];
    const existingIdx = next.indexOf(charId);
    const conflictId = getConflictingTeamHeroId(charId);
    const conflictIdx = conflictId ? next.indexOf(conflictId) : -1;

    if (existingIdx !== -1 && existingIdx !== selectedSlot) {
      const prevInTarget = next[selectedSlot];
      next[existingIdx] = prevInTarget;
      next[selectedSlot] = charId;
    } else if (existingIdx === selectedSlot) {
      next[selectedSlot] = null;
    } else {
      next[selectedSlot] = charId;
      if (conflictIdx !== -1 && conflictIdx !== selectedSlot) {
        next[conflictIdx] = null;
        showNotice('ใส่ Ex-Aid และ Hyper Muteki ลงทีมพร้อมกันไม่ได้ — สลับตัวให้อัตโนมัติ');
      }
    }
    onUpdateTeam(next);
  };

  const handleAutoBestTeam = () => {
    soundFx.buff();
    const sorted = [...unlockedChars].sort((a, b) => {
      const pa = computeHeroStats(a, save.heroes[a.id], save.inventory, save.base?.research).power;
      const pb = computeHeroStats(b, save.heroes[b.id], save.inventory, save.base?.research).power;
      return pb - pa;
    });
    const picked: string[] = [];
    for (const c of sorted) {
      if (picked.length >= 3) break;
      const conflict = getConflictingTeamHeroId(c.id);
      if (conflict && picked.includes(conflict)) continue;
      picked.push(c.id);
    }
    const best = [picked[0] || null, picked[1] || null, picked[2] || null];
    onUpdateTeam(best);
  };

  return (
    <div className="space-y-4">
      {/* HSR PARTY SETUP HEADER + ACTION BAR */}
      <section className="bg-[#0B0E1A]/95 border border-[#D9B675]/45 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232B45] pb-3">
          <div>
            <div className="text-[10px] font-mono tracking-widest text-[#D9B675] uppercase">
              ASTRAL EXPRESS SQUAD · CHAOS DECK {activeCount}/3
            </div>
            <h1 className="text-lg sm:text-xl font-bold text-[#F1EDE4]" style={{ fontFamily: 'var(--font-display)' }}>
              PARTY FORMATION
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="bg-[#12172B] border border-[#D9B675]/40 px-3 py-1.5 text-xs font-mono tabular-nums">
              <span className="text-slate-400 mr-1.5">TEAM PWR</span>
              <strong className="text-[#FDE68A]">{teamPower.toLocaleString()}</strong>
            </div>

            <button
              disabled={unlockedChars.length === 0}
              onClick={handleAutoBestTeam}
              className="min-h-[40px] px-3.5 py-1.5 text-xs font-semibold bg-[#171E36] hover:bg-[#212B4D] disabled:opacity-45 text-[#D9B675] border border-[#D9B675]/45 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Auto-Form Best</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                onUpdateTeam([null, null, null]);
              }}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium bg-[#14192B] hover:bg-[#1E253D] text-slate-300 border border-[#2C3552] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Clear</span>
            </button>

            <button
              disabled={activeCount === 0}
              onClick={() => {
                soundFx.tap();
                onStartBattle();
              }}
              className="min-h-[40px] px-5 py-1.5 text-xs font-bold bg-[#D9B675] hover:bg-[#FDE68A] disabled:opacity-45 text-[#090B14] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <Swords className="w-4 h-4" />
              <span>ENTER COMBAT</span>
            </button>
          </div>
        </div>

        {/* 3 HSR ASTRAL DEPLOYMENT PEDESTALS */}
        <div className="grid grid-cols-3 gap-3">
          {save.teamIds.map((charId, idx) => {
            const isSelected = selectedSlot === idx;
            const char = charId ? CHARACTER_MAP[charId] : null;
            const prog = charId ? save.heroes[charId] : null;
            const stats = char && prog ? computeHeroStats(char, prog, save.inventory, save.base?.research) : null;
            const slotMeta = SLOT_LABELS[idx];

            return (
              <div
                key={idx}
                onClick={() => {
                  soundFx.tap();
                  setSelectedSlot(idx);
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setSelectedSlot(idx);
                }}
                className={`relative p-3 border-2 transition-all cursor-pointer flex flex-col justify-between min-h-[168px] ${
                  isSelected
                    ? 'border-[#FDE68A] bg-[radial-gradient(circle_at_top,rgba(217,182,117,0.16),rgba(13,17,31,0.98))]'
                    : 'border-[#27314F] bg-[#0E1220] hover:border-[#D9B675]/60'
                }`}
              >
                <div className="flex items-center justify-between text-xs border-b border-[#222B45] pb-2">
                  <div>
                    <span className="font-mono font-bold text-[#FDE68A] mr-1.5">{slotMeta.code}</span>
                    <span className="font-bold text-slate-200 tracking-wide">{slotMeta.name}</span>
                  </div>
                  {char && (
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        soundFx.tap();
                        const next = [...save.teamIds];
                        next[idx] = null;
                        onUpdateTeam(next);
                      }}
                      className="text-[11px] text-rose-300 hover:text-rose-200 underline cursor-pointer px-1.5 py-0.5"
                    >
                      Remove
                    </button>
                  )}
                </div>

                {char && prog && stats ? (() => {
                  const fm: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
                  const fd = fm === 'FINAL' ? getRiderFormDef(char.id) : null;
                  const effSkills = getEffectiveSkills(char, fm);
                  return (
                  <div className="space-y-2.5 my-2">
                    <div className="flex items-center gap-3">
                      <div className="p-1 bg-[#090C16] border border-[#2C3654]">
                        <PixelSprite
                          character={char}
                          mode="FULL_BODY"
                          anim="IDLE"
                          size={82}
                          formMode={fm}
                          customImageUrl={prog.customFullBodyImage}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="text-sm font-bold text-[#F1EDE4] truncate flex items-center gap-1.5">
                          <span className="truncate">{getDisplayRiderName(char, fm)}</span>
                          {fd && (
                            <span className="px-1 bg-amber-400/20 border border-amber-400 text-amber-300 font-mono text-[9px] shrink-0">
                              {fd.badgeLabel}
                            </span>
                          )}
                          {char.isLimited && (
                            <span className="px-1 bg-teal-500/20 border border-teal-400/60 text-teal-200 font-mono text-[9px] shrink-0">
                              LIMITED
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] font-mono text-sky-300 truncate">
                          {char.rarity} · Lv.{prog.level} · {char.element}
                        </div>
                        {char.preferredPositions?.length && (
                          <div className="text-[9px] font-mono text-teal-300 truncate">
                            Fit: {char.preferredPositions.join(' / ')}
                          </div>
                        )}
                        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[10px] font-mono tabular-nums pt-0.5">
                          <span className="text-emerald-300">HP {stats.hp}</span>
                          <span className="text-rose-300">ATK {stats.atk}</span>
                          <span className="text-sky-300">DEF {stats.def}</span>
                          <span className="text-amber-300">SPD {stats.spd}</span>
                        </div>
                      </div>
                    </div>

                    {/* CZN Cards contributed by this Rider */}
                    <div className="bg-[#080B14] border border-[#242C46] p-2 text-[10px] font-mono space-y-0.5">
                      <div className="flex items-center justify-between text-sky-300 truncate">
                        <span>[{getActiveSkillApCost(effSkills.activeSkill)} AP] {fd ? fd.enhancedSkillName : effSkills.activeSkill.name}</span>
                        <span className="text-slate-400">SKILL</span>
                      </div>
                      <div className="flex items-center justify-between text-amber-300 truncate">
                        <span className="inline-flex items-center gap-1">
                          <Flame className="w-3 h-3 shrink-0" />
                          <span>
                            [{(effSkills.ultimateSkill.apDelta ?? 0) > 0 ? `+${effSkills.ultimateSkill.apDelta}` : '0'} AP]{' '}
                            {fd ? fd.enhancedUltimateName : effSkills.ultimateSkill.name}
                          </span>
                        </span>
                        <span className="text-amber-200">EGO</span>
                      </div>
                      {effSkills.passiveSkill && (
                        <div className="flex items-center justify-between text-teal-300 truncate">
                          <span>✦ {effSkills.passiveSkill.name}</span>
                          <span className="text-teal-200">PASSIVE</span>
                        </div>
                      )}
                    </div>
                  </div>
                  );
                })() : (
                  <div className="my-auto flex flex-col items-center justify-center gap-1.5 text-slate-500 py-6 text-center">
                    <Users className="w-6 h-6" />
                    <span className="text-xs font-semibold text-slate-300">Empty Pedestal</span>
                    <span className="text-[10px] text-slate-500">{slotMeta.desc}</span>
                  </div>
                )}

                {isSelected && <div className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#FDE68A]" />}
              </div>
            );
          })}
        </div>

        {/* CZN Tactical Deck & Synergy Bar */}
        <div className="bg-[#121024] border border-violet-500/40 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-violet-200">
            <Layers className="w-4 h-4 text-violet-300 shrink-0" />
            <span>
              <strong>Chaos Zero Protocol:</strong> 3 AP ต่อเทิร์น · การ์ดสกิล ({activeCount * 2} ใบในเด็ค) ·{' '}
              {hasStressRelief ? (
                <span className="text-emerald-300 font-semibold">มีสายลด Stress/Heal พร้อม</span>
              ) : (
                <span className="text-amber-300">สายบุกเน้น Epiphany Burst</span>
              )}
            </span>
          </div>
          <span className="font-mono text-[11px] text-slate-300">
            กำลังเลือกตำแหน่ง: <strong className="text-[#FDE68A]">Slot {selectedSlot + 1}</strong>
          </span>
        </div>

        {teamNotice && (
          <div className="bg-amber-950/75 border border-amber-400/80 px-3.5 py-2 text-xs font-mono text-amber-200">
            {teamNotice}
          </div>
        )}
      </section>

      {/* HSR ROSTER SELECTOR GRID */}
      <section className="bg-[#0B0E1A]/95 border border-[#28314D] p-4 sm:p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-[#FDE68A] inline-flex items-center gap-2">
            <Shield className="w-4 h-4" />
            <span>เลือก Rider ลง {SLOT_LABELS[selectedSlot].name} (Slot {selectedSlot + 1})</span>
          </h2>
          <span className="text-xs font-mono text-slate-400">{unlockedChars.length} Riders Unlocked</span>
        </div>

        {unlockedChars.length === 0 ? (
          <div className="bg-[#0E1220] border border-[#242B42] p-6 text-center text-xs text-slate-300">
            ยังไม่มี Rider ในคลัง — กรุณาไปที่หน้า <strong className="text-[#FDE68A]">SUMMON</strong> เพื่อสุ่มปลดล็อกตัวละครแรกของคุณก่อน
          </div>
        ) : (
          <div className="grid grid-cols-5 lg:grid-cols-6 gap-2.5">
            {unlockedChars.map((char) => {
              const prog = save.heroes[char.id];
              const stats = computeHeroStats(char, prog, save.inventory, save.base?.research);
              const inSlotIdx = save.teamIds.indexOf(char.id);
              const conflictId = getConflictingTeamHeroId(char.id);
              const hasConflictInTeam = Boolean(conflictId && save.teamIds.includes(conflictId));
              const rc = RARITY_COLORS[char.rarity];

              return (
                <button
                  key={char.id}
                  onClick={() => assignHeroToSlot(char.id)}
                  className={`p-2.5 border text-left transition-all cursor-pointer flex flex-col items-center ${
                    inSlotIdx !== -1
                      ? 'border-[#FDE68A] bg-[#1C233D] ring-1 ring-[#D9B675]/60'
                      : `${rc.border} bg-[#0F1322] hover:bg-[#171E35]`
                  }`}
                >
                  <div className="w-full flex items-center justify-between text-[10px]">
                    <span className={`font-mono font-bold ${char.isLimited ? 'text-teal-300' : rc.text}`}>
                      {char.rarity === 'SECRET' ? 'SECRET' : char.isLimited ? 'LTD SSR' : char.rarity}
                    </span>
                    {inSlotIdx !== -1 ? (
                      <span className="font-mono font-bold text-[#FDE68A] inline-flex items-center gap-0.5">
                        <Check className="w-3 h-3" /> S{inSlotIdx + 1}
                      </span>
                    ) : hasConflictInTeam ? (
                      <span className="font-mono text-[9px] text-amber-300">
                        {char.id === 'PR-020M' ? 'สลับแทน Ex-Aid' : 'สลับแทน Muteki'}
                      </span>
                    ) : (
                      <span className="font-mono tabular-nums text-slate-400">Lv.{prog.level}</span>
                    )}
                  </div>

                  <PixelSprite
                    character={char}
                    mode="FULL_BODY"
                    anim="IDLE"
                    size={64}
                    formMode={prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE'}
                    customImageUrl={prog.customFullBodyImage}
                  />

                  <div className="w-full text-center mt-1">
                    <div className="text-xs font-bold text-[#F1EDE4] truncate">
                      {getDisplayRiderName(char, prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE')}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-slate-400">
                      PWR {stats.power.toLocaleString()}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
