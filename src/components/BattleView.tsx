import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Brain,
  FastForward,
  HelpCircle,
  Infinity as InfinityIcon,
  Lock,
  MoreHorizontal,
  Pause,
  Play,
  RotateCcw,
  Shield,
  Sparkles,
  Swords,
  Users,
  Zap,
} from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { getNextLockedMode } from '../data/modeUnlocks';
import { MYTHIC_EVENT_ASSETS } from '../data/mythicEventData';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import {
  AnimState,
  CharacterDefinition,
  ElementType,
  EnemyDefinition,
  EquipmentItem,
  PlayerSaveState,
  RiderFormMode,
  StageDefinition,
} from '../types/game';
import { buildInfiniteStage, computeHeroStats, computeTeamPower, getCommanderLevel } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { ArenaBeamFx, ArenaBeamFxProps, PixelImpactVfx, PixelSprite, VfxKind } from './PixelSprite';
import { resolveOooAttackAnim, resolveOooOnHitVfxKind } from './OooImpactVfx';
import { BattleResultSummary, SquadBattleReport, StageResultsScreen } from './StageResultsScreen';
import { hasCinematicUltimate, UltimateCutscene } from './UltimateCutscene';
import { PixelExplosionEffect, UltimateTargetEnemy } from './CutsceneEffects';
import { BattleBuffStrip, HeroBuffDetailModal, HeroBuffInspectorTarget } from './BuffIcon';
import { UnitBuffVfxOverlay } from './PixelBuffVfx';
import { ArenaAttackTravelVfx, UnitAttackPhaseVfx } from './PixelAttackVfx';
import { getRookieRoadmap } from './StarterGuideModal';
import { BuffIconId, resolveRiderBuffProfile } from '../data/buffSystem';
import { extractBuffBurstsFromPopups, resolveUnitVisualBuffs } from '../data/buffVfxSpec';
import {
  AttackVfxPalette,
  AttackVfxType,
  classifyAttackVfxType,
  resolveImpactAttackVfxType,
  resolveRiderAttackPalette,
} from '../data/attackVfxSpec';
import { getCurrentGraphicsSettings } from '../utils/graphicsSettings';
import {
  applyShieldDamageAbsorption,
  buildUnitActiveBuffBadges,
  computeTeamAuraSummary,
  getActiveSkillApCost,
  getBasicSkillApGain,
  getEffectiveUnitSpd,
  INITIAL_BUFF_TRACKERS,
  MAX_TEAM_AP,
  resolveBonusDropPct,
  START_TEAM_AP,
  UnitBuffTrackers,
} from '../utils/combatBuffEngine';
import {
  applyHitDebuffsToTarget,
  applySkillUtilityEffects,
  CombatStatAdapter,
  computeConditionalDamageMult,
  decayExtendedTrackers,
  popupKindToTone,
  reorderUidOrderAdvanceTeam,
} from '../utils/skillEffectResolver';

type HeroActionType = 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD';

interface BattleUnit extends UnitBuffTrackers {
  uid: string;
  side: 'HERO' | 'ENEMY';
  name: string;
  charDef?: CharacterDefinition;
  enemyDef?: EnemyDefinition;
  formMode?: RiderFormMode;
  customImageUrl?: string;
  maxHp: number;
  hp: number;
  atk: number;
  def: number;
  spd: number;
  critRatePct?: number;
  critDmgPct?: number;
  energy: number;
  stress: number;
  epiphanyTurns: number;
  breakdownTurns: number;
  skillCooldown: number;
  defBuffPercent: number;
  defBuffTurns: number;
  defDebuffPercent: number;
  defDebuffTurns: number;
  atkBuffPercent: number;
  atkBuffTurns: number;
  invincibleTurns: number;
  anim: AnimState;
}

const BATTLE_UNIT_ADAPTER: CombatStatAdapter<BattleUnit> = {
  getAtkBuffPct: (u) => u.atkBuffPercent,
  setAtkBuff: (u, pct, turns) => ({ ...u, atkBuffPercent: pct, atkBuffTurns: turns }),
  getDefBuffPct: (u) => u.defBuffPercent,
  setDefBuff: (u, pct, turns) => ({ ...u, defBuffPercent: pct, defBuffTurns: turns }),
  getDefDebuffPct: (u) => u.defDebuffPercent,
  setDefDebuff: (u, pct, turns) => ({ ...u, defDebuffPercent: pct, defDebuffTurns: turns }),
};

interface FloatingPopup {
  id: string;
  unitUid: string;
  text: string;
  tone: 'damage' | 'crit' | 'heal' | 'buff';
}

interface ActiveVfx {
  id: string;
  unitUid: string;
  kind: VfxKind;
}

interface ActiveBeam {
  id: string;
  direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO';
  tone: ArenaBeamFxProps['tone'];
}

function getElementVfxKind(element: ElementType, isCrit = false): VfxKind {
  if (isCrit) return 'CRIT_BURST';
  if (element === 'Fire') return 'FLAME';
  if (element === 'Shadow') return 'VOID';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'LIGHTNING';
  return 'SLASH';
}

function getElementBeamTone(element: ElementType): ArenaBeamFxProps['tone'] {
  if (element === 'Fire') return 'crimson';
  if (element === 'Shadow') return 'violet';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'cyan';
  return 'amber';
}

function getElementalAdvantage(attacker: ElementType, defender: ElementType): number {
  if (attacker === 'Fire' && defender === 'Wind') return 1.2;
  if (attacker === 'Wind' && defender === 'Earth') return 1.2;
  if (attacker === 'Earth' && defender === 'Lightning') return 1.2;
  if (attacker === 'Lightning' && defender === 'Water') return 1.2;
  if (attacker === 'Water' && defender === 'Fire') return 1.2;
  if ((attacker === 'Light' && defender === 'Shadow') || (attacker === 'Shadow' && defender === 'Light')) return 1.2;
  if (attacker === 'Steel' && defender === 'Physical') return 1.2;
  return 1.0;
}

interface SkillCutIn {
  id: string;
  char: CharacterDefinition;
  formMode?: RiderFormMode;
  customImageUrl?: string;
  skillName: string;
  subtitle: string;
  isUltimate: boolean;
}

interface BattleViewProps {
  save: PlayerSaveState;
  isOverlayOpen: boolean;
  onBattleVictory: (payload: {
    stageId: string;
    floorNumber: number;
    exp: number;
    gold: number;
    gems: number;
    droppedItem: EquipmentItem | null;
  }) => void;
  onInfiniteDefeat: (failedFloor: number) => void;
  onGoToTeam: () => void;
  onGoToHeroes?: () => void;
  onGoToSummon: () => void;
  onGoToModes?: () => void;
  onAutoAssignTeam: () => void;
  onToggleHeroForm?: (charId: string, forceMode?: RiderFormMode) => void;
  onOpenMore: () => void;
  onOpenEvent?: () => void;
  onOpenGuide?: () => void;
  onTransitionToStage?: (subtitle: string, applyStage: () => void) => void;
}

export const BattleView: React.FC<BattleViewProps> = ({
  save,
  isOverlayOpen,
  onBattleVictory,
  onInfiniteDefeat,
  onGoToTeam,
  onGoToHeroes,
  onGoToSummon,
  onGoToModes,
  onAutoAssignTeam,
  onToggleHeroForm,
  onOpenMore,
  onOpenEvent,
  onOpenGuide,
  onTransitionToStage,
}) => {
  const [playingFloor, setPlayingFloor] = useState<number>(() => Math.max(1, save.infiniteFloor || 1));
  const stage = useMemo(() => buildInfiniteStage(playingFloor), [playingFloor]);
  const nextStage = useMemo(() => buildInfiniteStage(playingFloor + 1), [playingFloor]);
  const [autoBattle, setAutoBattle] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [battleState, setBattleState] = useState<'FIGHTING' | 'VICTORY' | 'DEFEAT'>('FIGHTING');
  const [units, setUnits] = useState<BattleUnit[]>([]);
  const [turnOrder, setTurnOrder] = useState<string[]>([]);
  const [activeTurnIdx, setActiveTurnIdx] = useState(0);
  const [roundNum, setRoundNum] = useState(1);
  const [waitingManualHeroUid, setWaitingManualHeroUid] = useState<string | null>(null);
  const [popups, setPopups] = useState<FloatingPopup[]>([]);
  const [vfxList, setVfxList] = useState<ActiveVfx[]>([]);
  const [beamFx, setBeamFx] = useState<ActiveBeam | null>(null);
  const [arenaAttackFx, setArenaAttackFx] = useState<{
    id: string;
    kind: AttackVfxType;
    palette: AttackVfxPalette;
    direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO';
  } | null>(null);
  const [attackPhaseFx, setAttackPhaseFx] = useState<
    Array<{
      id: string;
      unitUid: string;
      kind: AttackVfxType;
      palette: AttackVfxPalette;
      mode: 'START' | 'IMPACT_END';
      flipX?: boolean;
    }>
  >([]);
  const [arenaShake, setArenaShake] = useState(false);
  const [arenaFlash, setArenaFlash] = useState<'amber' | 'crimson' | 'violet' | null>(null);
  const [cutIn, setCutIn] = useState<SkillCutIn | null>(null);
  const [battleExplosions, setBattleExplosions] = useState<
    {
      id: string;
      unitUid: string;
      variant: 'BASE' | 'MUTEKI' | 'ZEZTZ';
      accentPrimary?: string;
      accentSecondary?: string;
    }[]
  >([]);
  const [ultimateCutscene, setUltimateCutscene] = useState<{
    charDef: CharacterDefinition;
    formMode: RiderFormMode;
    customImageUrl?: string;
    skillName: string;
    targetEnemies?: UltimateTargetEnemy[];
    targetUids?: string[];
    allowAudio?: boolean;
    onDone: () => void;
  } | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [showStatsDrawer, setShowStatsDrawer] = useState(false);
  const [teamAp, setTeamAp] = useState(START_TEAM_AP);
  const [resultSummary, setResultSummary] = useState<BattleResultSummary | null>(null);
  const [autoNextEnabled, setAutoNextEnabled] = useState(true);
  const [autoAdvanceSec, setAutoAdvanceSec] = useState<number | null>(null);
  const [inspectBuffTarget, setInspectBuffTarget] = useState<{ uid: string; focusBuffId?: BuffIconId } | null>(null);
  const [dismissedHintId, setDismissedHintId] = useState<string | null>(null);
  const rookieRoadmap = useMemo(() => getRookieRoadmap(save), [save]);

  const unitsRef = useRef<BattleUnit[]>([]);
  const turnOrderRef = useRef<string[]>([]);
  const battleStateRef = useRef(battleState);
  const autoBattleRef = useRef(autoBattle);
  const isPausedRef = useRef(isPaused);
  const isOverlayRef = useRef(isOverlayOpen);
  const speedRef = useRef(speedMult);
  const teamApRef = useRef(START_TEAM_AP);
  const timerRef = useRef<number | null>(null);
  const turnCursorRef = useRef<{ idx: number; round: number }>({ idx: 0, round: 1 });
  const pendingBonusTurnUidRef = useRef<string | null>(null);
  const manualAdvanceRef = useRef<(() => void) | null>(null);
  const dropBoostActiveRef = useRef(false);
  const heroDamageRef = useRef<Record<string, number>>({});
  const heroHealRef = useRef<Record<string, number>>({});
  const battleStartMsRef = useRef<number>(Date.now());
  const autoNextEnabledRef = useRef(autoNextEnabled);
  const latestSaveRef = useRef(save);
  const ultAudioUsedInStageRef = useRef(false);
  const oooHitCountRef = useRef<Record<string, number>>({});

  battleStateRef.current = battleState;
  autoBattleRef.current = autoBattle;
  isPausedRef.current = isPaused;
  isOverlayRef.current = isOverlayOpen;
  speedRef.current = speedMult;
  autoNextEnabledRef.current = autoNextEnabled;
  latestSaveRef.current = save;

  const updateTeamAp = useCallback((nextVal: number) => {
    const clamped = Math.max(0, Math.min(MAX_TEAM_AP, nextVal));
    teamApRef.current = clamped;
    setTeamAp(clamped);
  }, []);

  const teamPower = computeTeamPower(save);

  const pushLog = useCallback((msg: string) => {
    setLogs((prev) => [msg, ...prev].slice(0, 40));
  }, []);

  const spawnPopup = useCallback((unitUid: string, text: string, tone: FloatingPopup['tone']) => {
    const id = `pop-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPopups((prev) => [...prev, { id, unitUid, text, tone }]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 900);
  }, []);

  const spawnVfx = useCallback((unitUid: string, kind: ActiveVfx['kind']) => {
    const id = `vfx-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setVfxList((prev) => [...prev, { id, unitUid, kind }]);
    window.setTimeout(() => {
      setVfxList((prev) => prev.filter((v) => v.id !== id));
    }, 560);
  }, []);

  const spawnBattleExplosion = useCallback(
    (
      unitUid: string,
      variant: 'BASE' | 'MUTEKI' | 'ZEZTZ',
      accentPrimary?: string,
      accentSecondary?: string
    ) => {
      const id = `bexp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setBattleExplosions((prev) => [...prev, { id, unitUid, variant, accentPrimary, accentSecondary }]);
      window.setTimeout(() => {
        setBattleExplosions((prev) => prev.filter((e) => e.id !== id));
      }, 1150);
    },
    []
  );

  const spawnAttackPhase = useCallback(
    (
      unitUid: string,
      kind: AttackVfxType,
      palette: AttackVfxPalette,
      mode: 'START' | 'IMPACT_END',
      flipX = false
    ) => {
      if (!getCurrentGraphicsSettings().battleVfx) return;
      const id = `atk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setAttackPhaseFx((prev) => [...prev.slice(-14), { id, unitUid, kind, palette, mode, flipX }]);
      const ttl =
        mode === 'START'
          ? Math.max(160, Math.round(250 / speedRef.current))
          : Math.max(380, Math.round(580 / speedRef.current));
      window.setTimeout(() => {
        setAttackPhaseFx((prev) => prev.filter((e) => e.id !== id));
      }, ttl);
    },
    []
  );

  const spawnArenaAttack = useCallback(
    (kind: AttackVfxType, palette: AttackVfxPalette, direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO') => {
      if (!getCurrentGraphicsSettings().battleVfx) return;
      const id = `aatk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setArenaAttackFx({ id, kind, palette, direction });
      const ttl = Math.max(220, Math.round(330 / speedRef.current));
      window.setTimeout(() => {
        setArenaAttackFx((prev) => (prev?.id === id ? null : prev));
      }, ttl);
    },
    []
  );

  const triggerArenaImpact = useCallback(
    (opts: {
      shake?: boolean;
      flash?: 'amber' | 'crimson' | 'violet';
      beam?: { direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO'; tone: ArenaBeamFxProps['tone'] };
    }) => {
      if (opts.shake) {
        setArenaShake(false);
        window.requestAnimationFrame(() => setArenaShake(true));
        window.setTimeout(() => setArenaShake(false), 380);
      }
      if (opts.flash) {
        setArenaFlash(opts.flash);
        window.setTimeout(() => setArenaFlash(null), 320);
      }
      if (opts.beam) {
        const id = `beam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        setBeamFx({ id, ...opts.beam });
        window.setTimeout(() => {
          setBeamFx((prev) => (prev?.id === id ? null : prev));
        }, 400);
      }
    },
    []
  );

  const triggerCutIn = useCallback(
    (
      char: CharacterDefinition,
      customImageUrl: string | undefined,
      skillName: string,
      subtitle: string,
      isUltimate: boolean,
      formMode: RiderFormMode = 'BASE'
    ) => {
      const id = `cut-${Date.now()}`;
      setCutIn({ id, char, formMode, customImageUrl, skillName, subtitle, isUltimate });
      window.setTimeout(() => {
        setCutIn((prev) => (prev?.id === id ? null : prev));
      }, 1050);
    },
    []
  );

  const resolveStressThreshold = useCallback(
    (unit: BattleUnit): BattleUnit => {
      if (unit.side !== 'HERO' || unit.hp <= 0 || unit.stress < 100) return unit;
      const isMuteki = unit.charDef?.id === 'PR-020M';
      const isEpiphany = isMuteki ? true : Math.random() < 0.7;
      spawnVfx(unit.uid, 'VOID');
      if (isEpiphany) {
        soundFx.buff('sfx');
        spawnPopup(
          unit.uid,
          isMuteki ? 'HYPER EPIPHANY! ATK+30%' : 'EPIPHANY! ATK+30%',
          'buff'
        );
        pushLog(`✦ ${unit.name} บรรลุ NIGHTMARE EPIPHANY! (ATK +30% 2T, +40 Energy)`);
        return {
          ...unit,
          stress: 20,
          epiphanyTurns: 2,
          breakdownTurns: 0,
          energy: Math.min(100, unit.energy + 40),
        };
      }
      spawnPopup(unit.uid, 'BREAKDOWN!', 'damage');
      pushLog(`⚠ ${unit.name} เกิด MENTAL BREAKDOWN! (DEF -15% 1T)`);
      return {
        ...unit,
        stress: 30,
        epiphanyTurns: 0,
        breakdownTurns: 1,
      };
    },
    [pushLog, spawnPopup, spawnVfx]
  );

  const prepKey = useMemo(() => {
    const teamDigest = save.teamIds
      .map((id) => {
        if (!id) return '';
        const h = save.heroes[id];
        return h ? `${id}:${h.unlocked ? 1 : 0}:${h.level}:${h.evolution}:${h.awakening}:${h.skillLevel}` : id;
      })
      .join('|');
    const gearDigest = save.inventory
      .filter((i) => i.equippedToCharId)
      .map((i) => `${i.uid}@${i.level}@${i.equippedToCharId}`)
      .join(',');
    return `${teamDigest}::${gearDigest}`;
  }, [save.heroes, save.inventory, save.teamIds]);

  const buildInitialUnits = useCallback(
    (targetStage: StageDefinition): BattleUnit[] => {
      const currentSave = latestSaveRef.current;
      const atkBonusPct = targetStage.chaosAnomaly?.heroAtkBonusPct ?? 0;
      const spdBonusPct = targetStage.chaosAnomaly?.heroSpdBonusPct ?? 0;
      const heroes: BattleUnit[] = [];
      currentSave.teamIds.forEach((charId, idx) => {
        if (!charId) return;
        const char = CHARACTER_MAP[charId];
        const prog = currentSave.heroes[charId];
        if (!char || !prog || !prog.unlocked) return;
        const formMode: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
        const isMuteki = char.id === 'PR-020M';
        const stats = computeHeroStats(char, prog, currentSave.inventory, currentSave.base?.research);
        const profile = resolveRiderBuffProfile(char, formMode);
        const ironDefMult = profile.passive === 'IRON_BODY' ? 1.1 : 1;
        const masteryCritAdd = profile.passive === 'TACTICAL_MASTERY' ? 10 : 0;
        heroes.push({
          uid: `hero-${char.id}-${idx}`,
          side: 'HERO',
          name: getDisplayRiderName(char, formMode),
          charDef: char,
          formMode,
          customImageUrl: prog.customBattleImage,
          maxHp: stats.hp,
          hp: stats.hp,
          atk: Math.round(stats.atk * (1 + atkBonusPct / 100)),
          def: Math.round(stats.def * ironDefMult),
          spd: Math.round(stats.spd * (1 + spdBonusPct / 100)),
          critRatePct: (stats.critRatePct ?? 15) + masteryCritAdd,
          critDmgPct: stats.critDmgPct,
          energy: Math.min(
            100,
            (char.id === 'PR-L01' || isMuteki ? 50 : 40) + (stats.startEnergyBonus || 0)
          ),
          stress: 0,
          epiphanyTurns: 0,
          breakdownTurns: 0,
          skillCooldown: 0,
          defBuffPercent: 0,
          defBuffTurns: 0,
          defDebuffPercent: 0,
          defDebuffTurns: 0,
          atkBuffPercent: 0,
          atkBuffTurns: 0,
          invincibleTurns: isMuteki ? 1 : 0,
          ...INITIAL_BUFF_TRACKERS,
          anim: 'IDLE',
        });
      });

      const enemies: BattleUnit[] = targetStage.enemies.map((e, idx) => ({
        uid: `enemy-${e.id}-${idx}`,
        side: 'ENEMY',
        name: e.name,
        enemyDef: e,
        maxHp: e.hp,
        hp: e.hp,
        atk: e.atk,
        def: e.def,
        spd: e.spd,
        energy: 0,
        stress: 0,
        epiphanyTurns: 0,
        breakdownTurns: 0,
        skillCooldown: 1,
        defBuffPercent: 0,
        defBuffTurns: 0,
        defDebuffPercent: 0,
        defDebuffTurns: 0,
        atkBuffPercent: 0,
        atkBuffTurns: 0,
        invincibleTurns: 0,
        ...INITIAL_BUFF_TRACKERS,
        anim: 'IDLE',
      }));

      return [...heroes, ...enemies];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [prepKey]
  );

  const unitAnimTimerRef = useRef<Record<string, number>>({});

  const setUnitAnim = useCallback((uid: string, anim: AnimState, durationMs = 540) => {
    if (unitAnimTimerRef.current[uid]) {
      window.clearTimeout(unitAnimTimerRef.current[uid]);
      delete unitAnimTimerRef.current[uid];
    }
    unitsRef.current = unitsRef.current.map((u) => (u.uid === uid ? { ...u, anim } : u));
    setUnits([...unitsRef.current]);
    if (anim !== 'VICTORY' && anim !== 'IDLE') {
      unitAnimTimerRef.current[uid] = window.setTimeout(() => {
        delete unitAnimTimerRef.current[uid];
        if (battleStateRef.current !== 'FIGHTING') return;
        unitsRef.current = unitsRef.current.map((u) => (u.uid === uid && u.hp > 0 ? { ...u, anim: 'IDLE' } : u));
        setUnits([...unitsRef.current]);
      }, durationMs);
    }
  }, []);

  const finishBattle = useCallback(
    (outcome: 'VICTORY' | 'DEFEAT') => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      pendingBonusTurnUidRef.current = null;
      manualAdvanceRef.current = null;
      setWaitingManualHeroUid(null);

      const currentHeroes = unitsRef.current.filter((u) => u.side === 'HERO');
      const totalDamageDealt = currentHeroes.reduce((sum, h) => sum + (heroDamageRef.current[h.uid] || 0), 0);
      const topDamage = Math.max(0, ...currentHeroes.map((h) => heroDamageRef.current[h.uid] || 0));
      let mvpAssigned = false;

      const squadReports: SquadBattleReport[] = currentHeroes.map((h) => {
        const dmg = heroDamageRef.current[h.uid] || 0;
        const heal = heroHealRef.current[h.uid] || 0;
        const isMvp = outcome === 'VICTORY' && topDamage > 0 && dmg === topDamage && !mvpAssigned;
        if (isMvp) mvpAssigned = true;
        return {
          uid: h.uid,
          name: h.name,
          charDef: h.charDef,
          formMode: h.formMode,
          level: h.charDef ? save.heroes[h.charDef.id]?.level || 1 : 1,
          customImageUrl: h.customImageUrl,
          hp: h.hp,
          maxHp: h.maxHp,
          damageDealt: dmg,
          healingDone: heal,
          isMvp,
        };
      });

      const wavesCleared = Math.max(1, turnCursorRef.current.round);
      const elapsedSec = Math.max(1, Math.round((Date.now() - battleStartMsRef.current) / 1000));
      const allSurvived = currentHeroes.length > 0 && currentHeroes.every((h) => h.hp > 0);
      const totalHpRatio =
        currentHeroes.reduce((s, h) => s + h.hp, 0) /
        Math.max(1, currentHeroes.reduce((s, h) => s + h.maxHp, 0));

      const bestFloorAfter = Math.max(save.infiniteBestFloor || 0, playingFloor);

      if (outcome === 'VICTORY') {
        soundFx.victory();
        unitsRef.current = unitsRef.current.map((u) =>
          u.side === 'HERO' && u.hp > 0 ? { ...u, anim: 'VICTORY' } : u
        );
        setUnits([...unitsRef.current]);

        const stars: 1 | 2 | 3 =
          allSurvived && (wavesCleared <= 6 || totalHpRatio >= 0.55)
            ? 3
            : allSurvived || totalHpRatio >= 0.5
              ? 2
              : 1;
        const rank: 'S' | 'A' | 'B' = stars === 3 ? 'S' : stars === 2 ? 'A' : 'B';

        // Infinite Mode does not drop Relics; apply RIDER_LUCK / drop boost bonus to Gold
        const droppedItem: EquipmentItem | null = null;
        const bonusDropPct = resolveBonusDropPct(
          currentHeroes.map((h) => ({ alive: h.hp > 0, charDef: h.charDef, formMode: h.formMode })),
          dropBoostActiveRef.current
        );
        const finalGold = Math.round(stage.rewards.gold * (1 + bonusDropPct / 100));

        setResultSummary({
          outcome: 'VICTORY',
          stage,
          floorNumber: playingFloor,
          bestFloor: bestFloorAfter,
          stars,
          rank,
          wavesCleared,
          elapsedSec,
          totalDamageDealt,
          expGained: stage.rewards.exp,
          goldGained: finalGold,
          gemsGained: stage.rewards.gems,
          droppedItem,
          squadReports,
        });
        setBattleState('VICTORY');
        setAutoAdvanceSec(autoNextEnabledRef.current ? 3 : null);
        onBattleVictory({
          stageId: stage.id,
          floorNumber: playingFloor,
          exp: stage.rewards.exp,
          gold: finalGold,
          gems: stage.rewards.gems,
          droppedItem,
        });
        pushLog(
          `Floor ${playingFloor} Clear! +${stage.rewards.exp} EXP · +${finalGold} Gold${
            bonusDropPct > 0 ? ` (Luck +${bonusDropPct}%)` : ''
          }`
        );
      } else {
        soundFx.defeat();
        setResultSummary({
          outcome: 'DEFEAT',
          stage,
          floorNumber: playingFloor,
          bestFloor: bestFloorAfter,
          stars: 0,
          rank: 'F',
          wavesCleared,
          elapsedSec,
          totalDamageDealt,
          expGained: 0,
          goldGained: 0,
          gemsGained: 0,
          droppedItem: null,
          squadReports,
        });
        setBattleState('DEFEAT');
        setAutoAdvanceSec(autoNextEnabledRef.current ? 5 : null);
        onInfiniteDefeat(playingFloor);
        pushLog(`สิ้นสุด Infinite Mode ที่ Floor ${playingFloor} · กำลังกลับไปเริ่มใหม่ที่ Floor 1`);
      }
    },
    [onBattleVictory, onInfiniteDefeat, playingFloor, pushLog, save.heroes, save.infiniteBestFloor, stage]
  );

  const executeHeroAction = useCallback(
    (actorUid: string, requestedAction: HeroActionType, nextTurnCallback: () => void) => {
      const currentUnits = [...unitsRef.current];
      const actorIdx = currentUnits.findIndex((u) => u.uid === actorUid);
      if (actorIdx === -1 || currentUnits[actorIdx].hp <= 0 || !currentUnits[actorIdx].charDef) {
        nextTurnCallback();
        return;
      }

      let actor = { ...currentUnits[actorIdx] };
      const charDef = actor.charDef!;
      const enemiesAlive = currentUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0);
      if (enemiesAlive.length === 0) {
        finishBattle('VICTORY');
        return;
      }

      const effSkills = getEffectiveSkills(charDef, actor.formMode || 'BASE');
      const activeApCost = getActiveSkillApCost(effSkills.activeSkill);
      const isSilenced = actor.silenceTurns > 0;

      let actionType: HeroActionType = requestedAction;
      if (isSilenced && (actionType === 'ACTIVE' || actionType === 'ULTIMATE')) {
        actionType = 'BASIC';
        spawnPopup(actor.uid, 'SILENCED', 'damage');
      }
      if (actionType === 'ACTIVE' && teamApRef.current < activeApCost) {
        actionType = 'BASIC';
      } else if (actionType === 'GUARD' && teamApRef.current < 1) {
        actionType = 'BASIC';
      }

      // Start-of-turn Burn tick on hero
      if (actor.burnTurns > 0) {
        const burnDmg = Math.max(15, Math.round(actor.maxHp * 0.05));
        actor.hp = Math.max(0, actor.hp - burnDmg);
        spawnPopup(actor.uid, `BURN -${burnDmg}`, 'damage');
        if (actor.hp <= 0) {
          currentUnits[actorIdx] = actor;
          unitsRef.current = currentUnits;
          setUnits([...currentUnits]);
          pushLog(`🔥 ${actor.name} พ่ายแพ้จากสถานะ Burn!`);
          if (!currentUnits.some((u) => u.side === 'HERO' && u.hp > 0)) {
            window.setTimeout(() => finishBattle('DEFEAT'), 420);
          } else {
            timerRef.current = window.setTimeout(nextTurnCallback, Math.round(380 / speedRef.current));
          }
          return;
        }
      }

      const teamAuras = computeTeamAuraSummary(
        currentUnits.filter((u) => u.side === 'HERO' && u.hp > 0)
      );

      // Start-of-turn Regen / HoT & Recovery Aura ticks
      const totalRegenPct = (actor.regenTurns > 0 ? actor.regenPct : 0) + teamAuras.regenPct;
      if (totalRegenPct > 0 && actor.hp < actor.maxHp) {
        const regenHeal = Math.max(12, Math.round((actor.maxHp * totalRegenPct) / 100));
        actor.hp = Math.min(actor.maxHp, actor.hp + regenHeal);
        heroHealRef.current[actor.uid] = (heroHealRef.current[actor.uid] || 0) + regenHeal;
        spawnPopup(actor.uid, `+${regenHeal} HoT`, 'heal');
      }
      if (actor.energyRegenTurns > 0) {
        actor.energy = Math.min(100, actor.energy + actor.energyRegenAmt);
        actor.energyRegenTurns -= 1;
        if (actor.energyRegenTurns === 0) actor.energyRegenAmt = 0;
      }
      if (actor.regenTurns > 0) {
        actor.regenTurns -= 1;
        if (actor.regenTurns === 0) actor.regenPct = 0;
      }
      if (teamAuras.stressCalmPct > 0) {
        actor.stress = Math.max(0, actor.stress - teamAuras.stressCalmPct);
      }

      if (actionType === 'GUARD') {
        updateTeamAp(teamApRef.current - 1);
        setUnitAnim(actor.uid, 'SKILL', 560);
        soundFx.buff('sfx');
        const prevStress = actor.stress;
        const threshold = effSkills.calmSkill?.energyBonusThresholdStress;
        const bonusEnergy =
          threshold !== undefined && prevStress >= threshold ? (effSkills.calmSkill?.energyBonusAmount ?? 8) : 0;
        const gainedEnergy = 20 + bonusEnergy;
        const calmLabel = effSkills.calmSkill?.name || 'Chaos Calm';

        const guardShield = Math.round(actor.maxHp * 0.14);
        actor.stress = Math.max(0, actor.stress - 35);
        actor.energy = Math.min(100, actor.energy + gainedEnergy);
        actor.defBuffPercent = Math.max(actor.defBuffPercent, 25);
        actor.defBuffTurns = Math.max(actor.defBuffTurns, 2);
        actor.shieldHp = Math.max(actor.shieldHp, guardShield);
        actor.maxShieldHp = Math.max(actor.maxShieldHp, guardShield);
        if (actor.skillCooldown > 0) actor.skillCooldown -= 1;
        if (actor.epiphanyTurns > 0) actor.epiphanyTurns -= 1;
        if (actor.breakdownTurns > 0) actor.breakdownTurns -= 1;
        if (actor.invincibleTurns > 0) actor.invincibleTurns -= 1;
        if (actor.immunityTurns > 0) actor.immunityTurns -= 1;
        if (actor.defDebuffTurns > 0) {
          actor.defDebuffTurns -= 1;
          if (actor.defDebuffTurns === 0) actor.defDebuffPercent = 0;
        }
        actor = decayExtendedTrackers(actor);

        currentUnits[actorIdx] = actor;
        unitsRef.current = currentUnits;
        setUnits([...currentUnits]);
        spawnVfx(actor.uid, 'SHIELD');
        spawnPopup(
          actor.uid,
          bonusEnergy > 0 ? `SHLD+${guardShield} · +${bonusEnergy} EN` : `SHLD+${guardShield} · DEF+25%`,
          'buff'
        );
        pushLog(`${actor.name} ใช้ ${calmLabel} (-35% Stress, Shield +${guardShield}, DEF +25%)`);

        timerRef.current = window.setTimeout(() => {
          if (unitsRef.current.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            nextTurnCallback();
          }
        }, Math.round(760 / speedRef.current));
        return;
      }

      const skill =
        actionType === 'ULTIMATE'
          ? effSkills.ultimateSkill
          : actionType === 'ACTIVE'
            ? effSkills.activeSkill
            : effSkills.basicSkill;

      const formDef = actor.formMode === 'FINAL' ? getRiderFormDef(charDef.id) : null;
      const displaySkillName =
        formDef && actionType === 'ULTIMATE'
          ? formDef.enhancedUltimateName
          : formDef && actionType === 'ACTIVE'
            ? formDef.enhancedSkillName
            : skill.name;
      const formUltMult =
        formDef && actionType === 'ULTIMATE' ? 1 + formDef.enhancedUltimateMultBonus : 1;

      const epiphanyAtkPct = actor.epiphanyTurns > 0 ? 30 : 0;
      const atkDebuffPct = actor.atkDebuffTurns > 0 ? actor.atkDebuffPct : 0;
      const effectiveAtk = Math.round(
        actor.atk * Math.max(0.4, 1 + (actor.atkBuffPercent + epiphanyAtkPct + teamAuras.atkPct - atkDebuffPct) / 100)
      );
      const skillScale = 1 + ((save.heroes[charDef.id]?.skillLevel || 1) - 1) * 0.05;
      const epiphanyUltBonusMult =
        actionType === 'ULTIMATE' && actor.epiphanyTurns > 0 && skill.epiphanyBonusDmgPct
          ? 1 + skill.epiphanyBonusDmgPct / 100
          : 1;
      const passiveCritBonus =
        (charDef.id === 'PR-L01' && actor.stress >= 50 ? 0.1 : 0) +
        (charDef.id === 'PR-020M' ? 0.15 : 0) +
        (actor.critBuffTurns > 0 ? actor.critBuffPct / 100 : 0) +
        teamAuras.critPct / 100 +
        (skill.bonusCritRatePct ?? 0) / 100;

      const isOffensiveSkill = skill.target === 'ALL_ENEMIES' || skill.target === 'SINGLE_ENEMY';
      const spdScale = speedRef.current;
      const isCinematicUlt = actionType === 'ULTIMATE' && hasCinematicUltimate(charDef.id);
      const allowUltAudio =
        actionType === 'ULTIMATE'
          ? soundFx.shouldPlayUltimateAudio(ultAudioUsedInStageRef.current)
          : true;
      if (actionType === 'ULTIMATE') {
        ultAudioUsedInStageRef.current = true;
      }

      const oooHitIdx =
        charDef.id === 'PR-005'
          ? (oooHitCountRef.current[actor.uid] = (oooHitCountRef.current[actor.uid] || 0) + 1)
          : 0;

      const attackPalette = resolveRiderAttackPalette(charDef, actor.formMode || 'BASE');
      const attackVfxType = classifyAttackVfxType({
        actionType,
        skill,
        skillName: displaySkillName,
        charDef,
      });

      if (actionType === 'BASIC') {
        updateTeamAp(teamApRef.current + getBasicSkillApGain(skill));
        const basicPose =
          charDef.id === 'PR-005'
            ? resolveOooAttackAnim({ action: 'BASIC', hitCount: oooHitIdx, formMode: actor.formMode })
            : 'ATTACK';
        // Phase 1: Sprint/Dash approach -> Phase 2: Punch / Tora Claw / Medajalibur combo
        setUnitAnim(actor.uid, 'DASH', Math.round(320 / spdScale));
        if (isOffensiveSkill) {
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
        }
        soundFx.attack();
        window.setTimeout(() => {
          if (battleStateRef.current !== 'FIGHTING') return;
          setUnitAnim(actor.uid, basicPose, Math.round(540 / spdScale));
          if (isOffensiveSkill) {
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
          }
        }, Math.round(130 / spdScale));
      } else if (actionType === 'ACTIVE') {
        updateTeamAp(teamApRef.current - activeApCost);
        if (isOffensiveSkill) {
          setUnitAnim(actor.uid, 'DASH', Math.round(320 / spdScale));
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
          window.setTimeout(() => {
            if (battleStateRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'SLASH', Math.round(560 / spdScale));
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
          }, Math.round(140 / spdScale));
        } else {
          setUnitAnim(actor.uid, 'SKILL', Math.round(620 / spdScale));
        }
        soundFx.skill();
        triggerArenaImpact({
          shake: skill.target === 'ALL_ENEMIES' && skill.multiplier > 0,
        });
        const tag =
          skill.target === 'ALL_ENEMIES'
            ? `AOE · ${activeApCost} AP`
            : skill.target === 'SINGLE_ENEMY'
              ? `SINGLE · ${activeApCost} AP`
              : `SUPPORT · ${activeApCost} AP`;
        triggerCutIn(
          charDef,
          actor.customImageUrl,
          displaySkillName.toUpperCase(),
          `${actor.name} - ${tag}`,
          false,
          actor.formMode || 'BASE'
        );
      } else if (!isCinematicUlt) {
        // Ultimate: Phase 1 Rider Kick Prep crouch -> Phase 2 Airborne Flying Rider Kick Finisher!
        setUnitAnim(actor.uid, 'SKILL', Math.round(420 / spdScale));
        if (isOffensiveSkill) {
          spawnAttackPhase(actor.uid, attackVfxType, attackPalette, 'START');
        }
        if (allowUltAudio) {
          soundFx.ultimate();
        }
        if (isOffensiveSkill) {
          window.setTimeout(() => {
            if (battleStateRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(700 / spdScale));
            spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
            });
          }, Math.round(230 / spdScale));
        } else {
          triggerArenaImpact({ shake: true, flash: 'amber' });
        }
        triggerCutIn(
          charDef,
          actor.customImageUrl,
          displaySkillName.toUpperCase(),
          `${actor.name} (${charDef.id}) - ${formDef ? formDef.formName.toUpperCase() : 'RIDER FINISHER'}`,
          true,
          actor.formMode || 'BASE'
        );
      } else {
        setUnitAnim(actor.uid, 'SKILL', Math.round(600 / spdScale));
      }

      if (actionType === 'ULTIMATE') {
        actor.energy = 0;
        if ((skill.apDelta ?? 0) > 0) {
          updateTeamAp(teamApRef.current + skill.apDelta!);
          spawnPopup(actor.uid, `+${skill.apDelta} AP`, 'buff');
        }
      } else {
        const energyGain = skill.energyGain ?? (actionType === 'ACTIVE' ? 35 : 25);
        actor.energy = Math.min(100, actor.energy + energyGain);
      }
      if (actionType === 'ACTIVE') {
        actor.skillCooldown = 2;
      } else if (actor.skillCooldown > 0) {
        actor.skillCooldown -= 1;
      }

      const stressMult = stage.chaosAnomaly?.stressGainMult ?? 1;
      const baseStress = skill.stressDelta ?? (actionType === 'ULTIMATE' ? 7 : actionType === 'ACTIVE' ? 5 : 2);
      const addedStress = Math.round(baseStress * stressMult);
      actor.stress = Math.min(100, actor.stress + addedStress);

      if (actor.defBuffTurns > 0) {
        actor.defBuffTurns -= 1;
        if (actor.defBuffTurns === 0) actor.defBuffPercent = 0;
      }
      if (actor.atkBuffTurns > 0) {
        actor.atkBuffTurns -= 1;
        if (actor.atkBuffTurns === 0) actor.atkBuffPercent = 0;
      }
      if (actor.spdBuffTurns > 0) {
        actor.spdBuffTurns -= 1;
        if (actor.spdBuffTurns === 0) actor.spdBuffPct = 0;
      }
      if (actor.critBuffTurns > 0) {
        actor.critBuffTurns -= 1;
        if (actor.critBuffTurns === 0) actor.critBuffPct = 0;
      }
      if (actor.epiphanyTurns > 0) actor.epiphanyTurns -= 1;
      if (actor.breakdownTurns > 0) actor.breakdownTurns -= 1;
      if (actor.invincibleTurns > 0) actor.invincibleTurns -= 1;
      if (actor.immunityTurns > 0) actor.immunityTurns -= 1;
      if (actor.defDebuffTurns > 0) {
        actor.defDebuffTurns -= 1;
        if (actor.defDebuffTurns === 0) actor.defDebuffPercent = 0;
      }
      actor = decayExtendedTrackers(actor);

      if (actor.immunityTurns > 0 && actor.stress >= 100) {
        actor.stress = 85;
      }
      actor = resolveStressThreshold(actor);
      currentUnits[actorIdx] = actor;

      const vfxKind = getElementVfxKind(charDef.element, false);
      const impactDelayMs = Math.round(
        (actionType === 'ULTIMATE' && isOffensiveSkill ? 400 : 250) / spdScale
      );

      const resolveImpactAndAdvance = (contactDelay: number, turnEndDelay: number) => {
        window.setTimeout(() => {
          if (battleStateRef.current !== 'FIGHTING') return;
          let latest = [...unitsRef.current];
          let actionTotalDmg = 0;
          let consumedStacks = 0;
          const isSupportTarget = !isOffensiveSkill;

          if (isSupportTarget && skill.explicitEffectsOnly) {
            soundFx.buff('sfx');
            if (skill.target.includes('TEAM')) {
              latest = latest.map((u) =>
                u.side === 'HERO' && u.hp > 0
                  ? { ...u, stress: Math.max(0, u.stress - 25) }
                  : u
              );
            }
            spawnVfx(actor.uid, 'SHIELD');
            pushLog(`${actor.name} ใช้ ${displaySkillName}`);
          } else if (skill.target === 'TEAM_DEF_BUFF' || skill.target === 'SELF_SHIELD') {
            soundFx.buff('sfx');
            const pct = skill.buffPercent || 30;
            const turns = skill.buffTurns || 2;
            for (let i = 0; i < latest.length; i++) {
              if (latest[i].side === 'HERO' && latest[i].hp > 0) {
                if (skill.target === 'SELF_SHIELD' && latest[i].uid !== actor.uid) continue;
                const shieldAmt = Math.round(latest[i].maxHp * 0.24);
                latest[i] = {
                  ...latest[i],
                  defBuffPercent: Math.max(latest[i].defBuffPercent, pct),
                  defBuffTurns: Math.max(latest[i].defBuffTurns, turns),
                  shieldHp: Math.max(latest[i].shieldHp, shieldAmt),
                  maxShieldHp: Math.max(latest[i].maxShieldHp, shieldAmt),
                  immunityTurns: Math.max(latest[i].immunityTurns, skill.target === 'TEAM_DEF_BUFF' ? 2 : 1),
                  stress: Math.max(0, latest[i].stress - 20),
                };
                spawnVfx(latest[i].uid, 'SHIELD');
                spawnPopup(latest[i].uid, `SHLD +${shieldAmt} · IMMUN`, 'buff');
              }
            }
            pushLog(`${actor.name} ใช้ ${displaySkillName} (Shield +24% HP, DEF +${pct}%, กันสถานะ 2T)`);
          } else if (skill.target === 'TEAM_ATK_BUFF') {
            soundFx.buff('sfx');
            const pct = skill.buffPercent || 25;
            const turns = skill.buffTurns || 2;
            for (let i = 0; i < latest.length; i++) {
              if (latest[i].side === 'HERO' && latest[i].hp > 0) {
                latest[i] = {
                  ...latest[i],
                  atkBuffPercent: Math.max(latest[i].atkBuffPercent, pct),
                  atkBuffTurns: Math.max(latest[i].atkBuffTurns, turns),
                  spdBuffPct: Math.max(latest[i].spdBuffPct, 15),
                  spdBuffTurns: Math.max(latest[i].spdBuffTurns, turns),
                  critBuffPct: Math.max(latest[i].critBuffPct, 15),
                  critBuffTurns: Math.max(latest[i].critBuffTurns, turns),
                };
                spawnVfx(latest[i].uid, 'SHIELD');
                spawnPopup(latest[i].uid, `ATK+${pct}% · CRIT+15%`, 'buff');
              }
            }
            pushLog(`${actor.name} ใช้ ${displaySkillName} (ATK +${pct}%, SPD +15%, CRIT +15%)`);
          } else if (skill.target === 'TEAM_HEAL') {
            soundFx.buff('sfx');
            let totalHealed = 0;
            let sampleHeal = 0;
            for (let i = 0; i < latest.length; i++) {
              if (latest[i].side === 'HERO' && latest[i].hp > 0) {
                const healAmt = Math.round(
                  (effectiveAtk * 1.15 + latest[i].maxHp * 0.14) * ((skill.healPercent || 25) / 25)
                );
                sampleHeal = healAmt;
                const nextHp = Math.min(latest[i].maxHp, latest[i].hp + healAmt);
                totalHealed += Math.max(0, nextHp - latest[i].hp);
                latest[i] = {
                  ...latest[i],
                  hp: nextHp,
                  stress: Math.max(0, latest[i].stress - 25),
                  defDebuffPercent: 0,
                  defDebuffTurns: 0,
                  breakdownTurns: 0,
                  regenPct: Math.max(latest[i].regenPct, 8),
                  regenTurns: Math.max(latest[i].regenTurns, 2),
                  ...(skill.buffPercent
                    ? { defBuffPercent: skill.buffPercent, defBuffTurns: skill.buffTurns || 2 }
                    : {}),
                };
                spawnVfx(latest[i].uid, 'SHIELD');
                spawnPopup(latest[i].uid, `+${healAmt} · CLEANSE · HoT`, 'heal');
              }
            }
            heroHealRef.current[actor.uid] = (heroHealRef.current[actor.uid] || 0) + totalHealed;
            pushLog(`${actor.name} ใช้ ${displaySkillName} (+${sampleHeal} HP, Cleanse & Regen 2T)`);
          } else if (skill.target === 'ALL_ENEMIES') {
            const aliveHeroesNow = latest.filter((u) => u.side === 'HERO' && u.hp > 0);
            const aliveEnemiesNow = latest.filter((u) => u.side === 'ENEMY' && u.hp > 0);
            const pickedEnemies = aliveEnemiesNow.slice(0, skill.maxTargets ?? aliveEnemiesNow.length);
            const totalMult = skill.multiplier * formUltMult;
            let anyCrit = false;
            const actorCritProb = Math.min(0.95, (actor.critRatePct ?? 15) / 100 + passiveCritBonus);
            const actorCritMult = ((actor.critDmgPct ?? 150) + teamAuras.critDmgPct) / 100;

            pickedEnemies.forEach((picked, enemyHitOrder) => {
              const i = latest.findIndex((u) => u.uid === picked.uid);
              if (i === -1 || latest[i].hp <= 0) return;
              const target = latest[i];
              if (totalMult <= 0) {
                const deb = applyHitDebuffsToTarget(target, skill, BATTLE_UNIT_ADAPTER);
                latest[i] = deb.next;
                spawnAttackPhase(target.uid, 'DEBUFF_SUPPORT_ATTACK', attackPalette, 'IMPACT_END');
                if (deb.tags.length > 0) spawnPopup(target.uid, deb.tags.join(' '), 'damage');
                return;
              }
              const isCrit = Math.random() < actorCritProb;
              if (isCrit) anyCrit = true;
              const cond = computeConditionalDamageMult({
                actor,
                target,
                allies: aliveHeroesNow,
                enemies: aliveEnemiesNow,
                skill,
                isUltimate: actionType === 'ULTIMATE',
              });
              consumedStacks = Math.max(consumedStacks, cond.consumedStacks);
              const effEnemyDef =
                target.def *
                Math.max(0, 1 - (target.defDebuffPercent || 0) / 100) *
                Math.max(0, 1 - (skill.ignoreDefPct || 0) / 100);
              const elMult = target.enemyDef ? getElementalAdvantage(charDef.element, target.enemyDef.element) : 1;
              const raw =
                effectiveAtk *
                totalMult *
                skillScale *
                epiphanyUltBonusMult *
                cond.mult *
                elMult *
                (isCrit ? actorCritMult : 1);
              const mitigated = Math.max(25, Math.round(raw * (100 / (100 + effEnemyDef * 0.85))));
              const deb = applyHitDebuffsToTarget(
                { ...target, hp: Math.max(0, target.hp - mitigated), anim: 'DAMAGE' as const },
                skill,
                BATTLE_UNIT_ADAPTER
              );
              latest[i] = deb.next;
              actionTotalDmg += mitigated;
              const isKill = latest[i].hp <= 0;
              const isOverkill = isKill && (mitigated - target.hp) / Math.max(1, target.maxHp) >= 0.25;
              const isLastEnemy = isKill && latest.filter((u) => u.side === 'ENEMY' && u.hp > 0).length === 0;
              const impactType = resolveImpactAttackVfxType(attackVfxType, {
                isCrit,
                isKill,
                isOverkill,
                isLastEnemy,
              });
              spawnAttackPhase(target.uid, impactType, attackPalette, 'IMPACT_END');
              if (charDef.id === 'PR-005') {
                spawnVfx(
                  target.uid,
                  resolveOooOnHitVfxKind({
                    action: actionType === 'ULTIMATE' ? 'ULTIMATE' : 'ACTIVE',
                    formMode: actor.formMode,
                    isCrit,
                    isWeak: elMult > 1,
                    hitIndex: oooHitIdx,
                    targetIndex: enemyHitOrder,
                  })
                );
              }
              const suffix = deb.tags.length > 0 ? ` ${deb.tags[0]}` : '';
              spawnPopup(
                target.uid,
                `${isCrit ? 'CRIT! ' : elMult > 1 ? 'WEAK! ' : ''}-${mitigated}${suffix}`,
                isCrit ? 'crit' : 'damage'
              );
            });
            if (totalMult <= 0) {
              soundFx.buff('sfx');
              pushLog(`${actor.name} ใช้ ${displaySkillName} ใส่ศัตรูทุกตัว`);
            } else {
              if (anyCrit || actionType === 'ULTIMATE') {
                triggerArenaImpact({ shake: true, flash: actionType === 'ULTIMATE' ? 'amber' : undefined });
              }
              heroDamageRef.current[actor.uid] = (heroDamageRef.current[actor.uid] || 0) + actionTotalDmg;
              soundFx.hit();
              pushLog(`${actor.name} ใช้ ${displaySkillName} (${actionTotalDmg.toLocaleString()} AOE DMG)`);
            }
          } else {
            const aliveHeroesNow = latest.filter((u) => u.side === 'HERO' && u.hp > 0);
            const aliveEnemiesNow = latest.filter((u) => u.side === 'ENEMY' && u.hp > 0);
            const target = [...aliveEnemiesNow].sort((a, b) => a.hp - b.hp)[0];
            if (target) {
              const tIdx = latest.findIndex((u) => u.uid === target.uid);
              const curTarget = latest[tIdx];
              const totalMult = skill.multiplier * formUltMult;
              if (totalMult <= 0) {
                const deb = applyHitDebuffsToTarget(curTarget, skill, BATTLE_UNIT_ADAPTER);
                latest[tIdx] = deb.next;
                soundFx.buff('sfx');
                spawnAttackPhase(target.uid, 'DEBUFF_SUPPORT_ATTACK', attackPalette, 'IMPACT_END');
                if (deb.tags.length > 0) spawnPopup(target.uid, deb.tags.join(' '), 'damage');
                pushLog(`${actor.name} ใช้ ${displaySkillName} ใส่ ${target.name}${deb.tags.length > 0 ? ` (${deb.tags.join(', ')})` : ''}`);
              } else {
                const actorCritProb = Math.min(0.95, (actor.critRatePct ?? 15) / 100 + passiveCritBonus);
                const actorCritMult = ((actor.critDmgPct ?? 150) + teamAuras.critDmgPct) / 100;
                const isCrit = Math.random() < actorCritProb;
                const cond = computeConditionalDamageMult({
                  actor,
                  target: curTarget,
                  allies: aliveHeroesNow,
                  enemies: aliveEnemiesNow,
                  skill,
                  isUltimate: actionType === 'ULTIMATE',
                });
                consumedStacks = cond.consumedStacks;
                const effEnemyDef =
                  curTarget.def *
                  Math.max(0, 1 - (curTarget.defDebuffPercent || 0) / 100) *
                  Math.max(0, 1 - (skill.ignoreDefPct || 0) / 100);
                const elMult = curTarget.enemyDef ? getElementalAdvantage(charDef.element, curTarget.enemyDef.element) : 1;
                const raw =
                  effectiveAtk *
                  totalMult *
                  skillScale *
                  epiphanyUltBonusMult *
                  cond.mult *
                  elMult *
                  (isCrit ? actorCritMult : 1);
                const mitigated = Math.max(25, Math.round(raw * (100 / (100 + effEnemyDef * 0.85))));
                let followUpDmg = 0;
                if (skill.followUpMult && skill.followUpMult > 0) {
                  followUpDmg = Math.max(
                    15,
                    Math.round(effectiveAtk * skill.followUpMult * skillScale * elMult * (100 / (100 + effEnemyDef * 0.85)))
                  );
                }
                const combined = mitigated + followUpDmg;
                const deb = applyHitDebuffsToTarget(
                  { ...curTarget, hp: Math.max(0, curTarget.hp - combined), anim: 'DAMAGE' as const },
                  skill,
                  BATTLE_UNIT_ADAPTER
                );
                latest[tIdx] = deb.next;
                actionTotalDmg = combined;
                heroDamageRef.current[actor.uid] = (heroDamageRef.current[actor.uid] || 0) + combined;
                if (isCrit || actionType === 'ULTIMATE') {
                  triggerArenaImpact({ shake: true, flash: actionType === 'ULTIMATE' ? 'amber' : undefined });
                }
                soundFx.hit();
                const isKill = latest[tIdx].hp <= 0;
                const isOverkill = isKill && (combined - curTarget.hp) / Math.max(1, curTarget.maxHp) >= 0.25;
                const isLastEnemy = isKill && latest.filter((u) => u.side === 'ENEMY' && u.hp > 0).length === 0;
                const impactType = resolveImpactAttackVfxType(attackVfxType, {
                  isCrit,
                  isKill,
                  isOverkill,
                  isLastEnemy,
                });
                spawnAttackPhase(target.uid, impactType, attackPalette, 'IMPACT_END');
                if (charDef.id === 'PR-005') {
                  spawnVfx(
                    target.uid,
                    resolveOooOnHitVfxKind({
                      action: actionType === 'ULTIMATE' ? 'ULTIMATE' : actionType === 'ACTIVE' ? 'ACTIVE' : 'BASIC',
                      formMode: actor.formMode,
                      isCrit,
                      isWeak: elMult > 1,
                      hitIndex: oooHitIdx,
                      targetIndex: 0,
                    })
                  );
                }
                const hitsTag = skill.hits && skill.hits > 1 ? ` x${skill.hits}` : '';
                const debTag = deb.tags.length > 0 ? ` ${deb.tags[0]}` : '';
                spawnPopup(
                  target.uid,
                  `${isCrit ? 'CRIT! ' : elMult > 1 ? 'WEAK! ' : ''}-${mitigated}${hitsTag}${debTag}`,
                  isCrit ? 'crit' : 'damage'
                );
                if (followUpDmg > 0) {
                  window.setTimeout(() => spawnPopup(target.uid, `VICE -${followUpDmg}`, 'damage'), 140);
                }
                pushLog(
                  `${actor.name} ใช้ ${displaySkillName} ใส่ ${target.name} (-${combined.toLocaleString()}${
                    elMult > 1 ? ' · WEAKNESS!' : ''
                  }${deb.tags.length > 0 ? `, ${deb.tags.join(', ')}` : ''}${
                    epiphanyUltBonusMult > 1 ? ' · EPIPHANY BURST!' : ''
                  })`
                );
              }
            }
          }

          if (skill.grantsSelfInvincibleTurns && skill.grantsSelfInvincibleTurns > 0) {
            const aIdx = latest.findIndex((u) => u.uid === actor.uid);
            if (aIdx !== -1 && latest[aIdx].hp > 0) {
              const aegisShield = Math.round(latest[aIdx].maxHp * 0.35);
              latest[aIdx] = {
                ...latest[aIdx],
                invincibleTurns: Math.max(latest[aIdx].invincibleTurns, skill.grantsSelfInvincibleTurns),
                immunityTurns: Math.max(latest[aIdx].immunityTurns, 2),
                shieldHp: Math.max(latest[aIdx].shieldHp, aegisShield),
                maxShieldHp: Math.max(latest[aIdx].maxShieldHp, aegisShield),
                energyRegenAmt: Math.max(latest[aIdx].energyRegenAmt, 15),
                energyRegenTurns: Math.max(latest[aIdx].energyRegenTurns, 2),
              };
              spawnVfx(actor.uid, 'SHIELD');
              spawnPopup(actor.uid, 'AEGIS · INVINCIBLE!', 'buff');
              pushLog(`★ ${actor.name} เข้าสู่สถานะอมตะ MUTEKI + Aegis Shield (${skill.grantsSelfInvincibleTurns} เทิร์น)!`);
            }
          }

          // Shared 31-Rider compendium utility effects
          const heroHpBefore = new Map(latest.filter((u) => u.side === 'HERO').map((u) => [u.uid, u.hp]));
          const util = applySkillUtilityEffects({
            units: latest,
            actorUid: actor.uid,
            skill,
            adapter: BATTLE_UNIT_ADAPTER,
            totalDamageDealt: actionTotalDmg,
            isSupportAction: isSupportTarget,
            consumedStacks,
            isUltimate: actionType === 'ULTIMATE',
          });
          latest = util.units;
          if (skill.cleanseTeamDebuffs) {
            latest = latest.map((u) => (u.side === 'HERO' && u.hp > 0 ? { ...u, breakdownTurns: 0 } : u));
          }
          const utilHealed = latest
            .filter((u) => u.side === 'HERO')
            .reduce((s, u) => s + Math.max(0, u.hp - (heroHpBefore.get(u.uid) ?? u.hp)), 0);
          if (utilHealed > 0) {
            heroHealRef.current[actor.uid] = (heroHealRef.current[actor.uid] || 0) + utilHealed;
          }
          util.popups.forEach((p) => spawnPopup(p.uid, p.text, popupKindToTone(p.kind)));
          util.logs.forEach((l) => pushLog(l));
          if (util.bonusApDelta !== 0) {
            updateTeamAp(teamApRef.current + util.bonusApDelta);
          }
          if (util.extraTurnUid) {
            pendingBonusTurnUidRef.current = util.extraTurnUid;
          }
          if (util.advanceTeamPct > 0) {
            const reordered = reorderUidOrderAdvanceTeam(
              turnOrderRef.current,
              turnCursorRef.current.idx,
              latest,
              'HERO'
            );
            turnOrderRef.current = reordered;
            setTurnOrder(reordered);
          }
          if (util.triggeredDropBoost) {
            dropBoostActiveRef.current = true;
          }

          unitsRef.current = latest;
          setUnits([...latest]);

        window.setTimeout(() => {
          if (battleStateRef.current !== 'FIGHTING') return;
          unitsRef.current = unitsRef.current.map((u) =>
            u.side === 'ENEMY' && u.anim === 'DAMAGE' && u.hp > 0 ? { ...u, anim: 'IDLE' } : u
          );
          setUnits([...unitsRef.current]);
        }, 440);

        const remainingEnemies = latest.filter((u) => u.side === 'ENEMY' && u.hp > 0);
        if (remainingEnemies.length === 0) {
          window.setTimeout(() => finishBattle('VICTORY'), 520);
        }
      }, contactDelay);

        timerRef.current = window.setTimeout(() => {
          if (unitsRef.current.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            nextTurnCallback();
          }
        }, turnEndDelay);
      };

      unitsRef.current = currentUnits;
      setUnits([...currentUnits]);

      if (isCinematicUlt) {
        const aliveEnemies = currentUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0);
        const pickedTargets =
          skill.target === 'ALL_ENEMIES'
            ? aliveEnemies.slice(0, 3)
            : aliveEnemies.length > 0
              ? [[...aliveEnemies].sort((a, b) => a.hp - b.hp)[0]]
              : [];
        const targetEnemies: UltimateTargetEnemy[] = pickedTargets.map((u) => ({
          name: u.name,
          enemyDef: u.enemyDef,
          charDef: u.charDef,
          formMode: u.formMode,
        }));
        const targetUids = pickedTargets.map((u) => u.uid);
        const actorForm = actor.formMode || 'BASE';
        const explosionVariant: 'BASE' | 'MUTEKI' | 'ZEZTZ' =
          charDef.id === 'PR-L01'
            ? 'ZEZTZ'
            : charDef.id === 'PR-020M' || (charDef.id === 'PR-020' && actorForm === 'FINAL')
              ? 'MUTEKI'
              : 'BASE';
        const hasExternalExplosionTail =
          charDef.id === 'PR-L01' ||
          (charDef.id === 'PR-020' && actorForm !== 'FINAL') ||
          (charDef.id === 'PR-019' && actorForm !== 'FINAL') ||
          (charDef.id === 'PR-005' && actorForm !== 'FINAL');

        setUltimateCutscene({
          charDef,
          formMode: actorForm,
          customImageUrl: actor.customImageUrl,
          skillName: displaySkillName,
          targetEnemies,
          targetUids,
          allowAudio: allowUltAudio,
          onDone: () => {
            setUltimateCutscene(null);
            if (battleStateRef.current !== 'FIGHTING') return;
            const s = speedRef.current;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(560 / s));
            targetUids.forEach((uid) =>
              spawnBattleExplosion(uid, explosionVariant, attackPalette.primary, attackPalette.secondary)
            );
            if (isOffensiveSkill) {
              spawnArenaAttack(attackVfxType, attackPalette, 'HERO_TO_ENEMY');
            }
            if (allowUltAudio && !hasExternalExplosionTail) {
              soundFx.explosion();
            }
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
            });
            resolveImpactAndAdvance(Math.round(140 / s), Math.round(780 / s));
          },
        });
      } else {
        resolveImpactAndAdvance(
          impactDelayMs,
          Math.round((actionType === 'BASIC' ? 880 : actionType === 'ULTIMATE' ? 1240 : 1080) / speedRef.current)
        );
      }
    },
    [finishBattle, pushLog, resolveStressThreshold, save.heroes, setUnitAnim, spawnArenaAttack, spawnAttackPhase, spawnBattleExplosion, spawnPopup, spawnVfx, stage.chaosAnomaly?.stressGainMult, triggerArenaImpact, triggerCutIn, updateTeamAp]
  );

  const executeEnemyTurn = useCallback(
    (actorUid: string, nextTurnCallback: () => void) => {
      const currentUnits = [...unitsRef.current];
      const actorIdx = currentUnits.findIndex((u) => u.uid === actorUid);
      if (actorIdx === -1 || currentUnits[actorIdx].hp <= 0 || !currentUnits[actorIdx].enemyDef) {
        nextTurnCallback();
        return;
      }

      let actor = { ...currentUnits[actorIdx] };
      const enemyDef = actor.enemyDef!;
      const heroesAlive = currentUnits.filter((u) => u.side === 'HERO' && u.hp > 0);
      if (heroesAlive.length === 0) {
        finishBattle('DEFEAT');
        return;
      }

      // Start-of-turn Burn tick on enemy
      if (actor.burnTurns > 0) {
        const burnDmg = Math.max(20, Math.round(actor.maxHp * (enemyDef.isBoss ? 0.035 : 0.07)));
        actor.hp = Math.max(0, actor.hp - burnDmg);
        spawnVfx(actor.uid, 'FLAME');
        spawnPopup(actor.uid, `BURN -${burnDmg}`, 'damage');
        pushLog(`🔥 ${actor.name} โดนดาเมจ Burn (-${burnDmg.toLocaleString()})`);
        if (actor.hp <= 0) {
          currentUnits[actorIdx] = actor;
          unitsRef.current = currentUnits;
          setUnits([...currentUnits]);
          if (!currentUnits.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            window.setTimeout(() => finishBattle('VICTORY'), 460);
          } else {
            timerRef.current = window.setTimeout(nextTurnCallback, Math.round(420 / speedRef.current));
          }
          return;
        }
      }

      const wasSilenced = actor.silenceTurns > 0;
      const effEnemyAtk = Math.round(
        actor.atk * Math.max(0.45, 1 - (actor.atkDebuffTurns > 0 ? actor.atkDebuffPct : 0) / 100)
      );
      if (wasSilenced) {
        spawnPopup(actor.uid, 'SILENCED', 'damage');
      }
      const useSkill = !wasSilenced && actor.skillCooldown <= 0;
      actor.skillCooldown = useSkill ? 2 : Math.max(0, actor.skillCooldown - 1);
      if (actor.defDebuffTurns > 0) {
        actor.defDebuffTurns -= 1;
        if (actor.defDebuffTurns === 0) actor.defDebuffPercent = 0;
      }
      actor = decayExtendedTrackers(actor);
      currentUnits[actorIdx] = actor;

      const enemyAtkPalette = resolveRiderAttackPalette(null, 'BASE', enemyDef.element);
      const enemyAtkType: AttackVfxType = useSkill
        ? enemyDef.isBoss
          ? 'SPECIAL_ATTACK'
          : 'SKILL_ATTACK'
        : 'NORMAL_ATTACK';

      setUnitAnim(actor.uid, useSkill ? 'SKILL' : 'ATTACK', 600);
      spawnAttackPhase(actor.uid, enemyAtkType, enemyAtkPalette, 'START', true);
      soundFx.attack();
      if (useSkill) {
        spawnArenaAttack(enemyAtkType, enemyAtkPalette, 'ENEMY_TO_HERO');
        triggerArenaImpact({
          shake: enemyDef.isBoss,
          flash: enemyDef.isBoss ? 'crimson' : undefined,
        });
      }

      window.setTimeout(() => {
        if (battleStateRef.current !== 'FIGHTING') return;
        const latest = [...unitsRef.current];
        const aliveHeroes = latest.filter((u) => u.side === 'HERO' && u.hp > 0);
        if (aliveHeroes.length === 0) return;

        const tauntingHeroes = aliveHeroes.filter((u) => u.tauntTurns > 0);
        const targetPool = tauntingHeroes.length > 0 ? tauntingHeroes : aliveHeroes;
        const target = targetPool[Math.floor(Math.random() * targetPool.length)];
        const tIdx = latest.findIndex((u) => u.uid === target.uid);
        if (tIdx !== -1) {
          const heroTarget = latest[tIdx];
          const aliveHeroesList = latest.filter((u) => u.side === 'HERO' && u.hp > 0);
          const teamAuras = computeTeamAuraSummary(aliveHeroesList);
          const targetProfile = heroTarget.charDef
            ? resolveRiderBuffProfile(heroTarget.charDef, heroTarget.formMode || 'BASE')
            : null;

          if (heroTarget.invincibleTurns > 0) {
            latest[tIdx] = {
              ...heroTarget,
              energy: Math.min(100, heroTarget.energy + 10),
              anim: 'DAMAGE',
            };
            soundFx.buff('sfx');
            spawnVfx(heroTarget.uid, 'SHIELD');
            spawnPopup(heroTarget.uid, 'INVINCIBLE! 0 DMG', 'buff');
            pushLog(`★ ${actor.name} โจมตี ${heroTarget.name} ไม่เข้า! (MUTEKI 0 DMG)`);
          } else {
            const breakdownPenalty = heroTarget.breakdownTurns > 0 ? 15 : 0;
            const effDef =
              heroTarget.def *
              Math.max(0.4, 1 + (heroTarget.defBuffPercent + teamAuras.defPct - breakdownPenalty) / 100);
            const passiveDmgCut =
              (targetProfile?.passive === 'IRON_BODY' ? 0.12 : 0) +
              teamAuras.dmgReductionPct / 100 +
              (heroTarget.dmgCutTurns > 0 ? heroTarget.dmgCutPct / 100 : 0);
            const mult = useSkill ? enemyDef.skillMultiplier : 1.0;
            const raw = effEnemyAtk * mult;
            const dmg = Math.max(
              18,
              Math.round(raw * (100 / (100 + effDef * 0.9)) * Math.max(0.35, 1 - passiveDmgCut))
            );
            const shieldResult = applyShieldDamageAbsorption(heroTarget.shieldHp, dmg);
            const gaugeGuardBonusEn = heroTarget.gaugeGuard && shieldResult.absorbed > 0 ? 10 : 0;
            let nextHp = Math.max(0, heroTarget.hp - shieldResult.remainingDmg);
            const immunityStressFactor = heroTarget.immunityTurns > 0 ? 0.45 : 1;
            const stressGain = Math.round(
              (useSkill ? 15 : 10) * (stage.chaosAnomaly?.stressGainMult ?? 1) * immunityStressFactor
            );

            let updatedHero: BattleUnit = {
              ...heroTarget,
              hp: nextHp,
              shieldHp: shieldResult.nextShieldHp,
              gaugeGuard: shieldResult.nextShieldHp > 0 ? heroTarget.gaugeGuard : false,
              energy: Math.min(100, heroTarget.energy + (shieldResult.absorbed > 0 ? 22 : 15) + gaugeGuardBonusEn),
              stress: Math.min(100, heroTarget.stress + stressGain),
              anim: 'DAMAGE',
            };

            soundFx.hit();
            if (shieldResult.absorbed > 0 && shieldResult.remainingDmg === 0) {
              spawnVfx(heroTarget.uid, 'SHIELD');
              spawnPopup(
                heroTarget.uid,
                gaugeGuardBonusEn > 0 ? `GUARD -${shieldResult.absorbed} +10 EN` : `SHIELD -${shieldResult.absorbed}`,
                'buff'
              );
              pushLog(`${heroTarget.name} ใช้ Shield ดูดซับดาเมจ -${shieldResult.absorbed} เต็มจำนวน!`);
            } else {
              spawnAttackPhase(heroTarget.uid, enemyAtkType, enemyAtkPalette, 'IMPACT_END', true);
              spawnPopup(
                heroTarget.uid,
                shieldResult.absorbed > 0
                  ? `-${shieldResult.remainingDmg} (SHLD-${shieldResult.absorbed})`
                  : `-${shieldResult.remainingDmg}`,
                'damage'
              );
              pushLog(`${actor.name} โจมตี ${heroTarget.name} (-${shieldResult.remainingDmg}, Stress +${stressGain}%)`);
            }

            // Extra Life buff (Ghost Ultimate)
            if (nextHp === 0 && updatedHero.extraLife) {
              const reviveHp = Math.max(60, Math.round(updatedHero.maxHp * 0.4));
              nextHp = reviveHp;
              updatedHero = {
                ...updatedHero,
                hp: reviveHp,
                extraLife: false,
                immunityTurns: Math.max(updatedHero.immunityTurns, 1),
              };
              soundFx.buff('sfx');
              spawnVfx(heroTarget.uid, 'SHIELD');
              spawnPopup(heroTarget.uid, `EXTRA LIFE +${reviveHp}!`, 'heal');
              pushLog(`✦ EXTRA LIFE: ${heroTarget.name} รอดตายและคืนชีพ (+${reviveHp} HP)!`);
            }

            // Passive 1: Auto-Revive (FINAL_FORM_REVIVE)
            if (nextHp === 0 && !updatedHero.reviveUsed && targetProfile?.passive === 'FINAL_FORM_REVIVE') {
              const reviveHp = Math.max(60, Math.round(updatedHero.maxHp * 0.35));
              nextHp = reviveHp;
              updatedHero = {
                ...updatedHero,
                hp: reviveHp,
                reviveUsed: true,
                immunityTurns: Math.max(updatedHero.immunityTurns, 1),
                energy: Math.min(100, updatedHero.energy + 30),
                stress: Math.max(0, updatedHero.stress - 30),
              };
              soundFx.buff('sfx');
              spawnVfx(heroTarget.uid, 'SHIELD');
              spawnPopup(heroTarget.uid, `AUTO-REVIVE +${reviveHp}!`, 'heal');
              pushLog(`★ PASSIVE: ${heroTarget.name} คืนชีพอัตโนมัติ (+${reviveHp} HP & +30 EN)!`);
            }

            if (nextHp > 0 && updatedHero.stress >= 100 && updatedHero.immunityTurns <= 0) {
              updatedHero = resolveStressThreshold(updatedHero);
            } else if (nextHp > 0 && updatedHero.immunityTurns > 0 && updatedHero.stress >= 100) {
              updatedHero.stress = 80;
              spawnPopup(heroTarget.uid, 'IMMUNITY GUARD!', 'buff');
            }

            const aIdx = latest.findIndex((u) => u.uid === actor.uid);

            // Reflect Barrier (Mao Prism Barrier)
            if (heroTarget.reflectTurns > 0 && heroTarget.reflectPct > 0 && dmg > 0 && aIdx !== -1 && latest[aIdx].hp > 0) {
              const reflectDmg = Math.max(15, Math.round((dmg * heroTarget.reflectPct) / 100));
              latest[aIdx] = {
                ...latest[aIdx],
                hp: Math.max(0, latest[aIdx].hp - reflectDmg),
                anim: 'DAMAGE',
              };
              heroDamageRef.current[heroTarget.uid] = (heroDamageRef.current[heroTarget.uid] || 0) + reflectDmg;
              spawnPopup(actor.uid, `REFLECT -${reflectDmg}`, 'damage');
            }

            // Counter Stance (Kabuto Ult guaranteed) or Passive Rider Counter (35%)
            const guaranteedCounter = updatedHero.counterTurns > 0;
            const passiveCounter = !guaranteedCounter && targetProfile?.passive === 'RIDER_COUNTER' && Math.random() < 0.35;
            if (nextHp > 0 && (guaranteedCounter || passiveCounter) && aIdx !== -1 && latest[aIdx].hp > 0) {
              const counterDmg = Math.max(30, Math.round(updatedHero.atk * (guaranteedCounter ? 1.0 : 0.55)));
              latest[aIdx] = {
                ...latest[aIdx],
                hp: Math.max(0, latest[aIdx].hp - counterDmg),
                anim: 'DAMAGE',
              };
              heroDamageRef.current[heroTarget.uid] = (heroDamageRef.current[heroTarget.uid] || 0) + counterDmg;
              const counterPal = resolveRiderAttackPalette(heroTarget.charDef, heroTarget.formMode || 'BASE');
              spawnAttackPhase(actor.uid, 'CRITICAL_HIT', counterPal, 'IMPACT_END');
              if (heroTarget.charDef?.id === 'PR-005') {
                spawnVfx(actor.uid, 'OOO_TORA_CLAW');
              }
              spawnPopup(actor.uid, `COUNTER -${counterDmg}`, 'crit');
              pushLog(`⚡ ${guaranteedCounter ? 'COUNTER' : 'PASSIVE COUNTER'}: ${heroTarget.name} สวนกลับ ${actor.name} (-${counterDmg})!`);
            }

            latest[tIdx] = updatedHero;
          }
        }

        unitsRef.current = latest;
        setUnits([...latest]);

        window.setTimeout(() => {
          if (battleStateRef.current !== 'FIGHTING') return;
          unitsRef.current = unitsRef.current.map((u) =>
            u.anim === 'DAMAGE' && u.hp > 0 ? { ...u, anim: 'IDLE' } : u
          );
          setUnits([...unitsRef.current]);
        }, 440);

        const remainingEnemies = latest.filter((u) => u.side === 'ENEMY' && u.hp > 0);
        const remainingHeroes = latest.filter((u) => u.side === 'HERO' && u.hp > 0);
        if (remainingEnemies.length === 0) {
          window.setTimeout(() => finishBattle('VICTORY'), 520);
        } else if (remainingHeroes.length === 0) {
          window.setTimeout(() => finishBattle('DEFEAT'), 520);
        }
      }, 220);

      unitsRef.current = currentUnits;
      setUnits([...currentUnits]);

      timerRef.current = window.setTimeout(() => {
        if (
          unitsRef.current.some((u) => u.side === 'HERO' && u.hp > 0) &&
          unitsRef.current.some((u) => u.side === 'ENEMY' && u.hp > 0)
        ) {
          nextTurnCallback();
        }
      }, Math.round(840 / speedRef.current));
    },
    [finishBattle, pushLog, resolveStressThreshold, setUnitAnim, spawnArenaAttack, spawnAttackPhase, spawnPopup, spawnVfx, stage.chaosAnomaly?.stressGainMult, triggerArenaImpact]
  );

  const chooseAutoAction = useCallback((hero: BattleUnit): HeroActionType => {
    if (hero.silenceTurns > 0) return 'BASIC';
    if (hero.energy >= 100) return 'ULTIMATE';
    if (hero.stress >= 82 && teamApRef.current >= 1) return 'GUARD';
    const activeCost = hero.charDef
      ? getActiveSkillApCost(getEffectiveSkills(hero.charDef, hero.formMode || 'BASE').activeSkill)
      : 1;
    if (hero.skillCooldown <= 0 && teamApRef.current >= activeCost) return 'ACTIVE';
    return 'BASIC';
  }, []);

  const stepTurn = useCallback(
    (idx: number, currentRound: number) => {
      timerRef.current = null;
      if (battleStateRef.current !== 'FIGHTING') return;
      if (isPausedRef.current || isOverlayRef.current) {
        turnCursorRef.current = { idx, round: currentRound };
        return;
      }

      // Execute pending bonus / extra turn (Faiz Accel Mode, Zi-O Clock Reset) without shifting index
      if (pendingBonusTurnUidRef.current) {
        const bonusUid = pendingBonusTurnUidRef.current;
        pendingBonusTurnUidRef.current = null;
        const bonusUnit = unitsRef.current.find((u) => u.uid === bonusUid && u.hp > 0);
        if (bonusUnit) {
          const resumeRegular = () => stepTurn(idx, currentRound);
          const bonusOrderIdx = turnOrderRef.current.indexOf(bonusUid);
          if (bonusOrderIdx >= 0) setActiveTurnIdx(bonusOrderIdx);
          if (bonusUnit.side === 'HERO') {
            if (autoBattleRef.current) {
              const action = chooseAutoAction(bonusUnit);
              timerRef.current = window.setTimeout(() => {
                executeHeroAction(bonusUnit.uid, action, resumeRegular);
              }, Math.round(280 / speedRef.current));
            } else {
              manualAdvanceRef.current = resumeRegular;
              setWaitingManualHeroUid(bonusUnit.uid);
            }
          } else {
            timerRef.current = window.setTimeout(() => {
              executeEnemyTurn(bonusUnit.uid, resumeRegular);
            }, Math.round(280 / speedRef.current));
          }
          return;
        }
      }

      let order = turnOrderRef.current;
      if (order.length === 0) return;

      let nextIdx = idx;
      let nextRound = currentRound;
      let foundUnit: BattleUnit | undefined;

      for (let attempts = 0; attempts < order.length; attempts++) {
        if (nextIdx >= order.length) {
          nextIdx = 0;
          nextRound += 1;
          // Live SPD re-sort at the start of a new round
          const resorted = [...unitsRef.current]
            .filter((u) => u.hp > 0)
            .sort((a, b) => getEffectiveUnitSpd(b) - getEffectiveUnitSpd(a))
            .map((u) => u.uid);
          if (resorted.length === 0) return;
          order = resorted;
          turnOrderRef.current = resorted;
          setTurnOrder(resorted);
        }
        const uid = order[nextIdx];
        const candidate = unitsRef.current.find((u) => u.uid === uid && u.hp > 0);
        if (candidate) {
          foundUnit = candidate;
          break;
        }
        nextIdx += 1;
      }

      if (!foundUnit) return;

      if (nextRound > currentRound) {
        updateTeamAp(Math.min(MAX_TEAM_AP, Math.max(START_TEAM_AP, teamApRef.current + 2)));
        let scoutTriggered = false;
        unitsRef.current = unitsRef.current.map((u) => {
          if (u.side === 'HERO' && u.hp > 0 && u.charDef?.id === 'PR-L01') {
            scoutTriggered = true;
            spawnPopup(u.uid, '+10 EN (Scout)', 'buff');
            return { ...u, energy: Math.min(100, u.energy + 10) };
          }
          return u;
        });
        if (scoutTriggered) setUnits([...unitsRef.current]);
        pushLog(
          `◆ Wave ${nextRound}: Team AP (${teamApRef.current}/${MAX_TEAM_AP})${
            scoutTriggered ? ' · Dream Scout +10 Energy' : ''
          }`
        );
      }

      setActiveTurnIdx(nextIdx);
      setRoundNum(nextRound);
      turnCursorRef.current = { idx: nextIdx, round: nextRound };

      const advance = () => stepTurn(nextIdx + 1, nextRound);

      if (foundUnit.side === 'HERO') {
        if (autoBattleRef.current) {
          const action = chooseAutoAction(foundUnit);
          timerRef.current = window.setTimeout(() => {
            executeHeroAction(foundUnit!.uid, action, advance);
          }, Math.round(320 / speedRef.current));
        } else {
          manualAdvanceRef.current = advance;
          setWaitingManualHeroUid(foundUnit.uid);
        }
      } else {
        timerRef.current = window.setTimeout(() => {
          executeEnemyTurn(foundUnit!.uid, advance);
        }, Math.round(320 / speedRef.current));
      }
    },
    [chooseAutoAction, executeEnemyTurn, executeHeroAction, pushLog, spawnPopup, updateTeamAp]
  );

  const startStageBattle = useCallback(
    (targetStage: StageDefinition) => {
      if (timerRef.current) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      const fresh = buildInitialUnits(targetStage);
      const order = [...fresh].sort((a, b) => getEffectiveUnitSpd(b) - getEffectiveUnitSpd(a)).map((u) => u.uid);
      unitsRef.current = fresh;
      turnOrderRef.current = order;
      setUnits(fresh);
      setTurnOrder(order);
      setActiveTurnIdx(0);
      setRoundNum(1);
      updateTeamAp(START_TEAM_AP);
      turnCursorRef.current = { idx: 0, round: 1 };
      pendingBonusTurnUidRef.current = null;
      manualAdvanceRef.current = null;
      dropBoostActiveRef.current = false;
      heroDamageRef.current = {};
      heroHealRef.current = {};
      ultAudioUsedInStageRef.current = false;
      battleStartMsRef.current = Date.now();
      setIsPaused(false);
      isPausedRef.current = false;
      setWaitingManualHeroUid(null);
      setCutIn(null);
      setUltimateCutscene(null);
      setBeamFx(null);
      setArenaAttackFx(null);
      setAttackPhaseFx([]);
      setArenaShake(false);
      setArenaFlash(null);
      setResultSummary(null);
      setAutoAdvanceSec(null);
      setLogs([
        `เริ่ม Infinite Mode · ${targetStage.name}${
          targetStage.chaosAnomaly ? ` · [${targetStage.chaosAnomaly.name}]` : ''
        }`,
      ]);
      setBattleState('FIGHTING');
      battleStateRef.current = 'FIGHTING';

      if (!isOverlayRef.current && fresh.some((u) => u.side === 'HERO')) {
        timerRef.current = window.setTimeout(() => {
          stepTurn(0, 1);
        }, 350);
      }
    },
    [buildInitialUnits, stepTurn, updateTeamAp]
  );

  // Sync floor when returning from outside or after save reset while no results overlay is active
  useEffect(() => {
    const savedFloor = Math.max(1, save.infiniteFloor || 1);
    if (!resultSummary && savedFloor !== playingFloor) {
      setPlayingFloor(savedFloor);
    }
  }, [playingFloor, resultSummary, save.infiniteFloor]);

  useEffect(() => {
    startStageBattle(stage);
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [stage, startStageBattle]);

  // Infinite Mode auto-advance on Floor Clear or auto-restart Floor 1 on Defeat
  useEffect(() => {
    if (!resultSummary || autoAdvanceSec === null || isOverlayOpen) return;
    if (autoAdvanceSec <= 0) {
      setAutoAdvanceSec(null);
      if (resultSummary.outcome === 'VICTORY') {
        const targetStage = buildInfiniteStage(playingFloor + 1);
        const goNext = () => setPlayingFloor((f) => f + 1);
        if (onTransitionToStage) {
          onTransitionToStage(`FLOOR ${playingFloor + 1} · ${targetStage.name}`, goNext);
        } else {
          goNext();
        }
      } else {
        const targetStage = buildInfiniteStage(1);
        const goFloorOne = () => {
          setPlayingFloor(1);
          if (playingFloor === 1) {
            startStageBattle(targetStage);
          }
        };
        if (onTransitionToStage) {
          onTransitionToStage(`FLOOR 1 · ${targetStage.name}`, goFloorOne);
        } else {
          goFloorOne();
        }
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setAutoAdvanceSec((s) => (s !== null ? s - 1 : null));
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [autoAdvanceSec, isOverlayOpen, onTransitionToStage, playingFloor, resultSummary, startStageBattle]);

  // Pause cleanly when overlay panel opens, resume when closed
  const effectiveOverlayOpen = isOverlayOpen;
  useEffect(() => {
    const hasHero = unitsRef.current.some((u) => u.side === 'HERO' && u.hp > 0);
    if (
      !effectiveOverlayOpen &&
      hasHero &&
      battleStateRef.current === 'FIGHTING' &&
      !isPausedRef.current &&
      !timerRef.current &&
      !waitingManualHeroUid
    ) {
      timerRef.current = window.setTimeout(() => {
        stepTurn(turnCursorRef.current.idx, turnCursorRef.current.round);
      }, 300);
    } else if (effectiveOverlayOpen && timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, [effectiveOverlayOpen, stepTurn, waitingManualHeroUid]);

  const handleTogglePause = () => {
    soundFx.tap();
    if (battleState !== 'FIGHTING') return;
    const nextPaused = !isPaused;
    setIsPaused(nextPaused);
    isPausedRef.current = nextPaused;
    if (!nextPaused) {
      stepTurn(turnCursorRef.current.idx, turnCursorRef.current.round);
    } else if (timerRef.current) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  // Sync Form changes made outside combat (e.g. Heroes overlay) smoothly without restarting the stage
  useEffect(() => {
    if (battleStateRef.current !== 'FIGHTING') return;
    let changed = false;
    const atkBonusPct = stage.chaosAnomaly?.heroAtkBonusPct ?? 0;
    const spdBonusPct = stage.chaosAnomaly?.heroSpdBonusPct ?? 0;
    const nextUnits = unitsRef.current.map((u) => {
      if (u.side !== 'HERO' || !u.charDef) return u;
      const prog = save.heroes[u.charDef.id];
      if (!prog) return u;
      const desiredForm: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
      if ((u.formMode || 'BASE') === desiredForm) return u;
      changed = true;
      const stats = computeHeroStats(u.charDef, prog, save.inventory, save.base?.research);
      const hpRatio = u.hp > 0 ? Math.max(0.01, u.hp / Math.max(1, u.maxHp)) : 0;
      const nextHp = u.hp > 0 ? Math.min(stats.hp, Math.max(1, Math.round(stats.hp * hpRatio))) : 0;
      return {
        ...u,
        name: getDisplayRiderName(u.charDef, desiredForm),
        formMode: desiredForm,
        maxHp: stats.hp,
        hp: nextHp,
        atk: Math.round(stats.atk * (1 + atkBonusPct / 100)),
        def: stats.def,
        spd: Math.round(stats.spd * (1 + spdBonusPct / 100)),
        critRatePct: stats.critRatePct,
        critDmgPct: stats.critDmgPct,
      };
    });
    if (changed) {
      unitsRef.current = nextUnits;
      setUnits(nextUnits);
    }
  }, [save.heroes, save.inventory, save.base?.research, stage.chaosAnomaly?.heroAtkBonusPct, stage.chaosAnomaly?.heroSpdBonusPct]);

  const handleToggleBattleForm = (heroUid: string) => {
    const actor = unitsRef.current.find((u) => u.uid === heroUid);
    if (!actor || !actor.charDef || actor.hp <= 0) return;
    const prog = latestSaveRef.current.heroes[actor.charDef.id];
    const formDef = getRiderFormDef(actor.charDef.id);
    if (!prog?.formUnlocked || !formDef) return;

    const nextMode: RiderFormMode = actor.formMode === 'FINAL' ? 'BASE' : 'FINAL';
    const atkBonusPct = stage.chaosAnomaly?.heroAtkBonusPct ?? 0;
    const spdBonusPct = stage.chaosAnomaly?.heroSpdBonusPct ?? 0;
    const stats = computeHeroStats(
      actor.charDef,
      { ...prog, activeForm: nextMode },
      latestSaveRef.current.inventory,
      latestSaveRef.current.base?.research
    );
    const hpRatio = Math.max(0.01, actor.hp / Math.max(1, actor.maxHp));
    const nextHp = Math.min(stats.hp, Math.max(1, Math.round(stats.hp * hpRatio)));

    if (nextMode === 'FINAL') {
      soundFx.ultimate();
      triggerArenaImpact({ shake: true, flash: 'amber' });
    } else {
      soundFx.buff();
    }

    unitsRef.current = unitsRef.current.map((u) =>
      u.uid === heroUid
        ? {
            ...u,
            name: getDisplayRiderName(actor.charDef!, nextMode),
            formMode: nextMode,
            maxHp: stats.hp,
            hp: nextHp,
            atk: Math.round(stats.atk * (1 + atkBonusPct / 100)),
            def: stats.def,
            spd: Math.round(stats.spd * (1 + spdBonusPct / 100)),
            critRatePct: stats.critRatePct,
            critDmgPct: stats.critDmgPct,
            invincibleTurns:
              actor.charDef!.id === 'PR-020M'
                ? Math.max(u.invincibleTurns, 1)
                : u.invincibleTurns,
            anim: 'SKILL',
          }
        : u
    );
    setUnits([...unitsRef.current]);
    spawnVfx(heroUid, nextMode === 'FINAL' ? 'CRIT_BURST' : 'SHIELD');
    spawnPopup(heroUid, nextMode === 'FINAL' ? `HENSHIN! ${formDef.formName}` : 'BASE FORM', 'buff');
    pushLog(
      nextMode === 'FINAL'
        ? `✦ ${actor.charDef.name} เปลี่ยนร่างเป็น ${formDef.formName}!`
        : `${actor.charDef.name} กลับสู่ร่างปกติ`
    );
    window.setTimeout(() => {
      if (battleStateRef.current !== 'FIGHTING') return;
      unitsRef.current = unitsRef.current.map((u) =>
        u.uid === heroUid && u.hp > 0 ? { ...u, anim: 'IDLE' } : u
      );
      setUnits([...unitsRef.current]);
    }, 520);
    onToggleHeroForm?.(actor.charDef.id, nextMode);
  };

  const handleManualAction = (action: HeroActionType) => {
    if (!waitingManualHeroUid) return;
    const heroUid = waitingManualHeroUid;
    setWaitingManualHeroUid(null);
    const advance = manualAdvanceRef.current ?? (() => stepTurn(activeTurnIdx + 1, roundNum));
    manualAdvanceRef.current = null;
    executeHeroAction(heroUid, action, advance);
  };

  useEffect(() => {
    if (autoBattle && waitingManualHeroUid && battleState === 'FIGHTING' && !isPaused && !effectiveOverlayOpen) {
      const hero = unitsRef.current.find((u) => u.uid === waitingManualHeroUid);
      if (hero) {
        const action = chooseAutoAction(hero);
        setWaitingManualHeroUid(null);
        const advance = manualAdvanceRef.current ?? (() => stepTurn(activeTurnIdx + 1, roundNum));
        manualAdvanceRef.current = null;
        executeHeroAction(hero.uid, action, advance);
      }
    }
  }, [autoBattle, waitingManualHeroUid, battleState, isPaused, effectiveOverlayOpen, chooseAutoAction, executeHeroAction, stepTurn, activeTurnIdx, roundNum]);

  const heroesList = units.filter((u) => u.side === 'HERO');
  const enemiesList = units.filter((u) => u.side === 'ENEMY');
  const unlockedCount = Object.values(save.heroes).filter((h) => h.unlocked).length;
  const waitingHero = waitingManualHeroUid ? units.find((u) => u.uid === waitingManualHeroUid) : null;
  const activeUid = waitingManualHeroUid ?? turnOrder[activeTurnIdx];
  const bossFloorsLeft = playingFloor % 3 === 0 ? 0 : 3 - (playingFloor % 3);

  return (
    <div
      className={`relative w-full h-full overflow-hidden bg-[#090B10] flex flex-col justify-between select-none ${
        arenaShake ? 'animate-arena-shake' : ''
      }`}
    >
      {/* DYNAMIC PER-STAGE PIXEL ARENA BACKDROP */}
      <img
        key={stage.backgroundImage}
        src={stage.backgroundImage}
        alt={stage.name}
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-bottom pixelated opacity-90 transition-opacity duration-500"
      />
      <div className="absolute inset-0 bg-gradient-to-t from-[#08090E]/85 via-transparent to-[#08090E]/70" />

      {/* IMPACT SCREEN FLASH OVERLAY */}
      {arenaFlash && (
        <div
          className={`pointer-events-none absolute inset-0 z-30 animate-arena-flash ${
            arenaFlash === 'crimson'
              ? 'bg-rose-500/30'
              : arenaFlash === 'violet'
                ? 'bg-fuchsia-500/30'
                : 'bg-amber-300/25'
          }`}
        />
      )}

      {/* SUB-HEADER ROW (Cleanly below Top Header Bar on ALL devices) */}
      <div className="relative z-20 pt-[50px] px-3 pl-[70px] pr-3 flex items-start justify-between gap-2 pointer-events-none">
        {/* Left: Prominent Event Banner Spotlight */}
        {onOpenEvent ? (
          <button
            onClick={() => {
              soundFx.sparkle();
              onOpenEvent();
            }}
            className="pointer-events-auto shrink-0 flex items-center gap-2 bg-gradient-to-r from-[#2A1030]/95 via-[#3B1228]/95 to-[#1F1235]/95 border-2 border-amber-400/90 hover:border-amber-200 px-2 py-1.5 shadow-[0_0_16px_rgba(245,158,11,0.45)] cursor-pointer transition-transform hover:scale-[1.02] active:scale-95"
            title="เปิดกิจกรรมพิเศษ Kamen Rider My-th & Reiwa"
          >
            <img
              src={MYTHIC_EVENT_ASSETS.eventBanner}
              alt="My-th Event"
              className="w-10 h-8 sm:w-14 sm:h-9 object-cover object-top border border-amber-300/70 shrink-0"
            />
            <div className="text-left leading-tight hidden sm:block">
              <div className="flex items-center gap-1">
                <span className="bg-rose-600 text-white text-[9px] font-mono font-bold px-1 py-0.2">
                  EVENT
                </span>
                {(save.mythicEvent?.summonTickets || 0) > 0 && (
                  <span className="bg-amber-400 text-[#090A0F] text-[9px] font-mono font-bold px-1 py-0.2">
                    {save.mythicEvent?.summonTickets} ตั๋ว
                  </span>
                )}
              </div>
              <div className="text-[11px] font-bold text-amber-200 whitespace-nowrap">
                MY-TH &amp; REIWA
              </div>
              <div className="text-[9.5px] text-pink-200/90 whitespace-nowrap">
                กดเข้าร่วมอีเวนต์ →
              </div>
            </div>
            <div className="sm:hidden text-left leading-tight">
              <div className="bg-rose-600 text-white text-[9px] font-mono font-bold px-1 inline-block">
                EVENT
              </div>
              <div className="text-[10px] font-bold text-amber-200">MY-TH</div>
            </div>
          </button>
        ) : (
          <div className="hidden md:block w-20 shrink-0" />
        )}

        {/* Center: Infinite Mode Plaque + Controls */}
        <div className="pointer-events-auto flex-1 flex flex-col items-center gap-1 min-w-0">
          <div className="bg-[#111526]/95 border border-[#D9B675]/60 shadow-[0_6px_20px_rgba(0,0,0,0.65)] px-4 py-1 text-center w-full max-w-[440px]">
            <div className="flex items-center justify-center gap-2">
              <div
                className="text-sm font-bold text-[#FDE68A] tracking-wider truncate inline-flex items-center gap-1.5"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                <InfinityIcon className="w-4 h-4 text-cyan-300 shrink-0" />
                <span>INFINITE · FL {playingFloor} · W{roundNum}</span>
              </div>
              <div className="flex items-center gap-1 px-1.5 py-0.5 bg-[#090C18] border border-cyan-500/40 shrink-0">
                <span className="text-[9px] font-mono font-bold text-cyan-300">AP</span>
                {Array.from({ length: MAX_TEAM_AP }, (_, i) => i + 1).map((pip) => (
                  <span
                    key={pip}
                    className={`w-2 h-2 rotate-45 border ${
                      pip <= teamAp
                        ? 'bg-cyan-300 border-cyan-100 shadow-[0_0_6px_#22D3EE]'
                        : 'bg-slate-800 border-slate-600'
                    }`}
                  />
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-0.5 text-[10px] font-mono tabular-nums text-slate-300">
              <span className="text-emerald-300">BEST FL {save.infiniteBestFloor || 0}</span>
              <span className="text-rose-300">
                {stage.isBossStage ? 'BOSS FLOOR' : `BOSS IN ${bossFloorsLeft}`}
              </span>
              <span className="text-amber-300">PWR {teamPower.toLocaleString()}</span>
              {(() => {
                const nextLocked = getNextLockedMode(getCommanderLevel(save));
                if (!nextLocked) return null;
                return (
                  <span className="text-cyan-300 inline-flex items-center gap-0.5">
                    <Lock className="w-2.5 h-2.5 shrink-0" />
                    <span>
                      NEXT: {nextLocked.title} (LV {nextLocked.requiredLevel})
                    </span>
                  </span>
                );
              })()}
              {stage.chaosAnomaly && (
                <span className="text-violet-300 truncate max-w-[140px]" title={stage.chaosAnomaly.description}>
                  ✦ {stage.chaosAnomaly.name}
                </span>
              )}
            </div>
          </div>

          <div className="flex items-center justify-center gap-1.5">
            <button
              onClick={handleTogglePause}
              className={`min-h-[30px] min-w-[74px] px-2.5 py-1 text-[11px] font-bold pixel-btn inline-flex items-center justify-center gap-1 cursor-pointer ${
                isPaused ? 'bg-emerald-600 text-white' : 'bg-[#6D28D9] text-white'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {isPaused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
              <span>{isPaused ? 'RESUME' : 'PAUSE'}</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                setSpeedMult((s) => (s === 1 ? 2 : 1));
              }}
              className="min-h-[30px] min-w-[58px] px-2.5 py-1 text-[11px] font-bold bg-[#0284C7] hover:bg-[#0EA5E9] text-white pixel-btn inline-flex items-center justify-center gap-1 cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <FastForward className="w-3 h-3" />
              <span>{speedMult}x</span>
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                setAutoBattle((v) => !v);
              }}
              className={`min-h-[30px] min-w-[68px] px-2.5 py-1 text-[11px] font-bold pixel-btn cursor-pointer ${
                autoBattle ? 'bg-[#16A34A] text-white' : 'bg-amber-500 text-[#0B0C10]'
              }`}
              style={{ fontFamily: 'var(--font-display)' }}
            >
              {autoBattle ? 'AUTO' : 'MANUAL'}
            </button>

            <button
              onClick={() => {
                soundFx.tap();
                const restartCurrent = () => startStageBattle(stage);
                if (onTransitionToStage) {
                  onTransitionToStage(`FLOOR ${playingFloor} · ${stage.name}`, restartCurrent);
                } else {
                  restartCurrent();
                }
              }}
              aria-label="Restart Wave"
              className="min-h-[30px] min-w-[32px] px-2 bg-[#1E2336] text-slate-200 pixel-btn inline-flex items-center justify-center cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Compact Rookie Next-Step Bar */}
          {rookieRoadmap.nextStep && dismissedHintId !== rookieRoadmap.nextStep.id && (
            <div className="bg-[#0B1020]/90 border border-cyan-400/60 px-2.5 py-0.5 flex items-center gap-2 text-[10px] shadow-md max-w-[440px]">
              <HelpCircle className="w-3.5 h-3.5 text-cyan-300 shrink-0" />
              <span className="text-cyan-100 truncate">
                <strong className="text-amber-300">STEP {rookieRoadmap.nextStep.stepNumber}/5:</strong>{' '}
                {rookieRoadmap.nextStep.title}
              </span>
              <button
                type="button"
                onClick={() => {
                  soundFx.tap();
                  const target = rookieRoadmap.nextStep?.targetPanel;
                  if (target === 'SUMMON') onGoToSummon();
                  else if (target === 'TEAM') onGoToTeam();
                  else if (target === 'HEROES') onGoToHeroes?.();
                  else if (target === 'MODES') onGoToModes?.();
                  else if (onOpenGuide) onOpenGuide();
                }}
                className="px-1.5 py-0.2 bg-cyan-500/20 hover:bg-cyan-500/35 border border-cyan-400/70 text-cyan-200 font-bold shrink-0 cursor-pointer whitespace-nowrap"
              >
                {rookieRoadmap.nextStep.ctaLabel}
              </button>
              <button
                type="button"
                onClick={() => setDismissedHintId(rookieRoadmap.nextStep!.id)}
                className="text-slate-400 hover:text-white px-1 cursor-pointer leading-none"
                title="ซ่อนคำแนะนำชั่วคราว"
                aria-label="ซ่อนคำแนะนำ"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* Right: Combat Log */}
        <div className="pointer-events-auto shrink-0 flex flex-col items-end gap-1.5">
          <div className="relative">
            <button
              onClick={() => {
                soundFx.tap();
                setShowStatsDrawer((v) => !v);
              }}
              className="min-h-[30px] px-3 py-1 bg-[#181C2E]/95 text-slate-200 text-[11px] font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              <BarChart3 className="w-3.5 h-3.5 text-sky-300" />
              <span>LOG</span>
            </button>
            {showStatsDrawer && (
              <div className="absolute right-0 mt-1.5 w-68 sm:w-80 bg-[#121424]/95 pixel-frame p-3 z-50">
                <div className="text-xs font-bold text-amber-300 mb-1.5">Combat Log</div>
                <div className="max-h-44 overflow-y-auto space-y-1 text-[11px] font-mono">
                  {logs.map((line, i) => (
                    <div key={i} className={i === 0 ? 'text-amber-200' : 'text-slate-400'}>
                      {line}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* DRAMATIC SKILL CUT-IN BANNER (Scoped right of Left Dock & compact height) */}
      {cutIn && (
        <div className="pointer-events-none absolute top-[128px] left-[66px] right-3 z-30 animate-cutin">
          <div
            className={`relative border-2 ${
              cutIn.isUltimate
                ? 'border-amber-300 bg-gradient-to-r from-[#7F1D1D]/92 via-[#B91C1C]/88 to-[#451A03]/92'
                : 'border-amber-200 bg-gradient-to-r from-[#2563EB]/90 via-[#3B82F6]/86 to-[#1E3A8A]/90'
            } px-4 sm:px-6 py-1.5 flex items-center gap-3.5 shadow-2xl`}
          >
            <div className="-my-3 shrink-0 drop-shadow-[0_3px_0_#090A0F]">
              <PixelSprite
                character={cutIn.char}
                mode="BATTLE"
                anim={cutIn.isUltimate ? 'FINISHER' : 'SLASH'}
                size={76}
                formMode={cutIn.formMode || 'BASE'}
                customImageUrl={cutIn.customImageUrl}
              />
            </div>
            <div className="min-w-0">
              <h2
                className="text-sm sm:text-xl font-bold text-white tracking-wider truncate drop-shadow-[0_2px_0_#090A0F]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                {cutIn.skillName}
              </h2>
              <p className="text-[11px] sm:text-xs font-mono text-amber-100 truncate drop-shadow-[0_1px_0_#090A0F]">
                {cutIn.subtitle}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* CENTER COMBAT FLOOR */}
      <div className="relative z-10 min-h-0 flex-1 flex items-end justify-between pl-[66px] pr-4 pt-2 pb-12">
        {/* Arena Beam / Slash Projectile FX */}
        {beamFx && <ArenaBeamFx key={beamFx.id} direction={beamFx.direction} tone={beamFx.tone} />}
        {arenaAttackFx && (
          <ArenaAttackTravelVfx
            key={arenaAttackFx.id}
            kind={arenaAttackFx.kind}
            palette={arenaAttackFx.palette}
            direction={arenaAttackFx.direction}
          />
        )}
        {/* Left: Player 3 Riders */}
        <div className="flex flex-row items-end justify-center gap-2 sm:gap-4 w-1/2">
          {heroesList.length === 0 ? (
            <div className="w-full max-w-sm bg-[#121526]/95 pixel-frame-gold p-4 sm:p-5 text-center space-y-3 shadow-2xl">
              {unlockedCount === 0 ? (
                <>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-amber-500/20 border border-amber-400 text-[10px] font-mono font-bold text-amber-300">
                    TUTORIAL · STEP 1/2
                  </div>
                  <h2
                    className="text-sm sm:text-base font-bold text-[#F1EDE4]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    ยังไม่มี RIDER ในทีม!
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    ใช้ <strong className="text-amber-300 font-mono">1,800 Gems</strong> เริ่มต้นไปสุ่มกาชาเพื่อปลดล็อก Rider กลุ่มแรกของคุณก่อนออกรบ
                  </p>
                  <button
                    onClick={() => {
                      soundFx.tap();
                      onGoToSummon();
                    }}
                    className="w-full min-h-[46px] px-4 py-2 bg-amber-500 hover:bg-amber-400 text-[#0B0C10] text-xs sm:text-sm font-bold pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>ไปสุ่มกาชา (SUMMON 10x)</span>
                  </button>
                </>
              ) : (
                <>
                  <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-emerald-500/20 border border-emerald-400 text-[10px] font-mono font-bold text-emerald-300">
                    TUTORIAL · STEP 2/2
                  </div>
                  <h2
                    className="text-sm sm:text-base font-bold text-[#F1EDE4]"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    จัดทีม RIDER ({unlockedCount} ตัวพร้อมใช้)
                  </h2>
                  <p className="text-xs text-slate-300 leading-relaxed">
                    นำ Rider ที่สุ่มได้เข้าทีมสูงสุด 3 ตัว เพื่อเริ่มการต่อสู้ Infinite Floor {playingFloor}
                  </p>
                  <div className="flex flex-col gap-2">
                    <button
                      onClick={() => {
                        soundFx.buff();
                        onAutoAssignTeam();
                      }}
                      className="w-full min-h-[44px] px-4 py-2 bg-emerald-500 hover:bg-emerald-400 text-[#090A0F] text-xs font-bold pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Swords className="w-4 h-4" />
                      <span>จัดทีมอัตโนมัติ & เริ่มสู้ทันที</span>
                    </button>
                    <button
                      onClick={() => {
                        soundFx.tap();
                        onGoToTeam();
                      }}
                      className="w-full min-h-[42px] px-4 py-2 bg-[#232942] hover:bg-[#2F3758] text-amber-300 text-xs font-bold pixel-btn inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Users className="w-4 h-4" />
                      <span>จัดทีมเอง (TEAM)</span>
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : (
            heroesList.map((hero) => {
              const isDead = hero.hp <= 0;
              const isActive = hero.uid === activeUid && battleState === 'FIGHTING';
              const hpPct = Math.max(0, Math.round((hero.hp / hero.maxHp) * 100));
              const unitPopups = popups.filter((p) => p.unitUid === hero.uid);
              const unitVfx = vfxList.filter((v) => v.unitUid === hero.uid);
              const visualBuffs = resolveUnitVisualBuffs(hero);
              const buffBursts = extractBuffBurstsFromPopups(unitPopups, hero.charDef);

              const motionClass =
                hero.anim === 'RUN' || hero.anim === 'DASH'
                  ? 'animate-hero-dash z-20'
                  : hero.anim === 'ATTACK'
                    ? 'animate-hero-attack z-20'
                    : hero.anim === 'SLASH'
                      ? 'animate-hero-slash z-20'
                      : hero.anim === 'SKILL'
                        ? 'animate-skill-leap z-20'
                        : hero.anim === 'FINISHER'
                          ? 'animate-hero-finisher z-30'
                          : hero.anim === 'DAMAGE'
                            ? 'animate-hit-shake'
                            : '';

              return (
                <div
                  key={hero.uid}
                  className={`relative flex flex-col items-center transition-opacity ${motionClass} ${
                    isDead ? 'opacity-25 grayscale' : ''
                  }`}
                >
                  {unitPopups.map((pop) => (
                    <div
                      key={pop.id}
                      className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-sm sm:text-base whitespace-nowrap drop-shadow-[0_2px_0_#090A0F] ${
                        pop.tone === 'crit'
                          ? 'text-amber-300 text-base sm:text-lg'
                          : pop.tone === 'heal'
                            ? 'text-emerald-300'
                            : pop.tone === 'buff'
                              ? 'text-sky-300'
                              : 'text-rose-400'
                      }`}
                    >
                      {pop.text}
                    </div>
                  ))}

                  {/* VFX Burst Overlay */}
                  {unitVfx.map((v) => (
                    <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                      <PixelImpactVfx kind={v.kind} />
                    </div>
                  ))}
                  {attackPhaseFx
                    .filter((fx) => fx.unitUid === hero.uid)
                    .map((fx) => (
                      <UnitAttackPhaseVfx
                        key={fx.id}
                        kind={fx.kind}
                        palette={fx.palette}
                        mode={fx.mode}
                        flipX={fx.flipX}
                      />
                    ))}

                  {/* Overhead Mini HP & Shield Barrier Bar (Clean HSR-style) */}
                  <div className="w-20 sm:w-24 bg-[#090A0F] border border-black p-0.5 mb-1 space-y-0.5">
                    <div className="h-1.5 sm:h-2 bg-[#1D2230] relative">
                      <div
                        className="h-full bg-emerald-500 transition-all duration-200"
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                    {hero.shieldHp > 0 && (
                      <div className="h-1 bg-[#0C1D33]" title={`Shield: ${hero.shieldHp}`}>
                        <div
                          className="h-full bg-sky-400 transition-all duration-200"
                          style={{
                            width: `${Math.min(100, Math.round((hero.shieldHp / Math.max(1, hero.maxShieldHp || hero.maxHp * 0.3)) * 100))}%`,
                          }}
                        />
                      </div>
                    )}
                  </div>

                  <div className={isActive ? 'drop-shadow-[0_0_16px_rgba(251,191,36,0.9)]' : ''}>
                    {isActive && (
                      <div className="text-center text-[9px] font-mono font-bold text-amber-300 animate-bounce leading-none mb-0.5">
                        ▼ ACT
                      </div>
                    )}
                    <UnitBuffVfxOverlay
                      activeIds={visualBuffs.activeIds}
                      auraId={visualBuffs.auraId}
                      passiveId={visualBuffs.passiveId}
                      burstEvents={buffBursts}
                      alive={!isDead}
                    >
                      <span className="battle-sprite-unit inline-flex">
                        <PixelSprite
                          character={hero.charDef}
                          mode="BATTLE"
                          anim={hero.anim}
                          size={104}
                          formMode={hero.formMode || 'BASE'}
                          customImageUrl={hero.customImageUrl}
                        />
                      </span>
                    </UnitBuffVfxOverlay>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {/* Right: Enemies / Boss */}
        <div className="flex flex-row items-end justify-center gap-2 sm:gap-5 w-1/2">
          {enemiesList.map((enemy) => {
            const isDead = enemy.hp <= 0;
            const isActive = enemy.uid === activeUid && battleState === 'FIGHTING';
            const hpPct = Math.max(0, Math.round((enemy.hp / enemy.maxHp) * 100));
            const unitPopups = popups.filter((p) => p.unitUid === enemy.uid);
            const unitVfx = vfxList.filter((v) => v.unitUid === enemy.uid);
            const enemyVisualBuffs = resolveUnitVisualBuffs(enemy);
            const enemyBuffBursts = extractBuffBurstsFromPopups(unitPopups, enemy.charDef);

            const motionClass =
              enemy.anim === 'ATTACK' || enemy.anim === 'SKILL'
                ? 'animate-enemy-attack z-20'
                : enemy.anim === 'DAMAGE'
                  ? 'animate-hit-shake'
                  : '';

            const unitExplosions = battleExplosions.filter((e) => e.unitUid === enemy.uid);

            return (
              <div
                key={enemy.uid}
                className={`relative flex flex-col items-center transition-opacity ${motionClass}`}
              >
                {unitPopups.map((pop) => (
                  <div
                    key={pop.id}
                    className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-sm sm:text-base whitespace-nowrap drop-shadow-[0_2px_0_#090A0F] ${
                      pop.tone === 'crit' ? 'text-amber-300 text-base sm:text-lg' : 'text-white'
                    }`}
                  >
                    {pop.text}
                  </div>
                ))}

                {unitVfx.map((v) => (
                  <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                    <PixelImpactVfx kind={v.kind} />
                  </div>
                ))}
                {attackPhaseFx
                  .filter((fx) => fx.unitUid === enemy.uid)
                  .map((fx) => (
                    <UnitAttackPhaseVfx
                      key={fx.id}
                      kind={fx.kind}
                      palette={fx.palette}
                      mode={fx.mode}
                      flipX={fx.flipX}
                      sizeClassName={enemy.enemyDef?.isBoss ? 'w-[195%] h-[195%]' : 'w-[185%] h-[185%]'}
                    />
                  ))}

                {unitExplosions.map((exp) => (
                  <div key={exp.id} className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
                    <PixelExplosionEffect
                      compact
                      hideLabel
                      isMuteki={exp.variant === 'MUTEKI'}
                      isZeztz={exp.variant === 'ZEZTZ'}
                      accentPrimary={
                        exp.accentPrimary ||
                        (exp.variant === 'ZEZTZ'
                          ? '#EF4444'
                          : exp.variant === 'MUTEKI'
                            ? '#FACC15'
                            : '#EC4899')
                      }
                      accentSecondary={
                        exp.accentSecondary ||
                        (exp.variant === 'ZEZTZ'
                          ? '#2DD4BF'
                          : exp.variant === 'MUTEKI'
                            ? '#EC4899'
                            : '#22D3EE')
                      }
                    />
                  </div>
                ))}

                <div className={`flex flex-col items-center ${isDead ? 'opacity-20 grayscale' : ''}`}>
                  <div className="w-20 sm:w-28 bg-[#090A0F] border border-black p-0.5 mb-0.5">
                    <div className="h-1.5 sm:h-2 bg-[#2B1720]">
                      <div
                        className="h-full bg-rose-500 transition-all duration-200"
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-rose-200 drop-shadow-[0_1px_0_#000] truncate max-w-[110px]">
                    {enemy.enemyDef?.isBoss ? 'BOSS ' : ''}
                    {enemy.name}
                  </div>
                  {enemy.defDebuffTurns > 0 && (
                    <div className="text-[9px] font-mono font-bold text-cyan-300 drop-shadow-[0_1px_0_#000]">
                      DEF-{enemy.defDebuffPercent}%
                    </div>
                  )}

                  <div className={isActive ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.9)]' : ''}>
                    {isActive && (
                      <div className="text-center text-[9px] font-mono font-bold text-rose-300 animate-bounce leading-none mb-0.5">
                        ▼ ACT
                      </div>
                    )}
                    <UnitBuffVfxOverlay
                      activeIds={enemyVisualBuffs.activeIds}
                      auraId={null}
                      passiveId={null}
                      burstEvents={enemyBuffBursts}
                      alive={!isDead}
                      scaleClassName={enemy.enemyDef?.isBoss ? 'w-[148%] h-[148%]' : 'w-[154%] h-[154%]'}
                    >
                      <span className={enemy.enemyDef?.isBoss ? 'battle-sprite-boss inline-flex' : 'battle-sprite-unit inline-flex'}>
                        <PixelSprite
                          enemy={enemy.enemyDef}
                          anim={enemy.anim}
                          size={enemy.enemyDef?.isBoss ? 116 : 92}
                        />
                      </span>
                    </UnitBuffVfxOverlay>
                  </div>
                </div>
              </div>
            );
          })}
        </div>

      {/* CZN TACTICAL CARD HAND (Floating over top of Combat Floor when AUTO is OFF) */}
      {battleState === 'FIGHTING' && waitingHero && !autoBattle && waitingHero.charDef && (() => {
        const waitingFormDef = getRiderFormDef(waitingHero.charDef.id);
        const canHenshin = Boolean(waitingFormDef && save.heroes[waitingHero.charDef.id]?.formUnlocked);
        const isFinal = waitingHero.formMode === 'FINAL' && Boolean(waitingFormDef);
        const waitingSkills = getEffectiveSkills(waitingHero.charDef, isFinal ? 'FINAL' : 'BASE');
        const activeSkillLabel =
          isFinal && waitingFormDef ? waitingFormDef.enhancedSkillName : waitingSkills.activeSkill.name;
        const ultimateSkillLabel =
          isFinal && waitingFormDef ? waitingFormDef.enhancedUltimateName : waitingSkills.ultimateSkill.name;
        const activeApCost = getActiveSkillApCost(waitingSkills.activeSkill);
        const basicApGain = getBasicSkillApGain(waitingSkills.basicSkill);
        const isSilenced = waitingHero.silenceTurns > 0;

        return (
        <div className="absolute top-1 left-[66px] right-3 z-30 mx-auto max-w-2xl bg-[#0D1120]/95 border border-[#D9B675]/75 shadow-[0_8px_28px_rgba(0,0,0,0.9)] p-2">
          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] sm:text-xs mb-1.5 pb-1 border-b border-white/10">
            <div className="flex items-center gap-2">
              <span className="px-1.5 py-0.5 bg-[#D9B675] text-[#090B14] font-mono font-bold text-[10px]">
                TACTICAL HAND
              </span>
              <span className="font-bold text-[#FDE68A]">{waitingHero.name}</span>
              {canHenshin && (
                <button
                  onClick={() => handleToggleBattleForm(waitingHero.uid)}
                  className={`px-2 py-0.5 text-[10px] font-mono font-bold border inline-flex items-center gap-1 cursor-pointer transition-colors ${
                    isFinal
                      ? 'bg-amber-500/20 border-amber-400 text-amber-200 hover:bg-amber-500/30'
                      : 'bg-fuchsia-600/30 border-fuchsia-400 text-fuchsia-200 hover:bg-fuchsia-600/45'
                  }`}
                >
                  <Sparkles className="w-3 h-3" />
                  <span>{isFinal ? 'กลับร่างปกติ (0 AP)' : 'เปลี่ยนร่าง FINAL (0 AP)'}</span>
                </button>
              )}
            </div>
            <div className="flex items-center gap-3 text-[11px] font-mono tabular-nums">
              <span className="text-cyan-300">AP {teamAp}/{MAX_TEAM_AP}</span>
              <span className="text-sky-300">Energy {waitingHero.energy}/100</span>
              <span className={waitingHero.stress >= 75 ? 'text-rose-400 font-bold' : 'text-violet-300'}>
                Stress {waitingHero.stress}%
              </span>
            </div>
          </div>

          <div className="grid grid-cols-4 gap-2">
            {/* Card 1: Basic (+1 AP) */}
            <button
              onClick={() => handleManualAction('BASIC')}
              className="group bg-[#161C33] hover:bg-[#1E2642] border border-slate-500/60 hover:border-cyan-400 p-2 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[68px]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                  +{basicApGain} AP
                </span>
                <Swords className="w-3.5 h-3.5 text-slate-300 group-hover:text-cyan-300" />
              </div>
              <div className="mt-1">
                <div className="text-xs font-bold text-[#F3EFE6] truncate">
                  {waitingSkills.basicSkill.name}
                </div>
                <div className="text-[10px] font-mono text-slate-400">
                  +{waitingSkills.basicSkill.energyGain ?? 25} Energy · Basic
                </div>
              </div>
            </button>

            {/* Card 2: Active Skill (1–2 AP) */}
            <button
              disabled={waitingHero.skillCooldown > 0 || teamAp < activeApCost || isSilenced}
              onClick={() => handleManualAction('ACTIVE')}
              className="group bg-[#142038] hover:bg-[#1A2D4F] disabled:opacity-40 border border-sky-500/60 hover:border-sky-300 p-2 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[68px]"
            >
              <div className="flex items-center justify-between gap-1">
                <span
                  className={`text-[9px] font-mono font-bold px-1.5 py-0.5 border ${
                    activeApCost >= 2
                      ? 'bg-amber-500/25 text-amber-200 border-amber-400/60'
                      : 'bg-sky-500/20 text-sky-300 border-sky-400/50'
                  }`}
                >
                  {activeApCost} AP
                </span>
                <Shield className="w-3.5 h-3.5 text-sky-300" />
              </div>
              <div className="mt-1">
                <div className="text-xs font-bold text-white truncate">
                  {isSilenced
                    ? 'Silenced'
                    : waitingHero.skillCooldown > 0
                      ? `CD ${waitingHero.skillCooldown}T`
                      : teamAp < activeApCost
                        ? 'Low AP'
                        : activeSkillLabel}
                </div>
                <div className="text-[10px] font-mono text-sky-200/80">
                  +{waitingSkills.activeSkill.energyGain ?? 35} Energy
                  {waitingSkills.activeSkill.stressDelta
                    ? ` · +${waitingSkills.activeSkill.stressDelta}% Stress`
                    : ' · Skill'}
                </div>
              </div>
            </button>

            {/* Card 3: Chaos Calm (-1 AP, -35% Stress) */}
            <button
              disabled={teamAp < 1}
              onClick={() => handleManualAction('GUARD')}
              className="group bg-[#1D1536] hover:bg-[#2A1D4D] disabled:opacity-40 border border-violet-500/70 hover:border-violet-300 p-2 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[68px]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 bg-violet-500/25 text-violet-200 border border-violet-400/50">
                  1 AP
                </span>
                <Brain className="w-3.5 h-3.5 text-violet-300" />
              </div>
              <div className="mt-1">
                <div className="text-xs font-bold text-violet-100 truncate">
                  {waitingSkills.calmSkill?.name || 'Chaos Calm'}
                </div>
                <div className="text-[10px] font-mono text-violet-300">-35% Stress · DEF+25%</div>
              </div>
            </button>

            {/* Card 4: Ego Ultimate (0 AP, 100 Energy) */}
            <button
              disabled={waitingHero.energy < 100 || isSilenced}
              onClick={() => handleManualAction('ULTIMATE')}
              className="group bg-[#2A1C12] hover:bg-[#3B2614] disabled:opacity-40 border border-[#D9B675] p-2 text-left transition-all cursor-pointer flex flex-col justify-between min-h-[68px]"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 bg-amber-400 text-[#0B0D18]">
                  {(waitingSkills.ultimateSkill.apDelta ?? 0) > 0
                    ? `+${waitingSkills.ultimateSkill.apDelta} AP · EGO`
                    : '0 AP · EGO'}
                </span>
                <Zap className="w-3.5 h-3.5 text-amber-300" />
              </div>
              <div className="mt-1">
                <div className="text-xs font-bold text-[#FDE68A] truncate">
                  {ultimateSkillLabel}
                </div>
                <div className="text-[10px] font-mono text-amber-200/80">
                  {waitingHero.energy >= 100 ? 'READY BURST!' : `Energy ${waitingHero.energy}/100`}
                </div>
              </div>
            </button>
          </div>
        </div>
        );
      })()}
      </div>

      {/* BOTTOM PARTY DECK + MORE MENU BUTTON */}
      <div className="relative z-20 pl-[66px] pr-3 pb-2 pt-1 flex items-stretch gap-2">
        <div className="flex-1 grid grid-cols-3 gap-1.5 sm:gap-2">
          {heroesList.map((hero) => {
            const hpPct = Math.max(0, Math.round((hero.hp / hero.maxHp) * 100));
            const prog = hero.charDef ? save.heroes[hero.charDef.id] : null;
            const isTurn = hero.uid === activeUid && battleState === 'FIGHTING';
            const teamAuraIds = computeTeamAuraSummary(
              heroesList.filter((h) => h.hp > 0)
            ).auraIds;
            const heroBuffs = buildUnitActiveBuffBadges({
              charDef: hero.charDef,
              formMode: hero.formMode,
              atkBuffPct: hero.atkBuffPercent,
              atkBuffTurns: hero.atkBuffTurns,
              defBuffPct: hero.defBuffPercent,
              defBuffTurns: hero.defBuffTurns,
              spdBuffPct: hero.spdBuffPct,
              spdBuffTurns: hero.spdBuffTurns,
              critBuffPct: hero.critBuffPct,
              critBuffTurns: hero.critBuffTurns,
              shieldHp: hero.shieldHp,
              regenPct: hero.regenPct,
              regenTurns: hero.regenTurns,
              energyRegenAmt: hero.energyRegenAmt,
              energyRegenTurns: hero.energyRegenTurns,
              immunityTurns: hero.immunityTurns,
              invincibleTurns: hero.invincibleTurns,
              reviveUsed: hero.reviveUsed,
              teamAuraIds,
              dmgCutPct: hero.dmgCutPct,
              dmgCutTurns: hero.dmgCutTurns,
              reflectPct: hero.reflectPct,
              reflectTurns: hero.reflectTurns,
              tauntTurns: hero.tauntTurns,
              counterTurns: hero.counterTurns,
              gaugeGuard: hero.gaugeGuard,
              extraLife: hero.extraLife,
              stackCount: hero.stackCount,
            });

            return (
              <div
                key={hero.uid}
                role="button"
                tabIndex={0}
                onClick={() => {
                  soundFx.tap();
                  setInspectBuffTarget({ uid: hero.uid });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    soundFx.tap();
                    setInspectBuffTarget({ uid: hero.uid });
                  }
                }}
                title="กดเพื่อดูรายละเอียดบัฟและสถานะของตัวละคร"
                className={`bg-[#111526]/95 border cursor-pointer transition-colors hover:border-cyan-400/75 ${
                  hero.epiphanyTurns > 0
                    ? 'border-violet-400 shadow-[0_0_12px_rgba(167,139,250,0.45)]'
                    : isTurn
                      ? 'border-[#FDE68A] shadow-[0_0_10px_rgba(253,230,138,0.4)]'
                      : 'border-[#2E3859]'
                } p-1.5 sm:p-2 flex items-center gap-2`}
              >
                <div className="hidden sm:flex shrink-0 w-12 h-14 bg-[#090C16] border border-white/10 items-center justify-center overflow-hidden">
                  <PixelSprite
                    character={hero.charDef}
                    mode="FULL_BODY"
                    anim={hero.anim}
                    size={52}
                    formMode={hero.formMode || 'BASE'}
                    customImageUrl={prog?.customFullBodyImage}
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
                    <span className="font-bold text-[#F1EDE4] truncate uppercase">{hero.name}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      {hero.invincibleTurns > 0 && (
                        <span className="px-1 bg-amber-400 text-[#090A0F] text-[9px] font-mono font-black">
                          MUTEKI
                        </span>
                      )}
                      {hero.epiphanyTurns > 0 && (
                        <span className="px-1 bg-violet-600/80 text-white text-[9px] font-mono font-bold">
                          EPIPH
                        </span>
                      )}
                      {hero.breakdownTurns > 0 && (
                        <span className="px-1 bg-rose-600/80 text-white text-[9px] font-mono font-bold">
                          BRK
                        </span>
                      )}
                      <span className="font-mono text-[#D9B675]">LV{prog?.level || 1}</span>
                    </div>
                  </div>
                  <div className="hidden sm:flex items-center justify-between text-[9px] font-mono text-slate-300">
                    <span>
                      {hero.charDef?.rarity} · {hero.charDef?.element}
                    </span>
                    <span className={hero.stress >= 75 ? 'text-rose-400 font-bold' : 'text-violet-300'}>
                      STR {hero.stress}%
                    </span>
                  </div>
                  <div className="relative h-3 bg-[#080A12] border border-white/10 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${hpPct}%` }}
                    />
                    {hero.shieldHp > 0 && (
                      <div
                        className="absolute inset-y-0 left-0 bg-sky-400/55 border-r border-sky-200 pointer-events-none transition-all duration-200"
                        style={{
                          width: `${Math.min(100, Math.round((hero.shieldHp / Math.max(1, hero.maxHp)) * 100))}%`,
                        }}
                      />
                    )}
                    <span className="absolute inset-0 flex items-center justify-center text-[9px] font-mono tabular-nums font-bold text-white drop-shadow-[0_1px_1px_#000]">
                      {hero.hp} / {hero.maxHp}
                      {hero.shieldHp > 0 ? ` (+${hero.shieldHp})` : ''}
                    </span>
                  </div>
                  {/* Energy + Chaos Stress Mini Gauges */}
                  <div className="grid grid-cols-2 gap-1">
                    <div className="h-1.5 bg-[#080A12] border border-white/10 overflow-hidden" title="Ego Energy">
                      <div
                        className={`h-full transition-all duration-200 ${
                          hero.energy >= 100 ? 'bg-amber-400' : 'bg-sky-400'
                        }`}
                        style={{ width: `${hero.energy}%` }}
                      />
                    </div>
                    <div className="h-1.5 bg-[#080A12] border border-white/10 overflow-hidden" title="Chaos Stress">
                      <div
                        className={`h-full transition-all duration-200 ${
                          hero.stress >= 80
                            ? 'bg-rose-500'
                            : hero.stress >= 45
                              ? 'bg-fuchsia-500'
                              : 'bg-violet-500'
                        }`}
                        style={{ width: `${hero.stress}%` }}
                      />
                    </div>
                  </div>
                  {/* HSR-Style Compact Buff Icon Row */}
                  <BattleBuffStrip
                    buffs={heroBuffs}
                    maxVisible={6}
                    onInspect={(buffId) => {
                      soundFx.tap();
                      setInspectBuffTarget({ uid: hero.uid, focusBuffId: buffId });
                    }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        <button
          onClick={() => {
            soundFx.tap();
            onOpenMore();
          }}
          className="relative w-16 sm:w-24 md:w-28 bg-gradient-to-b from-[#3B82F6] to-[#1D4ED8] hover:from-[#60A5FA] hover:to-[#2563EB] text-white pixel-btn px-1.5 sm:px-2 py-1.5 flex flex-col items-center justify-center gap-0.5 cursor-pointer shrink-0"
        >
          <span className="absolute -top-2 -right-1 px-1 py-0.2 bg-gradient-to-r from-amber-500 to-rose-600 border border-amber-300 text-[9px] font-bold text-white rounded shadow-sm animate-pulse">
            EVENT
          </span>
          <span className="text-[9px] font-mono font-bold bg-[#0B0C10]/85 text-sky-200 px-1.5 py-0.5 leading-none">
            MENU
          </span>
          <MoreHorizontal className="w-4 h-4 sm:w-5 sm:h-5 text-white" />
          <span
            className="text-[10px] sm:text-xs font-bold tracking-wide"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            MORE
          </span>
        </button>
      </div>

      {/* LEVEL COMPLETE / INFINITE RUN RESULTS SCREEN */}
      {resultSummary && (
        <StageResultsScreen
          summary={resultSummary}
          nextStage={nextStage}
          teamPower={teamPower}
          autoNextEnabled={autoNextEnabled}
          autoAdvanceSec={autoAdvanceSec}
          onNextStage={() => {
            soundFx.tap();
            setAutoAdvanceSec(null);
            const goNext = () => setPlayingFloor((f) => f + 1);
            if (onTransitionToStage) {
              onTransitionToStage(`FLOOR ${playingFloor + 1} · ${nextStage.name}`, goNext);
            } else {
              goNext();
            }
          }}
          onRestartFloorOne={() => {
            soundFx.tap();
            setAutoAdvanceSec(null);
            const floorOneStage = buildInfiniteStage(1);
            const goFloorOne = () => {
              setPlayingFloor(1);
              if (playingFloor === 1) {
                startStageBattle(floorOneStage);
              }
            };
            if (onTransitionToStage) {
              onTransitionToStage(`FLOOR 1 · ${floorOneStage.name}`, goFloorOne);
            } else {
              goFloorOne();
            }
          }}
          onGoToTeam={() => {
            soundFx.tap();
            setAutoAdvanceSec(null);
            onGoToTeam();
          }}
          onGoToHeroes={
            onGoToHeroes
              ? () => {
                  soundFx.tap();
                  setAutoAdvanceSec(null);
                  onGoToHeroes();
                }
              : undefined
          }
          onToggleAutoNext={() => {
            soundFx.tap();
            setAutoNextEnabled((prev) => {
              const next = !prev;
              if (!next) {
                setAutoAdvanceSec(null);
              } else {
                setAutoAdvanceSec(resultSummary.outcome === 'VICTORY' ? 3 : 5);
              }
              return next;
            });
          }}
          onCancelAutoAdvance={() => {
            soundFx.tap();
            setAutoAdvanceSec(null);
          }}
        />
      )}
      {ultimateCutscene && (
        <UltimateCutscene
          character={ultimateCutscene.charDef}
          formMode={ultimateCutscene.formMode}
          customImageUrl={ultimateCutscene.customImageUrl}
          skillName={ultimateCutscene.skillName}
          speedMultiplier={speedMult}
          targetEnemies={ultimateCutscene.targetEnemies}
          allowAudio={ultimateCutscene.allowAudio}
          onComplete={ultimateCutscene.onDone}
        />
      )}
      {inspectBuffTarget && (() => {
        const inspectedUnit = heroesList.find((h) => h.uid === inspectBuffTarget.uid);
        if (!inspectedUnit) return null;
        const prog = inspectedUnit.charDef ? save.heroes[inspectedUnit.charDef.id] : null;
        const teamAuraIds = computeTeamAuraSummary(heroesList.filter((h) => h.hp > 0)).auraIds;
        const modalTarget: HeroBuffInspectorTarget = {
          name: inspectedUnit.name,
          role: inspectedUnit.charDef?.role,
          element: inspectedUnit.charDef?.element,
          level: prog?.level,
          hp: inspectedUnit.hp,
          maxHp: inspectedUnit.maxHp,
          shieldHp: inspectedUnit.shieldHp,
          energy: inspectedUnit.energy,
          stress: inspectedUnit.stress,
          atk: inspectedUnit.atk,
          def: inspectedUnit.def,
          spd: inspectedUnit.spd,
          epiphanyTurns: inspectedUnit.epiphanyTurns,
          breakdownTurns: inspectedUnit.breakdownTurns,
          defDebuffPercent: inspectedUnit.defDebuffPercent,
          defDebuffTurns: inspectedUnit.defDebuffTurns,
          focusBuffId: inspectBuffTarget.focusBuffId,
          buffs: buildUnitActiveBuffBadges({
            charDef: inspectedUnit.charDef,
            formMode: inspectedUnit.formMode,
            atkBuffPct: inspectedUnit.atkBuffPercent,
            atkBuffTurns: inspectedUnit.atkBuffTurns,
            defBuffPct: inspectedUnit.defBuffPercent,
            defBuffTurns: inspectedUnit.defBuffTurns,
            spdBuffPct: inspectedUnit.spdBuffPct,
            spdBuffTurns: inspectedUnit.spdBuffTurns,
            critBuffPct: inspectedUnit.critBuffPct,
            critBuffTurns: inspectedUnit.critBuffTurns,
            shieldHp: inspectedUnit.shieldHp,
            regenPct: inspectedUnit.regenPct,
            regenTurns: inspectedUnit.regenTurns,
            energyRegenAmt: inspectedUnit.energyRegenAmt,
            energyRegenTurns: inspectedUnit.energyRegenTurns,
            immunityTurns: inspectedUnit.immunityTurns,
            invincibleTurns: inspectedUnit.invincibleTurns,
            reviveUsed: inspectedUnit.reviveUsed,
            teamAuraIds,
            dmgCutPct: inspectedUnit.dmgCutPct,
            dmgCutTurns: inspectedUnit.dmgCutTurns,
            reflectPct: inspectedUnit.reflectPct,
            reflectTurns: inspectedUnit.reflectTurns,
            tauntTurns: inspectedUnit.tauntTurns,
            counterTurns: inspectedUnit.counterTurns,
            gaugeGuard: inspectedUnit.gaugeGuard,
            extraLife: inspectedUnit.extraLife,
            stackCount: inspectedUnit.stackCount,
          }),
        };
        return (
          <HeroBuffDetailModal
            key={`${inspectedUnit.uid}-${inspectBuffTarget.focusBuffId || 'all'}`}
            target={modalTarget}
            onClose={() => setInspectBuffTarget(null)}
          />
        );
      })()}
    </div>
  );
};
