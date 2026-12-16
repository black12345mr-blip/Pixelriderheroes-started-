import React from 'react';
import { Crown, HardHat, Shield, Sword } from 'lucide-react';
import { RELIC_SET_MAP, RELIC_SLOT_META } from '../data/relics';
import { EquipSlot, EquipmentItem, RelicSetId } from '../types/game';
import { RARITY_COLORS } from '../utils/gameLogic';

interface RelicIconProps {
  item?: Pick<EquipmentItem, 'slot' | 'rarity' | 'setId' | 'name'> | null;
  setId?: RelicSetId;
  slot?: EquipSlot;
  size?: number;
  showSlotBadge?: boolean;
  className?: string;
}

const SLOT_BADGE_COLORS: Record<EquipSlot, string> = {
  helm: 'bg-sky-950/90 text-sky-200 border-sky-400/60',
  weapon: 'bg-rose-950/90 text-rose-200 border-rose-400/60',
  armor: 'bg-emerald-950/90 text-emerald-200 border-emerald-400/60',
  relic: 'bg-amber-950/90 text-amber-200 border-amber-400/60',
};

function FallbackSlotIcon({ slot, className }: { slot: EquipSlot; className?: string }) {
  if (slot === 'weapon') return <Sword className={className} />;
  if (slot === 'armor') return <Shield className={className} />;
  if (slot === 'helm') return <HardHat className={className} />;
  return <Crown className={className} />;
}

export const RelicIcon: React.FC<RelicIconProps> = ({
  item,
  setId,
  slot,
  size = 48,
  showSlotBadge = true,
  className = '',
}) => {
  const resolvedSetId = item?.setId || setId;
  const resolvedSlot: EquipSlot = item?.slot || slot || 'weapon';
  const setDef = resolvedSetId ? RELIC_SET_MAP[resolvedSetId] : undefined;
  const rc = item ? RARITY_COLORS[item.rarity] : null;

  return (
    <div
      style={{ width: size, height: size }}
      className={`relative inline-flex items-center justify-center shrink-0 select-none ${className}`}
    >
      {setDef?.iconUrl ? (
        <img
          src={setDef.iconUrl}
          alt={item?.name || setDef.weaponSummary || setDef.name}
          draggable={false}
          style={{ width: size, height: size }}
          className="pixelated object-contain drop-shadow-[0_2px_4px_rgba(0,0,0,0.65)]"
        />
      ) : (
        <FallbackSlotIcon
          slot={resolvedSlot}
          className={`w-2/3 h-2/3 ${rc?.text || 'text-amber-300'}`}
        />
      )}

      {showSlotBadge && (
        <span
          className={`absolute -bottom-1 -right-1 px-1 py-px text-[7px] leading-none font-mono font-bold border tracking-tight ${SLOT_BADGE_COLORS[resolvedSlot]}`}
        >
          {RELIC_SLOT_META[resolvedSlot].shortLabel}
        </span>
      )}
    </div>
  );
};
