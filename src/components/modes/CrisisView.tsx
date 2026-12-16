import React, { useState } from 'react';
import { BookOpen, CheckCircle2, Flame, Hammer, Repeat, ShieldAlert, Swords, Zap } from 'lucide-react';
import { CRISIS_MISSIONS, DIFFICULTY_META } from '../../data/modesData';
import { formatRelicStatValue, RELIC_STAT_LABELS } from '../../data/relics';
import {
  CrisisCategory,
  CrisisMissionDefinition,
  DifficultyTier,
  PlayerSaveState,
  Rarity,
} from '../../types/game';
import { computeTeamPower, createEquipmentByRarity, getEffectiveCommanderExp } from '../../utils/gameLogic';
import { soundFx } from '../../utils/soundFx';
import { ModeBattleConfig } from '../ModeBattleModal';

interface CrisisViewProps {
  save: PlayerSaveState;
  onUpdateSave: (updater: (prev: PlayerSaveState) => PlayerSaveState) => void;
  onLaunchBattle: (config: ModeBattleConfig) => void;
  onGoToTeam: () => void;
}

const CATEGORIES: Array<{ id: 'ALL' | CrisisCategory; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'ALL', label: 'ทั้งหมด', icon: Swords },
  { id: 'STORY', label: 'Story เนื้อเรื่อง', icon: BookOpen },
  { id: 'TRAINING', label: 'Training ฝึกฝน', icon: Zap },
  { id: 'MATERIAL', label: 'Material วัตถุดิบ', icon: Hammer },
  { id: 'EQUIPMENT', label: 'Equipment อุปกรณ์', icon: Flame },
  { id: 'SKILL_TRIAL', label: 'Skill Trial', icon: ShieldAlert },
];

export const CrisisView: React.FC<CrisisViewProps> = ({
  save,
  onUpdateSave,
  onLaunchBattle,
  onGoToTeam,
}) => {
  const [catFilter, setCatFilter] = useState<'ALL' | CrisisCategory>('ALL');
  const [difficulty, setDifficulty] = useState<DifficultyTier>('NORMAL');
  const [notice, setNotice] = useState<string | null>(null);

  const teamPower = computeTeamPower(save);
  const hasTeam = save.teamIds.some((id) => Boolean(id && save.heroes[id]?.unlocked));
  const diffMeta = DIFFICULTY_META[difficulty];

  const missions = catFilter === 'ALL' ? CRISIS_MISSIONS : CRISIS_MISSIONS.filter((m) => m.category === catFilter);

  const grantMissionRewards = (mission: CrisisMissionDefinition, mult: number, tier: DifficultyTier) => {
    const r = mission.rewards;
    const goldGain = Math.round(r.gold * mult);
    const expGain = Math.round(r.exp * mult);
    const gemGain = Math.round(r.gems * (tier === 'EXTREME' ? 1.5 : tier === 'HARD' ? 1.25 : 1));
    const coreGain = Math.round(r.coreCrystal * mult);
    const skillGain = Math.round(r.skillModule * mult);
    const alloyGain = Math.round(r.gearAlloy * mult);

    const baseChance = mission.category === 'EQUIPMENT' ? 1 : Math.max(0.6, r.equipDropChance);
    const dropChance = Math.min(1, baseChance * (tier === 'EXTREME' ? 1.25 : tier === 'HARD' ? 1.1 : 1));
    const rolledRarity: Rarity =
      tier === 'EXTREME'
        ? Math.random() < 0.15
          ? 'UR'
          : 'SSR'
        : tier === 'HARD'
          ? Math.random() < 0.25
            ? 'SSR'
            : 'SR'
          : Math.random() < 0.25
            ? 'SR'
            : 'R';
    const dropped = Math.random() < dropChance ? createEquipmentByRarity(rolledRarity) : null;

    const cmdExpGain = Math.round(
      (tier === 'EXTREME' ? 360 : tier === 'HARD' ? 280 : 220) * (mult > 2 ? 2 : 1)
    );

    onUpdateSave((prev) => {
      const prevCleared = prev.crisis.cleared[mission.id] || [];
      const nextCleared = prevCleared.includes(tier) ? prevCleared : [...prevCleared, tier];
      return {
        ...prev,
        gold: prev.gold + goldGain,
        expPool: prev.expPool + expGain,
        gems: prev.gems + gemGain,
        totalBattlesWon: prev.totalBattlesWon + 1,
        commanderExp: getEffectiveCommanderExp(prev) + cmdExpGain,
        materials: {
          ...prev.materials,
          coreCrystal: prev.materials.coreCrystal + coreGain,
          skillModule: prev.materials.skillModule + skillGain,
          gearAlloy: prev.materials.gearAlloy + alloyGain,
        },
        inventory: dropped ? [dropped, ...prev.inventory] : prev.inventory,
        crisis: {
          cleared: {
            ...prev.crisis.cleared,
            [mission.id]: nextCleared,
          },
        },
      };
    });

    const statText = dropped?.mainStat
      ? ` [${RELIC_STAT_LABELS[dropped.mainStat.key].label} ${formatRelicStatValue(dropped.mainStat)}]`
      : '';
    setNotice(
      `+${goldGain} Gold · +${expGain} Hero EXP · +${cmdExpGain} TB EXP · +${gemGain} Gems · วัสดุ (+${coreGain} Core / +${skillGain} Skill / +${alloyGain} Alloy)${
        dropped ? ` · ได้รับ Relic: ${dropped.name} (${dropped.rarity})${statText}` : ''
      }`
    );
    window.setTimeout(() => setNotice(null), 3600);
  };

  const handleFight = (mission: CrisisMissionDefinition) => {
    if (!hasTeam) {
      onGoToTeam();
      return;
    }
    soundFx.tap();
    const scaledEnemies = mission.enemies.map((e) => ({
      ...e,
      hp: Math.round(e.hp * diffMeta.statMult),
      atk: Math.round(e.atk * (1 + (diffMeta.statMult - 1) * 0.72)),
      def: Math.round(e.def * (1 + (diffMeta.statMult - 1) * 0.65)),
    }));

    onLaunchBattle({
      modeTitle: `RIDER CRISIS · ${diffMeta.label.toUpperCase()}`,
      stageTitle: `${mission.code} · ${mission.name}`,
      subtitle: mission.specialCondition,
      backgroundImage: mission.backgroundImage,
      enemies: scaledEnemies,
      startEnergyBonus: mission.category === 'SKILL_TRIAL' ? 30 : 0,
      stressMult: mission.id === 'crisis-story-2' ? 1.25 : 1,
      heroAtkModPct: mission.id === 'crisis-story-2' ? 10 : 0,
      onCancel: () => {},
      onFinish: ({ outcome }) => {
        if (outcome === 'VICTORY') {
          grantMissionRewards(mission, diffMeta.rewardMult, difficulty);
        }
      },
    });
  };

  const handleRepeatFarm = (mission: CrisisMissionDefinition) => {
    soundFx.buff();
    grantMissionRewards(mission, diffMeta.rewardMult * 3, difficulty);
  };

  return (
    <div className="space-y-4">
      <section className="bg-[#0B0E1A]/95 border border-orange-500/45 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono tracking-widest text-orange-300 uppercase">
            MODE 02 · STORY &amp; RESOURCE FARMING OPERATIONS
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#F1EDE4] inline-flex items-center gap-2" style={{ fontFamily: 'var(--font-display)' }}>
            <Swords className="w-5 h-5 text-orange-400" />
            <span>RIDER CRISIS · ภารกิจวิกฤต</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <div className="bg-[#13182E] border border-white/15 px-2.5 py-1.5">
            Core: <strong className="text-cyan-300">{save.materials.coreCrystal}</strong>
          </div>
          <div className="bg-[#13182E] border border-white/15 px-2.5 py-1.5">
            Skill Mod: <strong className="text-amber-300">{save.materials.skillModule}</strong>
          </div>
          <div className="bg-[#13182E] border border-white/15 px-2.5 py-1.5">
            Alloy: <strong className="text-emerald-300">{save.materials.gearAlloy}</strong>
          </div>
        </div>
      </section>

      {notice && (
        <div className="bg-emerald-950/90 border border-emerald-400 px-3.5 py-2 text-xs font-mono text-emerald-200">
          {notice}
        </div>
      )}

      {/* Difficulty & Category Filters */}
      <div className="flex flex-wrap items-center justify-between gap-2 bg-[#0B0E1A] p-2 border border-[#28314D]">
        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((c) => {
            const Icon = c.icon;
            return (
              <button
                key={c.id}
                onClick={() => {
                  soundFx.tap();
                  setCatFilter(c.id);
                }}
                className={`min-h-[36px] px-3 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                  catFilter === c.id ? 'bg-[#D9B675] text-[#090B14] font-bold' : 'bg-[#14192E] text-slate-300 hover:text-white'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{c.label}</span>
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-1.5">
          {(['NORMAL', 'HARD', 'EXTREME'] as DifficultyTier[]).map((d) => (
            <button
              key={d}
              onClick={() => {
                soundFx.tap();
                setDifficulty(d);
              }}
              className={`min-h-[36px] px-3 text-xs font-mono font-bold border cursor-pointer ${
                difficulty === d ? DIFFICULTY_META[d].badge : 'bg-[#12172A] border-white/10 text-slate-400'
              }`}
            >
              {DIFFICULTY_META[d].label}
            </button>
          ))}
        </div>
      </div>

      {/* Mission Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {missions.map((m) => {
          const rec = Math.round(m.recommendedPower * diffMeta.statMult);
          const isCleared = (save.crisis.cleared[m.id] || []).includes(difficulty);
          return (
            <div key={m.id} className="bg-[#0B0E1A] border border-[#28314D] overflow-hidden flex flex-col justify-between">
              <div>
                <div className="relative h-24 bg-black border-b border-white/10 overflow-hidden">
                  <img src={m.backgroundImage} alt={m.name} className="w-full h-full object-cover pixelated opacity-80" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#0B0E1A] via-[#0B0E1A]/40 to-transparent" />
                  <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between">
                    <div>
                      <span className="text-[10px] font-mono text-orange-300">{m.code} · {m.category}</span>
                      <h3 className="text-sm font-bold text-white">{m.name}</h3>
                    </div>
                    {isCleared && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-mono text-emerald-300 bg-emerald-950/90 border border-emerald-500/60 px-2 py-0.5">
                        <CheckCircle2 className="w-3 h-3" /> CLEARED
                      </span>
                    )}
                  </div>
                </div>

                <div className="p-3.5 space-y-2">
                  <p className="text-xs text-slate-300 leading-relaxed">{m.description}</p>
                  {m.specialCondition && (
                    <div className="bg-[#18132E] border border-violet-500/40 px-2.5 py-1.5 text-[11px] text-violet-200">
                      เงื่อนไขพิเศษ: {m.specialCondition}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono pt-1">
                    <span className={teamPower >= rec ? 'text-emerald-300' : 'text-rose-300'}>
                      REC PWR: {rec.toLocaleString()}
                    </span>
                    <span className="text-amber-300">
                      +{Math.round(m.rewards.gold * diffMeta.rewardMult)}G · +{Math.round(m.rewards.exp * diffMeta.rewardMult)} EXP
                    </span>
                  </div>
                </div>
              </div>

              <div className="p-3 pt-0 flex flex-wrap items-center gap-2">
                <button
                  onClick={() => handleFight(m)}
                  className="flex-1 min-h-[40px] px-3 bg-gradient-to-r from-orange-500 to-red-600 hover:from-orange-400 hover:to-red-500 text-white text-xs font-bold pixel-btn cursor-pointer"
                >
                  {hasTeam ? `เข้าต่อสู้ (${diffMeta.label})` : 'จัดทีมก่อนสู้'}
                </button>
                {isCleared && (
                  <button
                    onClick={() => handleRepeatFarm(m)}
                    className="min-h-[40px] px-3 bg-[#1A2544] hover:bg-[#23325C] border border-cyan-400/50 text-cyan-200 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Repeat className="w-3.5 h-3.5" />
                    <span>Auto Farm ×3</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};
