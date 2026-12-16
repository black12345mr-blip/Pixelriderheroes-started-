import React, { useState } from 'react';
import { Award, Building2, CheckCircle2, Crown, Lock, Sparkles, Swords, Trophy } from 'lucide-react';
import { getTowerFloorInfo, TOWER_SEASON_RIVALS } from '../../data/modesData';
import { formatRelicStatValue, RELIC_STAT_LABELS } from '../../data/relics';
import { EquipmentItem, PlayerSaveState, Rarity } from '../../types/game';
import { computeTeamPower, createEquipmentByRarity, getEffectiveCommanderExp } from '../../utils/gameLogic';
import { soundFx } from '../../utils/soundFx';
import { ModeBattleConfig } from '../ModeBattleModal';
import { PixelSprite } from '../PixelSprite';

interface TowerViewProps {
  save: PlayerSaveState;
  onUpdateSave: (updater: (prev: PlayerSaveState) => PlayerSaveState) => void;
  onLaunchBattle: (config: ModeBattleConfig) => void;
  onGoToTeam: () => void;
}

export const TowerView: React.FC<TowerViewProps> = ({
  save,
  onUpdateSave,
  onLaunchBattle,
  onGoToTeam,
}) => {
  const nextChallengeFloor = Math.min(100, save.tower.highestFloor + 1);
  const [selectedZone, setSelectedZone] = useState(Math.ceil(nextChallengeFloor / 10));
  const [selectedFloor, setSelectedFloor] = useState(nextChallengeFloor);
  const [subTab, setSubTab] = useState<'CLIMB' | 'CHALLENGE' | 'SHOP'>('CLIMB');
  const [notice, setNotice] = useState<string | null>(null);

  const teamPower = computeTeamPower(save);
  const hasTeam = save.teamIds.some((id) => Boolean(id && save.heroes[id]?.unlocked));
  const floorInfo = getTowerFloorInfo(selectedFloor);

  const showNotice = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(null), 3200);
  };

  const zoneFloors = Array.from({ length: 10 }, (_, idx) => (selectedZone - 1) * 10 + idx + 1);
  const canFightFloor = selectedFloor <= save.tower.highestFloor + 1;

  const handleChallengeFloor = () => {
    if (!hasTeam) {
      onGoToTeam();
      return;
    }
    if (!canFightFloor) return;
    soundFx.tap();

    const f = floorInfo.floor;
    onLaunchBattle({
      modeTitle: `RIDER TOWER · FLOOR ${f}/100 (ZONE ${floorInfo.zone})`,
      stageTitle: floorInfo.isBossFloor ? `ชั้นที่ ${f} · ${floorInfo.enemies[1]?.name || 'Zone Boss'}` : `ชั้นที่ ${f} · Ascent Trial`,
      subtitle: floorInfo.specialCondition || undefined,
      backgroundImage: floorInfo.backgroundImage,
      enemies: floorInfo.enemies,
      startEnergyBonus: !floorInfo.isBossFloor && f % 5 === 0 ? 25 : 0,
      stressMult: !floorInfo.isBossFloor && f % 4 === 0 ? 1.2 : 1,
      heroAtkModPct: !floorInfo.isBossFloor && f % 3 === 0 ? 15 : 0,
      heroDefModPct: !floorInfo.isBossFloor && f % 3 === 0 ? -10 : 0,
      onCancel: () => {},
      onFinish: ({ outcome }) => {
        if (outcome === 'VICTORY') {
          const isNewClear = f > save.tower.highestFloor;
          const rw = floorInfo.rewards;
          const medalGain = isNewClear ? rw.towerMedals : Math.round(rw.towerMedals * 0.25);
          const gemGain = isNewClear ? rw.gems : 0;
          let drop: EquipmentItem | null = null;
          if (floorInfo.isBossFloor) {
            const bossRarity: Rarity = f >= 60 ? 'UR' : f >= 30 ? 'SSR' : 'SR';
            drop = createEquipmentByRarity(bossRarity);
          } else if (Math.random() < 0.65) {
            const floorRarity: Rarity = f >= 70 ? 'SSR' : f >= 30 ? 'SR' : 'R';
            drop = createEquipmentByRarity(floorRarity);
          }

          const cmdExpGain = 240 + f * 8;
          onUpdateSave((prev) => ({
            ...prev,
            towerMedals: prev.towerMedals + medalGain,
            gems: prev.gems + gemGain,
            gold: prev.gold + rw.gold,
            totalBattlesWon: prev.totalBattlesWon + 1,
            commanderExp: getEffectiveCommanderExp(prev) + cmdExpGain,
            materials: {
              ...prev.materials,
              coreCrystal: prev.materials.coreCrystal + rw.coreCrystal,
            },
            inventory: drop ? [drop, ...prev.inventory] : prev.inventory,
            tower: {
              ...prev.tower,
              highestFloor: Math.max(prev.tower.highestFloor, f),
              seasonBestFloor: Math.max(prev.tower.seasonBestFloor, f),
            },
          }));

          if (isNewClear && f < 100) {
            const nxt = f + 1;
            setSelectedFloor(nxt);
            setSelectedZone(Math.ceil(nxt / 10));
          }

          const statText = drop?.mainStat
            ? ` [${RELIC_STAT_LABELS[drop.mainStat.key].label} ${formatRelicStatValue(drop.mainStat)}]`
            : '';
          showNotice(
            `ผ่านชั้น ${f} สำเร็จ! +${medalGain} Tower Medals · +${rw.gold} Gold · +${cmdExpGain} TB EXP${
              gemGain > 0 ? ` · +${gemGain} Gems` : ''
            }${drop ? ` · ได้รับ Relic: ${drop.name} (${drop.rarity})${statText}` : ''}`
          );
        }
      },
    });
  };

  const handleBuyTowerShop = (kind: 'GEMS' | 'SSR' | 'CRYSTAL' | 'SKILL' | 'CATALYST', cost: number) => {
    if (save.towerMedals < cost) return;
    soundFx.buff();
    onUpdateSave((prev) => {
      if (prev.towerMedals < cost) return prev;
      if (kind === 'GEMS') return { ...prev, towerMedals: prev.towerMedals - cost, gems: prev.gems + 160 };
      if (kind === 'SSR') {
        const eq = createEquipmentByRarity('SSR');
        return { ...prev, towerMedals: prev.towerMedals - cost, inventory: [eq, ...prev.inventory] };
      }
      if (kind === 'CRYSTAL') {
        return {
          ...prev,
          towerMedals: prev.towerMedals - cost,
          materials: { ...prev.materials, coreCrystal: prev.materials.coreCrystal + 10 },
        };
      }
      if (kind === 'CATALYST') {
        return {
          ...prev,
          towerMedals: prev.towerMedals - cost,
          materials: { ...prev.materials, formCatalyst: (prev.materials.formCatalyst || 0) + 1 },
        };
      }
      return {
        ...prev,
        towerMedals: prev.towerMedals - cost,
        materials: { ...prev.materials, skillModule: prev.materials.skillModule + 10 },
      };
    });
    showNotice(
      kind === 'CATALYST'
        ? 'แลก Hyper Form Catalyst ×1 สำเร็จ! นำไปปลดล็อกการเปลี่ยนร่างได้ที่หน้า Riders'
        : 'แลกของรางวัล Tower Medal Shop สำเร็จ!'
    );
  };

  const seasonRanking = [
    ...TOWER_SEASON_RIVALS,
    { name: `${save.playerName} (คุณ)`, floor: save.tower.seasonBestFloor, isPlayer: true },
  ].sort((a, b) => b.floor - a.floor);

  return (
    <div className="space-y-4">
      <section className="bg-[#0B0E1A]/95 border border-cyan-500/45 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono tracking-widest text-cyan-300 uppercase">
            MODE 04 · 100-FLOOR ENDURANCE ASCENT
          </div>
          <h2 className="text-lg sm:text-xl font-bold text-[#F1EDE4] inline-flex items-center gap-2" style={{ fontFamily: 'var(--font-display)' }}>
            <Building2 className="w-5 h-5 text-cyan-300" />
            <span>RIDER TOWER · หอคอยไรเดอร์ (100 ชั้น)</span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <div className="bg-[#13182E] border border-cyan-500/40 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">FLOOR</span>
            <strong className="text-cyan-300">{save.tower.highestFloor}/100</strong>
          </div>
          <div className="bg-[#13182E] border border-amber-500/40 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">MEDALS</span>
            <strong className="text-amber-300">{save.towerMedals.toLocaleString()}</strong>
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
        {(['CLIMB', 'CHALLENGE', 'SHOP'] as const).map((t) => (
          <button
            key={t}
            onClick={() => {
              soundFx.tap();
              setSubTab(t);
            }}
            className={`min-h-[38px] px-4 text-xs font-mono font-bold cursor-pointer ${
              subTab === t ? 'bg-cyan-500 text-[#090B14]' : 'text-slate-300 hover:bg-[#161E35]'
            }`}
          >
            {t === 'CLIMB' ? '100 FLOORS' : t === 'CHALLENGE' ? 'SEASON CHALLENGE' : 'TOWER SHOP'}
          </button>
        ))}
      </div>

      {subTab === 'CLIMB' && (
        <div className="space-y-3">
          {/* Zone Selector 1..10 */}
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5">
            {Array.from({ length: 10 }, (_, idx) => idx + 1).map((z) => {
              const startF = (z - 1) * 10 + 1;
              const endF = z * 10;
              const active = selectedZone === z;
              return (
                <button
                  key={z}
                  onClick={() => {
                    soundFx.tap();
                    setSelectedZone(z);
                    setSelectedFloor(Math.min(endF, Math.max(startF, save.tower.highestFloor + 1)));
                  }}
                  className={`py-2 px-1 border text-[10px] font-mono font-bold cursor-pointer ${
                    active
                      ? 'bg-cyan-500 text-[#090B14] border-cyan-200'
                      : 'bg-[#0B0E1A] text-slate-300 border-white/10 hover:border-cyan-400/50'
                  }`}
                >
                  F{startF}-{endF}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* 10 Floors in Selected Zone */}
            <div className="lg:col-span-5 bg-[#0B0E1A] border border-[#28314D] p-3 space-y-1.5">
              {zoneFloors.map((f) => {
                const cleared = f <= save.tower.highestFloor;
                const unlocked = f <= save.tower.highestFloor + 1;
                const isBoss = f % 10 === 0;
                const sel = f === selectedFloor;
                return (
                  <button
                    key={f}
                    onClick={() => {
                      soundFx.tap();
                      setSelectedFloor(f);
                    }}
                    className={`w-full px-3 py-2 border flex items-center justify-between text-xs font-mono cursor-pointer ${
                      sel
                        ? 'bg-[#14223B] border-cyan-400 text-white'
                        : cleared
                          ? 'bg-emerald-950/25 border-emerald-600/40 text-emerald-200'
                          : unlocked
                            ? 'bg-[#12172A] border-amber-400/50 text-amber-200'
                            : 'bg-[#0C0F1C] border-white/10 text-slate-500'
                    }`}
                  >
                    <span className="inline-flex items-center gap-2 font-bold">
                      {isBoss ? <Crown className="w-3.5 h-3.5 text-rose-400" /> : <Sparkles className="w-3.5 h-3.5 text-cyan-300" />}
                      <span>FLOOR {f} {isBoss ? '(EVOLTO BOSS)' : ''}</span>
                    </span>
                    {cleared ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : unlocked ? (
                      <span className="text-[10px] text-amber-300">READY</span>
                    ) : (
                      <Lock className="w-3.5 h-3.5 text-slate-500" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Selected Floor Tactical Briefing */}
            <div className="lg:col-span-7 bg-[#0B0E1A] border border-cyan-500/40 p-4 flex flex-col justify-between gap-4">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-[10px] font-mono text-cyan-300">ZONE {floorInfo.zone} · FLOOR {floorInfo.floor}</div>
                    <h3 className="text-lg font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                      {floorInfo.isBossFloor ? `ชั้นบอสที่ ${floorInfo.floor} · Evolto Sovereign` : `ชั้นที่ ${floorInfo.floor} · Tower Trial`}
                    </h3>
                  </div>
                  <div className="text-xs font-mono">
                    REC PWR:{' '}
                    <strong className={teamPower >= floorInfo.recommendedPower ? 'text-emerald-300' : 'text-rose-300'}>
                      {floorInfo.recommendedPower.toLocaleString()}
                    </strong>
                  </div>
                </div>

                {floorInfo.specialCondition && (
                  <div className="bg-[#191433] border border-violet-500/40 p-2.5 text-xs text-violet-200">
                    เงื่อนไขชั้นนี้: {floorInfo.specialCondition}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {floorInfo.enemies.map((en) => (
                    <div key={en.id} className="bg-[#11172B] border border-white/10 p-2.5 flex items-center gap-3">
                      <PixelSprite enemy={en} anim="IDLE" size={en.isBoss ? 60 : 44} />
                      <div className="text-xs">
                        <div className="font-bold text-white">{en.name}</div>
                        <div className="font-mono text-[10px] text-slate-400">
                          LV{en.level} · HP {en.hp.toLocaleString()} · ATK {en.atk}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-4 gap-2 text-center font-mono text-xs">
                  <div className="bg-[#12182D] border border-white/10 p-2">
                    <div className="text-[9px] text-slate-400">MEDALS</div>
                    <div className="font-bold text-amber-300">+{floorInfo.rewards.towerMedals}</div>
                  </div>
                  <div className="bg-[#12182D] border border-white/10 p-2">
                    <div className="text-[9px] text-slate-400">GEMS</div>
                    <div className="font-bold text-rose-300">+{floorInfo.rewards.gems}</div>
                  </div>
                  <div className="bg-[#12182D] border border-white/10 p-2">
                    <div className="text-[9px] text-slate-400">GOLD</div>
                    <div className="font-bold text-yellow-200">+{floorInfo.rewards.gold}</div>
                  </div>
                  <div className="bg-[#12182D] border border-white/10 p-2">
                    <div className="text-[9px] text-slate-400">CORE</div>
                    <div className="font-bold text-cyan-300">+{floorInfo.rewards.coreCrystal}</div>
                  </div>
                </div>
              </div>

              <button
                disabled={!canFightFloor}
                onClick={handleChallengeFloor}
                className="w-full min-h-[44px] bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-bold text-sm pixel-btn inline-flex items-center justify-center gap-2 disabled:opacity-40 cursor-pointer"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <Swords className="w-4 h-4" />
                <span>
                  {!canFightFloor
                    ? `ต้องผ่านชั้น ${floorInfo.floor - 1} ก่อน`
                    : hasTeam
                      ? `ท้าทายชั้นที่ ${floorInfo.floor}`
                      : 'จัดทีม Rider ก่อนปีนหอคอย'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {subTab === 'CHALLENGE' && (
        <section className="bg-[#0B0E1A] border border-[#28314D] p-4 space-y-2.5">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <h3 className="text-sm font-bold text-amber-300 inline-flex items-center gap-2">
              <Trophy className="w-4 h-4" />
              <span>Tower Challenge · อันดับประจำซีซัน</span>
            </h3>
            <span className="text-xs font-mono text-cyan-300">สถิติสูงสุดของคุณ: ชั้น {save.tower.seasonBestFloor}</span>
          </div>
          <div className="space-y-1.5">
            {seasonRanking.map((row, idx) => (
              <div
                key={row.name}
                className={`px-3 py-2 border flex items-center justify-between text-xs font-mono ${
                  'isPlayer' in row && row.isPlayer
                    ? 'bg-cyan-950/60 border-cyan-400 text-amber-200 font-bold'
                    : 'bg-[#111629] border-white/10 text-slate-300'
                }`}
              >
                <span>#{idx + 1} · {row.name}</span>
                <span className="tabular-nums">FLOOR {row.floor}/100</span>
              </div>
            ))}
          </div>
        </section>
      )}

      {subTab === 'SHOP' && (
        <div className="space-y-3">
          <div className="bg-amber-950/35 border border-amber-500/45 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-amber-200">
              <strong className="text-amber-300">TOWER EXCLUSIVE:</strong> ไอเทมปลดล็อกการเปลี่ยนร่าง (Hyper Form Catalyst) มีวางจำหน่ายเฉพาะในร้านค้าโหมด Rider Tower เท่านั้น
            </span>
            <span className="font-mono text-amber-300 font-bold">
              FORM CATALYST ในคลัง: {(save.materials.formCatalyst || 0).toLocaleString()}
            </span>
          </div>

          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {[
              {
                id: 'CATALYST' as const,
                title: 'Hyper Form Catalyst ×1',
                desc: '[EXCLUSIVE] ปลดล็อกระบบเปลี่ยนร่างขั้นสุดยอด (Final Form) ให้ Kamen Rider 1 คน',
                cost: 220,
                highlight: true,
              },
              { id: 'GEMS' as const, title: '160 Rider Gems', desc: 'เพชรสุ่มกาชาตัวละคร', cost: 120, highlight: false },
              { id: 'SSR' as const, title: 'Tower SSR Relic', desc: 'อุปกรณ์ SSR ประจำหอคอย', cost: 280, highlight: false },
              { id: 'CRYSTAL' as const, title: 'Core Crystal ×10', desc: 'ผลึกอัปเกรดระดับสูง', cost: 110, highlight: false },
              { id: 'SKILL' as const, title: 'Skill Module ×10', desc: 'โมดูลอัปเกรดสกิล', cost: 110, highlight: false },
            ].map((it) => (
              <div
                key={it.id}
                className={`p-4 flex flex-col justify-between gap-3 border ${
                  it.highlight
                    ? 'bg-gradient-to-b from-amber-950/50 to-[#0B0E1A] border-amber-400/70'
                    : 'bg-[#0B0E1A] border-cyan-500/40'
                }`}
              >
                <div>
                  <div className="text-sm font-bold text-white inline-flex items-center gap-1.5">
                    {it.highlight ? <Sparkles className="w-4 h-4 text-amber-300" /> : <Award className="w-4 h-4 text-amber-300" />}
                    <span>{it.title}</span>
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{it.desc}</p>
                </div>
                <button
                  disabled={save.towerMedals < it.cost}
                  onClick={() => handleBuyTowerShop(it.id, it.cost)}
                  className={`min-h-[40px] px-3 text-xs font-bold pixel-btn disabled:opacity-40 cursor-pointer ${
                    it.highlight
                      ? 'bg-amber-500 hover:bg-amber-400 text-[#090B14]'
                      : 'bg-cyan-600 hover:bg-cyan-500 text-white'
                  }`}
                >
                  แลก {it.cost} Tower Medals
                </button>
              </div>
            ))}
          </section>
        </div>
      )}
    </div>
  );
};
