import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Crown, FastForward, Pause, Play, Shield, Skull, Sparkles, Star, Swords, Trophy, X, Zap } from 'lucide-react';
import { CHARACTER_MAP } from '../data/characters';
import { getDisplayRiderName, getEffectiveSkills, getRiderFormDef } from '../data/riderForms';
import {
  AnimState,
  CharacterDefinition,
  DimensionBlessing,
  ElementType,
  EnemyDefinition,
  PlayerSaveState,
  RiderFormMode,
} from '../types/game';
import { computeHeroStats, getResearchBonusPct } from '../utils/gameLogic';
import { soundFx } from '../utils/soundFx';
import { ArenaBeamFx, ArenaBeamFxProps, PixelImpactVfx, PixelSprite, VfxKind } from './PixelSprite';
import { hasCinematicUltimate, UltimateCutscene } from './UltimateCutscene';
import { PixelExplosionEffect, UltimateTargetEnemy } from './CutsceneEffects';

export interface RivalRiderEnemy {
  uid: string;
  charDef: CharacterDefinition;
  hp: number;
  atk: number;
  def: number;
  spd: number;
}

export interface ModeBattleConfig {
  modeTitle: string;
  stageTitle: string;
  subtitle?: string;
  backgroundImage: string;
  enemies?: EnemyDefinition[];
  rivalRiders?: RivalRiderEnemy[];
  blessings?: DimensionBlessing[];
  initialHpRatio?: number;
  startEnergyBonus?: number;
  stressMult?: number;
  heroAtkModPct?: number;
  heroDefModPct?: number;
  maxWaves?: number; // max rounds for Raid (e.g. 12)
  isRaid?: boolean;
  onFinish: (result: {
    outcome: 'VICTORY' | 'DEFEAT';
    damageDealt: number;
    remainingHpRatio: number;
    turnsUsed: number;
  }) => void;
  onCancel: () => void;
}

interface CombatUnit {
  uid: string;
  side: 'HERO' | 'ENEMY';
  name: string;
  charDef?: CharacterDefinition;
  enemyDef?: EnemyDefinition;
  formMode?: RiderFormMode;
  isRivalRider?: boolean;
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
  skillCooldown: number;
  defBuffPct: number;
  defBuffTurns: number;
  defDebuffPct: number;
  defDebuffTurns: number;
  atkBuffPct: number;
  atkBuffTurns: number;
  invincibleTurns: number;
  anim: AnimState;
}

interface PopupMsg {
  id: string;
  uid: string;
  text: string;
  tone: 'damage' | 'crit' | 'heal' | 'buff';
}

interface VfxMsg {
  id: string;
  uid: string;
  kind: VfxKind;
}

interface ActiveBeam {
  id: string;
  direction: 'HERO_TO_ENEMY' | 'ENEMY_TO_HERO';
  tone: ArenaBeamFxProps['tone'];
}

function getElementVfxKind(element?: ElementType, isCrit = false): VfxKind {
  if (isCrit) return 'CRIT_BURST';
  if (element === 'Fire') return 'FLAME';
  if (element === 'Shadow') return 'VOID';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'LIGHTNING';
  return 'SLASH';
}

function getElementBeamTone(element?: ElementType): ArenaBeamFxProps['tone'] {
  if (element === 'Fire') return 'crimson';
  if (element === 'Shadow') return 'violet';
  if (element === 'Lightning' || element === 'Water' || element === 'Wind') return 'cyan';
  return 'amber';
}

function getModeElementalAdvantage(attacker?: ElementType, defender?: ElementType): number {
  if (!attacker || !defender) return 1.0;
  if (attacker === 'Fire' && defender === 'Wind') return 1.2;
  if (attacker === 'Wind' && defender === 'Earth') return 1.2;
  if (attacker === 'Earth' && defender === 'Lightning') return 1.2;
  if (attacker === 'Lightning' && defender === 'Water') return 1.2;
  if (attacker === 'Water' && defender === 'Fire') return 1.2;
  if ((attacker === 'Light' && defender === 'Shadow') || (attacker === 'Shadow' && defender === 'Light')) return 1.2;
  if (attacker === 'Steel' && defender === 'Physical') return 1.2;
  return 1.0;
}

type ActionKind = 'BASIC' | 'ACTIVE' | 'ULTIMATE' | 'GUARD';

export const ModeBattleModal: React.FC<{
  save: PlayerSaveState;
  config: ModeBattleConfig;
}> = ({ save, config }) => {
  const [autoBattle, setAutoBattle] = useState(true);
  const [isPaused, setIsPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2>(1);
  const [teamAp, setTeamAp] = useState(3);
  const [roundNum, setRoundNum] = useState(1);
  const [damageDealt, setDamageDealt] = useState(0);
  const [outcome, setOutcome] = useState<'FIGHTING' | 'VICTORY' | 'DEFEAT'>('FIGHTING');
  const [waitingHeroUid, setWaitingHeroUid] = useState<string | null>(null);
  const [activeUid, setActiveUid] = useState<string | null>(null);
  const [popups, setPopups] = useState<PopupMsg[]>([]);
  const [vfxList, setVfxList] = useState<VfxMsg[]>([]);
  const [beamFx, setBeamFx] = useState<ActiveBeam | null>(null);
  const [arenaShake, setArenaShake] = useState(false);
  const [arenaFlash, setArenaFlash] = useState<'amber' | 'crimson' | 'violet' | null>(null);
  const [battleExplosions, setBattleExplosions] = useState<
    { id: string; uid: string; variant: 'BASE' | 'MUTEKI' | 'ZEZTZ' }[]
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
  const [logs, setLogs] = useState<string[]>([`▶ เริ่มการต่อสู้: ${config.stageTitle}`]);

  const blessingTotals = useMemo(() => {
    const list = config.blessings || [];
    return {
      atkPct: list.reduce((s, b) => s + (b.atkPct || 0), 0),
      hpPct: list.reduce((s, b) => s + (b.hpPct || 0), 0),
      defPct: list.reduce((s, b) => s + (b.defPct || 0), 0),
      spdPct: list.reduce((s, b) => s + (b.spdPct || 0), 0),
      critPct: list.reduce((s, b) => s + (b.critPct || 0), 0),
      lifestealPct: list.reduce((s, b) => s + (b.lifestealPct || 0), 0),
      startEnergy: list.reduce((s, b) => s + (b.startEnergy || 0), 0),
      stressResistPct: list.reduce((s, b) => s + (b.stressResistPct || 0), 0),
    };
  }, [config.blessings]);

  const unitsRef = useRef<CombatUnit[]>([]);
  const [units, setUnits] = useState<CombatUnit[]>([]);
  const orderRef = useRef<string[]>([]);
  const cursorRef = useRef(0);
  const roundRef = useRef(1);
  const apRef = useRef(3);
  const damageRef = useRef(0);
  const outcomeRef = useRef<'FIGHTING' | 'VICTORY' | 'DEFEAT'>('FIGHTING');
  const autoRef = useRef(autoBattle);
  const pausedRef = useRef(isPaused);
  const speedRef = useRef(speedMult);
  const timerRef = useRef<number | null>(null);
  const heroDmgRef = useRef<Record<string, number>>({});
  const ultAudioUsedInStageRef = useRef(false);

  autoRef.current = autoBattle;
  pausedRef.current = isPaused;
  speedRef.current = speedMult;

  const pushLog = useCallback((msg: string) => {
    setLogs((prev) => [msg, ...prev].slice(0, 24));
  }, []);

  const spawnPopup = useCallback((uid: string, text: string, tone: PopupMsg['tone']) => {
    const id = `mp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setPopups((prev) => [...prev, { id, uid, text, tone }]);
    window.setTimeout(() => {
      setPopups((prev) => prev.filter((p) => p.id !== id));
    }, 850);
  }, []);

  const spawnVfx = useCallback((uid: string, kind: VfxMsg['kind']) => {
    const id = `mv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setVfxList((prev) => [...prev, { id, uid, kind }]);
    window.setTimeout(() => {
      setVfxList((prev) => prev.filter((v) => v.id !== id));
    }, 560);
  }, []);

  const spawnBattleExplosion = useCallback((uid: string, variant: 'BASE' | 'MUTEKI' | 'ZEZTZ') => {
    const id = `mexp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setBattleExplosions((prev) => [...prev, { id, uid, variant }]);
    window.setTimeout(() => {
      setBattleExplosions((prev) => prev.filter((e) => e.id !== id));
    }, 1150);
  }, []);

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
        const id = `mbeam-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
        setBeamFx({ id, ...opts.beam });
        window.setTimeout(() => {
          setBeamFx((prev) => (prev?.id === id ? null : prev));
        }, 400);
      }
    },
    []
  );

  const buildInitialUnits = useCallback((): CombatUnit[] => {
    const heroes: CombatUnit[] = [];
    const hpRatio = Math.max(0.2, Math.min(1, config.initialHpRatio ?? 1));
    const atkMult = 1 + ((blessingTotals.atkPct + (config.heroAtkModPct || 0)) / 100);
    const hpMult = 1 + blessingTotals.hpPct / 100;
    const defMult = 1 + ((blessingTotals.defPct + (config.heroDefModPct || 0)) / 100);
    const spdMult = 1 + blessingTotals.spdPct / 100;
    const initEnergy = Math.min(100, 40 + blessingTotals.startEnergy + (config.startEnergyBonus || 0));

    save.teamIds.forEach((charId, idx) => {
      if (!charId) return;
      const char = CHARACTER_MAP[charId];
      const prog = save.heroes[charId];
      if (!char || !prog || !prog.unlocked) return;
      const formMode: RiderFormMode = prog.formUnlocked && prog.activeForm === 'FINAL' ? 'FINAL' : 'BASE';
      const isMuteki = char.id === 'PR-020M';
      const st = computeHeroStats(char, prog, save.inventory, save.base?.research);
      const maxHp = Math.max(100, Math.round(st.hp * hpMult));
      heroes.push({
        uid: `m-hero-${char.id}-${idx}`,
        side: 'HERO',
        name: getDisplayRiderName(char, formMode),
        charDef: char,
        formMode,
        customImageUrl: prog.customBattleImage,
        maxHp,
        hp: Math.max(1, Math.round(maxHp * hpRatio)),
        atk: Math.max(30, Math.round(st.atk * atkMult)),
        def: Math.max(10, Math.round(st.def * defMult)),
        spd: Math.max(40, Math.round(st.spd * spdMult)),
        critRatePct: st.critRatePct,
        critDmgPct: st.critDmgPct,
        energy: Math.min(
          100,
          (isMuteki ? Math.max(initEnergy, 50) : initEnergy) + (st.startEnergyBonus || 0)
        ),
        stress: 0,
        epiphanyTurns: 0,
        skillCooldown: 0,
        defBuffPct: 0,
        defBuffTurns: 0,
        defDebuffPct: 0,
        defDebuffTurns: 0,
        atkBuffPct: 0,
        atkBuffTurns: 0,
        invincibleTurns: isMuteki ? 1 : 0,
        anim: 'IDLE',
      });
    });

    const enemies: CombatUnit[] = [];
    if (config.rivalRiders && config.rivalRiders.length > 0) {
      config.rivalRiders.forEach((rv) => {
        enemies.push({
          uid: rv.uid,
          side: 'ENEMY',
          name: rv.charDef.name,
          charDef: rv.charDef,
          isRivalRider: true,
          maxHp: rv.hp,
          hp: rv.hp,
          atk: rv.atk,
          def: rv.def,
          spd: rv.spd,
          energy: 35,
          stress: 0,
          epiphanyTurns: 0,
          skillCooldown: 0,
          defBuffPct: 0,
          defBuffTurns: 0,
          defDebuffPct: 0,
          defDebuffTurns: 0,
          atkBuffPct: 0,
          atkBuffTurns: 0,
          invincibleTurns: 0,
          anim: 'IDLE',
        });
      });
    } else if (config.enemies) {
      config.enemies.forEach((en, idx) => {
        enemies.push({
          uid: `m-enemy-${en.id}-${idx}`,
          side: 'ENEMY',
          name: en.name,
          enemyDef: en,
          maxHp: en.hp,
          hp: en.hp,
          atk: en.atk,
          def: en.def,
          spd: en.spd,
          energy: 0,
          stress: 0,
          epiphanyTurns: 0,
          skillCooldown: 0,
          defBuffPct: 0,
          defBuffTurns: 0,
          defDebuffPct: 0,
          defDebuffTurns: 0,
          atkBuffPct: 0,
          atkBuffTurns: 0,
          invincibleTurns: 0,
          anim: 'IDLE',
        });
      });
    }

    return [...heroes, ...enemies];
  }, [save, config, blessingTotals]);

  const finishBattle = useCallback((res: 'VICTORY' | 'DEFEAT') => {
    outcomeRef.current = res;
    setOutcome(res);
    setActiveUid(null);
    setWaitingHeroUid(null);
    setUltimateCutscene(null);
    if (res === 'VICTORY') {
      soundFx.victory();
      unitsRef.current = unitsRef.current.map((u) => (u.side === 'HERO' && u.hp > 0 ? { ...u, anim: 'VICTORY' } : u));
      setUnits(unitsRef.current);
    }
  }, []);

  const stepTurnRef = useRef<(idx: number, rnd: number) => void>(() => {});

  const unitAnimTimerRef = useRef<Record<string, number>>({});

  const setUnitAnim = useCallback((uid: string, anim: AnimState, durationMs = 520) => {
    if (unitAnimTimerRef.current[uid]) {
      window.clearTimeout(unitAnimTimerRef.current[uid]);
      delete unitAnimTimerRef.current[uid];
    }
    unitsRef.current = unitsRef.current.map((u) => (u.uid === uid ? { ...u, anim } : u));
    setUnits([...unitsRef.current]);
    if (anim !== 'VICTORY' && anim !== 'IDLE') {
      unitAnimTimerRef.current[uid] = window.setTimeout(() => {
        delete unitAnimTimerRef.current[uid];
        if (outcomeRef.current !== 'FIGHTING') return;
        unitsRef.current = unitsRef.current.map((u) => (u.uid === uid && u.hp > 0 ? { ...u, anim: 'IDLE' } : u));
        setUnits([...unitsRef.current]);
      }, durationMs);
    }
  }, []);

  const executeHeroAction = useCallback(
    (heroUid: string, action: ActionKind, next: () => void) => {
      const all = unitsRef.current;
      const idx = all.findIndex((u) => u.uid === heroUid);
      if (idx === -1 || all[idx].hp <= 0 || !all[idx].charDef) {
        next();
        return;
      }
      const actor = all[idx];
      const char = actor.charDef!;
      const prog = save.heroes[char.id];
      const skillScale = 1 + ((prog?.skillLevel || 1) - 1) * 0.08;
      const atkBonus = 1 + (actor.atkBuffPct + (actor.epiphanyTurns > 0 ? 30 : 0)) / 100;
      const effAtk = actor.atk * atkBonus;
      const effSkills = getEffectiveSkills(char, actor.formMode || 'BASE');
      const passiveCritAdd = char.id === 'PR-020M' ? 0.15 : 0;
      const critChance = Math.min(0.95, (actor.critRatePct ?? 16) / 100 + blessingTotals.critPct / 100 + passiveCritAdd);
      const critMult = (actor.critDmgPct ?? 150) / 100;

      const skill =
        action === 'ULTIMATE'
          ? effSkills.ultimateSkill
          : action === 'ACTIVE'
            ? effSkills.activeSkill
            : effSkills.basicSkill;

      const formDef = actor.formMode === 'FINAL' ? getRiderFormDef(char.id) : null;
      const displaySkillName =
        formDef && action === 'ULTIMATE'
          ? formDef.enhancedUltimateName
          : formDef && action === 'ACTIVE'
            ? formDef.enhancedSkillName
            : skill.name;
      const formUltMult =
        formDef && action === 'ULTIMATE' ? 1 + formDef.enhancedUltimateMultBonus : 1;

      const spdScale = speedRef.current;
      const isOffensiveSkill = skill.target === 'ALL_ENEMIES' || skill.target === 'SINGLE_ENEMY';

      // GUARD immediate path
      if (action === 'GUARD') {
        soundFx.buff('sfx');
        apRef.current = Math.min(3, apRef.current + 1);
        setTeamAp(apRef.current);
        const nextUnits = all.map((u) => ({ ...u }));
        nextUnits[idx] = {
          ...nextUnits[idx],
          energy: Math.min(100, nextUnits[idx].energy + 25),
          stress: Math.max(0, nextUnits[idx].stress - 22),
          defBuffPct: Math.max(nextUnits[idx].defBuffPct, 25),
          defBuffTurns: 2,
          epiphanyTurns: Math.max(0, nextUnits[idx].epiphanyTurns - 1),
          atkBuffTurns: Math.max(0, nextUnits[idx].atkBuffTurns - 1),
          invincibleTurns: Math.max(0, nextUnits[idx].invincibleTurns - 1),
          skillCooldown: Math.max(0, nextUnits[idx].skillCooldown - 1),
        };
        if (nextUnits[idx].atkBuffTurns === 0) nextUnits[idx].atkBuffPct = 0;
        unitsRef.current = nextUnits;
        setUnitAnim(actor.uid, 'SKILL', Math.round(520 / spdScale));
        spawnPopup(actor.uid, 'GUARD +1 AP', 'buff');
        spawnVfx(actor.uid, 'SHIELD');
        pushLog(`🛡 ${actor.name} Guard (+1 AP, ลด Stress)`);

        timerRef.current = window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          next();
        }, Math.round(560 / spdScale));
        return;
      }

      // Prepare actor AP / Energy / Cooldowns
      const preUnits = all.map((u) => ({ ...u }));
      if (action === 'BASIC') {
        apRef.current = Math.min(3, apRef.current + 1);
        preUnits[idx].energy = Math.min(100, preUnits[idx].energy + 25);
      } else if (action === 'ACTIVE') {
        apRef.current = Math.max(0, apRef.current - 1);
        preUnits[idx].energy = Math.min(100, preUnits[idx].energy + 20);
        preUnits[idx].skillCooldown = 1;
      } else {
        preUnits[idx].energy = 0;
      }
      setTeamAp(apRef.current);

      preUnits[idx] = {
        ...preUnits[idx],
        epiphanyTurns: Math.max(0, preUnits[idx].epiphanyTurns - 1),
        atkBuffTurns: Math.max(0, preUnits[idx].atkBuffTurns - 1),
        defBuffTurns: Math.max(0, preUnits[idx].defBuffTurns - 1),
        invincibleTurns: Math.max(0, preUnits[idx].invincibleTurns - 1),
      };
      if (preUnits[idx].atkBuffTurns === 0) preUnits[idx].atkBuffPct = 0;
      if (preUnits[idx].defBuffTurns === 0) preUnits[idx].defBuffPct = 0;
      if (action !== 'ACTIVE') {
        preUnits[idx].skillCooldown = Math.max(0, preUnits[idx].skillCooldown - 1);
      }
      unitsRef.current = preUnits;

      const isCinematicUlt = action === 'ULTIMATE' && hasCinematicUltimate(char.id);
      const allowUltAudio =
        action === 'ULTIMATE'
          ? soundFx.shouldPlayUltimateAudio(ultAudioUsedInStageRef.current)
          : true;
      if (action === 'ULTIMATE') {
        ultAudioUsedInStageRef.current = true;
      }

      // Multi-phase Pose Choreography
      if (action === 'BASIC') {
        soundFx.attack();
        setUnitAnim(actor.uid, 'DASH', Math.round(280 / spdScale));
        window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          setUnitAnim(actor.uid, 'ATTACK', Math.round(520 / spdScale));
        }, Math.round(120 / spdScale));
      } else if (action === 'ACTIVE') {
        soundFx.skill();
        if (isOffensiveSkill) {
          setUnitAnim(actor.uid, 'DASH', Math.round(280 / spdScale));
          window.setTimeout(() => {
            if (outcomeRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'SLASH', Math.round(520 / spdScale));
            triggerArenaImpact({
              shake: skill.target === 'ALL_ENEMIES',
              beam: { direction: 'HERO_TO_ENEMY', tone: getElementBeamTone(char.element) },
            });
          }, Math.round(120 / spdScale));
        } else {
          setUnitAnim(actor.uid, 'SKILL', Math.round(540 / spdScale));
        }
      } else if (!isCinematicUlt) {
        if (allowUltAudio) {
          soundFx.ultimate();
        }
        setUnitAnim(actor.uid, 'SKILL', Math.round(380 / spdScale));
        if (isOffensiveSkill) {
          window.setTimeout(() => {
            if (outcomeRef.current !== 'FIGHTING') return;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(640 / spdScale));
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
              beam: { direction: 'HERO_TO_ENEMY', tone: getElementBeamTone(char.element) },
            });
          }, Math.round(200 / spdScale));
        } else {
          triggerArenaImpact({ shake: true, flash: 'amber' });
        }
      } else {
        setUnitAnim(actor.uid, 'SKILL', Math.round(600 / spdScale));
      }

      const contactDelayMs = Math.round(
        (action === 'ULTIMATE' && isOffensiveSkill ? 350 : isOffensiveSkill ? 210 : 140) / spdScale
      );

      const resolveImpactAndAdvance = (contactDelay: number, turnEndDelay: number) => {
        window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
        let nextUnits = unitsRef.current.map((u) => ({ ...u }));
        let dmgSum = 0;

        if (skill.target === 'TEAM_HEAL') {
          soundFx.buff('sfx');
          let sampleHeal = 0;
          nextUnits = nextUnits.map((u) => {
            if (u.side === 'HERO' && u.hp > 0) {
              const healAmt = Math.round((effAtk * 1.15 + u.maxHp * 0.14) * ((skill.healPercent || 22) / 22));
              sampleHeal = healAmt;
              spawnPopup(u.uid, `+${healAmt}`, 'heal');
              spawnVfx(u.uid, 'SHIELD');
              return { ...u, hp: Math.min(u.maxHp, u.hp + healAmt) };
            }
            return u;
          });
          pushLog(`💚 ${actor.name} ใช้ ${displaySkillName} ฟื้นฟูทีม +${sampleHeal}`);
        } else if (skill.target === 'TEAM_DEF_BUFF' || skill.target === 'TEAM_ATK_BUFF' || skill.target === 'SELF_SHIELD') {
          soundFx.buff('sfx');
          const pct = skill.buffPercent || 22;
          nextUnits = nextUnits.map((u) => {
            if (u.side !== 'HERO' || u.hp <= 0) return u;
            if (skill.target === 'SELF_SHIELD' && u.uid !== actor.uid) return u;
            spawnPopup(u.uid, skill.target === 'TEAM_ATK_BUFF' ? `ATK+${pct}%` : `DEF+${pct}%`, 'buff');
            spawnVfx(u.uid, 'SHIELD');
            return skill.target === 'TEAM_ATK_BUFF'
              ? { ...u, atkBuffPct: Math.max(u.atkBuffPct, pct), atkBuffTurns: skill.buffTurns || 2 }
              : { ...u, defBuffPct: Math.max(u.defBuffPct, pct), defBuffTurns: skill.buffTurns || 2 };
          });
          pushLog(`✦ ${actor.name} ใช้ ${displaySkillName}`);
        } else {
          const aliveEnemies = nextUnits.filter((u) => u.side === 'ENEMY' && u.hp > 0);
          const targets =
            skill.target === 'ALL_ENEMIES'
              ? aliveEnemies
              : aliveEnemies.length > 0
                ? [[...aliveEnemies].sort((a, b) => a.hp - b.hp)[0]]
                : [];

          soundFx.hit();
          const heroVfx = getElementVfxKind(char.element, false);
          let anyCrit = false;

          targets.forEach((t) => {
            const isCrit = Math.random() < critChance;
            if (isCrit) anyCrit = true;
            const targetEl = t.enemyDef?.element || t.charDef?.element;
            const elMult = getModeElementalAdvantage(char.element, targetEl);
            const epiphanyBonusMult =
              action === 'ULTIMATE' && actor.epiphanyTurns > 0 && skill.epiphanyBonusDmgPct
                ? 1 + skill.epiphanyBonusDmgPct / 100
                : 1;
            const effTargetDef = t.def * Math.max(0.3, 1 - (t.defDebuffPct || 0) / 100);
            const raw =
              effAtk *
              skill.multiplier *
              formUltMult *
              skillScale *
              epiphanyBonusMult *
              elMult *
              (isCrit ? critMult : 1) *
              (0.94 + Math.random() * 0.12);
            const dmg = Math.max(15, Math.round(raw * (100 / (100 + effTargetDef * 0.75))));
            dmgSum += dmg;
            const tIdx = nextUnits.findIndex((u) => u.uid === t.uid);
            if (tIdx !== -1) {
              nextUnits[tIdx] = {
                ...nextUnits[tIdx],
                hp: Math.max(0, nextUnits[tIdx].hp - dmg),
                ...(skill.enemyDefDownPct
                  ? {
                      defDebuffPct: Math.max(nextUnits[tIdx].defDebuffPct, skill.enemyDefDownPct),
                      defDebuffTurns: Math.max(nextUnits[tIdx].defDebuffTurns, skill.enemyDefDownTurns || 2),
                    }
                  : {}),
              };
              setUnitAnim(t.uid, 'DAMAGE', Math.round(380 / spdScale));
              spawnPopup(t.uid, `${isCrit ? 'CRIT! ' : elMult > 1 ? 'WEAK! ' : ''}-${dmg}`, isCrit ? 'crit' : 'damage');
              spawnVfx(t.uid, isCrit ? 'CRIT_BURST' : heroVfx);
            }
          });
          if (anyCrit && action === 'BASIC') {
            triggerArenaImpact({ shake: true });
          }
          pushLog(`⚔ ${actor.name} ใช้ ${displaySkillName} สร้างความเสียหาย ${dmgSum.toLocaleString()}`);
        }

        if (skill.grantsSelfInvincibleTurns && skill.grantsSelfInvincibleTurns > 0) {
          const aIdx = nextUnits.findIndex((u) => u.uid === actor.uid);
          if (aIdx !== -1 && nextUnits[aIdx].hp > 0) {
            nextUnits[aIdx] = {
              ...nextUnits[aIdx],
              invincibleTurns: Math.max(nextUnits[aIdx].invincibleTurns, skill.grantsSelfInvincibleTurns),
            };
            spawnVfx(actor.uid, 'SHIELD');
            spawnPopup(actor.uid, 'INVINCIBLE! 0 DMG', 'buff');
            pushLog(`★ ${actor.name} เข้าสู่สถานะอมตะ MUTEKI (${skill.grantsSelfInvincibleTurns} เทิร์น)!`);
          }
        }
        if (skill.teamAtkBuffPercent && skill.teamAtkBuffPercent > 0) {
          const atkPct = skill.teamAtkBuffPercent;
          const atkTurns = skill.teamAtkBuffTurns || 2;
          nextUnits = nextUnits.map((u) =>
            u.side === 'HERO' && u.hp > 0
              ? {
                  ...u,
                  atkBuffPct: Math.max(u.atkBuffPct, atkPct),
                  atkBuffTurns: Math.max(u.atkBuffTurns, atkTurns),
                }
              : u
          );
        }

        if (dmgSum > 0) {
          damageRef.current += dmgSum;
          heroDmgRef.current[actor.uid] = (heroDmgRef.current[actor.uid] || 0) + dmgSum;
          setDamageDealt(damageRef.current);
          if (blessingTotals.lifestealPct > 0) {
            const hIdx = nextUnits.findIndex((u) => u.uid === actor.uid);
            if (hIdx !== -1) {
              const heal = Math.max(10, Math.round((dmgSum * blessingTotals.lifestealPct) / 100));
              nextUnits[hIdx].hp = Math.min(nextUnits[hIdx].maxHp, nextUnits[hIdx].hp + heal);
              spawnPopup(actor.uid, `+${heal}`, 'heal');
            }
          }
        }

        unitsRef.current = nextUnits;
        setUnits(nextUnits);

        const enemiesLeft = nextUnits.some((u) => u.side === 'ENEMY' && u.hp > 0);
        if (!enemiesLeft) {
          window.setTimeout(() => finishBattle('VICTORY'), Math.round(360 / spdScale));
        }
      }, contactDelay);

        timerRef.current = window.setTimeout(() => {
          if (outcomeRef.current !== 'FIGHTING') return;
          if (unitsRef.current.some((u) => u.side === 'ENEMY' && u.hp > 0)) {
            next();
          }
        }, turnEndDelay);
      };

      if (isCinematicUlt) {
        const aliveEnemies = unitsRef.current.filter((u) => u.side === 'ENEMY' && u.hp > 0);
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
          isRivalRider: u.isRivalRider,
        }));
        const targetUids = pickedTargets.map((u) => u.uid);
        const actorForm = actor.formMode || 'BASE';
        const explosionVariant: 'BASE' | 'MUTEKI' | 'ZEZTZ' =
          char.id === 'PR-L01'
            ? 'ZEZTZ'
            : char.id === 'PR-020M' || (char.id === 'PR-020' && actorForm === 'FINAL')
              ? 'MUTEKI'
              : 'BASE';
        const hasExternalExplosionTail =
          char.id === 'PR-L01' ||
          (char.id === 'PR-020' && actorForm !== 'FINAL') ||
          (char.id === 'PR-019' && actorForm !== 'FINAL') ||
          (char.id === 'PR-005' && actorForm !== 'FINAL');

        setUltimateCutscene({
          charDef: char,
          formMode: actorForm,
          customImageUrl: actor.customImageUrl,
          skillName: displaySkillName,
          targetEnemies,
          targetUids,
          allowAudio: allowUltAudio,
          onDone: () => {
            setUltimateCutscene(null);
            if (outcomeRef.current !== 'FIGHTING') return;
            const s = speedRef.current;
            setUnitAnim(actor.uid, 'FINISHER', Math.round(560 / s));
            targetUids.forEach((uid) => spawnBattleExplosion(uid, explosionVariant));
            if (allowUltAudio && !hasExternalExplosionTail) {
              soundFx.explosion();
            }
            triggerArenaImpact({
              shake: true,
              flash: 'amber',
              beam: isOffensiveSkill
                ? { direction: 'HERO_TO_ENEMY', tone: getElementBeamTone(char.element) }
                : undefined,
            });
            resolveImpactAndAdvance(Math.round(130 / s), Math.round(740 / s));
          },
        });
      } else {
        resolveImpactAndAdvance(
          contactDelayMs,
          Math.round((action === 'ULTIMATE' && isOffensiveSkill ? 960 : action === 'ACTIVE' && isOffensiveSkill ? 760 : 680) / spdScale)
        );
      }
    },
    [save.heroes, blessingTotals, finishBattle, pushLog, setUnitAnim, spawnBattleExplosion, spawnPopup, spawnVfx, triggerArenaImpact]
  );

  const executeEnemyAction = useCallback(
    (enemyUid: string, next: () => void) => {
      const all = unitsRef.current;
      const idx = all.findIndex((u) => u.uid === enemyUid);
      if (idx === -1 || all[idx].hp <= 0) {
        next();
        return;
      }
      const actor = all[idx];
      const aliveHeroes = all.filter((u) => u.side === 'HERO' && u.hp > 0);
      if (aliveHeroes.length === 0) {
        finishBattle('DEFEAT');
        return;
      }

      const useSpecial = Math.random() < 0.38;
      const isAoe = Boolean(actor.enemyDef?.isBoss && useSpecial);
      const targets = isAoe ? aliveHeroes : [aliveHeroes[Math.floor(Math.random() * aliveHeroes.length)]];
      const mult = useSpecial ? actor.enemyDef?.skillMultiplier || 1.45 : 1.0;

      const baseStressResist = getResearchBonusPct(save.base?.research, 'stressResist');
      const totalStressResist = Math.min(70, baseStressResist + blessingTotals.stressResistPct);
      const stressGain = Math.round(12 * (config.stressMult ?? 1) * (1 - totalStressResist / 100));

      soundFx.hit();
      let nextUnits = all.map((u) => ({ ...u }));
      nextUnits[idx].anim = useSpecial ? 'SKILL' : 'ATTACK';

      if (useSpecial) {
        triggerArenaImpact({
          shake: Boolean(actor.enemyDef?.isBoss),
          flash: actor.enemyDef?.isBoss ? 'crimson' : undefined,
          beam: {
            direction: 'ENEMY_TO_HERO',
            tone: actor.enemyDef?.isBoss ? 'crimson' : getElementBeamTone(actor.enemyDef?.element || actor.charDef?.element),
          },
        });
      }

      if (nextUnits[idx].defDebuffTurns > 0) {
        nextUnits[idx].defDebuffTurns -= 1;
        if (nextUnits[idx].defDebuffTurns === 0) nextUnits[idx].defDebuffPct = 0;
      }

      targets.forEach((t) => {
        const tIdx = nextUnits.findIndex((u) => u.uid === t.uid);
        if (tIdx === -1) return;
        if (nextUnits[tIdx].invincibleTurns > 0) {
          nextUnits[tIdx] = {
            ...nextUnits[tIdx],
            energy: Math.min(100, nextUnits[tIdx].energy + 10),
            anim: 'DAMAGE',
          };
          spawnPopup(t.uid, 'INVINCIBLE! 0 DMG', 'buff');
          spawnVfx(t.uid, 'SHIELD');
          return;
        }
        const effDef = t.def * (1 + t.defBuffPct / 100);
        const dmg = Math.max(10, Math.round(actor.atk * mult * (isAoe ? 0.72 : 1) - effDef * 0.42));
        let nextStress = Math.min(100, nextUnits[tIdx].stress + stressGain);
        let epiphany = nextUnits[tIdx].epiphanyTurns;
        if (nextStress >= 100) {
          nextStress = 20;
          epiphany = 2;
          const isMutekiTarget = t.charDef?.id === 'PR-020M';
          spawnPopup(t.uid, isMutekiTarget ? 'HYPER EPIPHANY!' : 'EPIPHANY!', 'buff');
        }
        nextUnits[tIdx] = {
          ...nextUnits[tIdx],
          hp: Math.max(0, nextUnits[tIdx].hp - dmg),
          stress: nextStress,
          epiphanyTurns: epiphany,
          energy: Math.min(100, nextUnits[tIdx].energy + 10),
          anim: 'DAMAGE',
        };
        spawnPopup(t.uid, `-${dmg}`, 'damage');
        spawnVfx(
          t.uid,
          useSpecial
            ? getElementVfxKind(actor.enemyDef?.element || actor.charDef?.element, Boolean(actor.enemyDef?.isBoss))
            : 'SLASH'
        );
      });

      pushLog(`💥 ${actor.name} โจมตี${isAoe ? 'หมู่' : ''}!`);
      unitsRef.current = nextUnits;
      setUnits(nextUnits);

      const heroesLeft = nextUnits.some((u) => u.side === 'HERO' && u.hp > 0);
      timerRef.current = window.setTimeout(() => {
        unitsRef.current = unitsRef.current.map((u) => ({ ...u, anim: 'IDLE' }));
        setUnits(unitsRef.current);
        if (!heroesLeft) {
          finishBattle('DEFEAT');
          return;
        }
        next();
      }, Math.round(460 / speedRef.current));
    },
    [
      save.base?.research,
      blessingTotals.stressResistPct,
      config.stressMult,
      finishBattle,
      pushLog,
      spawnPopup,
      spawnVfx,
      triggerArenaImpact,
    ]
  );

  const chooseAutoAction = useCallback((hero: CombatUnit): ActionKind => {
    if (hero.energy >= 100) return 'ULTIMATE';
    if (apRef.current > 0 && hero.skillCooldown === 0) return 'ACTIVE';
    return 'BASIC';
  }, []);

  const stepTurn = useCallback(
    (idx: number, rnd: number) => {
      if (outcomeRef.current !== 'FIGHTING') return;
      if (pausedRef.current) {
        cursorRef.current = idx;
        roundRef.current = rnd;
        return;
      }

      const order = orderRef.current;
      if (idx >= order.length) {
        const nextRound = rnd + 1;
        if (config.maxWaves && nextRound > config.maxWaves) {
          finishBattle(config.isRaid ? 'VICTORY' : 'DEFEAT');
          return;
        }
        roundRef.current = nextRound;
        setRoundNum(nextRound);
        const refreshed = [...unitsRef.current]
          .filter((u) => u.hp > 0)
          .sort((a, b) => b.spd - a.spd)
          .map((u) => u.uid);
        orderRef.current = refreshed;
        stepTurnRef.current(0, nextRound);
        return;
      }

      const uid = order[idx];
      const unit = unitsRef.current.find((u) => u.uid === uid);
      if (!unit || unit.hp <= 0) {
        stepTurnRef.current(idx + 1, rnd);
        return;
      }

      cursorRef.current = idx;
      roundRef.current = rnd;
      setActiveUid(uid);

      if (unit.side === 'HERO') {
        if (!autoRef.current) {
          setWaitingHeroUid(uid);
          return;
        }
        timerRef.current = window.setTimeout(() => {
          executeHeroAction(uid, chooseAutoAction(unit), () => stepTurnRef.current(idx + 1, rnd));
        }, Math.round(210 / speedRef.current));
      } else {
        timerRef.current = window.setTimeout(() => {
          executeEnemyAction(uid, () => stepTurnRef.current(idx + 1, rnd));
        }, Math.round(230 / speedRef.current));
      }
    },
    [chooseAutoAction, config.isRaid, config.maxWaves, executeEnemyAction, executeHeroAction, finishBattle]
  );

  stepTurnRef.current = stepTurn;

  useEffect(() => {
    const initial = buildInitialUnits();
    unitsRef.current = initial;
    setUnits(initial);
    const order = [...initial].sort((a, b) => b.spd - a.spd).map((u) => u.uid);
    orderRef.current = order;
    outcomeRef.current = 'FIGHTING';
    setOutcome('FIGHTING');
    damageRef.current = 0;
    heroDmgRef.current = {};
    setDamageDealt(0);
    apRef.current = 3;
    setTeamAp(3);
    roundRef.current = 1;
    setRoundNum(1);

    const hasHeroes = initial.some((u) => u.side === 'HERO');
    if (!hasHeroes) {
      finishBattle('DEFEAT');
      return;
    }

    timerRef.current = window.setTimeout(() => {
      stepTurnRef.current(0, 1);
    }, 380);

    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [buildInitialUnits, finishBattle]);

  useEffect(() => {
    if (autoBattle && waitingHeroUid && outcome === 'FIGHTING' && !isPaused) {
      const hero = unitsRef.current.find((u) => u.uid === waitingHeroUid);
      if (hero) {
        setWaitingHeroUid(null);
        executeHeroAction(hero.uid, chooseAutoAction(hero), () =>
          stepTurnRef.current(cursorRef.current + 1, roundRef.current)
        );
      }
    }
  }, [autoBattle, waitingHeroUid, outcome, isPaused, chooseAutoAction, executeHeroAction]);

  const handleManualAction = (act: ActionKind) => {
    if (!waitingHeroUid) return;
    const uid = waitingHeroUid;
    setWaitingHeroUid(null);
    executeHeroAction(uid, act, () => stepTurnRef.current(cursorRef.current + 1, roundRef.current));
  };

  const heroesList = units.filter((u) => u.side === 'HERO');
  const enemiesList = units.filter((u) => u.side === 'ENEMY');
  const waitingHero = waitingHeroUid ? units.find((u) => u.uid === waitingHeroUid) : null;

  const computeRemainingHpRatio = () => {
    const totalMax = heroesList.reduce((s, h) => s + h.maxHp, 0);
    const totalCur = heroesList.reduce((s, h) => s + h.hp, 0);
    return totalMax > 0 ? Math.max(0.15, totalCur / totalMax) : 1;
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4 landscape-mode-modal-wrap">
      <div
        className={`relative w-full max-w-5xl h-[88dvh] max-h-[720px] bg-[#090B10] border-2 border-[#D9B675] shadow-2xl flex flex-col overflow-hidden landscape-mode-modal ${
          arenaShake ? 'animate-arena-shake' : ''
        }`}
      >
        <img
          src={config.backgroundImage}
          alt={config.stageTitle}
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover object-bottom pixelated opacity-70 pointer-events-none"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#08090E]/90 via-[#08090E]/35 to-[#08090E]/85 pointer-events-none" />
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

        {/* Top Combat Header */}
        <div className="relative z-20 px-3 sm:px-5 py-1.5 sm:py-2.5 bg-[#0E1324]/95 border-b border-[#D9B675]/40 flex flex-wrap items-center justify-between gap-1.5 sm:gap-2">
          <div>
            <div className="text-[10px] font-mono text-[#D9B675] uppercase">{config.modeTitle}</div>
            <div className="text-sm sm:text-base font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
              {config.stageTitle} · WAVE {roundNum}{config.maxWaves ? `/${config.maxWaves}` : ''}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {config.isRaid && (
              <div className="px-2.5 py-1 bg-rose-950/90 border border-rose-500/70 text-xs font-mono font-bold text-rose-200 tabular-nums">
                DMG {damageDealt.toLocaleString()}
              </div>
            )}
            <div className="px-2 py-1 bg-[#141A30] border border-cyan-500/40 text-xs font-mono font-bold text-cyan-300">
              AP {teamAp}/3
            </div>
            <button
              onClick={() => {
                soundFx.tap();
                setIsPaused((p) => {
                  const nextP = !p;
                  pausedRef.current = nextP;
                  if (!nextP && outcomeRef.current === 'FIGHTING' && !waitingHeroUid) {
                    stepTurnRef.current(cursorRef.current, roundRef.current);
                  }
                  return nextP;
                });
              }}
              className="min-h-[34px] px-2.5 bg-[#4C1D95] text-white text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              {isPaused ? <Play className="w-3.5 h-3.5" /> : <Pause className="w-3.5 h-3.5" />}
              <span>{isPaused ? 'RESUME' : 'PAUSE'}</span>
            </button>
            <button
              onClick={() => {
                soundFx.tap();
                setSpeedMult((s) => (s === 1 ? 2 : 1));
              }}
              className="min-h-[34px] px-2.5 bg-[#0284C7] text-white text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              <FastForward className="w-3.5 h-3.5" />
              <span>{speedMult}x</span>
            </button>
            <button
              onClick={() => {
                soundFx.tap();
                setAutoBattle((v) => !v);
              }}
              className={`min-h-[34px] px-2.5 text-xs font-bold pixel-btn cursor-pointer ${
                autoBattle ? 'bg-emerald-600 text-white' : 'bg-amber-500 text-[#090B10]'
              }`}
            >
              {autoBattle ? 'AUTO' : 'MANUAL'}
            </button>
            <button
              onClick={() => {
                if (timerRef.current) window.clearTimeout(timerRef.current);
                config.onCancel();
              }}
              className="min-h-[34px] px-2.5 bg-rose-800 hover:bg-rose-700 text-white text-xs font-bold pixel-btn inline-flex items-center gap-1 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>ถอยทัพ</span>
            </button>
          </div>
        </div>

        {config.subtitle && (
          <div className="relative z-20 px-4 py-1 bg-[#14182B]/90 border-b border-white/10 text-[11px] font-mono text-amber-200 text-center">
            {config.subtitle}
          </div>
        )}

        {/* Combat Floor */}
        <div className="relative z-10 flex-1 min-h-0 flex items-center justify-between px-2.5 sm:px-8 py-2 sm:py-3 landscape-mode-floor">
          {beamFx && <ArenaBeamFx key={beamFx.id} direction={beamFx.direction} tone={beamFx.tone} />}
          {/* Left: Player Squad */}
          <div className="w-1/2 flex flex-row items-center justify-center gap-1.5 sm:gap-4">
            {heroesList.map((hero) => {
              const hpPct = Math.max(0, Math.round((hero.hp / hero.maxHp) * 100));
              const isAct = hero.uid === activeUid;
              const uPop = popups.filter((p) => p.uid === hero.uid);
              const uVfx = vfxList.filter((v) => v.uid === hero.uid);
              const motion =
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
                  className={`relative flex flex-col items-center ${motion} ${hero.hp <= 0 ? 'opacity-25 grayscale' : ''}`}
                >
                  {uPop.map((p) => (
                    <div
                      key={p.id}
                      className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-xs sm:text-sm whitespace-nowrap drop-shadow-[0_2px_0_#000] ${
                        p.tone === 'heal'
                          ? 'text-emerald-300'
                          : p.tone === 'buff'
                            ? 'text-sky-300'
                            : p.tone === 'crit'
                              ? 'text-amber-300'
                              : 'text-rose-200'
                      }`}
                    >
                      {p.text}
                    </div>
                  ))}
                  {uVfx.map((v) => (
                    <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                      <PixelImpactVfx kind={v.kind} />
                    </div>
                  ))}

                  <div className="w-16 sm:w-20 bg-[#090A0F] border border-black p-0.5 mb-0.5 space-y-0.5">
                    <div className="h-1.5 bg-[#2A1920]">
                      <div className="h-full bg-emerald-400 transition-all" style={{ width: `${hpPct}%` }} />
                    </div>
                    <div className="h-1 bg-[#12192A]">
                      <div className="h-full bg-sky-400 transition-all" style={{ width: `${hero.energy}%` }} />
                    </div>
                  </div>
                  <div className="text-[10px] font-mono text-white truncate max-w-[84px] drop-shadow-[0_1px_0_#000]">
                    {hero.name}
                  </div>
                  {hero.invincibleTurns > 0 && (
                    <div className="text-[8px] font-mono font-black text-amber-300 drop-shadow-[0_1px_0_#000]">
                      ★MUTEKI
                    </div>
                  )}
                  <div className={isAct ? 'drop-shadow-[0_0_16px_rgba(250,204,21,0.9)]' : ''}>
                    {isAct && (
                      <div className="text-center text-[9px] font-mono font-bold text-amber-300 animate-bounce leading-none mb-0.5">
                        ▼ ACT
                      </div>
                    )}
                    <PixelSprite
                      character={hero.charDef}
                      mode="BATTLE"
                      anim={hero.anim}
                      size={88}
                      formMode={hero.formMode || 'BASE'}
                      customImageUrl={hero.customImageUrl}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* Right: Enemies / Evolto Boss / Rival Riders */}
          <div className="w-1/2 flex flex-row items-center justify-center gap-1.5 sm:gap-5">
            {enemiesList.map((en) => {
              const hpPct = Math.max(0, Math.round((en.hp / en.maxHp) * 100));
              const isAct = en.uid === activeUid;
              const uPop = popups.filter((p) => p.uid === en.uid);
              const uVfx = vfxList.filter((v) => v.uid === en.uid);
              const motion =
                en.anim === 'ATTACK' || en.anim === 'SLASH' || en.anim === 'SKILL' || en.anim === 'FINISHER'
                  ? 'animate-enemy-attack z-20'
                  : en.anim === 'DAMAGE'
                    ? 'animate-hit-shake'
                    : '';
              const unitExplosions = battleExplosions.filter((e) => e.uid === en.uid);

              return (
                <div
                  key={en.uid}
                  className={`relative flex flex-col items-center ${motion}`}
                >
                  {uPop.map((p) => (
                    <div
                      key={p.id}
                      className={`animate-float-damage pointer-events-none absolute -top-6 left-1/2 z-30 font-mono font-bold text-xs sm:text-sm whitespace-nowrap drop-shadow-[0_2px_0_#000] ${
                        p.tone === 'crit' ? 'text-amber-300' : 'text-white'
                      }`}
                    >
                      {p.text}
                    </div>
                  ))}
                  {uVfx.map((v) => (
                    <div key={v.id} className="absolute inset-0 flex items-center justify-center z-30 pointer-events-none">
                      <PixelImpactVfx kind={v.kind} />
                    </div>
                  ))}
                  {unitExplosions.map((exp) => (
                    <div key={exp.id} className="absolute inset-0 flex items-center justify-center z-40 pointer-events-none">
                      <PixelExplosionEffect
                        compact
                        hideLabel
                        isMuteki={exp.variant === 'MUTEKI'}
                        isZeztz={exp.variant === 'ZEZTZ'}
                        accentPrimary={
                          exp.variant === 'ZEZTZ'
                            ? '#EF4444'
                            : exp.variant === 'MUTEKI'
                              ? '#FACC15'
                              : '#EC4899'
                        }
                        accentSecondary={
                          exp.variant === 'ZEZTZ'
                            ? '#2DD4BF'
                            : exp.variant === 'MUTEKI'
                              ? '#EC4899'
                              : '#22D3EE'
                        }
                      />
                    </div>
                  ))}

                  <div className={`flex flex-col items-center ${en.hp <= 0 ? 'opacity-25 grayscale' : ''}`}>
                    <div className="w-20 sm:w-28 bg-[#090A0F] border border-black p-0.5 mb-0.5">
                      <div className="h-1.5 sm:h-2 bg-[#2B1720]">
                        <div className="h-full bg-rose-500 transition-all" style={{ width: `${hpPct}%` }} />
                      </div>
                    </div>
                    <div className="text-[10px] font-mono text-rose-200 truncate max-w-[116px] drop-shadow-[0_1px_0_#000]">
                      {en.enemyDef?.isBoss ? 'BOSS ' : ''}
                      {en.name}
                    </div>
                    <div className="text-[9px] font-mono text-slate-300 tabular-nums drop-shadow-[0_1px_0_#000]">
                      {en.hp.toLocaleString()}/{en.maxHp.toLocaleString()}
                    </div>
                    <div className={isAct ? 'drop-shadow-[0_0_16px_rgba(244,63,94,0.9)]' : ''}>
                      {isAct && (
                        <div className="text-center text-[9px] font-mono font-bold text-rose-300 animate-bounce leading-none mb-0.5">
                          ▼ ACT
                        </div>
                      )}
                      {en.isRivalRider && en.charDef ? (
                        <PixelSprite character={en.charDef} mode="BATTLE" anim={en.anim} size={88} flipX />
                      ) : (
                        <span className={en.enemyDef?.isBoss ? 'boss-sprite inline-flex' : 'inline-flex'}>
                          <PixelSprite
                            enemy={en.enemyDef}
                            anim={en.anim}
                            size={en.enemyDef?.isBoss ? 114 : 88}
                          />
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Manual Tactical Hand */}
        {outcome === 'FIGHTING' && waitingHero && !autoBattle && waitingHero.charDef && (() => {
          const waitingFormDef = getRiderFormDef(waitingHero.charDef.id);
          const isFinal = waitingHero.formMode === 'FINAL' && Boolean(waitingFormDef);
          const waitingSkills = getEffectiveSkills(waitingHero.charDef, isFinal ? 'FINAL' : 'BASE');
          const activeName =
            isFinal && waitingFormDef ? waitingFormDef.enhancedSkillName : waitingSkills.activeSkill.name;
          const ultName =
            isFinal && waitingFormDef ? waitingFormDef.enhancedUltimateName : waitingSkills.ultimateSkill.name;
          return (
          <div className="relative z-20 mx-auto mb-1.5 w-[95%] max-w-2xl bg-[#0D1120]/95 border border-[#D9B675]/75 p-2.5 landscape-tactical-hand">
            <div className="flex items-center justify-between text-xs mb-1.5 pb-1 border-b border-white/10">
              <span className="font-bold text-amber-300">เทิร์นของ {waitingHero.name}</span>
              <span className="font-mono text-cyan-300">AP {teamAp}/3 · Energy {waitingHero.energy}/100</span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 landscape-tactical-hand-grid">
              <button
                onClick={() => handleManualAction('BASIC')}
                className="p-2 bg-[#161C33] hover:bg-[#1E2642] border border-cyan-500/40 text-left cursor-pointer landscape-tactical-hand-card"
              >
                <div className="text-xs font-bold text-cyan-200 inline-flex items-center gap-1">
                  <Swords className="w-3.5 h-3.5" /> Basic (+1 AP)
                </div>
                <div className="text-[10px] text-slate-300 truncate">{waitingSkills.basicSkill.name}</div>
              </button>
              <button
                disabled={teamAp < 1 || waitingHero.skillCooldown > 0}
                onClick={() => handleManualAction('ACTIVE')}
                className="p-2 bg-[#161C33] hover:bg-[#1E2642] border border-amber-500/40 text-left cursor-pointer disabled:opacity-40 landscape-tactical-hand-card"
              >
                <div className="text-xs font-bold text-amber-200 inline-flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5" /> Active (-1 AP)
                </div>
                <div className="text-[10px] text-slate-300 truncate">{activeName}</div>
              </button>
              <button
                disabled={waitingHero.energy < 100}
                onClick={() => handleManualAction('ULTIMATE')}
                className="p-2 bg-[#2B1221] hover:bg-[#3B172C] border border-rose-500/60 text-left cursor-pointer disabled:opacity-40 landscape-tactical-hand-card"
              >
                <div className="text-xs font-bold text-rose-200 inline-flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5" /> Ultimate
                </div>
                <div className="text-[10px] text-slate-300 truncate">{ultName}</div>
              </button>
              <button
                onClick={() => handleManualAction('GUARD')}
                className="p-2 bg-[#161C33] hover:bg-[#1E2642] border border-emerald-500/40 text-left cursor-pointer landscape-tactical-hand-card"
              >
                <div className="text-xs font-bold text-emerald-200 inline-flex items-center gap-1">
                  <Shield className="w-3.5 h-3.5" /> Guard (+1 AP)
                </div>
                <div className="text-[10px] text-slate-300">DEF +25% & Calm</div>
              </button>
            </div>
          </div>
          );
        })()}

        {/* Bottom Combat Feed */}
        <div className="relative z-20 px-3 py-1.5 bg-[#0C101E]/95 border-t border-white/10 flex items-center justify-between gap-2 text-[11px] font-mono">
          <span className="text-amber-200 truncate">{logs[0]}</span>
          <span className="text-slate-400 shrink-0 tabular-nums">TOTAL DMG: {damageDealt.toLocaleString()}</span>
        </div>

        {/* Level Complete / Battle Results Overlay */}
        {outcome !== 'FIGHTING' && (() => {
          const hpLeftPct = Math.round(computeRemainingHpRatio() * 100);
          const allAlive = heroesList.length > 0 && heroesList.every((h) => h.hp > 0);
          const stars =
            outcome === 'VICTORY'
              ? allAlive && (roundNum <= 6 || hpLeftPct >= 55)
                ? 3
                : allAlive || hpLeftPct >= 50
                  ? 2
                  : 1
              : 0;
          const topDmg = Math.max(0, ...heroesList.map((h) => heroDmgRef.current[h.uid] || 0));
          let mvpTaken = false;

          return (
            <div className="absolute inset-0 z-30 bg-[#05070E]/85 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
              <div className="w-full max-w-lg max-h-[85dvh] bg-[#101424] border-2 border-[#D9B675] shadow-[0_24px_60px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden">
                <div
                  className={`px-4 py-3.5 border-b border-white/10 flex items-center justify-between gap-3 ${
                    outcome === 'VICTORY'
                      ? 'bg-gradient-to-r from-[#2A1D0B] via-[#1B172E] to-[#121933]'
                      : 'bg-gradient-to-r from-[#2D0E16] via-[#1C1224] to-[#111526]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div
                      className={`w-10 h-10 shrink-0 border-2 flex items-center justify-center ${
                        outcome === 'VICTORY'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-300'
                          : 'bg-rose-500/15 border-rose-400 text-rose-300'
                      }`}
                    >
                      {outcome === 'VICTORY' ? <Trophy className="w-5 h-5" /> : <Skull className="w-5 h-5" />}
                    </div>
                    <div className="min-w-0">
                      <div className="text-[10px] font-mono text-[#D9B675] uppercase truncate">
                        {config.modeTitle}
                      </div>
                      <h3
                        className={`text-lg sm:text-xl font-bold leading-tight ${
                          outcome === 'VICTORY' ? 'text-amber-300' : 'text-rose-400'
                        }`}
                        style={{ fontFamily: 'var(--font-display)' }}
                      >
                        {outcome === 'VICTORY' ? 'LEVEL COMPLETE' : config.isRaid ? 'RAID FINISHED' : 'DEFEAT'}
                      </h3>
                      <p className="text-xs text-slate-300 truncate">{config.stageTitle}</p>
                    </div>
                  </div>

                  {outcome === 'VICTORY' && (
                    <div className="flex items-center gap-1 shrink-0 bg-[#090C16]/85 border border-white/10 px-2.5 py-1.5">
                      {[1, 2, 3].map((i) => (
                        <Star
                          key={i}
                          className={`w-4 h-4 ${
                            i <= stars ? 'text-amber-400 fill-amber-400' : 'text-slate-700 fill-slate-800'
                          }`}
                        />
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex-1 overflow-y-auto p-4 space-y-3">
                  <div className="grid grid-cols-3 gap-2 bg-[#0B0E1A] border border-white/10 p-2.5 text-center text-xs font-mono">
                    <div>
                      <div className="text-[10px] text-slate-400">DAMAGE</div>
                      <div className="text-amber-300 font-bold tabular-nums mt-0.5">
                        {damageDealt.toLocaleString()}
                      </div>
                    </div>
                    <div className="border-x border-white/10">
                      <div className="text-[10px] text-slate-400">WAVES</div>
                      <div className="text-sky-300 font-bold tabular-nums mt-0.5">{roundNum}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">SQUAD HP</div>
                      <div className="text-emerald-300 font-bold tabular-nums mt-0.5">{hpLeftPct}%</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {heroesList.map((hero) => {
                      const dmg = heroDmgRef.current[hero.uid] || 0;
                      const isMvp = outcome === 'VICTORY' && topDmg > 0 && dmg === topDmg && !mvpTaken;
                      if (isMvp) mvpTaken = true;
                      const hpPct = hero.maxHp > 0 ? Math.max(0, Math.round((hero.hp / hero.maxHp) * 100)) : 0;

                      return (
                        <div
                          key={hero.uid}
                          className={`p-2 border flex sm:flex-col items-center gap-2 ${
                            isMvp ? 'bg-[#181B33] border-amber-400/80' : 'bg-[#12172A] border-white/10'
                          } ${hero.hp <= 0 ? 'opacity-60' : ''}`}
                        >
                          <div className="w-10 h-10 shrink-0 bg-[#090C16] border border-white/10 flex items-center justify-center">
                            <PixelSprite
                              character={hero.charDef}
                              mode="BATTLE"
                              anim={outcome === 'VICTORY' && hero.hp > 0 ? 'VICTORY' : 'IDLE'}
                              size={36}
                              formMode={hero.formMode || 'BASE'}
                              customImageUrl={hero.customImageUrl}
                            />
                          </div>
                          <div className="min-w-0 flex-1 sm:w-full">
                            <div className="flex items-center justify-between gap-1 text-[11px]">
                              <span className="font-bold text-white truncate">{hero.name}</span>
                              {isMvp && (
                                <span className="inline-flex items-center gap-0.5 text-[9px] font-mono font-bold text-amber-300 shrink-0">
                                  <Crown className="w-2.5 h-2.5" /> MVP
                                </span>
                              )}
                            </div>
                            <div className="flex items-center justify-between text-[10px] font-mono text-slate-400 tabular-nums mt-0.5">
                              <span>HP {hpPct}%</span>
                              <span className="text-amber-200">{dmg.toLocaleString()}</span>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="px-4 py-3 bg-[#0C101E] border-t border-white/10">
                  <button
                    onClick={() => {
                      soundFx.tap();
                      config.onFinish({
                        outcome,
                        damageDealt,
                        remainingHpRatio: computeRemainingHpRatio(),
                        turnsUsed: roundNum,
                      });
                    }}
                    className="w-full min-h-[44px] bg-gradient-to-r from-[#D9B675] to-[#F3CF86] hover:brightness-105 text-[#090B14] font-bold text-sm pixel-btn cursor-pointer whitespace-nowrap"
                    style={{ fontFamily: 'var(--font-display)' }}
                  >
                    {outcome === 'VICTORY' || config.isRaid ? 'รับรางวัล & ดำเนินการต่อ →' : 'กลับหน้าโหมด'}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}
      </div>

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
    </div>
  );
};
