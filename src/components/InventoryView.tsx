import React, { useMemo, useState } from 'react';
import {
  ArrowUpCircle,
  Check,
  Coins,
  FlaskConical,
  Gem,
  Lock,
  Package,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
} from 'lucide-react';
import { CHARACTER_MAP, CHARACTERS } from '../data/characters';
import {
  formatRelicStatValue,
  getRelicMainStatPool,
  getRelicMultiUpgradeCost,
  getRelicNextMilestoneLevel,
  getRelicSalvageRewards,
  getRelicUpgradeCost,
  normalizeRelicItem,
  OBTAINABLE_RELIC_SETS,
  RELIC_SETS,
  RELIC_SET_MAP,
  RELIC_SLOT_META,
  RELIC_STAT_LABELS,
  scoreRelicItem,
} from '../data/relics';
import {
  EquipSlot,
  EquipmentItem,
  PlayerSaveState,
  Rarity,
  RelicSetId,
  RelicStatKey,
} from '../types/game';
import { RARITY_COLORS } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { RelicIcon } from './RelicIcon';

interface InventoryViewProps {
  save: PlayerSaveState;
  onEquipItem: (itemUid: string, charId: string | null) => void;
  onUpgradeRelic?: (itemUid: string) => void;
  onUpgradeRelicTo?: (itemUid: string, targetLevel: number) => void;
  onDismantleItem: (itemUid: string) => void;
  onToggleRelicLock?: (itemUid: string) => void;
  onToggleRelicTrash?: (itemUid: string) => void;
  onBatchSalvageRelics?: (mode: 'TRASH' | 'R' | 'R_SR') => void;
  onSynthesizeRelic?: (opts: {
    setId: RelicSetId;
    slot: EquipSlot;
    rarity: 'SSR' | 'UR';
    useResin: boolean;
    mainStatKey?: RelicStatKey;
  }) => EquipmentItem | null;
  onCraftResin?: () => void;
}

type BagTab = 'ALL' | EquipSlot | 'SYNTHESIZE' | 'SHARDS' | 'CODEX';
type StatusFilter = 'ALL' | 'LOCKED' | 'TRASH' | 'UNLOCKED';
type SortMode = 'RARITY' | 'LEVEL' | 'SCORE';

const RARITY_ORDER: Record<Rarity, number> = {
  SECRET: 5,
  UR: 4,
  SSR: 3,
  SR: 2,
  R: 1,
};

export const InventoryView: React.FC<InventoryViewProps> = ({
  save,
  onEquipItem,
  onUpgradeRelic,
  onUpgradeRelicTo,
  onDismantleItem,
  onToggleRelicLock,
  onToggleRelicTrash,
  onBatchSalvageRelics,
  onSynthesizeRelic,
  onCraftResin,
}) => {
  const [activeTab, setActiveTab] = useState<BagTab>('ALL');
  const [setFilter, setSetFilter] = useState<'ALL' | RelicSetId>('ALL');
  const [mainStatFilter, setMainStatFilter] = useState<'ALL' | RelicStatKey>('ALL');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('ALL');
  const [sortMode, setSortMode] = useState<SortMode>('RARITY');
  const [selectedUid, setSelectedUid] = useState<string | null>(save.inventory[0]?.uid || null);
  const [selectedCodexSetId, setSelectedCodexSetId] = useState<RelicSetId>('kuuga-arcle');

  // Omni-Synthesizer state
  const [synthSetId, setSynthSetId] = useState<RelicSetId>('kuuga-arcle');
  const [synthSlot, setSynthSlot] = useState<EquipSlot>('weapon');
  const [synthRarity, setSynthRarity] = useState<'SSR' | 'UR'>('SSR');
  const [useResin, setUseResin] = useState(false);
  const [synthMainStat, setSynthMainStat] = useState<RelicStatKey>('ATK');
  const [lastCrafted, setLastCrafted] = useState<EquipmentItem | null>(null);
  const [bagNotice, setBagNotice] = useState<string | null>(null);

  const showNotice = (msg: string) => {
    setBagNotice(msg);
    window.setTimeout(() => setBagNotice(null), 3200);
  };

  const unlockedHeroes = useMemo(
    () => CHARACTERS.filter((c) => save.heroes[c.id]?.unlocked),
    [save.heroes]
  );

  const heiseiRelicSets = useMemo(
    () => RELIC_SETS.filter((s) => typeof s.codexNumber === 'number'),
    []
  );

  const relicRemains = save.materials.relicRemains || 0;
  const selfModelingResin = save.materials.selfModelingResin || 0;
  const formCatalyst = save.materials.formCatalyst || 0;

  const filteredItems = useMemo(() => {
    if (activeTab === 'SHARDS' || activeTab === 'CODEX' || activeTab === 'SYNTHESIZE') return [];
    const matched = save.inventory.filter((raw) => {
      const norm = normalizeRelicItem(raw);
      if (activeTab !== 'ALL' && norm.slot !== activeTab) return false;
      if (setFilter !== 'ALL' && norm.setId !== setFilter) return false;
      if (mainStatFilter !== 'ALL' && norm.mainStat?.key !== mainStatFilter) return false;
      if (statusFilter === 'LOCKED' && !norm.isLocked) return false;
      if (statusFilter === 'TRASH' && !norm.isTrash) return false;
      if (statusFilter === 'UNLOCKED' && (norm.isLocked || norm.isTrash)) return false;
      return true;
    });

    return [...matched].sort((a, b) => {
      const na = normalizeRelicItem(a);
      const nb = normalizeRelicItem(b);
      if (sortMode === 'LEVEL') {
        const diff = (nb.level ?? 0) - (na.level ?? 0);
        if (diff !== 0) return diff;
        return RARITY_ORDER[nb.rarity] - RARITY_ORDER[na.rarity];
      }
      if (sortMode === 'SCORE') {
        return scoreRelicItem(nb, 'Striker') - scoreRelicItem(na, 'Striker');
      }
      const rDiff = RARITY_ORDER[nb.rarity] - RARITY_ORDER[na.rarity];
      if (rDiff !== 0) return rDiff;
      return (nb.level ?? 0) - (na.level ?? 0);
    });
  }, [save.inventory, activeTab, setFilter, mainStatFilter, statusFilter, sortMode]);

  const batchSummary = useMemo(() => {
    const calc = (pred: (norm: EquipmentItem) => boolean) => {
      let count = 0;
      let gold = 0;
      let alloy = 0;
      let remains = 0;
      save.inventory.forEach((raw) => {
        const norm = normalizeRelicItem(raw);
        if (!norm.equippedToCharId && !norm.isLocked && pred(norm)) {
          count += 1;
          const rw = getRelicSalvageRewards(norm);
          gold += rw.gold;
          alloy += rw.alloy;
          remains += rw.relicRemains;
        }
      });
      return { count, gold, alloy, remains };
    };
    return {
      trash: calc((n) => Boolean(n.isTrash)),
      rOnly: calc((n) => n.rarity === 'R'),
      rAndSr: calc((n) => n.rarity === 'R' || n.rarity === 'SR'),
    };
  }, [save.inventory]);

  const selectedItem =
    filteredItems.find((i) => i.uid === selectedUid) || filteredItems[0] || null;

  const totalShards = useMemo(
    () => Object.values(save.heroes).reduce((sum, h) => sum + h.shards, 0),
    [save.heroes]
  );

  const shardEntries = useMemo(
    () => Object.values(save.heroes).filter((h) => h.shards > 0),
    [save.heroes]
  );

  const validMainStatsForSynth = getRelicMainStatPool(synthSlot);
  const effectiveSynthMainStat = validMainStatsForSynth.includes(synthMainStat)
    ? synthMainStat
    : validMainStatsForSynth[0];
  const needsResinChoice = validMainStatsForSynth.length > 1;

  return (
    <div className="space-y-4">
      {/* HSR INVENTORY TOP HEADER */}
      <section className="bg-[#0B0E1A]/95 border border-[#D9B675]/45 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[10px] font-mono tracking-widest text-[#D9B675] uppercase">
            HEISEI 20 RIDERS RELICS (ZI-O THEME) · HSR OMNI-SYNTHESIS &amp; ARMORY
          </div>
          <h1 className="text-lg sm:text-xl font-bold text-[#F1EDE4]" style={{ fontFamily: 'var(--font-display)' }}>
            RELIC ARMORY &amp; OMNI-SYNTHESIZER
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-mono tabular-nums">
          <div className="bg-[#12172B] border border-[#2C3654] px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">CREDITS</span>
            <strong className="text-[#FDE68A]">{save.gold.toLocaleString()}</strong>
          </div>
          <div className="bg-[#12172B] border border-[#2C3654] px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">ALLOY</span>
            <strong className="text-emerald-300">{save.materials.gearAlloy}</strong>
          </div>
          <div className="bg-[#12172B] border border-amber-500/45 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">REMAINS</span>
            <strong className="text-amber-300">{relicRemains.toLocaleString()}</strong>
          </div>
          <div className="bg-[#12172B] border border-fuchsia-500/45 px-3 py-1.5">
            <span className="text-slate-400 mr-1.5">RESIN</span>
            <strong className="text-fuchsia-300">{selfModelingResin}</strong>
          </div>
        </div>
      </section>

      {bagNotice && (
        <div className="bg-emerald-950/90 border border-emerald-400 px-3.5 py-2 text-xs font-mono text-emerald-200">
          {bagNotice}
        </div>
      )}

      {/* Mode Currencies & Upgrade Materials Strip */}
      <section className="bg-[#0B0E1A]/90 border border-[#28314D] px-3.5 py-2.5 flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
        <span className="text-slate-400 uppercase mr-1">Materials &amp; Currencies:</span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-sky-500/35 text-sky-300">
          Core Crystal: <strong>{save.materials.coreCrystal}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-cyan-500/35 text-cyan-300">
          Skill Module: <strong>{save.materials.skillModule}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-amber-500/40 text-amber-200">
          Form Catalyst: <strong>{formCatalyst}</strong>
        </span>
        <span
          className={`px-2 py-0.5 border ${
            (save.materials.maximumMightyXGashat || 0) >= 1
              ? 'bg-emerald-950/60 border-emerald-400/70 text-emerald-200'
              : 'bg-[#12172B] border-slate-600/50 text-slate-400'
          }`}
        >
          Max Mighty X Gashat: <strong>{(save.materials.maximumMightyXGashat || 0) >= 1 ? '1/1' : '0/1'}</strong>
        </span>
        <span
          className={`px-2 py-0.5 border ${
            (save.materials.hyperMutekiGashat || 0) >= 1
              ? 'bg-amber-950/60 border-[#FFD700]/80 text-[#FFD700]'
              : 'bg-[#12172B] border-slate-600/50 text-slate-400'
          }`}
        >
          Hyper Muteki Gashat: <strong>{(save.materials.hyperMutekiGashat || 0) >= 1 ? '1/1' : '0/1'}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-violet-500/35 text-violet-300">
          Shards: <strong>{totalShards}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-violet-500/35 text-violet-300">
          Dim Coin: <strong>{save.dimensionCoins.toLocaleString()}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-rose-500/35 text-rose-300">
          Raid Coin: <strong>{save.raidCoins.toLocaleString()}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-amber-500/35 text-amber-300">
          Tower Medal: <strong>{save.towerMedals.toLocaleString()}</strong>
        </span>
        <span className="px-2 py-0.5 bg-[#12172B] border border-orange-500/35 text-orange-300">
          Arena Pt: <strong>{save.arenaPoints.toLocaleString()}</strong>
        </span>
      </section>

      {/* HSR HORIZONTAL CATEGORY & FILTER BAR */}
      <div className="bg-[#0B0E1A] p-2 border border-[#28314D] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {(['ALL', 'helm', 'weapon', 'armor', 'relic', 'SYNTHESIZE', 'SHARDS', 'CODEX'] as BagTab[]).map((tab) => (
              <button
                key={tab}
                onClick={() => {
                  soundFx.tap();
                  setActiveTab(tab);
                }}
                className={`min-h-[38px] px-3 py-1 text-xs font-mono font-bold uppercase cursor-pointer whitespace-nowrap transition-colors ${
                  activeTab === tab
                    ? tab === 'SYNTHESIZE'
                      ? 'bg-fuchsia-500 text-white'
                      : 'bg-[#D9B675] text-[#090B14]'
                    : 'text-slate-300 hover:bg-[#171E35]'
                }`}
              >
                {tab === 'ALL'
                  ? `All (${save.inventory.length})`
                  : tab === 'SYNTHESIZE'
                    ? 'Omni-Synthesizer'
                    : tab === 'SHARDS'
                      ? `Shards (${shardEntries.length})`
                      : tab === 'CODEX'
                        ? 'Heisei 20 Relics'
                        : RELIC_SLOT_META[tab].shortLabel}
              </button>
            ))}
          </div>
        </div>

        {/* Sub-filter row for Bag Inventory */}
        {activeTab !== 'SHARDS' && activeTab !== 'CODEX' && activeTab !== 'SYNTHESIZE' && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#1D243C]">
            <div className="flex flex-wrap items-center gap-1.5">
              <select
                value={setFilter}
                onChange={(e) => {
                  soundFx.tap();
                  setSetFilter(e.target.value as 'ALL' | RelicSetId);
                }}
                aria-label="Filter by Relic Set"
                className="min-h-[34px] px-2 bg-[#12172B] border border-[#2C3654] text-xs font-mono text-amber-200 cursor-pointer"
              >
                <option value="ALL">Set: All Rider Sets</option>
                {RELIC_SETS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.isSecret ? `[SECRET] ${s.name}` : `${s.riderSeries} · ${s.name}`}
                  </option>
                ))}
              </select>

              <select
                value={mainStatFilter}
                onChange={(e) => {
                  soundFx.tap();
                  setMainStatFilter(e.target.value as 'ALL' | RelicStatKey);
                }}
                aria-label="Filter by Main Stat"
                className="min-h-[34px] px-2 bg-[#12172B] border border-[#2C3654] text-xs font-mono text-sky-200 cursor-pointer"
              >
                <option value="ALL">Main Stat: All</option>
                {(Object.keys(RELIC_STAT_LABELS) as RelicStatKey[]).map((k) => (
                  <option key={k} value={k}>
                    Main: {RELIC_STAT_LABELS[k].label}
                  </option>
                ))}
              </select>

              <select
                value={statusFilter}
                onChange={(e) => {
                  soundFx.tap();
                  setStatusFilter(e.target.value as StatusFilter);
                }}
                aria-label="Filter by Lock Status"
                className="min-h-[34px] px-2 bg-[#12172B] border border-[#2C3654] text-xs font-mono text-slate-200 cursor-pointer"
              >
                <option value="ALL">Status: All</option>
                <option value="LOCKED">Locked Only</option>
                <option value="TRASH">Trash Marked Only</option>
                <option value="UNLOCKED">Unlocked &amp; Clean</option>
              </select>

              <select
                value={sortMode}
                onChange={(e) => {
                  soundFx.tap();
                  setSortMode(e.target.value as SortMode);
                }}
                aria-label="Sort Relics"
                className="min-h-[34px] px-2 bg-[#12172B] border border-[#2C3654] text-xs font-mono text-emerald-200 cursor-pointer"
              >
                <option value="RARITY">Sort: Rarity</option>
                <option value="LEVEL">Sort: Enhance Level</option>
                <option value="SCORE">Sort: HSR Relic Score</option>
              </select>
            </div>

            {/* Batch Salvage Controls */}
            {onBatchSalvageRelics && (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                <button
                  disabled={batchSummary.trash.count === 0}
                  onClick={() => {
                    soundFx.tap();
                    onBatchSalvageRelics('TRASH');
                    showNotice(
                      `ย่อย Trash ${batchSummary.trash.count} ชิ้น (+${batchSummary.trash.remains} Remains · +${batchSummary.trash.alloy} Alloy)`
                    );
                  }}
                  className="min-h-[34px] px-2.5 bg-rose-950/80 hover:bg-rose-900 disabled:opacity-40 border border-rose-500/45 text-rose-200 cursor-pointer"
                >
                  ย่อย Trash ({batchSummary.trash.count})
                </button>
                <button
                  disabled={batchSummary.rOnly.count === 0}
                  onClick={() => {
                    soundFx.tap();
                    onBatchSalvageRelics('R');
                    showNotice(
                      `ย่อย Relic R ${batchSummary.rOnly.count} ชิ้น (+${batchSummary.rOnly.remains} Remains · +${batchSummary.rOnly.gold} Credits)`
                    );
                  }}
                  className="min-h-[34px] px-2.5 bg-[#1B1726] hover:bg-[#2A223B] disabled:opacity-40 border border-sky-500/40 text-sky-200 cursor-pointer"
                >
                  ย่อย R ({batchSummary.rOnly.count})
                </button>
                <button
                  disabled={batchSummary.rAndSr.count === 0}
                  onClick={() => {
                    soundFx.tap();
                    onBatchSalvageRelics('R_SR');
                    showNotice(
                      `ย่อย R+SR ${batchSummary.rAndSr.count} ชิ้น (+${batchSummary.rAndSr.remains} Remains · +${batchSummary.rAndSr.alloy} Alloy)`
                    );
                  }}
                  className="min-h-[34px] px-2.5 bg-[#1B1726] hover:bg-[#2A223B] disabled:opacity-40 border border-violet-500/40 text-violet-200 cursor-pointer"
                >
                  ย่อย R+SR ({batchSummary.rAndSr.count})
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* OMNI-SYNTHESIZER TAB (HSR RELIC CRAFTING) */}
      {activeTab === 'SYNTHESIZE' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-[#0B0E1A] border border-fuchsia-500/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222B45] pb-2">
              <h2 className="text-sm font-bold text-fuchsia-300 inline-flex items-center gap-2 uppercase font-mono">
                <FlaskConical className="w-4 h-4" />
                <span>Step 1 · เลือก Rider Relic Set ที่ต้องการสร้าง</span>
              </h2>
              <span className="text-[11px] font-mono text-amber-300">
                Relic Remains: {relicRemains.toLocaleString()}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-[400px] overflow-y-auto pr-1">
              {OBTAINABLE_RELIC_SETS.map((s) => {
                const isSel = synthSetId === s.id;
                return (
                  <button
                    key={s.id}
                    onClick={() => {
                      soundFx.tap();
                      setSynthSetId(s.id);
                    }}
                    className={`p-2 border text-left transition-all cursor-pointer flex items-center gap-2 ${
                      isSel
                        ? 'bg-fuchsia-950/50 border-fuchsia-400 ring-1 ring-fuchsia-300'
                        : 'bg-[#111526] border-[#283252] hover:bg-[#181E38]'
                    }`}
                  >
                    <RelicIcon setId={s.id} slot={synthSlot} size={36} showSlotBadge={false} />
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold text-white truncate">{s.name}</div>
                      <div className="text-[9px] font-mono text-slate-400 truncate">{s.riderSeries}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#0F1322] border border-fuchsia-500/45 p-4 space-y-4">
            {(() => {
              const selSet = RELIC_SET_MAP[synthSetId] || OBTAINABLE_RELIC_SETS[0];
              const remainsCost = synthRarity === 'UR' ? 200 : 100;
              const resinNeeded = useResin && needsResinChoice ? 1 : 0;
              const canCraft =
                Boolean(onSynthesizeRelic) &&
                relicRemains >= remainsCost &&
                selfModelingResin >= resinNeeded;

              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#252D46] pb-3">
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-fuchsia-300 uppercase font-bold">
                        OMNI-SYNTHESIZER · HSR RELIC CRAFTING
                      </div>
                      <h3 className="text-base font-bold text-[#F1EDE4] mt-0.5">
                        {selSet.pieces[synthSlot].name}
                      </h3>
                      <div className="text-[11px] font-mono text-amber-200 mt-0.5">
                        Set: {selSet.name} ({selSet.riderSeries})
                      </div>
                      <div className="text-[11px] text-emerald-300 mt-1">
                        2-Pc: {selSet.twoPieceDesc} · 4-Pc: {selSet.fourPieceDesc}
                      </div>
                    </div>
                    <RelicIcon setId={selSet.id} slot={synthSlot} size={56} />
                  </div>

                  {/* Step 2: Slot + Rarity */}
                  <div className="space-y-2">
                    <div className="text-[11px] font-mono text-slate-300 uppercase">Step 2 · เลือก Slot &amp; Rarity</div>
                    <div className="grid grid-cols-4 gap-1.5">
                      {(['helm', 'weapon', 'armor', 'relic'] as EquipSlot[]).map((slot) => (
                        <button
                          key={slot}
                          onClick={() => {
                            soundFx.tap();
                            setSynthSlot(slot);
                            const nextPool = getRelicMainStatPool(slot);
                            if (!nextPool.includes(synthMainStat)) {
                              setSynthMainStat(nextPool[0]);
                            }
                          }}
                          className={`py-2 px-1 border text-[10px] font-mono font-bold cursor-pointer ${
                            synthSlot === slot
                              ? 'bg-[#D9B675] text-[#090B14] border-[#FDE68A]'
                              : 'bg-[#12172B] text-slate-300 border-[#2C3654]'
                          }`}
                        >
                          {RELIC_SLOT_META[slot].hsrName}
                        </button>
                      ))}
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      {(['SSR', 'UR'] as const).map((r) => (
                        <button
                          key={r}
                          onClick={() => {
                            soundFx.tap();
                            setSynthRarity(r);
                          }}
                          className={`py-2 px-3 border text-xs font-mono font-bold cursor-pointer ${
                            synthRarity === r
                              ? r === 'UR'
                                ? 'bg-rose-600 text-white border-rose-300'
                                : 'bg-amber-500 text-[#090B14] border-amber-200'
                              : 'bg-[#12172B] text-slate-300 border-[#2C3654]'
                          }`}
                        >
                          {r} Relic ({r === 'UR' ? 200 : 100} Remains)
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Step 3: Self-Modeling Resin */}
                  <div className="bg-[#0A0D18] border border-fuchsia-500/35 p-3 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="text-xs font-bold text-fuchsia-200">
                          Self-Modeling Resin (ล็อก Main Stat)
                        </div>
                        <div className="text-[10px] font-mono text-slate-400">
                          คงเหลือ: {selfModelingResin} ชิ้น (ใช้เฉพาะ Body / Feet)
                        </div>
                      </div>
                      {onCraftResin && (
                        <button
                          disabled={relicRemains < 400}
                          onClick={() => {
                            soundFx.buff();
                            onCraftResin();
                            showNotice('สร้าง Self-Modeling Resin ×1 สำเร็จ (-400 Relic Remains)');
                          }}
                          className="px-2.5 py-1.5 bg-fuchsia-950/70 hover:bg-fuchsia-900 disabled:opacity-40 border border-fuchsia-400/50 text-fuchsia-200 text-[10px] font-mono font-bold cursor-pointer"
                        >
                          สร้าง Resin (400 Remains)
                        </button>
                      )}
                    </div>

                    {needsResinChoice ? (
                      <>
                        <label className="flex items-center gap-2 text-xs text-slate-200 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={useResin}
                            onChange={(e) => setUseResin(e.target.checked)}
                            className="accent-fuchsia-400"
                          />
                          <span>ใช้ 1 Self-Modeling Resin เพื่อกำหนด Main Stat เอง</span>
                        </label>
                        {useResin && (
                          <div className="flex flex-wrap gap-1.5">
                            {validMainStatsForSynth.map((k) => (
                              <button
                                key={k}
                                onClick={() => setSynthMainStat(k)}
                                className={`px-2.5 py-1 border text-[11px] font-mono cursor-pointer ${
                                  effectiveSynthMainStat === k
                                    ? 'bg-fuchsia-500 text-white border-fuchsia-200 font-bold'
                                    : 'bg-[#141A2E] text-slate-300 border-[#2C3654]'
                                }`}
                              >
                                {RELIC_STAT_LABELS[k].label}
                              </button>
                            ))}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-[11px] font-mono text-slate-400">
                        ช่อง {RELIC_SLOT_META[synthSlot].hsrName} มี Main Stat ตายตัวเป็น{' '}
                        <strong className="text-amber-300">{RELIC_STAT_LABELS[validMainStatsForSynth[0]].label}</strong> (ไม่เสีย Resin)
                      </div>
                    )}
                  </div>

                  <button
                    disabled={!canCraft}
                    onClick={() => {
                      if (!onSynthesizeRelic) return;
                      soundFx.ultimate();
                      const crafted = onSynthesizeRelic({
                        setId: synthSetId,
                        slot: synthSlot,
                        rarity: synthRarity,
                        useResin: useResin && needsResinChoice,
                        mainStatKey: useResin && needsResinChoice ? effectiveSynthMainStat : undefined,
                      });
                      if (crafted) {
                        setLastCrafted(crafted);
                        setSelectedUid(crafted.uid);
                        showNotice(`สังเคราะห์ ${crafted.name} (${crafted.rarity}) สำเร็จ!`);
                      }
                    }}
                    className="min-h-[44px] w-full px-4 py-2 bg-gradient-to-r from-fuchsia-600 to-violet-600 hover:from-fuchsia-500 hover:to-violet-500 disabled:opacity-40 text-white font-bold text-xs inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4" />
                    <span>
                      สังเคราะห์ {synthRarity} Relic ({remainsCost} Remains
                      {resinNeeded > 0 ? ' + 1 Resin' : ''})
                    </span>
                  </button>

                  {lastCrafted && (
                    <div className="bg-[#0B0E1A] border border-emerald-400/60 p-3 space-y-1.5 text-xs font-mono">
                      <div className="flex items-center justify-between text-emerald-300 font-bold">
                        <span className="inline-flex items-center gap-1">
                          <Check className="w-3.5 h-3.5" />
                          <span>ผลลัพธ์ล่าสุด: {lastCrafted.name} ({lastCrafted.rarity})</span>
                        </span>
                        {lastCrafted.mainStat && (
                          <span className="text-[#FDE68A]">
                            {RELIC_STAT_LABELS[lastCrafted.mainStat.key].label}{' '}
                            {formatRelicStatValue(lastCrafted.mainStat)}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-x-3 gap-y-0.5 text-[11px] text-sky-300">
                        {(lastCrafted.subStats || []).map((s, idx) => (
                          <span key={idx}>
                            {RELIC_STAT_LABELS[s.key].label} {formatRelicStatValue(s)}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}
          </div>
        </section>
      ) : activeTab === 'CODEX' ? (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <div className="lg:col-span-7 bg-[#0B0E1A] border border-[#28314D] p-3.5 sm:p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#222B45] pb-2">
              <h2 className="text-xs sm:text-sm font-bold text-[#FDE68A] inline-flex items-center gap-2 uppercase font-mono">
                <Shield className="w-4 h-4 text-[#D9B675]" />
                <span>Heisei Riders Relic Set (Zi-O Theme · 1–20)</span>
              </h2>
              <span className="text-[11px] font-mono text-slate-400">คลิกเพื่อดูอาวุธและโบนัสเซ็ต</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {heiseiRelicSets.map((setDef) => {
                const isSel = selectedCodexSetId === setDef.id;
                const ownedCount = save.inventory.filter(
                  (i) => normalizeRelicItem(i).setId === setDef.id
                ).length;
                return (
                  <button
                    key={setDef.id}
                    onClick={() => {
                      soundFx.tap();
                      setSelectedCodexSetId(setDef.id);
                    }}
                    className={`relative p-2 border text-center transition-all cursor-pointer flex flex-col items-center justify-between min-h-[126px] ${
                      isSel
                        ? 'border-[#FDE68A] bg-[#1D2440] ring-1 ring-[#D9B675]'
                        : 'border-[#2B3554] bg-[#111526] hover:bg-[#171D35]'
                    }`}
                  >
                    <div className="w-full flex items-center justify-between text-[9px] font-mono tabular-nums">
                      <span className="px-1 bg-[#1B2238] text-[#FDE68A] font-bold">
                        #{setDef.codexNumber}
                      </span>
                      {ownedCount > 0 && (
                        <span className="text-emerald-300 font-bold">×{ownedCount}</span>
                      )}
                    </div>

                    <RelicIcon setId={setDef.id} slot="weapon" size={58} showSlotBadge={false} className="my-1" />

                    <div className="w-full space-y-0.5">
                      <div className="text-[10px] font-bold text-[#F1EDE4] truncate">
                        {setDef.weaponSummary || setDef.pieces.weapon.name}
                      </div>
                      <div className="text-[9px] font-mono text-slate-400 truncate">
                        {setDef.riderSeries}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-5 bg-[#0F1322] border border-[#D9B675]/45 p-4 sm:p-5 space-y-3.5">
            {(() => {
              const codexSet = RELIC_SET_MAP[selectedCodexSetId] || heiseiRelicSets[0];
              if (!codexSet) return null;
              return (
                <>
                  <div className="flex items-start justify-between gap-3 border-b border-[#252D46] pb-3">
                    <div className="min-w-0">
                      <div className="text-[11px] font-mono font-bold text-[#D9B675] uppercase">
                        HEISEI #{codexSet.codexNumber} · ZI-O THEME RELIC
                      </div>
                      <h3 className="text-base sm:text-lg font-bold text-[#F1EDE4] mt-0.5">
                        {codexSet.weaponSummary || codexSet.pieces.weapon.name}
                      </h3>
                      <div className="text-xs text-sky-300 font-mono mt-0.5">
                        {codexSet.riderSeries} · Set: {codexSet.name}
                      </div>
                    </div>
                    <div className="p-2 bg-[#0B0E1A] border border-[#D9B675]/50 shrink-0">
                      <RelicIcon setId={codexSet.id} slot="weapon" size={68} showSlotBadge={false} />
                    </div>
                  </div>

                  <div className="bg-[#0A0D18] border border-[#242D47] p-3 space-y-1.5">
                    <div className="text-[10px] font-mono text-[#D9B675] uppercase font-bold">
                      อาวุธประจำตัวหลัก (Signature Weapon)
                    </div>
                    <p className="text-xs text-slate-200 leading-relaxed">
                      {codexSet.pieces.weapon.lore}
                    </p>
                  </div>

                  <div className="bg-[#0B0E1A] border border-[#252D46] p-3 space-y-1 text-xs">
                    <div className="text-[10px] font-mono font-bold text-[#FDE68A] uppercase">
                      Set Bonuses · {codexSet.name}
                    </div>
                    <div className="text-emerald-300">2-Piece: {codexSet.twoPieceDesc}</div>
                    <div className="text-amber-200">4-Piece: {codexSet.fourPieceDesc}</div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="text-[10px] font-mono text-slate-400 uppercase font-bold">
                      4 Relic Pieces in Set
                    </div>
                    {(['helm', 'weapon', 'armor', 'relic'] as EquipSlot[]).map((slot) => (
                      <div
                        key={slot}
                        className="bg-[#0A0D18] border border-[#222A42] px-2.5 py-2 text-xs flex items-start gap-2.5"
                      >
                        <RelicIcon setId={codexSet.id} slot={slot} size={32} />
                        <div className="min-w-0">
                          <div className="font-bold text-[#F1EDE4]">
                            <span className="text-[10px] font-mono text-sky-300 mr-1.5">
                              [{RELIC_SLOT_META[slot].hsrName}]
                            </span>
                            {codexSet.pieces[slot].name}
                          </div>
                          <div className="text-[11px] text-slate-400 leading-snug mt-0.5">
                            {codexSet.pieces[slot].lore}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              );
            })()}
          </div>
        </section>
      ) : activeTab === 'SHARDS' ? (
        <section className="bg-[#0B0E1A] border border-[#28314D] p-4 sm:p-5 space-y-3">
          <div className="flex items-center justify-between border-b border-[#222B45] pb-2">
            <h2 className="text-sm font-bold text-[#FDE68A] inline-flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-violet-300" />
              <span>Awakening / Eidolon Shards</span>
            </h2>
            <span className="text-xs font-mono text-slate-400">ได้รับเมื่อสุ่มได้ตัวซ้ำ</span>
          </div>

          {shardEntries.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              ยังไม่มี Shards สะสม — สุ่มกาชาเพิ่มเติมเพื่อปลดล็อก Eidolon
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-3">
              {shardEntries.map((h) => {
                const c = CHARACTER_MAP[h.charId];
                const rc = c ? RARITY_COLORS[c.rarity] : RARITY_COLORS.R;
                return (
                  <div
                    key={h.charId}
                    className={`bg-[#111629] border ${rc.border} p-3 flex flex-col items-center text-center gap-1`}
                  >
                    <Gem className={`w-6 h-6 ${rc.text}`} />
                    <div className="text-xs font-bold text-[#F1EDE4] truncate w-full">{c?.name}</div>
                    <div className="text-xs font-mono font-bold text-violet-300 tabular-nums">×{h.shards}</div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      ) : (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 7 Cols: HSR Relic/Item Tile Grid */}
          <div className="lg:col-span-7 bg-[#0B0E1A] border border-[#28314D] p-3.5 sm:p-4">
            {filteredItems.length === 0 ? (
              <div className="py-12 text-center text-xs text-slate-400">
                <Package className="w-7 h-7 mx-auto mb-2 text-slate-500" />
                ไม่พบ Relic ตามตัวกรองนี้ — ลองเปลี่ยนเงื่อนไขหรือสังเคราะห์ใน Omni-Synthesizer
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2.5">
                {filteredItems.map((rawItem) => {
                  const item = normalizeRelicItem(rawItem);
                  const rc = RARITY_COLORS[item.rarity];
                  const isSel = selectedItem?.uid === item.uid;
                  const equippedChar = item.equippedToCharId ? CHARACTER_MAP[item.equippedToCharId] : null;
                  const level = item.level ?? 0;
                  const rarityBar =
                    item.rarity === 'SECRET'
                      ? 'bg-gradient-to-r from-fuchsia-400 via-rose-400 to-amber-300'
                      : item.rarity === 'UR'
                        ? 'bg-rose-500'
                        : item.rarity === 'SSR'
                          ? 'bg-amber-400'
                          : item.rarity === 'SR'
                            ? 'bg-violet-400'
                            : 'bg-sky-400';

                  return (
                    <button
                      key={item.uid}
                      onClick={() => {
                        soundFx.tap();
                        setSelectedUid(item.uid);
                      }}
                      className={`relative p-2 border text-center transition-all cursor-pointer flex flex-col items-center justify-between min-h-[126px] ${
                        isSel
                          ? 'border-[#FDE68A] bg-[#1D2440] ring-1 ring-[#D9B675]'
                          : `${rc.border} ${item.rarity === 'SECRET' ? 'bg-[#1B0D24]' : 'bg-[#111526]'} hover:bg-[#171D35]`
                      }`}
                    >
                      <div className="w-full flex items-center justify-between text-[9px] font-mono tabular-nums">
                        <span className={`font-bold ${rc.text}`}>
                          {item.rarity === 'SECRET' ? 'SEC' : item.rarity}
                        </span>
                        <div className="flex items-center gap-1">
                          {item.isLocked && <Lock className="w-2.5 h-2.5 text-amber-300" />}
                          {item.isTrash && <Trash2 className="w-2.5 h-2.5 text-rose-400" />}
                          <span className="text-slate-300">+{level}</span>
                        </div>
                      </div>

                      <RelicIcon item={item} size={46} className="my-1" />

                      <div className="w-full space-y-0.5">
                        <div className="text-[10px] font-semibold text-[#F1EDE4] truncate w-full">
                          {item.name}
                        </div>
                        <div className="text-[9px] font-mono text-amber-200 truncate tabular-nums">
                          {item.mainStat
                            ? `${RELIC_STAT_LABELS[item.mainStat.key].label} ${formatRelicStatValue(item.mainStat)}`
                            : RELIC_SLOT_META[item.slot].shortLabel}
                          {equippedChar ? ' · E' : ''}
                        </div>
                      </div>

                      <div className={`absolute bottom-0 left-0 right-0 h-1 ${rarityBar}`} />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right 5 Cols: HSR Relic Inspector */}
          <div className="lg:col-span-5 bg-[#0F1322] border border-[#D9B675]/45 p-4 sm:p-5 space-y-3.5">
            {selectedItem ? (
              (() => {
                const norm = normalizeRelicItem(selectedItem);
                const rc = RARITY_COLORS[norm.rarity];
                const setDef = norm.setId ? RELIC_SET_MAP[norm.setId] : null;
                const slotMeta = RELIC_SLOT_META[norm.slot];
                const pieceInfo = setDef?.pieces[norm.slot];
                const equippedChar = norm.equippedToCharId
                  ? CHARACTER_MAP[norm.equippedToCharId]
                  : null;
                const level = norm.level ?? 0;
                const nextMilestone = getRelicNextMilestoneLevel(level);
                const step1Cost = getRelicUpgradeCost(norm);
                const milestoneCost = getRelicMultiUpgradeCost(norm, nextMilestone);
                const maxCost = getRelicMultiUpgradeCost(norm, 15);
                const relicScore = scoreRelicItem(norm, 'Striker');
                const salvage = getRelicSalvageRewards(norm);

                const canAfford1 =
                  !step1Cost.maxed &&
                  save.gold >= step1Cost.gold &&
                  save.materials.gearAlloy >= step1Cost.alloy;
                const canAffordMilestone =
                  !milestoneCost.maxed &&
                  milestoneCost.steps > 0 &&
                  save.gold >= milestoneCost.gold &&
                  save.materials.gearAlloy >= milestoneCost.alloy;
                const canAffordMax =
                  !maxCost.maxed &&
                  maxCost.steps > 0 &&
                  save.gold >= maxCost.gold &&
                  save.materials.gearAlloy >= maxCost.alloy;

                return (
                  <>
                    <div className="flex items-start justify-between gap-3 border-b border-[#252D46] pb-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[11px] font-mono font-bold uppercase ${rc.text}`}>
                            {norm.rarity} · {slotMeta.hsrName} · +{level}/15
                          </span>
                          <span className="px-1.5 py-0.5 bg-[#192038] border border-cyan-500/40 text-[10px] font-mono text-cyan-300">
                            SCORE {relicScore}
                          </span>
                        </div>
                        <h2 className="text-base sm:text-lg font-bold text-[#F1EDE4] mt-0.5 leading-snug">
                          {norm.name}
                        </h2>
                        {setDef && (
                          <div className={`text-[11px] font-mono mt-0.5 ${norm.rarity === 'SECRET' ? 'text-fuchsia-300' : 'text-[#D9B675]'}`}>
                            Set: {setDef.name} ({setDef.riderSeries})
                          </div>
                        )}
                        <div className="text-xs text-slate-400 mt-0.5">
                          {equippedChar ? (
                            <span className="text-emerald-300">Equipped: {equippedChar.name}</span>
                          ) : (
                            'Status: In Armory'
                          )}
                        </div>
                      </div>
                      <div className={`p-2 bg-[#0B0E1A] border shrink-0 ${rc.border}`}>
                        <RelicIcon item={norm} size={64} />
                      </div>
                    </div>

                    {/* Lock & Trash Toggle Buttons */}
                    {(onToggleRelicLock || onToggleRelicTrash) && (
                      <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                        {onToggleRelicLock && (
                          <button
                            onClick={() => {
                              soundFx.tap();
                              onToggleRelicLock(norm.uid);
                            }}
                            className={`min-h-[34px] px-2.5 border inline-flex items-center justify-center gap-1.5 cursor-pointer ${
                              norm.isLocked
                                ? 'bg-amber-500/20 border-amber-400 text-amber-200 font-bold'
                                : 'bg-[#0B0E1A] border-[#2A334F] text-slate-300 hover:border-amber-400/50'
                            }`}
                          >
                            {norm.isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            <span>{norm.isLocked ? 'ล็อกอยู่ (กันย่อย)' : 'ล็อกชิ้นนี้'}</span>
                          </button>
                        )}
                        {onToggleRelicTrash && (
                          <button
                            disabled={Boolean(equippedChar)}
                            onClick={() => {
                              soundFx.tap();
                              onToggleRelicTrash(norm.uid);
                            }}
                            className={`min-h-[34px] px-2.5 border inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40 ${
                              norm.isTrash
                                ? 'bg-rose-500/20 border-rose-400 text-rose-200 font-bold'
                                : 'bg-[#0B0E1A] border-[#2A334F] text-slate-300 hover:border-rose-400/50'
                            }`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            <span>{norm.isTrash ? 'Trash Marked ✓' : 'ทำเครื่องหมายขยะ'}</span>
                          </button>
                        )}
                      </div>
                    )}

                    {pieceInfo?.lore && (
                      <div className="bg-[#0B0E1A] border border-[#232B42] px-3 py-2 text-[11px] text-slate-300 leading-relaxed">
                        {pieceInfo.lore}
                      </div>
                    )}

                    {/* HSR Main Stat + Substats Breakdown with rollCount badges */}
                    <div className="bg-[#0A0D18] border border-[#242D47] p-3 space-y-2 text-xs font-mono tabular-nums">
                      {norm.mainStat && (
                        <div className="bg-[#141A2E] border border-[#D9B675]/45 px-2.5 py-2 flex items-center justify-between">
                          <div>
                            <div className="text-[9px] text-[#D9B675] uppercase">Main Stat</div>
                            <div className="text-xs font-bold text-white">
                              {RELIC_STAT_LABELS[norm.mainStat.key].label}
                            </div>
                          </div>
                          <strong className="text-base text-[#FDE68A]">
                            {formatRelicStatValue(norm.mainStat)}
                          </strong>
                        </div>
                      )}

                      <div className="space-y-1 pt-0.5">
                        <div className="text-[10px] text-slate-400 uppercase flex justify-between">
                          <span>Substats</span>
                          <span className="text-[9px] text-slate-500">Roll +1 ทุกๆ +3/+6/+9/+12/+15</span>
                        </div>
                        {(norm.subStats || []).map((sub, idx) => (
                          <div key={`${sub.key}-${idx}`} className="flex items-center justify-between text-slate-200">
                            <span className="text-slate-300 inline-flex items-center gap-1.5">
                              <span>{RELIC_STAT_LABELS[sub.key].label}</span>
                              {(sub.rollCount ?? 1) > 1 && (
                                <span className="px-1 bg-amber-500/20 border border-amber-400/50 text-amber-300 text-[9px] font-bold">
                                  ×{sub.rollCount}
                                </span>
                              )}
                            </span>
                            <strong className="text-sky-300">{formatRelicStatValue(sub)}</strong>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Set Bonus Info */}
                    {setDef && (
                      <div className={`p-2.5 border text-[11px] space-y-1 ${norm.rarity === 'SECRET' ? 'bg-fuchsia-950/35 border-fuchsia-400/50 text-fuchsia-100' : 'bg-[#0B0E1A] border-[#252D46] text-slate-300'}`}>
                        <div className="font-mono font-bold text-[#FDE68A] uppercase text-[10px]">
                          Set Bonuses · {setDef.name}
                        </div>
                        <div>2-Piece: {setDef.twoPieceDesc}</div>
                        <div>4-Piece: {setDef.fourPieceDesc}</div>
                      </div>
                    )}

                    {/* Multi-Step Enhance Controls (+1 / +Milestone / +15 Max) */}
                    {(onUpgradeRelicTo || onUpgradeRelic) && (
                      <div className="space-y-1.5">
                        {step1Cost.maxed ? (
                          <div className="min-h-[40px] w-full px-4 py-2 bg-[#1B2033] text-amber-300 text-xs font-mono font-bold flex items-center justify-center border border-amber-500/40">
                            MAX ENHANCE (+15)
                          </div>
                        ) : (
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              disabled={!canAfford1}
                              onClick={() => {
                                soundFx.buff();
                                if (onUpgradeRelicTo) onUpgradeRelicTo(norm.uid, level + 1);
                                else onUpgradeRelic?.(norm.uid);
                              }}
                              className="min-h-[42px] px-2 py-1.5 bg-[#D9B675] hover:bg-[#FDE68A] disabled:bg-[#1B2033] disabled:text-slate-500 text-[#090B14] text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                            >
                              <span className="inline-flex items-center gap-1">
                                <ArrowUpCircle className="w-3.5 h-3.5" />
                                <span>+1 (Lv.{level + 1})</span>
                              </span>
                              <span className="text-[9px] font-mono">
                                {step1Cost.gold}G · {step1Cost.alloy}A
                              </span>
                            </button>

                            <button
                              disabled={!canAffordMilestone || !onUpgradeRelicTo}
                              onClick={() => {
                                soundFx.buff();
                                onUpgradeRelicTo?.(norm.uid, nextMilestone);
                              }}
                              className="min-h-[42px] px-2 py-1.5 bg-[#1B2642] hover:bg-[#253459] disabled:opacity-40 border border-sky-400/50 text-sky-200 text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                            >
                              <span>+{nextMilestone - level} (Lv.{nextMilestone})</span>
                              <span className="text-[9px] font-mono">
                                {milestoneCost.gold}G · {milestoneCost.alloy}A
                              </span>
                            </button>

                            <button
                              disabled={!canAffordMax || !onUpgradeRelicTo}
                              onClick={() => {
                                soundFx.ultimate();
                                onUpgradeRelicTo?.(norm.uid, 15);
                              }}
                              className="min-h-[42px] px-2 py-1.5 bg-[#2A193D] hover:bg-[#3A2254] disabled:opacity-40 border border-amber-400/50 text-amber-200 text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer tabular-nums"
                            >
                              <span>MAX (+15)</span>
                              <span className="text-[9px] font-mono">
                                {maxCost.gold}G · {maxCost.alloy}A
                              </span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Quick Equip Picker */}
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-slate-300">สวมใส่ให้ Rider:</div>
                      {unlockedHeroes.length === 0 ? (
                        <div className="text-xs text-slate-500">ยังไม่มี Rider ที่ปลดล็อก</div>
                      ) : (
                        <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                          {unlockedHeroes.map((h) => {
                            const isHere = norm.equippedToCharId === h.id;
                            return (
                              <button
                                key={h.id}
                                onClick={() => {
                                  soundFx.buff();
                                  onEquipItem(norm.uid, isHere ? null : h.id);
                                }}
                                className={`min-h-[34px] px-2.5 py-1 text-xs border whitespace-nowrap cursor-pointer ${
                                  isHere
                                    ? 'bg-emerald-600 text-white border-emerald-400 font-bold'
                                    : 'bg-[#151B30] hover:bg-[#D9B675] hover:text-[#090B14] text-slate-200 border-[#2D3856]'
                                }`}
                              >
                                {h.name} {isHere ? '✓' : ''}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* Footer Action: Unequip or Salvage */}
                    <div className="pt-2 border-t border-[#252D46] flex gap-2">
                      {equippedChar ? (
                        <button
                          onClick={() => {
                            soundFx.tap();
                            onEquipItem(norm.uid, null);
                          }}
                          className="min-h-[42px] w-full px-4 py-2 bg-[#1B2238] hover:bg-[#252E4D] text-slate-200 border border-[#344061] text-xs font-bold whitespace-nowrap cursor-pointer"
                        >
                          ถอดอุปกรณ์ออกจาก {equippedChar.name}
                        </button>
                      ) : (
                        <button
                          disabled={Boolean(norm.isLocked)}
                          onClick={() => {
                            soundFx.tap();
                            onDismantleItem(norm.uid);
                          }}
                          className="min-h-[42px] w-full px-4 py-2 bg-rose-950/70 hover:bg-rose-900 disabled:opacity-45 text-rose-200 border border-rose-500/50 text-xs font-bold inline-flex items-center justify-center gap-1.5 whitespace-nowrap cursor-pointer tabular-nums"
                        >
                          <Coins className="w-4 h-4" />
                          <span>
                            {norm.isLocked
                              ? 'Relic ถูกล็อกอยู่ (ปลดล็อกก่อนจึงจะย่อยได้)'
                              : `ย่อย Relic รับ +${salvage.gold}G · +${salvage.alloy} Alloy · +${salvage.relicRemains} Remains`}
                          </span>
                        </button>
                      )}
                    </div>
                  </>
                );
              })()
            ) : (
              <div className="py-12 text-center text-xs text-slate-400">
                เลือก Relic ทางซ้ายเพื่อตรวจสอบ Main Stat, Substats และอัปเกรด
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
