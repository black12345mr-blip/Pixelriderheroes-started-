import React, { useMemo, useState } from 'react';
import { Crown, RefreshCw, Shield, Sparkles, Swords, Trophy } from 'lucide-react';
import { STAGE_BACKGROUNDS } from '../../data/stageBackgrounds';
import { CHARACTER_MAP, CHARACTERS } from '../../data/characters';
import {
  ARENA_COSMETICS,
  ARENA_LEAGUES,
  ArenaOpponent,
  generateArenaOpponents,
  getArenaLeague,
} from '../../data/modesData';
import { formatRelicStatValue, RELIC_STAT_LABELS } from '../../data/relics';
import { getDisplayRiderName } from '../../data/riderForms';
import { PlayerSaveState, Rarity, RiderFormMode } from '../../types/game';
import { computeTeamPower, createEquipmentByRarity, getEffectiveCommanderExp } from '../../utils/gameLogic';
import { getConflictingTeamHeroId, sanitizeTeamMutualExclusion } from '../../utils/mutekiUnlock';
import { soundFx } from '../../utils/soundFx';
import { ModeBattleConfig, RivalRiderEnemy } from '../ModeBattleModal';
import { PixelSprite } from '../PixelSprite';

interface ArenaViewProps {
  save: PlayerSaveState;
  onUpdateSave: (updater: (prev: PlayerSaveState) => PlayerSaveState) => void;
  onLaunchBattle: (config: ModeBattleConfig) => void;
  onGoToTeam: () => void;
}

export const ArenaView: React.FC<ArenaViewProps> = ({
  save,
  onUpdateSave,
  onLaunchBattle,
  onGoToTeam,
}) => {
  const [subTab, setSubTab] = useState<'MATCH' | 'DEFENSE' | 'LEAGUES' | 'SHOP'>('MATCH');
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);

  const atkPower = computeTeamPower(save, save.teamIds);
  const defPower = computeTeamPower(save, save.arena.defenseTeamIds);
  const hasAtkTeam = save.teamIds.some((id) => Boolean(id && save.heroes[id]?.unlocked));
  const league = getArenaLeague(save.arena.rating);
  const unlockedRiders = CHARACTERS.filter((c) => save.heroes[c.id]?.unlocked);

  const opponents = useMemo(
    () => generateArenaOpponents(save.arena.rating, refreshSeed),
    [save.arena.rating, refreshSeed]
  );

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3200);
  };

  const handleFightOpponent = (opp: ArenaOpponent) => {
    if (!hasAtkTeam) {
      onGoToTeam();
      return;
    }
    soundFx.tap();

    const baseAtk = Math.max(120, Math.round(140 * opp.powerScale + (opp.rating - 950) * 0.12));
    const baseHp = Math.max(800, Math.round(1150 * opp.powerScale + (opp.rating - 950) * 0.9));

    const rivalRiders: RivalRiderEnemy[] = opp.charIds.map((id, i) => {
      const ch = CHARACTER_MAP[id] || CHARACTERS[i];
      return {
        uid: `rival-${opp.id}-${i}`,
        charDef: ch,
        hp: Math.round(baseHp * (0.92 + i * 0.08)),
        atk: Math.round(baseAtk * (0.95 + i * 0.07)),
        def: Math.round(55 * opp.powerScale),
        spd: Math.round(ch.baseStats.spd * (0.95 + opp.powerScale * 0.08)),
      };
    });

    onLaunchBattle({
      modeTitle: `RIDER ARENA · SEASON ${save.arena.seasonNumber}`,
      stageTitle: `VS ${opp.commanderName} (${opp.league})`,
      subtitle: `เดิมพันอันดับ: ชนะรับ +35 Rating & +60 Arena Points`,
      backgroundImage: STAGE_BACKGROUNDS.geatsDgp,
      rivalRiders,
      onCancel: () => {},
      onFinish: ({ outcome }) => {
        if (outcome === 'VICTORY') {
          const ptsGain = 60 + save.arena.streak * 8;
          const ratingGain = 35;
          const gemGain = 35;
          const arenaRarity: Rarity =
            league.league === 'Champion' || league.league === 'Diamond'
              ? 'SSR'
              : league.league === 'Gold' || league.league === 'Silver'
                ? 'SR'
                : 'R';
          const relicDrop = Math.random() < 0.65 ? createEquipmentByRarity(arenaRarity) : null;

          onUpdateSave((prev) => ({
            ...prev,
            arenaPoints: prev.arenaPoints + ptsGain,
            gems: prev.gems + gemGain,
            totalBattlesWon: prev.totalBattlesWon + 1,
            commanderExp: getEffectiveCommanderExp(prev) + 200,
            inventory: relicDrop ? [relicDrop, ...prev.inventory] : prev.inventory,
            arena: {
              ...prev.arena,
              rating: prev.arena.rating + ratingGain,
              wins: prev.arena.wins + 1,
              streak: prev.arena.streak + 1,
            },
          }));
          const statText = relicDrop?.mainStat
            ? ` [${RELIC_STAT_LABELS[relicDrop.mainStat.key].label} ${formatRelicStatValue(relicDrop.mainStat)}]`
            : '';
          showNotice(
            `ชนะ ${opp.commanderName}! +${ratingGain} Rating · +${ptsGain} Arena Points · +200 TB EXP · +${gemGain} Gems${
              relicDrop ? ` · ได้รับ Relic: ${relicDrop.name} (${relicDrop.rarity})${statText}` : ''
            }`
          );
        } else {
          onUpdateSave((prev) => ({
            ...prev,
            arenaPoints: prev.arenaPoints + 15,
            arena: {
              ...prev.arena,
              rating: Math.max(900, prev.arena.rating - 15),
              losses: prev.arena.losses + 1,
              streak: 0,
            },
          }));
          showNotice('พ่ายแพ้ใน Arena (-15 Rating · +15 Arena Points)');
        }
      },
    });
  };

  const handleToggleDefenseRider = (slotIdx: number, charId: string) => {
    soundFx.tap();
    const conflictId = getConflictingTeamHeroId(charId);
    const hadConflict = Boolean(conflictId && save.arena.defenseTeamIds.includes(conflictId));
    onUpdateSave((prev) => {
      const nextDef = [...prev.arena.defenseTeamIds];
      const existingIdx = nextDef.indexOf(charId);
      if (existingIdx !== -1 && existingIdx !== slotIdx) {
        nextDef[existingIdx] = nextDef[slotIdx];
      }
      nextDef[slotIdx] = charId;
      return {
        ...prev,
        arena: { ...prev.arena, defenseTeamIds: sanitizeTeamMutualExclusion(nextDef, charId) },
      };
    });
    if (hadConflict) {
      showNotice('ใส่ Ex-Aid และ Hyper Muteki ในทีมป้องกันพร้อมกันไม่ได้ — สลับตัวให้อัตโนมัติ');
    }
  };

  const handleSeasonReset = () => {
    soundFx.ultimate();
    const rewardGems = league.seasonGems;
    onUpdateSave((prev) => ({
      ...prev,
      gems: prev.gems + rewardGems,
      arenaPoints: prev.arenaPoints + 200,
      arena: {
        ...prev.arena,
        rating: Math.max(1000, Math.round(1000 + (prev.arena.rating - 1000) * 0.45)),
        streak: 0,
        seasonNumber: prev.arena.seasonNumber + 1,
      },
    }));
    showNotice(`ปิดซีซัน ${save.arena.seasonNumber} (${league.league}) สำเร็จ! รับ +${rewardGems} Gems & +200 Arena Points`);
  };

  const handleBuyCosmetic = (cosmeticId: string, cost: number) => {
    const owned = save.arena.unlockedCosmetics.includes(cosmeticId);
    if (owned) {
      soundFx.tap();
      onUpdateSave((prev) => ({
        ...prev,
        arena: { ...prev.arena, equippedCosmeticId: cosmeticId },
      }));
      return;
    }
    if (save.arenaPoints < cost) return;
    soundFx.buff();
    onUpdateSave((prev) => ({
      ...prev,
      arenaPoints: prev.arenaPoints - cost,
      arena: {
        ...prev.arena,
        unlockedCosmetics: [...prev.arena.unlockedCosmetics, cosmeticId],
        equippedCosmeticId: cosmeticId,
      },
    }));
    showNotice('ปลดล็อกและสวมใส่ของตกแต่งพิเศษสำเร็จ!');
  };

  const handleBuyArenaItem = (kind: 'GEMS' | 'SSR', cost: number) => {
    if (save.arenaPoints < cost) return;
    soundFx.buff();
    onUpdateSave((prev) => {
      if (prev.arenaPoints < cost) return prev;
      if (kind === 'GEMS') return { ...prev, arenaPoints: prev.arenaPoints - cost, gems: prev.gems + 160 };
      const eq = createEquipmentByRarity('SSR');
      return { ...prev, arenaPoints: prev.arenaPoints - cost, inventory: [eq, ...prev.inventory] };
    });
    showNotice('แลกของรางวัล Arena Shop สำเร็จ!');
  };

  const activeCosmetic = ARENA_COSMETICS.find((c) => c.id === save.arena.equippedCosmeticId) || ARENA_COSMETICS[0];

  return (
    <div className="space-y-4">
      <section className={`bg-[#0B0E1A]/95 border-2 ${activeCosmetic.borderClass} p-4 flex flex-wrap items-center justify-between gap-3`}>
        <div>
          <div className="text-[10px] font-mono tracking-widest text-amber-300 uppercase">
            MODE 06 · SEASON {save.arena.seasonNumber} PVP ARENA · [{activeCosmetic.badge}]
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#F1EDE4] inline-flex items-center gap-2" style={{ fontFamily: 'var(--font-display)' }}>
            <Trophy className="w-5 h-5 text-amber-400" />
            <span>RIDER ARENA · สนามประลอง</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <div className={`px-3 py-1.5 border font-bold ${league.color}`}>
            {league.league} · {save.arena.rating} PTS
          </div>
          <div className="bg-[#13182E] border border-amber-500/40 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">ARENA PT</span>
            <strong className="text-amber-300">{save.arenaPoints.toLocaleString()}</strong>
          </div>
          <div className="bg-[#13182E] border border-white/15 px-3 py-1.5">
            W/L: <strong className="text-emerald-300">{save.arena.wins}</strong>/{save.arena.losses}
          </div>
        </div>
      </section>

      {notice && (
        <div className="bg-emerald-950/90 border border-emerald-400 px-3.5 py-2 text-xs font-mono text-emerald-200">
          {notice}
        </div>
      )}

      {/* Sub Tabs */}
      <div className="flex flex-wrap items-center gap-1.5 bg-[#0B0E1A] p-1.5 border border-[#28314D]">
        {(['MATCH', 'DEFENSE', 'LEAGUES', 'SHOP'] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              soundFx.tap();
              setSubTab(t);
            }}
            className={`min-h-[38px] px-4 text-xs font-mono font-bold cursor-pointer ${
              subTab === t ? 'bg-amber-500 text-[#090B14]' : 'text-slate-300 hover:bg-[#161E35]'
            }`}
          >
            {t === 'MATCH'
              ? 'CHALLENGERS'
              : t === 'DEFENSE'
                ? 'ATK & DEF TEAMS'
                : t === 'LEAGUES'
                  ? 'LEAGUES & SEASON'
                  : 'ARENA SHOP & COSMETICS'}
          </button>
        ))}
      </div>

      {subTab === 'MATCH' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 bg-[#101628] border border-white/10 p-3 text-xs font-mono">
            <span>
              ทีมโจมตี (Attack Team PWR): <strong className="text-amber-300">{atkPower.toLocaleString()}</strong> · Win Streak:{' '}
              <strong className="text-emerald-300">{save.arena.streak}</strong>
            </span>
            <button
              onClick={() => {
                soundFx.tap();
                setRefreshSeed((s) => s + 1);
              }}
              className="px-3 py-1.5 bg-[#1B2542] hover:bg-[#25335A] border border-white/15 text-sky-200 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>รีเฟรชคู่แข่ง</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {opponents.map((opp) => (
              <div key={opp.id} className="bg-[#0B0E1A] border border-[#28314D] p-3.5 flex flex-col justify-between gap-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono text-amber-300">
                      {opp.league} · [{opp.cosmeticBadge}] · LV {opp.level}
                    </div>
                    <div className="text-sm font-bold text-white">{opp.commanderName}</div>
                  </div>
                  <div className="text-xs font-mono text-sky-300 font-bold">{opp.rating} PTS</div>
                </div>

                <div className="flex items-center justify-around bg-[#111629] border border-white/10 p-2">
                  {opp.charIds.map((id, i) => {
                    const ch = CHARACTER_MAP[id] || CHARACTERS[i];
                    return (
                      <div key={`${opp.id}-${i}`} className="flex flex-col items-center">
                        <PixelSprite character={ch} mode="BATTLE" anim="IDLE" size={46} flipX />
                        <span className="text-[9px] font-mono text-slate-300 truncate max-w-[70px]">{ch.name}</span>
                      </div>
                    );
                  })}
                </div>

                <button
                  onClick={() => handleFightOpponent(opp)}
                  className="w-full min-h-[40px] bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-[#090B14] font-bold text-xs pixel-btn inline-flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Swords className="w-4 h-4" />
                  <span>{hasAtkTeam ? 'ท้าประลอง 3v3' : 'จัดทีมโจมตีก่อนประลอง'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {subTab === 'DEFENSE' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-[#0B0E1A] border border-amber-500/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-amber-300 inline-flex items-center gap-1.5">
                <Swords className="w-4 h-4" /> ทีมโจมตี (Attack Team)
              </h3>
              <span className="text-xs font-mono text-amber-300">PWR {atkPower.toLocaleString()}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {save.teamIds.map((id, idx) => {
                const ch = id ? CHARACTER_MAP[id] : null;
                const prog = id ? save.heroes[id] : null;
                const fm: RiderFormMode = prog?.formUnlocked && prog?.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
                return (
                  <div key={idx} className="bg-[#111629] border border-white/10 p-2 text-center flex flex-col items-center">
                    {ch ? (
                      <>
                        <PixelSprite character={ch} mode="BATTLE" anim="IDLE" size={56} formMode={fm} />
                        <div className="text-[11px] font-bold text-white truncate w-full">{getDisplayRiderName(ch, fm)}</div>
                      </>
                    ) : (
                      <div className="py-6 text-[11px] text-slate-500">ว่าง</div>
                    )}
                  </div>
                );
              })}
            </div>
            <button
              onClick={onGoToTeam}
              className="w-full min-h-[38px] bg-[#1C2544] hover:bg-[#26325C] border border-amber-400/50 text-amber-200 text-xs font-bold cursor-pointer"
            >
              ปรับเปลี่ยนทีมโจมตีในหน้า TEAM
            </button>
          </div>

          <div className="bg-[#0B0E1A] border border-sky-500/40 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-sky-300 inline-flex items-center gap-1.5">
                <Shield className="w-4 h-4" /> ทีมป้องกัน (Defense Team)
              </h3>
              <span className="text-xs font-mono text-sky-300">PWR {defPower.toLocaleString()}</span>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {save.arena.defenseTeamIds.map((id, idx) => {
                const ch = id ? CHARACTER_MAP[id] : null;
                const prog = id ? save.heroes[id] : null;
                const fm: RiderFormMode = prog?.formUnlocked && prog?.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
                return (
                  <div key={idx} className="bg-[#111629] border border-white/10 p-2 text-center space-y-1.5">
                    <div className="flex justify-center">
                      {ch ? <PixelSprite character={ch} mode="BATTLE" anim="IDLE" size={50} formMode={fm} /> : <div className="h-[50px] flex items-center text-[10px] text-slate-500">ว่าง</div>}
                    </div>
                    <select
                      value={id || ''}
                      onChange={(e) => e.target.value && handleToggleDefenseRider(idx, e.target.value)}
                      className="w-full bg-[#090C16] border border-white/15 text-[10px] text-white p-1"
                    >
                      <option value="">เลือก Rider</option>
                      {unlockedRiders.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
            <button
              onClick={() =>
                onUpdateSave((prev) => ({
                  ...prev,
                  arena: { ...prev.arena, defenseTeamIds: [...prev.teamIds] },
                }))
              }
              className="w-full min-h-[38px] bg-sky-700 hover:bg-sky-600 text-white text-xs font-bold pixel-btn cursor-pointer"
            >
              คัดลอกทีมโจมตีมาเป็นทีมป้องกัน
            </button>
          </div>
        </div>
      )}

      {subTab === 'LEAGUES' && (
        <section className="bg-[#0B0E1A] border border-[#28314D] p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2">
            <div>
              <h3 className="text-sm font-bold text-amber-300">ลีกการแข่งขัน &amp; รีเซ็ตซีซัน</h3>
              <p className="text-xs text-slate-400">ไต่อันดับจาก Bronze สู่ Champion เพื่อรับ Gems ประจำซีซัน</p>
            </div>
            <button
              onClick={handleSeasonReset}
              className="min-h-[38px] px-4 bg-gradient-to-r from-amber-500 to-rose-600 text-white text-xs font-bold pixel-btn cursor-pointer"
            >
              รับรางวัลจบซีซัน {save.arena.seasonNumber} (+{league.seasonGems} GEM)
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2.5">
            {ARENA_LEAGUES.map((lg) => {
              const current = lg.league === league.league;
              return (
                <div
                  key={lg.league}
                  className={`p-3 border ${lg.color} ${current ? 'ring-2 ring-amber-300' : 'opacity-80'}`}
                >
                  <div className="text-sm font-bold flex items-center justify-between">
                    <span>{lg.league}</span>
                    {current && <Crown className="w-4 h-4 text-amber-300" />}
                  </div>
                  <div className="text-[11px] font-mono mt-1">{lg.minRating}+ PTS</div>
                  <div className="text-[11px] font-mono text-sky-200 mt-1">Season: +{lg.seasonGems} GEM</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subTab === 'SHOP' && (
        <div className="space-y-4">
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {ARENA_COSMETICS.map((cos) => {
              const owned = save.arena.unlockedCosmetics.includes(cos.id);
              const equipped = save.arena.equippedCosmeticId === cos.id;
              return (
                <div key={cos.id} className={`bg-[#0B0E1A] border-2 ${cos.borderClass} p-4 flex flex-col justify-between gap-3`}>
                  <div>
                    <div className="text-[10px] font-mono text-amber-300">COSMETIC FRAME · [{cos.badge}]</div>
                    <div className="text-sm font-bold text-white inline-flex items-center gap-1.5 mt-1">
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>{cos.name}</span>
                    </div>
                  </div>
                  <button
                    disabled={!owned && save.arenaPoints < cos.cost}
                    onClick={() => handleBuyCosmetic(cos.id, cos.cost)}
                    className="min-h-[38px] px-3 bg-amber-500 hover:bg-amber-400 text-[#090B14] text-xs font-bold pixel-btn disabled:opacity-40 cursor-pointer"
                  >
                    {equipped ? 'กำลังสวมใส่' : owned ? 'สวมใส่กรอบนี้' : `ปลดล็อก (${cos.cost} Arena Pt)`}
                  </button>
                </div>
              );
            })}
          </section>

          <section className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-[#0B0E1A] border border-amber-500/40 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white">160 Rider Gems</div>
                <div className="text-xs text-slate-400">แลกด้วย Arena Points</div>
              </div>
              <button
                disabled={save.arenaPoints < 180}
                onClick={() => handleBuyArenaItem('GEMS', 180)}
                className="min-h-[38px] px-4 bg-sky-600 hover:bg-sky-500 text-white text-xs font-bold pixel-btn disabled:opacity-40 cursor-pointer"
              >
                แลก 180 PT
              </button>
            </div>
            <div className="bg-[#0B0E1A] border border-amber-500/40 p-4 flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-bold text-white">Gladiator SSR Relic</div>
                <div className="text-xs text-slate-400">อุปกรณ์ระดับ SSR สำหรับสาย PvP</div>
              </div>
              <button
                disabled={save.arenaPoints < 350}
                onClick={() => handleBuyArenaItem('SSR', 350)}
                className="min-h-[38px] px-4 bg-amber-500 hover:bg-amber-400 text-[#090B14] text-xs font-bold pixel-btn disabled:opacity-40 cursor-pointer"
              >
                แลก 350 PT
              </button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
