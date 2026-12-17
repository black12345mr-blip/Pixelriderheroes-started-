import React, { useMemo, useState } from 'react';
import { Layers, ShieldCheck } from 'lucide-react';
import { CHARACTERS } from '../data/characters';
import {
  BUFF_CATALOG,
  BUFF_CATEGORIES,
  BUFF_CATEGORY_MAP,
  BUFF_MAP,
  BuffCategoryId,
  BuffIconId,
  getRidersUsingBuff,
} from '../data/buffSystem';
import { soundFx } from '../utils/soundFx';
import { BuffIcon } from './BuffIcon';
import { PixelSprite } from './PixelSprite';

interface BuffCodexPanelProps {
  searchQuery?: string;
}

export const BuffCodexPanel: React.FC<BuffCodexPanelProps> = ({ searchQuery = '' }) => {
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | BuffCategoryId>('ALL');
  const [edition, setEdition] = useState<'RIDER' | 'CLASSIC' | 'SHEETS'>('RIDER');
  const [selectedBuffId, setSelectedBuffId] = useState<BuffIconId>('ATK_UP');

  const q = searchQuery.trim().toLowerCase();

  const visibleCategories = useMemo(() => {
    return BUFF_CATEGORIES.filter((cat) => categoryFilter === 'ALL' || cat.id === categoryFilter);
  }, [categoryFilter]);

  const activeBuff = BUFF_MAP[selectedBuffId] || BUFF_CATALOG[0];
  const activeCat = BUFF_CATEGORY_MAP[activeBuff.category];
  const matchingRiders = useMemo(() => getRidersUsingBuff(activeBuff.id, CHARACTERS), [activeBuff.id]);

  return (
    <div className="space-y-4">
      {/* Top Toolbar: Category Filter + Edition Switch */}
      <section className="bg-[#0B0E1A] border border-[#28314D] p-3 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-1">
          <button
            type="button"
            onClick={() => {
              soundFx.tap();
              setCategoryFilter('ALL');
            }}
            className={`min-h-[34px] px-2.5 py-1 text-[11px] font-mono font-bold border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
              categoryFilter === 'ALL'
                ? 'bg-amber-400 text-[#090B14] border-amber-200'
                : 'bg-[#12172B] text-slate-300 border-white/15 hover:border-white/35'
            }`}
          >
            ALL (6)
          </button>
          {BUFF_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                setCategoryFilter(cat.id);
              }}
              className={`min-h-[34px] px-2.5 py-1 text-[11px] font-mono font-bold border cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                categoryFilter === cat.id
                  ? 'bg-cyan-400 text-[#090B14] border-cyan-200'
                  : 'bg-[#12172B] text-slate-300 border-white/15 hover:border-white/35'
              }`}
            >
              {cat.order}. {cat.titleEn}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 bg-[#111629] p-1 border border-white/10">
          {(
            [
              { id: 'RIDER' as const, label: 'Rider Icons' },
              { id: 'CLASSIC' as const, label: 'RPG Classic' },
              { id: 'SHEETS' as const, label: 'Design Sheets' },
            ] as const
          ).map((mode) => (
            <button
              key={mode.id}
              type="button"
              onClick={() => {
                soundFx.tap();
                setEdition(mode.id);
              }}
              className={`min-h-[30px] px-2.5 py-1 text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                edition === mode.id
                  ? 'bg-[#D9B675] text-[#090B14]'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              {mode.label}
            </button>
          ))}
        </div>
      </section>

      {edition === 'SHEETS' ? (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <div className="bg-[#0B0E1A] border border-amber-400/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold text-amber-300">KAMEN RIDER BUFF SHEET (6 CATEGORIES · 30 ICONS)</span>
              <span className="text-slate-400">16-Bit Pixel Grid</span>
            </div>
            <img
              src="/assets/aistudio/IMG_2819_f23d812a.png"
              alt="Kamen Rider 6-Category Buff Design Sheet"
              referrerPolicy="no-referrer"
              className="w-full h-auto border border-white/15 bg-[#080B14]"
            />
          </div>
          <div className="bg-[#0B0E1A] border border-cyan-400/50 p-3 space-y-2">
            <div className="flex items-center justify-between text-xs font-mono">
              <span className="font-bold text-cyan-300">CLASSIC RPG BUFF SHEET (6 CATEGORIES · 30 ICONS)</span>
              <span className="text-slate-400">16-Bit Pixel Grid</span>
            </div>
            <img
              src="/assets/aistudio/IMG_2818_8228b60a.png"
              alt="Classic RPG 6-Category Buff Design Sheet"
              referrerPolicy="no-referrer"
              className="w-full h-auto border border-white/15 bg-[#080B14]"
            />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Left 8 Columns: Structured 6-Row Matrix matching Reference Sheet */}
          <div className="lg:col-span-8 space-y-2.5">
            {visibleCategories.map((cat) => {
              const items = BUFF_CATALOG.filter((item) => {
                if (item.category !== cat.id) return false;
                if (!q) return true;
                return (
                  item.riderName.toLowerCase().includes(q) ||
                  item.riderSub.toLowerCase().includes(q) ||
                  item.classicName.toLowerCase().includes(q) ||
                  item.thLabel.toLowerCase().includes(q) ||
                  item.mechanicDesc.toLowerCase().includes(q) ||
                  cat.titleEn.toLowerCase().includes(q) ||
                  cat.titleTh.toLowerCase().includes(q)
                );
              });
              if (items.length === 0) return null;

              return (
                <div
                  key={cat.id}
                  className={`bg-[#0B0E1A] border ${cat.borderClass} p-3 grid grid-cols-1 md:grid-cols-12 gap-3 items-center`}
                >
                  {/* Category Plate */}
                  <div className="md:col-span-4 bg-[#12172B] border border-slate-600/60 p-2.5 space-y-1">
                    <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                      <span>0{cat.order}. CATEGORY</span>
                      <span className={cat.textClass}>5 ICONS</span>
                    </div>
                    <div className={`text-sm font-bold tracking-wide ${cat.textClass}`}>
                      {cat.titleEn}
                    </div>
                    <div className="text-xs font-semibold text-white">({cat.titleTh})</div>
                    <p className="text-[11px] text-slate-300 leading-snug">{cat.subtitleTh}</p>
                  </div>

                  {/* 5 Beveled Buff Icons */}
                  <div className="md:col-span-8 grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {items.map((item) => {
                      const selected = item.id === activeBuff.id;
                      const primaryName = edition === 'CLASSIC' ? item.classicName : item.riderName;
                      const subName = edition === 'CLASSIC' ? item.thLabel : item.riderSub;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          onClick={() => {
                            soundFx.tap();
                            setSelectedBuffId(item.id);
                          }}
                          className={`p-2 bg-[#101526] border flex flex-col items-center text-center gap-1.5 cursor-pointer transition-all ${
                            selected
                              ? 'border-amber-300 bg-[#1B223C] shadow-[0_0_16px_rgba(250,204,21,0.25)]'
                              : 'border-white/10 hover:border-cyan-400/50'
                          }`}
                        >
                          <BuffIcon id={item.id} size={46} edition={edition} />
                          <div className="w-full min-w-0">
                            <div className="text-[11px] font-bold text-white leading-tight truncate">
                              {primaryName}
                            </div>
                            <div className="text-[9px] font-mono text-slate-400 truncate mt-0.5">
                              {subName}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right 4 Columns: Active Buff Inspector + Rider Roster Linkage */}
          <aside className="lg:col-span-4 bg-[#0B0E1A] border border-[#D9B675]/60 p-4 space-y-3.5">
            <div className="flex items-start gap-3">
              <BuffIcon
                id={activeBuff.id}
                size={60}
                edition={edition}
              />
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className={`text-[10px] font-mono font-bold ${activeCat.textClass}`}>
                  0{activeCat.order}. {activeCat.titleEn} · {activeCat.titleTh}
                </div>
                <h3
                  className="text-lg font-bold text-white leading-tight"
                  style={{ fontFamily: 'var(--font-display)' }}
                >
                  {edition === 'CLASSIC' ? activeBuff.classicName : activeBuff.riderName}
                </h3>
                <div className="text-xs text-amber-200 font-semibold">{activeBuff.thLabel}</div>
                <div className="text-[10px] font-mono text-slate-400">
                  Rider Term: {activeBuff.riderSub} · Classic RPG: {activeBuff.classicName}
                </div>
              </div>
            </div>

            <div className="bg-[#111629] border border-white/10 p-3 space-y-2 text-xs">
              <div>
                <div className="text-[10px] font-mono text-cyan-300 font-bold">MECHANIC DESCRIPTION</div>
                <p className="text-slate-200 leading-relaxed mt-0.5">{activeBuff.mechanicDesc}</p>
              </div>
              <div className="pt-2 border-t border-white/10">
                <div className="text-[10px] font-mono text-emerald-300 font-bold">COMBAT EFFECT FORMULA</div>
                <div className="text-white font-mono text-[11px] mt-0.5 tabular-nums">
                  {activeBuff.combatEffect}
                </div>
              </div>
              <div className="pt-2 border-t border-white/10 space-y-1">
                <div className="text-[10px] font-mono text-amber-300 font-bold inline-flex items-center gap-1">
                  <Layers className="w-3 h-3" /> TRIGGER &amp; STACK RULE
                </div>
                <p className="text-[11px] text-slate-300">{activeCat.triggerRule}</p>
                <p className="text-[11px] text-slate-400">{activeCat.stackRule}</p>
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-[10px] font-mono">
                <span className="text-cyan-300 font-bold inline-flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  RIDERS WITH THIS BUFF ({matchingRiders.length})
                </span>
                <span className="text-slate-400">Combat Ready</span>
              </div>

              {matchingRiders.length === 0 ? (
                <div className="bg-[#111629] border border-white/10 p-2.5 text-[11px] text-slate-400">
                  เปิดใช้งานได้จาก Relic / Chaos Blessing หรือ Skill Buff ของไรเดอร์สายสนับสนุน
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-52 overflow-y-auto pr-1">
                  {matchingRiders.slice(0, 12).map((rider) => (
                    <div
                      key={rider.id}
                      className="bg-[#111629] border border-white/10 p-1.5 flex items-center gap-2 min-w-0"
                    >
                      <div className="w-8 h-8 bg-[#080B14] border border-white/10 flex items-center justify-center shrink-0">
                        <PixelSprite character={rider} mode="BATTLE" anim="IDLE" size={28} />
                      </div>
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold text-white truncate">{rider.name}</div>
                        <div className="text-[9px] font-mono text-slate-400 truncate">
                          {rider.role} · {rider.element}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
};
