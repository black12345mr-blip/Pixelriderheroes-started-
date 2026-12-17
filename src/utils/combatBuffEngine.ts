import { ActiveBuffBadgeData } from '../components/BuffIcon';
import { BUFF_MAP, BuffIconId, resolveRiderBuffProfile } from '../data/buffSystem';
import { CharacterDefinition, RiderFormMode } from '../types/game';

export interface UnitBuffTrackers {
  shieldHp: number;
  maxShieldHp: number;
  regenPct: number;
  regenTurns: number;
  energyRegenAmt: number;
  energyRegenTurns: number;
  spdBuffPct: number;
  spdBuffTurns: number;
  critBuffPct: number;
  critBuffTurns: number;
  immunityTurns: number;
  reviveUsed: boolean;
}

export const INITIAL_BUFF_TRACKERS: UnitBuffTrackers = {
  shieldHp: 0,
  maxShieldHp: 0,
  regenPct: 0,
  regenTurns: 0,
  energyRegenAmt: 0,
  energyRegenTurns: 0,
  spdBuffPct: 0,
  spdBuffTurns: 0,
  critBuffPct: 0,
  critBuffTurns: 0,
  immunityTurns: 0,
  reviveUsed: false,
};

export interface TeamAuraSummary {
  atkPct: number;
  defPct: number;
  dmgReductionPct: number;
  spdPct: number;
  critPct: number;
  critDmgPct: number;
  regenPct: number;
  stressCalmPct: number;
  auraIds: BuffIconId[];
}

export function computeTeamAuraSummary(
  aliveHeroes: Array<{ charDef?: CharacterDefinition; formMode?: RiderFormMode }>
): TeamAuraSummary {
  const seen = new Set<BuffIconId>();
  let atkPct = 0;
  let defPct = 0;
  let dmgReductionPct = 0;
  let spdPct = 0;
  let critPct = 0;
  let critDmgPct = 0;
  let regenPct = 0;
  let stressCalmPct = 0;

  aliveHeroes.forEach((h) => {
    if (!h.charDef) return;
    const { aura } = resolveRiderBuffProfile(h.charDef, h.formMode || 'BASE');
    if (seen.has(aura)) return;
    seen.add(aura);

    if (aura === 'RIDER_FIELD') atkPct += 12;
    else if (aura === 'DEFENSIVE_WARD') {
      defPct += 14;
      dmgReductionPct += 8;
    } else if (aura === 'ACCEL_AURA') {
      spdPct += 12;
      critPct += 5;
    } else if (aura === 'BLAZE_AURA') {
      atkPct += 10;
      critDmgPct += 15;
    } else if (aura === 'RECOVERY_AURA') {
      regenPct += 4;
      stressCalmPct += 4;
    }
  });

  return {
    atkPct,
    defPct,
    dmgReductionPct,
    spdPct,
    critPct,
    critDmgPct,
    regenPct,
    stressCalmPct,
    auraIds: Array.from(seen),
  };
}

export function applyShieldDamageAbsorption(
  shieldHp: number,
  incomingDmg: number
): { absorbed: number; remainingDmg: number; nextShieldHp: number } {
  if (shieldHp <= 0) {
    return { absorbed: 0, remainingDmg: incomingDmg, nextShieldHp: 0 };
  }
  const absorbed = Math.min(shieldHp, incomingDmg);
  return {
    absorbed,
    remainingDmg: Math.max(0, incomingDmg - absorbed),
    nextShieldHp: Math.max(0, shieldHp - absorbed),
  };
}

export function buildUnitActiveBuffBadges(params: {
  charDef?: CharacterDefinition;
  formMode?: RiderFormMode;
  atkBuffPct: number;
  atkBuffTurns: number;
  defBuffPct: number;
  defBuffTurns: number;
  spdBuffPct: number;
  spdBuffTurns: number;
  critBuffPct: number;
  critBuffTurns: number;
  shieldHp: number;
  regenPct: number;
  regenTurns: number;
  energyRegenAmt: number;
  energyRegenTurns: number;
  immunityTurns: number;
  invincibleTurns: number;
  reviveUsed: boolean;
  teamAuraIds?: BuffIconId[];
}): ActiveBuffBadgeData[] {
  const badges: ActiveBuffBadgeData[] = [];

  if (params.invincibleTurns > 0) {
    badges.push({
      id: 'RIDER_AEGIS',
      valueText: 'อมตะ MUTEKI (0 DMG)',
      turnsText: `${params.invincibleTurns} เทิร์น`,
      compactCount: String(params.invincibleTurns),
      sourceLabel: 'Ultimate Guard',
    });
  }
  if (params.shieldHp > 0) {
    badges.push({
      id: 'RIDER_SHIELD',
      valueText: `โล่ดูดซับดาเมจ ${params.shieldHp.toLocaleString()} HP`,
      turnsText: 'SHIELD',
      sourceLabel: 'Shield / Barrier',
    });
  }
  if (params.atkBuffTurns > 0) {
    badges.push({
      id: 'ATK_UP',
      valueText: `ATK +${params.atkBuffPct}%`,
      turnsText: `${params.atkBuffTurns} เทิร์น`,
      compactCount: String(params.atkBuffTurns),
      sourceLabel: 'Stat Buff',
    });
  }
  if (params.defBuffTurns > 0) {
    badges.push({
      id: 'DEF_UP',
      valueText: `DEF +${params.defBuffPct}%`,
      turnsText: `${params.defBuffTurns} เทิร์น`,
      compactCount: String(params.defBuffTurns),
      sourceLabel: 'Stat Buff',
    });
  }
  if (params.spdBuffTurns > 0) {
    badges.push({
      id: 'SPEED_UP',
      valueText: `SPD +${params.spdBuffPct}%`,
      turnsText: `${params.spdBuffTurns} เทิร์น`,
      compactCount: String(params.spdBuffTurns),
      sourceLabel: 'Stat Buff',
    });
  }
  if (params.critBuffTurns > 0) {
    badges.push({
      id: 'CRIT_UP',
      valueText: `CRIT Rate +${params.critBuffPct}%`,
      turnsText: `${params.critBuffTurns} เทิร์น`,
      compactCount: String(params.critBuffTurns),
      sourceLabel: 'Stat Buff',
    });
  }
  if (params.regenTurns > 0) {
    badges.push({
      id: 'HP_REGEN',
      valueText: `ฟื้นฟู +${params.regenPct}% Max HP ต่อเทิร์น`,
      turnsText: `${params.regenTurns} เทิร์น`,
      compactCount: String(params.regenTurns),
      sourceLabel: 'Regen / HoT',
    });
  }
  if (params.energyRegenTurns > 0) {
    badges.push({
      id: 'ENERGY_REGEN',
      valueText: `ชาร์จ +${params.energyRegenAmt} Energy ต่อเทิร์น`,
      turnsText: `${params.energyRegenTurns} เทิร์น`,
      compactCount: String(params.energyRegenTurns),
      sourceLabel: 'Regen / HoT',
    });
  }
  if (params.immunityTurns > 0) {
    badges.push({
      id: 'DEBUFF_IMMUNITY',
      valueText: 'กันดีบัฟลด DEF & ลด Stress ที่ได้รับ 55%',
      turnsText: `${params.immunityTurns} เทิร์น`,
      compactCount: String(params.immunityTurns),
      sourceLabel: 'Cleanse / Immunity',
    });
  }

  // Team Auras affecting this Rider (own Aura first, then allies' Auras)
  const auraSet = new Set<BuffIconId>();
  if (params.charDef) {
    const profile = resolveRiderBuffProfile(params.charDef, params.formMode || 'BASE');
    auraSet.add(profile.aura);
  }
  (params.teamAuraIds || []).forEach((aId) => auraSet.add(aId));
  auraSet.forEach((aId) => {
    const def = BUFF_MAP[aId];
    badges.push({
      id: aId,
      valueText: def.combatEffect,
      turnsText: 'AURA',
      sourceLabel: 'Team Aura',
    });
  });

  if (params.charDef) {
    const profile = resolveRiderBuffProfile(params.charDef, params.formMode || 'BASE');
    const pDef = BUFF_MAP[profile.passive];
    const isSpent = profile.passive === 'FINAL_FORM_REVIVE' && params.reviveUsed;
    badges.push({
      id: profile.passive,
      valueText: isSpent ? 'ใช้สิทธิ์คืนชีพไปแล้วในฉากนี้' : pDef.combatEffect,
      turnsText: isSpent ? 'USED' : 'PASSIVE',
      sourceLabel: 'Passive Buff',
    });
  }

  return badges;
}
