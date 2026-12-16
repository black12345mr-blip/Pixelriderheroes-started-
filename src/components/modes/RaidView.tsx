import React, { useState } from 'react';
import { AlertTriangle, Crown, Flame, Globe, Skull, Trophy } from 'lucide-react';
import {
  DIFFICULTY_META,
  RAID_BOSSES,
  RAID_COOP_MILESTONES,
  RAID_LEADERBOARD_RIVALS,
} from '../../data/modesData';
import { formatRelicStatValue, RELIC_STAT_LABELS, rollSecretRaidRelic } from '../../data/relics';
import { DifficultyTier, EnemyDefinition, EquipmentItem, PlayerSaveState, Rarity, RaidBossDefinition } from '../../types/game';
import { computeTeamPower, createEquipmentByRarity, getEffectiveCommanderExp } from '../../utils/gameLogic';
import { soundFx } from '../../utils/soundFx';
import { ModeBattleConfig } from '../ModeBattleModal';
import { PixelSprite } from '../PixelSprite';

interface RaidViewProps {
  save: PlayerSaveState;
  onUpdateSave: (updater: (prev: PlayerSaveState) => PlayerSaveState) => void;
  onLaunchBattle: (config: ModeBattleConfig) => void;
  onGoToTeam: () => void;
}

const GLOBAL_WORLD_BOSS_MAX_HP = 1_000_000;

export const RaidView: React.FC<RaidViewProps> = ({
  save,
  onUpdateSave,
  onLaunchBattle,
  onGoToTeam,
}) => {
  const [selectedBossId, setSelectedBossId] = useState(RAID_BOSSES[0].id);
  const [difficulty, setDifficulty] = useState<DifficultyTier>('NORMAL');
  const [subTab, setSubTab] = useState<'ASSAULT' | 'RANKING' | 'SHOP'>('ASSAULT');
  const [notice, setNotice] = useState<string | null>(null);

  const teamPower = computeTeamPower(save);
  const hasTeam = save.teamIds.some((id) => Boolean(id && save.heroes[id]?.unlocked));
  const boss = RAID_BOSSES.find((b) => b.id === selectedBossId) || RAID_BOSSES[0];
  const diffMeta = DIFFICULTY_META[difficulty];

  const showNotice = (msg: string, durationMs = 3600) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), durationMs);
  };

  // Simulated community global progress + player's real contribution
  const communityBaseDamage = 642_500;
  const worldRemainingHp = Math.max(
    0,
    GLOBAL_WORLD_BOSS_MAX_HP - communityBaseDamage - save.raid.coopContributionDamage
  );
  const worldHpPct = Math.round((worldRemainingHp / GLOBAL_WORLD_BOSS_MAX_HP) * 100);

  const toEnemyDef = (rb: RaidBossDefinition, mult: number): EnemyDefinition => ({
    id: `${rb.id}-enemy`,
    name: rb.name,
    isBoss: true,
    spriteId: rb.spriteId,
    level: difficulty === 'EXTREME' ? 45 : difficulty === 'HARD' ? 25 : 15,
    element: rb.element,
    hp: Math.round(rb.baseHp * mult),
    atk: Math.round(rb.baseAtk * (1 + (mult - 1) * 0.65)),
    def: Math.round(rb.baseDef * (1 + (mult - 1) * 0.55)),
    spd: rb.baseSpd,
    skillName: rb.skillName,
    skillMultiplier: rb.skillMultiplier,
    palette: { body: '#7F1D1D', dark: '#090A0F', accent: '#F59E0B', eye: '#EF4444' },
  });

  const handleStartRaid = () => {
    if (!hasTeam) {
      onGoToTeam();
      return;
    }
    soundFx.tap();
    const enemyBoss = toEnemyDef(boss, diffMeta.statMult);

    onLaunchBattle({
      modeTitle: `RIDER RAID · ${boss.schedule} (${diffMeta.label.toUpperCase()})`,
      stageTitle: boss.name,
      subtitle: `${boss.mechanicTitle}: ${boss.mechanicDesc}`,
      backgroundImage: boss.backgroundImage,
      enemies: [enemyBoss],
      maxWaves: 12,
      isRaid: true,
      stressMult: boss.schedule === 'WEEKLY' ? 1.35 : 1.1,
      onCancel: () => {},
      onFinish: ({ outcome, damageDealt, turnsUsed }) => {
        const speedBonus = outcome === 'VICTORY' ? Math.max(500, (13 - turnsUsed) * 450) : 0;
        const score = Math.round((damageDealt + speedBonus) * diffMeta.rewardMult);
        const coinGain = Math.max(35, Math.round((damageDealt / 180 + (outcome === 'VICTORY' ? 60 : 20)) * diffMeta.rewardMult));
        const gemGain = outcome === 'VICTORY' ? Math.round(90 * diffMeta.rewardMult) : 25;

        let dropItem: EquipmentItem | null = null;
        let secretDrop: EquipmentItem | null = null;

        if (outcome === 'VICTORY') {
          const dropRarity: Rarity =
            difficulty === 'EXTREME'
              ? 'UR'
              : difficulty === 'HARD'
                ? Math.random() < 0.25
                  ? 'UR'
                  : 'SSR'
                : Math.random() < 0.3
                  ? 'SSR'
                  : 'SR';
          dropItem = createEquipmentByRarity(dropRarity);
          // Raid Boss exclusive SECRET Relic set (0.002% drop rate)
          secretDrop = rollSecretRaidRelic();
        }

        const gainedRelics = [secretDrop, dropItem].filter((x): x is EquipmentItem => Boolean(x));

        const cmdExpGain = outcome === 'VICTORY' ? Math.round(300 * diffMeta.rewardMult) : 90;

        onUpdateSave((prev) => ({
          ...prev,
          raidCoins: prev.raidCoins + coinGain,
          gems: prev.gems + gemGain,
          gold: prev.gold + Math.round(450 * diffMeta.rewardMult),
          totalBattlesWon: prev.totalBattlesWon + (outcome === 'VICTORY' ? 1 : 0),
          commanderExp: getEffectiveCommanderExp(prev) + cmdExpGain,
          materials: {
            ...prev.materials,
            coreCrystal: prev.materials.coreCrystal + (outcome === 'VICTORY' ? 6 : 2),
          },
          inventory: gainedRelics.length > 0 ? [...gainedRelics, ...prev.inventory] : prev.inventory,
          raid: {
            ...prev.raid,
            dailyBestScore: boss.schedule === 'DAILY' ? Math.max(prev.raid.dailyBestScore, score) : prev.raid.dailyBestScore,
            weeklyBestScore: boss.schedule === 'WEEKLY' ? Math.max(prev.raid.weeklyBestScore, score) : prev.raid.weeklyBestScore,
            seasonBestScore: boss.schedule === 'SEASON' ? Math.max(prev.raid.seasonBestScore, score) : prev.raid.seasonBestScore,
            totalDamageDealt: prev.raid.totalDamageDealt + damageDealt,
            coopContributionDamage:
              boss.schedule === 'COOP_EVENT'
                ? prev.raid.coopContributionDamage + damageDealt
                : prev.raid.coopContributionDamage,
            attemptsToday: prev.raid.attemptsToday + 1,
          },
        }));

        const mainInfo = dropItem?.mainStat
          ? ` [${RELIC_STAT_LABELS[dropItem.mainStat.key].label} ${formatRelicStatValue(dropItem.mainStat)}]`
          : '';
        showNotice(
          `${secretDrop ? `SECRET RELIC JACKPOT! ${secretDrop.name} (0.002%) · ` : ''}Raid Score: ${score.toLocaleString()} · +${coinGain} Raid Coins · +${gemGain} Gems${
            dropItem ? ` · ได้รับ Relic: ${dropItem.name} (${dropItem.rarity})${mainInfo}` : ''
          }`,
          secretDrop ? 6500 : 3800
        );
      },
    });
  };

  const handleClaimCoopMilestone = (dmgReq: number, coins: number, gems: number) => {
    if (save.raid.coopContributionDamage < dmgReq || save.raid.claimedCoopMilestones.includes(dmgReq)) return;
    soundFx.buff();
    onUpdateSave((prev) => ({
      ...prev,
      raidCoins: prev.raidCoins + coins,
      gems: prev.gems + gems,
      raid: {
        ...prev.raid,
        claimedCoopMilestones: [...prev.raid.claimedCoopMilestones, dmgReq],
      },
    }));
    showNotice(`รับรางวัล Co-op Raid สำเร็จ: +${coins} Raid Coins · +${gems} Gems`);
  };

  const handleBuyRaidShop = (kind: 'SSR' | 'UR' | 'CRYSTAL' | 'SKILL', cost: number) => {
    if (save.raidCoins < cost) return;
    soundFx.buff();
    onUpdateSave((prev) => {
      if (prev.raidCoins < cost) return prev;
      if (kind === 'SSR' || kind === 'UR') {
        const eq = createEquipmentByRarity(kind);
        return { ...prev, raidCoins: prev.raidCoins - cost, inventory: [eq, ...prev.inventory] };
      }
      if (kind === 'CRYSTAL') {
        return {
          ...prev,
          raidCoins: prev.raidCoins - cost,
          materials: { ...prev.materials, coreCrystal: prev.materials.coreCrystal + 12 },
        };
      }
      return {
        ...prev,
        raidCoins: prev.raidCoins - cost,
        materials: { ...prev.materials, skillModule: prev.materials.skillModule + 12 },
      };
    });
    showNotice('แลกของรางวัล Raid Shop สำเร็จ!');
  };

  const myBestScore = Math.max(save.raid.dailyBestScore, save.raid.weeklyBestScore, save.raid.seasonBestScore);
  const leaderboard = [
    ...RAID_LEADERBOARD_RIVALS,
    { name: `${save.playerName} (คุณ)`, score: myBestScore, isPlayer: true },
  ].sort((a, b) => b.score - a.score);

  return (
    <div className="space-y-4">
      <section className="bg-[#0B0E1A]/95 border border-rose-500/50 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono tracking-widest text-rose-300 uppercase">
            MODE 03 · TOTAL ASSAULT EVOLTO BOSS RAID
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#F1EDE4] inline-flex items-center gap-2" style={{ fontFamily: 'var(--font-display)' }}>
            <Skull className="w-5 h-5 text-rose-400" />
            <span>RIDER RAID · ศึกบอส</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <div className="bg-[#13182E] border border-rose-500/40 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">RAID COIN</span>
            <strong className="text-rose-300">{save.raidCoins.toLocaleString()}</strong>
          </div>
          <div className="bg-[#13182E] border border-white/15 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">TOTAL DMG</span>
            <strong className="text-amber-300">{save.raid.totalDamageDealt.toLocaleString()}</strong>
          </div>
        </div>
      </section>

      {notice && (
        <div className="bg-emerald-950/90 border border-emerald-400 px-3.5 py-2 text-xs font-mono text-emerald-200">
          {notice}
        </div>
      )}

      {/* Sub Tabs */}
      <div className="flex items-center gap-1.5 bg-[#0B0E1A] p-1.5 border border-[#28314D]">
        {(['ASSAULT', 'RANKING', 'SHOP'] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              soundFx.tap();
              setSubTab(t);
            }}
            className={`min-h-[38px] px-4 text-xs font-mono font-bold cursor-pointer ${
              subTab === t ? 'bg-rose-600 text-white' : 'text-slate-300 hover:bg-[#161E35]'
            }`}
          >
            {t === 'ASSAULT' ? 'BOSS ARENA' : t === 'RANKING' ? 'DAMAGE RANKING' : 'RAID SHOP'}
          </button>
        ))}
      </div>

      {subTab === 'ASSAULT' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Boss List */}
          <div className="lg:col-span-5 space-y-2">
            {RAID_BOSSES.map((rb) => {
              const sel = rb.id === boss.id;
              return (
                <button
                  key={rb.id}
                  onClick={() => {
                    soundFx.tap();
                    setSelectedBossId(rb.id);
                  }}
                  className={`w-full p-3 border text-left flex items-center gap-3 cursor-pointer ${
                    sel ? 'bg-[#1D1224] border-rose-400 ring-1 ring-rose-400' : 'bg-[#0B0E1A] border-white/10 hover:border-white/30'
                  }`}
                >
                  <div className="shrink-0 w-12 h-12 bg-[#090B10] border border-rose-500/40 flex items-center justify-center">
                    <PixelSprite enemy={toEnemyDef(rb, 1)} anim="IDLE" size={44} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-mono text-rose-300 uppercase">
                      {rb.schedule === 'COOP_EVENT' ? 'CO-OP WORLD BOSS' : `${rb.schedule} RAID`}
                    </div>
                    <div className="text-sm font-bold text-white truncate">{rb.name}</div>
                    <div className="text-[11px] font-mono text-slate-400 truncate">{rb.mechanicTitle}</div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Boss Detail & Launch */}
          <div className="lg:col-span-7 bg-[#0B0E1A] border border-rose-500/40 p-4 space-y-4">
            <div className="flex flex-col sm:flex-row items-center gap-4 bg-[#130D1B] border border-rose-500/30 p-3.5">
              <div className="shrink-0">
                <PixelSprite enemy={toEnemyDef(boss, 1)} anim="IDLE" size={114} />
              </div>
              <div className="space-y-1.5 text-center sm:text-left">
                <div className="text-[10px] font-mono text-amber-300">{boss.subtitle}</div>
                <h3 className="text-lg font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                  {boss.name}
                </h3>
                <div className="bg-[#1D1229] border border-rose-500/40 p-2 text-xs text-rose-100 inline-flex items-start gap-2 text-left">
                  <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
                  <span>
                    <strong className="text-amber-300">{boss.mechanicTitle}:</strong> {boss.mechanicDesc}
                  </span>
                </div>
                <div className="text-xs font-mono text-slate-300 pt-1">
                  HP: <strong className="text-rose-300">{Math.round(boss.baseHp * diffMeta.statMult).toLocaleString()}</strong> · REC PWR:{' '}
                  <strong className={teamPower >= boss.recommendedPower * diffMeta.statMult ? 'text-emerald-300' : 'text-rose-300'}>
                    {Math.round(boss.recommendedPower * diffMeta.statMult).toLocaleString()}
                  </strong>
                </div>
              </div>
            </div>

            <div className="bg-[#150C24] border border-fuchsia-500/45 p-3 text-xs space-y-1">
              <div className="font-mono font-bold text-fuchsia-300 uppercase text-[10px]">
                RAID BOSS RELIC DROP POOL
              </div>
              <div className="text-slate-200">
                ชนะบอสเรดการันตีดรอป Kamen Rider Relic ({difficulty === 'EXTREME' ? 'UR' : difficulty === 'HARD' ? 'SSR / UR' : 'SR / SSR'})
              </div>
              <div className="text-fuchsia-200 font-semibold">
                SECRET EXCLUSIVE: Evolto Black Hole Singularity Set · เฉพาะบอสเรดเท่านั้น · อัตราดรอป 0.002%
              </div>
            </div>

            {boss.schedule === 'COOP_EVENT' && (
              <div className="bg-[#12162A] border border-amber-400/50 p-3 space-y-2.5">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="text-amber-300 font-bold inline-flex items-center gap-1.5">
                    <Globe className="w-4 h-4" /> GLOBAL WORLD BOSS HP
                  </span>
                  <span className="text-white tabular-nums">
                    {worldRemainingHp.toLocaleString()} / {GLOBAL_WORLD_BOSS_MAX_HP.toLocaleString()} ({worldHpPct}%)
                  </span>
                </div>
                <div className="h-3 bg-[#080A12] border border-black overflow-hidden">
                  <div className="h-full bg-gradient-to-r from-rose-600 to-amber-500" style={{ width: `${worldHpPct}%` }} />
                </div>
                <div className="text-[11px] font-mono text-cyan-300">
                  ดาเมจร่วมของคุณ: <strong>{save.raid.coopContributionDamage.toLocaleString()}</strong>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {RAID_COOP_MILESTONES.map((ms) => {
                    const claimed = save.raid.claimedCoopMilestones.includes(ms.damageRequired);
                    const canClaim = save.raid.coopContributionDamage >= ms.damageRequired && !claimed;
                    return (
                      <button
                        key={ms.damageRequired}
                        disabled={!canClaim}
                        onClick={() => handleClaimCoopMilestone(ms.damageRequired, ms.raidCoins, ms.gems)}
                        className={`p-2 border text-left text-[11px] font-mono ${
                          claimed
                            ? 'bg-emerald-950/50 border-emerald-500/50 text-emerald-300'
                            : canClaim
                              ? 'bg-amber-500 text-[#090B10] border-amber-300 font-bold cursor-pointer'
                              : 'bg-[#0D1120] border-white/10 text-slate-400'
                        }`}
                      >
                        <div>{ms.label}</div>
                        <div>+{ms.raidCoins} Coin · +{ms.gems} GEM</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {(['NORMAL', 'HARD', 'EXTREME'] as DifficultyTier[]).map((d) => (
                  <button
                    key={d}
                    onClick={() => {
                      soundFx.tap();
                      setDifficulty(d);
                    }}
                    className={`min-h-[38px] px-3 text-xs font-mono font-bold border cursor-pointer ${
                      difficulty === d ? DIFFICULTY_META[d].badge : 'bg-[#12172A] border-white/10 text-slate-400'
                    }`}
                  >
                    {DIFFICULTY_META[d].label}
                  </button>
                ))}
              </div>

              <button
                onClick={handleStartRaid}
                className="min-h-[44px] px-6 bg-gradient-to-r from-rose-600 to-amber-500 hover:from-rose-500 hover:to-amber-400 text-white font-bold text-sm pixel-btn inline-flex items-center gap-2 cursor-pointer"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <Flame className="w-4 h-4" />
                <span>{hasTeam ? 'เข้าปะทะ Raid Boss' : 'จัดทีม Rider ก่อนสู้'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'RANKING' && (
        <section className="bg-[#0B0E1A] border border-[#28314D] p-4 space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
            <h3 className="text-sm font-bold text-amber-300 inline-flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              <span>อันดับคะแนนความเสียหาย Total Assault</span>
            </h3>
            <div className="text-xs font-mono text-slate-300">
              Daily: <strong className="text-sky-300">{save.raid.dailyBestScore.toLocaleString()}</strong> · Weekly:{' '}
              <strong className="text-violet-300">{save.raid.weeklyBestScore.toLocaleString()}</strong> · Season:{' '}
              <strong className="text-amber-300">{save.raid.seasonBestScore.toLocaleString()}</strong>
            </div>
          </div>
          <div className="space-y-1.5">
            {leaderboard.map((row, idx) => (
              <div
                key={row.name}
                className={`px-3 py-2 border flex items-center justify-between text-xs font-mono ${
                  'isPlayer' in row && row.isPlayer
                    ? 'bg-rose-950/60 border-rose-400 text-amber-200 font-bold'
                    : 'bg-[#111629] border-white/10 text-slate-300'
                }`}
              >
                <span>#{idx + 1} · {row.name}</span>
                <span className="tabular-nums">{row.score.toLocaleString()} PTS</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {subTab === 'SHOP' && (
        <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            { id: 'SSR' as const, title: 'Raid SSR Relic', desc: 'อุปกรณ์ระดับสูงจากศึกบอส', cost: 240 },
            { id: 'UR' as const, title: 'Raid UR Sovereign Gear', desc: 'อุปกรณ์ระดับสูงสุด UR สำหรับ Rider ตัวหลัก', cost: 580 },
            { id: 'CRYSTAL' as const, title: 'Core Crystal ×12', desc: 'ผลึกแกนกลางสำหรับอัปเกรด', cost: 160 },
            { id: 'SKILL' as const, title: 'Skill Module ×12', desc: 'โมดูลเสริมพลังสกิล Rider', cost: 160 },
          ].map((it) => (
            <div key={it.id} className="bg-[#0B0E1A] border border-rose-500/40 p-4 flex flex-col justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white inline-flex items-center gap-1.5">
                  <Crown className="w-4 h-4 text-amber-300" />
                  <span>{it.title}</span>
                </div>
                <p className="text-xs text-slate-400 mt-1">{it.desc}</p>
              </div>
              <button
                disabled={save.raidCoins < it.cost}
                onClick={() => handleBuyRaidShop(it.id, it.cost)}
                className="min-h-[40px] px-3 bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold pixel-btn disabled:opacity-40 cursor-pointer"
              >
                แลก {it.cost} Raid Coins
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
};
