import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  Coins,
  Crown,
  Flame,
  Heart,
  Lock,
  Pause,
  Play,
  RefreshCw,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Unlock,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { CHARACTER_MAP } from '../../data/characters';
import {
  CHESS_ALL_ITEMS_MAP,
  CHESS_COMPLETED_ITEMS,
  CHESS_COST_COLORS,
  CHESS_MATCH_ROUNDS,
  CHESS_RIVALS,
  CHESS_SHOP_ODDS,
  CHESS_TRAITS,
  CHESS_UNIT_MAP,
  CHESS_XP_TO_NEXT,
  ChessAugmentDef,
  ChessComponentId,
  ChessTraitId,
} from '../../data/riderChessData';
import {
  CHESS_BENCH_SIZE,
  CHESS_COLS,
  CHESS_ROWS,
  ChessCombatState,
  ChessCombatUnit,
  ChessOwnedUnit,
  ChessRivalState,
  ChessShopSlot,
  computeActiveTraits,
  computeTeamCap,
  createInitialPool,
  equipItemToOwnedUnit,
  generateRivalEnemyUnits,
  getUnitSellValue,
  getUnitTraitsWithItems,
  initChessCombat,
  pickRandomAugments,
  rollChessShop,
  stepChessCombat,
  tryMergeOwnedUnits,
} from '../../utils/riderChessEngine';
import { MUTEKI_ASSETS } from '../../utils/mutekiUnlock';
import { soundFx } from '../../utils/soundFx';
import { PixelImpactVfx, PixelSprite } from '../PixelSprite';

export interface RiderChessMatchResult {
  placement: number; // 1..8
  finalStage: string;
  threeStarCount: number;
  winsCount: number;
  gashatAwarded?: 'MAXIMUM_MIGHTY_X' | 'HYPER_MUTEKI' | null;
  rewards: {
    gems: number;
    gold: number;
    coreCrystal: number;
    commanderExp: number;
    chessPoints: number;
  };
}

interface RiderChessArenaProps {
  soundEnabled: boolean;
  onToggleSound: () => void;
  hasMaximumGashat?: boolean;
  hasHyperMutekiGashat?: boolean;
  onFinishMatch: (result: RiderChessMatchResult) => void;
  onExitArena: () => void;
}

const COMPONENT_IDS: ChessComponentId[] = ['sword', 'bow', 'rod', 'vest', 'belt', 'spatula'];

export const RiderChessArena: React.FC<RiderChessArenaProps> = ({
  soundEnabled,
  onToggleSound,
  hasMaximumGashat = false,
  hasHyperMutekiGashat = false,
  onFinishMatch,
  onExitArena,
}) => {
  // Core Match State
  const [roundIdx, setRoundIdx] = useState(0);
  const [phase, setPhase] = useState<'PREP' | 'COMBAT' | 'ROUND_END' | 'MATCH_OVER'>('PREP');
  const [prepTimer, setPrepTimer] = useState(28);
  const [timerPaused, setTimerPaused] = useState(false);
  const [combatSpeed, setCombatSpeed] = useState<1 | 2 | 3>(1);

  // Player Economy & Board State
  const [playerHp, setPlayerHp] = useState(100);
  const [gold, setGold] = useState(10);
  const [level, setLevel] = useState(3);
  const [xp, setXp] = useState(0);
  const [streak, setStreak] = useState(0); // positive = win streak, negative = loss streak
  const [winsCount, setWinsCount] = useState(0);
  const [freeRerolls, setFreeRerolls] = useState(0);
  const [shopLocked, setShopLocked] = useState(false);

  const [pool, setPool] = useState<Record<string, number>>(() => createInitialPool());
  const [ownedUnits, setOwnedUnits] = useState<ChessOwnedUnit[]>(() => {
    const starter: ChessOwnedUnit = {
      uid: `u-init-${Date.now()}`,
      charId: 'PR-015',
      star: 1,
      items: [],
      location: 'BOARD',
      row: 4,
      col: 3,
    };
    return [starter];
  });
  const [itemBench, setItemBench] = useState<string[]>(['sword', 'spatula']);
  const [shopSlots, setShopSlots] = useState<ChessShopSlot[]>(() =>
    rollChessShop(3, createInitialPool())
  );
  const [augments, setAugments] = useState<ChessAugmentDef[]>([]);
  const [pendingAugmentChoices, setPendingAugmentChoices] = useState<ChessAugmentDef[] | null>(null);
  const [augmentRerollUsed, setAugmentRerollUsed] = useState(false);

  // Rivals State
  const [rivals, setRivals] = useState<ChessRivalState[]>(() =>
    CHESS_RIVALS.map((t) => ({
      id: t.id,
      template: t,
      hp: 100,
      eliminated: false,
      level: 3,
    }))
  );
  const [currentRivalId, setCurrentRivalId] = useState<string | null>(null);

  // Combat & UI State
  const [combatState, setCombatState] = useState<ChessCombatState | null>(null);
  const [selectedUnitUid, setSelectedUnitUid] = useState<string | null>(null);
  const [selectedItemIdx, setSelectedItemIdx] = useState<number | null>(null);
  const [leftTab, setLeftTab] = useState<'TRAITS' | 'LOBBY'>('TRAITS');
  const [rightTab, setRightTab] = useState<'ITEMS' | 'DAMAGE'>('ITEMS');
  const [hoveredTrait, setHoveredTrait] = useState<ChessTraitId | null>(null);
  const [showRecipes, setShowRecipes] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [mergeBanner, setMergeBanner] = useState<{ charId: string; star: 2 | 3 } | null>(null);
  const [threeStarMerges, setThreeStarMerges] = useState(0);
  const [matchResult, setMatchResult] = useState<RiderChessMatchResult | null>(null);
  const [dragUnitUid, setDragUnitUid] = useState<string | null>(null);

  const currentRound = CHESS_MATCH_ROUNDS[Math.min(roundIdx, CHESS_MATCH_ROUNDS.length - 1)];

  const boardUnits = useMemo(
    () => ownedUnits.filter((u) => u.location === 'BOARD'),
    [ownedUnits]
  );
  const benchUnits = useMemo(
    () => ownedUnits.filter((u) => u.location === 'BENCH'),
    [ownedUnits]
  );

  const teamCap = useMemo(
    () => computeTeamCap(level, ownedUnits, itemBench, augments),
    [level, ownedUnits, itemBench, augments]
  );

  const activeTraits = useMemo(
    () => computeActiveTraits(boardUnits.map((u) => ({ charId: u.charId, items: u.items }))),
    [boardUnits]
  );

  const interestCap = useMemo(() => {
    let cap = 5;
    for (const a of augments) {
      if (a.effect.interestCap) cap = Math.max(cap, a.effect.interestCap);
    }
    return cap;
  }, [augments]);

  const currentInterest = Math.min(interestCap, Math.floor(gold / 10));

  const previewEnemyUnits = useMemo(() => {
    if (currentRound.isCreepRound && currentRound.creepEnemies) {
      return currentRound.creepEnemies.map((c, i) => ({
        uid: `preview-creep-${i}`,
        name: c.enemyDef.name,
        enemyDef: c.enemyDef,
        charId: undefined as string | undefined,
        star: c.star,
        row: c.row,
        col: c.col,
      }));
    }
    const activeRivals = rivals.filter((r) => !r.eliminated);
    const rival =
      activeRivals.find((r) => r.id === currentRivalId) ||
      activeRivals[roundIdx % Math.max(1, activeRivals.length)];
    if (!rival) return [];
    const generated = generateRivalEnemyUnits(rival.template, currentRound.stageNum, currentRound.roundNum);
    return generated.map((g, i) => ({
      uid: `preview-rival-${i}`,
      name: g.def.name,
      enemyDef: undefined,
      charId: g.def.charId,
      star: g.star,
      row: g.row,
      col: g.col,
    }));
  }, [currentRound, rivals, currentRivalId, roundIdx]);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((cur) => (cur === msg ? null : cur));
    }, 2400);
  }, []);

  // Pick rival at start of PvP rounds
  useEffect(() => {
    if (!currentRound.isCreepRound) {
      const alive = rivals.filter((r) => !r.eliminated);
      if (alive.length > 0) {
        const picked = alive[roundIdx % alive.length];
        setCurrentRivalId(picked.id);
      }
    } else {
      setCurrentRivalId(null);
    }
  }, [roundIdx, currentRound.isCreepRound]);

  // Trigger Augment modal on 2-1, 3-1, 4-1
  useEffect(() => {
    if (phase === 'PREP' && currentRound.hasAugmentChoice && augments.length < currentRound.stageNum - 1) {
      const choices = pickRandomAugments(augments.map((a) => a.id), 3);
      if (choices.length > 0) {
        setAugmentRerollUsed(false);
        setPendingAugmentChoices(choices);
      }
    }
  }, [phase, currentRound, augments]);

  const countOwnedCopies = useCallback(
    (charId: string) => {
      let total = 0;
      for (const u of ownedUnits) {
        if (u.charId === charId) {
          total += u.star === 1 ? 1 : u.star === 2 ? 3 : 9;
        }
      }
      return total;
    },
    [ownedUnits]
  );

  const handleBuyUnit = (slot: ChessShopSlot) => {
    if (phase === 'COMBAT' || phase === 'MATCH_OVER') {
      showToast('ซื้อหมากได้ระหว่างช่วงเตรียมตัว (PREP) เท่านั้น');
      return;
    }
    if (!slot.charId || slot.purchased) return;
    const def = CHESS_UNIT_MAP[slot.charId];
    if (!def) return;
    if (gold < def.cost) {
      showToast(`ต้องการ ${def.cost} Gold!`);
      return;
    }

    // Check if buying completes a 2-star merge even if bench is full
    const sameStar1Count = ownedUnits.filter((u) => u.charId === def.charId && u.star === 1).length;
    const usedBenchIndices = new Set(benchUnits.map((u) => u.benchIndex));
    let freeBenchIdx = -1;
    for (let i = 0; i < CHESS_BENCH_SIZE; i++) {
      if (!usedBenchIndices.has(i)) {
        freeBenchIdx = i;
        break;
      }
    }

    if (freeBenchIdx === -1 && sameStar1Count < 2) {
      showToast('ม้านั่ง (Bench) เต็ม 9 ช่องแล้ว! ขายหรือวางลงกระดานก่อน');
      return;
    }

    soundFx.tap();
    const newUnit: ChessOwnedUnit = {
      uid: `u-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      charId: def.charId,
      star: 1,
      items: [],
      location: 'BENCH',
      benchIndex: freeBenchIdx >= 0 ? freeBenchIdx : 0,
    };

    const mergeResult = tryMergeOwnedUnits([...ownedUnits, newUnit], itemBench);
    setOwnedUnits(mergeResult.units);
    setItemBench(mergeResult.itemBench);
    setGold((g) => g - def.cost);
    setShopSlots((prev) =>
      prev.map((s) => (s.slotIndex === slot.slotIndex ? { ...s, purchased: true } : s))
    );
    setPool((prev) => ({
      ...prev,
      [def.charId]: Math.max(0, (prev[def.charId] || 1) - 1),
    }));

    if (mergeResult.mergedEvents.length > 0) {
      const topMerge = mergeResult.mergedEvents[mergeResult.mergedEvents.length - 1];
      soundFx.ultimate();
      setMergeBanner({ charId: topMerge.charId, star: topMerge.newStar });
      window.setTimeout(() => setMergeBanner(null), 2000);
      if (topMerge.newStar === 3) {
        setThreeStarMerges((c) => c + 1);
      }
    }
  };

  const handleRerollShop = () => {
    if (phase === 'COMBAT' || phase === 'MATCH_OVER') return;
    if (freeRerolls > 0) {
      soundFx.tap();
      setFreeRerolls((r) => r - 1);
      setShopSlots(rollChessShop(level, pool));
      return;
    }
    if (gold < 2) {
      showToast('ต้องการ 2 Gold เพื่อรีโรลร้านค้า');
      return;
    }
    soundFx.tap();
    setGold((g) => g - 2);
    setShopSlots(rollChessShop(level, pool));
  };

  const handleBuyXp = () => {
    if (phase === 'COMBAT' || phase === 'MATCH_OVER' || level >= 9) return;
    if (gold < 4) {
      showToast('ต้องการ 4 Gold เพื่อซื้อ XP (+4 XP)');
      return;
    }
    soundFx.buff();
    setGold((g) => g - 4);
    let nextXp = xp + 4;
    let nextLv = level;
    while (nextLv < 9 && nextXp >= CHESS_XP_TO_NEXT[nextLv]) {
      nextXp -= CHESS_XP_TO_NEXT[nextLv];
      nextLv += 1;
    }
    setLevel(nextLv);
    setXp(nextXp);
  };

  const handleSellUnit = (uid: string) => {
    if (phase !== 'PREP') {
      showToast('ขายหมากได้เฉพาะช่วง PREP');
      return;
    }
    const unit = ownedUnits.find((u) => u.uid === uid);
    if (!unit) return;
    if (ownedUnits.length <= 1 && boardUnits.length <= 1) {
      showToast('ควรมีหมากอย่างน้อย 1 ตัวไว้ในทีม');
      return;
    }
    soundFx.tap();
    const val = getUnitSellValue(unit.charId, unit.star);
    const copies = unit.star === 1 ? 1 : unit.star === 2 ? 3 : 9;
    setGold((g) => g + val);
    setItemBench((prev) => [...prev, ...unit.items]);
    setPool((prev) => ({
      ...prev,
      [unit.charId]: (prev[unit.charId] || 0) + copies,
    }));
    setOwnedUnits((prev) => prev.filter((u) => u.uid !== uid));
    if (selectedUnitUid === uid) setSelectedUnitUid(null);
  };

  const handleEquipItemOnUnit = (unitUid: string, itemBenchIndex: number) => {
    if (phase !== 'PREP') {
      showToast('สวมใส่ไอเทมได้เฉพาะช่วง PREP');
      return;
    }
    const itemId = itemBench[itemBenchIndex];
    const unit = ownedUnits.find((u) => u.uid === unitUid);
    if (!itemId || !unit) return;

    const res = equipItemToOwnedUnit(unit, itemId);
    if (!res.equipped) {
      showToast('หมากตัวนี้ใส่ไอเทมครบ 3 ชิ้นแล้ว!');
      return;
    }
    soundFx.buff();
    setOwnedUnits((prev) => prev.map((u) => (u.uid === unitUid ? res.updatedUnit : u)));
    setItemBench((prev) => prev.filter((_, idx) => idx !== itemBenchIndex));
    setSelectedItemIdx(null);
    if (res.craftedItem) {
      const crafted = CHESS_ALL_ITEMS_MAP[res.craftedItem];
      showToast(`✨ ผสมสำเร็จ: ${crafted?.name || res.craftedItem}!`);
    }
  };

  const moveUnitToHex = (unitUid: string, targetRow: number, targetCol: number) => {
    if (phase !== 'PREP') return;
    if (targetRow < 3 || targetRow >= CHESS_ROWS || targetCol < 0 || targetCol >= CHESS_COLS) return;

    const unit = ownedUnits.find((u) => u.uid === unitUid);
    if (!unit) return;
    const occupant = ownedUnits.find(
      (u) => u.location === 'BOARD' && u.row === targetRow && u.col === targetCol
    );

    if (unit.location === 'BENCH' && !occupant && boardUnits.length >= teamCap) {
      showToast(`กระดานเต็ม ${teamCap}/${teamCap} แล้ว! อัปเลเวลหรือสวม Tactician Crown เพื่อเพิ่มช่อง`);
      return;
    }

    soundFx.tap();
    setOwnedUnits((prev) =>
      prev.map((u) => {
        if (u.uid === unit.uid) {
          return {
            ...u,
            location: 'BOARD',
            row: targetRow,
            col: targetCol,
            benchIndex: undefined,
          };
        }
        if (occupant && u.uid === occupant.uid) {
          if (unit.location === 'BOARD') {
            return { ...u, location: 'BOARD', row: unit.row, col: unit.col };
          }
          return {
            ...u,
            location: 'BENCH',
            benchIndex: unit.benchIndex,
            row: undefined,
            col: undefined,
          };
        }
        return u;
      })
    );
    setSelectedUnitUid(null);
  };

  const moveUnitToBench = (unitUid: string, targetBenchIdx: number) => {
    if (phase !== 'PREP') return;
    const unit = ownedUnits.find((u) => u.uid === unitUid);
    if (!unit) return;
    const occupant = ownedUnits.find(
      (u) => u.location === 'BENCH' && u.benchIndex === targetBenchIdx
    );

    if (unit.location === 'BOARD' && !occupant && boardUnits.length <= 1) {
      showToast('ต้องมีไรเดอร์อย่างน้อย 1 ตัวบนกระดาน');
      return;
    }

    soundFx.tap();
    setOwnedUnits((prev) =>
      prev.map((u) => {
        if (u.uid === unit.uid) {
          return {
            ...u,
            location: 'BENCH',
            benchIndex: targetBenchIdx,
            row: undefined,
            col: undefined,
          };
        }
        if (occupant && u.uid === occupant.uid) {
          if (unit.location === 'BENCH') {
            return { ...u, location: 'BENCH', benchIndex: unit.benchIndex };
          }
          return {
            ...u,
            location: 'BOARD',
            row: unit.row,
            col: unit.col,
            benchIndex: undefined,
          };
        }
        return u;
      })
    );
    setSelectedUnitUid(null);
  };

  const handleSelectAugment = (aug: ChessAugmentDef) => {
    soundFx.ultimate();
    setAugments((prev) => [...prev, aug]);
    setPendingAugmentChoices(null);

    if (aug.effect.goldBonus) setGold((g) => g + aug.effect.goldBonus!);
    if (aug.effect.xpBonus) {
      let nextXp = xp + aug.effect.xpBonus;
      let nextLv = level;
      while (nextLv < 9 && nextXp >= CHESS_XP_TO_NEXT[nextLv]) {
        nextXp -= CHESS_XP_TO_NEXT[nextLv];
        nextLv += 1;
      }
      setLevel(nextLv);
      setXp(nextXp);
    }
    if (aug.effect.grantComponents) {
      setItemBench((prev) => [...prev, ...aug.effect.grantComponents!]);
    }
    if (aug.effect.freeRerollsPerRound) {
      setFreeRerolls((r) => r + aug.effect.freeRerollsPerRound!);
    }
    showToast(`✨ เลือก Augment: ${aug.name}`);
  };

  const finalizeMatch = useCallback(
    (placement: number, stageLbl: string, totalWins: number) => {
      const placementMult = Math.max(1, 9 - placement);
      const gashatAwarded: RiderChessMatchResult['gashatAwarded'] =
        placement === 1
          ? !hasMaximumGashat
            ? 'MAXIMUM_MIGHTY_X'
            : !hasHyperMutekiGashat
            ? 'HYPER_MUTEKI'
            : null
          : null;
      const result: RiderChessMatchResult = {
        placement,
        finalStage: stageLbl,
        threeStarCount: threeStarMerges,
        winsCount: totalWins,
        gashatAwarded,
        rewards: {
          gems: placement === 1 ? 320 : placement <= 4 ? 140 + placementMult * 22 : 60 + placementMult * 12,
          gold: 600 + placementMult * 350,
          coreCrystal: placement <= 2 ? 8 : placement <= 4 ? 5 : 2,
          commanderExp: 180 + placementMult * 75,
          chessPoints: placement === 1 ? 150 : placement <= 4 ? 60 + placementMult * 15 : 20,
        },
      };
      setPhase('MATCH_OVER');
      setMatchResult(result);
      onFinishMatch(result);
    },
    [hasHyperMutekiGashat, hasMaximumGashat, onFinishMatch, threeStarMerges]
  );

  const startCombatPhase = useCallback(() => {
    if (phase !== 'PREP') return;
    if (pendingAugmentChoices) return;

    // Auto-deploy from bench if board empty
    let activeBoard = boardUnits;
    if (activeBoard.length === 0 && benchUnits.length > 0) {
      const first = benchUnits[0];
      setOwnedUnits((prev) =>
        prev.map((u) =>
          u.uid === first.uid
            ? { ...u, location: 'BOARD', row: 4, col: 3, benchIndex: undefined }
            : u
        )
      );
      activeBoard = [{ ...first, location: 'BOARD', row: 4, col: 3, benchIndex: undefined }];
    }

    const activeRival = rivals.find((r) => r.id === currentRivalId && !r.eliminated) || rivals.find((r) => !r.eliminated);
    const initialCombat = initChessCombat({
      playerBoardUnits: activeBoard,
      playerTraits: computeActiveTraits(activeBoard.map((u) => ({ charId: u.charId, items: u.items }))),
      playerAugments: augments,
      creepEnemies: currentRound.isCreepRound ? currentRound.creepEnemies : undefined,
      rival:
        !currentRound.isCreepRound && activeRival
          ? {
              template: activeRival.template,
              stageNum: currentRound.stageNum,
              roundNum: currentRound.roundNum,
            }
          : undefined,
    });

    soundFx.attack();
    ultAudioUsedInRoundRef.current = false;
    setSelectedUnitUid(null);
    setSelectedItemIdx(null);
    setCombatState(initialCombat);
    setPhase('COMBAT');
  }, [phase, pendingAugmentChoices, boardUnits, benchUnits, rivals, currentRivalId, augments, currentRound]);

  // Prep countdown timer
  useEffect(() => {
    if (phase !== 'PREP' || timerPaused || pendingAugmentChoices) return;
    const id = window.setInterval(() => {
      setPrepTimer((t) => {
        if (t <= 1) {
          window.clearInterval(id);
          startCombatPhase();
          return 0;
        }
        return t - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [phase, timerPaused, pendingAugmentChoices, startCombatPhase]);

  // Real-time combat simulation loop
  const combatSpeedRef = useRef(combatSpeed);
  combatSpeedRef.current = combatSpeed;
  const ultAudioUsedInRoundRef = useRef(false);

  useEffect(() => {
    if (phase !== 'COMBAT') return;
    const tickMs = 80;
    const timer = window.setInterval(() => {
      setCombatState((prev) => {
        if (!prev || prev.finished) return prev;
        return stepChessCombat(prev, tickMs * combatSpeedRef.current);
      });
    }, tickMs);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Play Ultimate / Finisher audio (Zeztz, Ex-Aid & Build Base) & combat hits in Rider Chess
  useEffect(() => {
    if (phase !== 'COMBAT' || !combatState) return;
    const casts = combatState.castEvents || [];
    if (casts.length > 0) {
      const allowUltAudio = soundFx.shouldPlayUltimateAudio(ultAudioUsedInRoundRef.current);
      ultAudioUsedInRoundRef.current = true;
      if (allowUltAudio) {
        const zeztzCast = casts.find((ev) => ev.charId === 'PR-L01');
        if (zeztzCast) {
          soundFx.playZeztzFinisherClip(
            zeztzCast.star >= 3,
            combatSpeedRef.current,
            'zeztz-chess',
            2600
          );
        }
        const exAidCast = casts.find((ev) => ev.charId === 'PR-020' && ev.star < 3);
        if (exAidCast) {
          soundFx.playExAidFinisherClip(
            combatSpeedRef.current,
            'exaid-chess',
            12000
          );
        }
        const buildCast = casts.find((ev) => ev.charId === 'PR-019' && ev.star < 3);
        if (buildCast) {
          soundFx.playBuildFinisherClip(
            combatSpeedRef.current,
            'build-chess',
            12000
          );
        }
        const oooCast = casts.find((ev) => ev.charId === 'PR-005' && ev.star < 3);
        if (oooCast) {
          soundFx.playOooFinisherClip(
            combatSpeedRef.current,
            'ooo-chess',
            10000
          );
        }
        if (
          casts.some(
            (ev) =>
              ev.charId !== 'PR-L01' &&
              !(ev.charId === 'PR-020' && ev.star < 3) &&
              !(ev.charId === 'PR-019' && ev.star < 3) &&
              !(ev.charId === 'PR-005' && ev.star < 3)
          )
        ) {
          soundFx.ultimateThrottled(420);
        }
      }
    } else if ((combatState.attackHits || 0) > 0) {
      soundFx.attackThrottled(240);
    }
  }, [phase, combatState]);

  useEffect(() => {
    if (phase !== 'COMBAT') {
      soundFx.fadeOutManagedClip('zeztz-chess', 480);
      soundFx.fadeOutManagedClip('exaid-chess', 550);
      soundFx.fadeOutManagedClip('build-chess', 550);
    }
    return () => {
      soundFx.fadeOutManagedClip('zeztz-chess', 350);
      soundFx.fadeOutManagedClip('exaid-chess', 350);
      soundFx.fadeOutManagedClip('build-chess', 350);
    };
  }, [phase]);

  // Handle combat end -> apply HP damage, rewards, economy, rivals elimination, advance round
  useEffect(() => {
    if (phase !== 'COMBAT' || !combatState?.finished) return;

    setPhase('ROUND_END');

    const won = combatState.winner === 'PLAYER';
    const nextWins = won ? winsCount + 1 : winsCount;
    if (won) {
      soundFx.victory();
      setWinsCount(nextWins);
    } else {
      soundFx.hit();
    }

    // Update Streak
    const nextStreak = won ? (streak > 0 ? streak + 1 : 1) : streak < 0 ? streak - 1 : -1;
    setStreak(nextStreak);

    // Damage to player if lost
    let nextPlayerHp = playerHp;
    if (!won) {
      const dmg = 4 + currentRound.stageNum * 3 + combatState.enemySurvivors * 3;
      nextPlayerHp = Math.max(0, playerHp - dmg);
      setPlayerHp(nextPlayerHp);
    }

    // Update Rivals HP simulation
    const nextRivals = rivals.map((r, idx) => {
      if (r.eliminated) return r;
      if (!currentRound.isCreepRound && r.id === currentRivalId && won) {
        const dmgToRival = 6 + currentRound.stageNum * 3 + combatState.playerSurvivors * 3;
        const hp = Math.max(0, r.hp - dmgToRival);
        return {
          ...r,
          hp,
          eliminated: hp <= 0,
          eliminatedRound: hp <= 0 ? roundIdx : undefined,
        };
      }
      // Simulate passive PvP skirmishes among other rivals
      if (!currentRound.isCreepRound && (idx + roundIdx) % 2 === 0) {
        const passiveDmg = 5 + currentRound.stageNum * 2 + Math.floor(Math.random() * 6);
        const hp = Math.max(0, r.hp - passiveDmg);
        return {
          ...r,
          hp,
          eliminated: hp <= 0,
          eliminatedRound: hp <= 0 ? roundIdx : undefined,
        };
      }
      return r;
    });
    setRivals(nextRivals);

    // Drop Items & Gold on Creep Rounds
    if (currentRound.isCreepRound && won) {
      const dropped: string[] = [];
      for (let i = 0; i < currentRound.dropItemsCount; i++) {
        // Higher chance of Golden Spatula on boss creep rounds!
        const rollSpat = currentRound.stageNum >= 2 && Math.random() < 0.35;
        const comp = rollSpat
          ? 'spatula'
          : COMPONENT_IDS[Math.floor(Math.random() * 5)];
        dropped.push(comp);
      }
      if (dropped.length > 0) {
        setItemBench((prev) => [...prev, ...dropped]);
      }
      if (currentRound.dropGold > 0) {
        setGold((g) => g + currentRound.dropGold);
      }
    }

    // Check Match Over (Player eliminated OR all rivals eliminated OR final round 5-3 won)
    const aliveRivalsCount = nextRivals.filter((r) => !r.eliminated).length;
    if (nextPlayerHp <= 0) {
      const placement = Math.min(8, aliveRivalsCount + 1);
      window.setTimeout(() => {
        finalizeMatch(placement, currentRound.stageLabel, nextWins);
      }, 1300);
      return;
    }

    if (aliveRivalsCount === 0 || (roundIdx >= CHESS_MATCH_ROUNDS.length - 1 && won)) {
      window.setTimeout(() => {
        finalizeMatch(1, currentRound.stageLabel, nextWins);
      }, 1300);
      return;
    }

    // Advance to next round after short summary pause
    window.setTimeout(() => {
      const streakAbs = Math.abs(nextStreak);
      const streakGold = streakAbs >= 5 ? 3 : streakAbs >= 3 ? 2 : streakAbs >= 2 ? 1 : 0;
      const winBonus = won ? 1 : 0;
      const baseRoundGold = 5;
      const interestGold = Math.min(interestCap, Math.floor(gold / 10));

      setGold((g) => g + baseRoundGold + interestGold + streakGold + winBonus);

      // Passive +2 XP per round
      let nextXp = xp + 2;
      let nextLv = level;
      while (nextLv < 9 && nextXp >= CHESS_XP_TO_NEXT[nextLv]) {
        nextXp -= CHESS_XP_TO_NEXT[nextLv];
        nextLv += 1;
      }
      setLevel(nextLv);
      setXp(nextXp);

      const freeFromAug = augments.reduce((s, a) => s + (a.effect.freeRerollsPerRound || 0), 0);
      setFreeRerolls(freeFromAug);

      if (!shopLocked) {
        setShopSlots(rollChessShop(nextLv, pool));
      } else {
        setShopLocked(false);
      }

      setRoundIdx((r) => Math.min(CHESS_MATCH_ROUNDS.length - 1, r + 1));
      setPrepTimer(28);
      setCombatState(null);
      setPhase('PREP');
    }, 1450);
  }, [phase, combatState]);

  const selectedUnit = useMemo(
    () => ownedUnits.find((u) => u.uid === selectedUnitUid) || null,
    [ownedUnits, selectedUnitUid]
  );

  // Lobby sorted standings (Player + 7 Rivals)
  const lobbyStandings = useMemo(() => {
    const entries = [
      { id: 'PLAYER', name: 'คุณ (Commander)', hp: playerHp, isPlayer: true, eliminated: playerHp <= 0 },
      ...rivals.map((r) => ({
        id: r.id,
        name: r.template.name,
        hp: r.hp,
        isPlayer: false,
        eliminated: r.eliminated,
      })),
    ];
    return entries.sort((a, b) => b.hp - a.hp);
  }, [playerHp, rivals]);

  // Combat Damage Meter sorted
  const damageMeter = useMemo(() => {
    if (!combatState) return [];
    return combatState.units
      .filter((u) => u.side === 'PLAYER')
      .sort((a, b) => b.damageDealt - a.damageDealt);
  }, [combatState]);

  const maxDamageInMeter = Math.max(1, damageMeter[0]?.damageDealt || 1);
  const currentOdds = CHESS_SHOP_ODDS[Math.max(3, Math.min(9, level))];

  return (
    <div className="fixed inset-0 z-[75] bg-[#060811] text-[#F1EDE4] flex flex-col overflow-hidden select-none">
      {/* Kamen Rider Stage Atmosphere */}
      <img
        src={currentRound.bgImage}
        alt=""
        aria-hidden="true"
        referrerPolicy="no-referrer"
        className="absolute inset-0 w-full h-full object-cover object-center opacity-75 pointer-events-none transition-opacity duration-500"
      />
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(ellipse at 50% 44%, rgba(7,10,20,0.16) 0%, rgba(7,10,20,0.48) 64%, rgba(4,6,14,0.82) 100%)',
        }}
      />
      <div className="absolute inset-x-0 top-0 h-20 bg-gradient-to-b from-[#050711]/85 to-transparent pointer-events-none" />
      <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-[#050711]/90 to-transparent pointer-events-none" />

      {/* TOP KAMEN RIDER DRIVER HUD */}
      <header className="relative z-20 h-11 sm:h-12 bg-[#080C18]/84 backdrop-blur-sm border-b border-[#D9B675]/55 px-2 sm:px-3.5 flex items-center justify-between gap-2 shrink-0 overflow-x-auto no-scrollbar shadow-[0_4px_20px_rgba(0,0,0,0.55)]">
        <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
          <button
            onClick={() => {
              soundFx.tap();
              onExitArena();
            }}
            className="h-8 px-2.5 bg-[#161C31]/90 hover:bg-rose-900/80 border border-slate-500/60 text-slate-100 text-[11px] sm:text-xs font-bold inline-flex items-center gap-1 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
          >
            <X className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">ออก</span>
          </button>

          <div className="flex items-center gap-1.5 bg-[#12172B]/90 border border-[#D9B675]/60 px-2.5 py-1 shrink-0 shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]">
            <Crown className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="text-[11px] sm:text-xs font-mono font-bold text-amber-300 whitespace-nowrap">
              {currentRound.stageLabel}
            </span>
            <span className="hidden md:inline text-[11px] text-slate-200 truncate max-w-[175px]">
              · {currentRound.title}
            </span>
          </div>

          <div
            className={`px-2.5 py-1 text-[11px] sm:text-xs font-mono font-bold border shrink-0 tabular-nums whitespace-nowrap ${
              phase === 'COMBAT'
                ? combatState?.overtime
                  ? 'bg-rose-950/90 border-rose-400 text-rose-200'
                  : 'bg-orange-950/85 border-orange-400 text-orange-200'
                : 'bg-emerald-950/85 border-emerald-400/80 text-emerald-200'
            }`}
          >
            {phase === 'PREP'
              ? `PREP ${prepTimer}s`
              : phase === 'COMBAT'
                ? combatState?.overtime
                  ? 'OVERTIME!'
                  : 'COMBAT'
                : phase === 'ROUND_END'
                  ? combatState?.winner === 'PLAYER'
                    ? 'VICTORY!'
                    : 'DEFEAT'
                  : 'FINISHED'}
          </div>

          {phase === 'PREP' && (
            <button
              onClick={() => setTimerPaused((p) => !p)}
              title={timerPaused ? 'เปิดนับเวลาถอยหลัง' : 'หยุดเวลาชั่วคราว'}
              className="h-8 w-8 bg-[#12182D]/90 hover:bg-[#1E2744] border border-slate-500/60 flex items-center justify-center cursor-pointer shrink-0"
            >
              {timerPaused ? <Play className="w-3.5 h-3.5 text-emerald-300" /> : <Pause className="w-3.5 h-3.5 text-amber-300" />}
            </button>
          )}

          <button
            onClick={() => setCombatSpeed((s) => (s === 1 ? 2 : s === 2 ? 3 : 1))}
            className="h-8 px-2.5 bg-[#12182D]/90 hover:bg-[#1E2849] border border-cyan-400/50 text-cyan-300 text-[11px] font-mono font-bold cursor-pointer shrink-0 tabular-nums whitespace-nowrap"
          >
            {combatSpeed}×
          </button>
        </div>

        {/* Center Rider Driver Core KPIs */}
        <div className="flex items-center gap-1.5 sm:gap-2.5 text-[11px] sm:text-xs font-mono tabular-nums shrink-0">
          <div className="flex items-center gap-1.5 bg-[#1B1020]/90 border border-rose-500/60 px-2.5 py-1 whitespace-nowrap">
            <Heart className="w-3.5 h-3.5 text-rose-400 fill-rose-500/40 shrink-0" />
            <span className="font-bold text-rose-100">{playerHp}</span>
          </div>

          <div
            className={`flex items-center gap-1.5 px-2.5 py-1 border whitespace-nowrap ${
              boardUnits.length < teamCap
                ? 'bg-amber-950/80 border-amber-400 text-amber-200 shadow-[0_0_10px_rgba(245,158,11,0.28)]'
                : 'bg-[#11182F]/90 border-sky-400/55 text-sky-200'
            }`}
            title="จำนวนหมากบนกระดาน / สูงสุด"
          >
            <Users className="w-3.5 h-3.5 shrink-0" />
            <span className="font-bold">
              {boardUnits.length}/{teamCap}
            </span>
          </div>

          <div className="flex items-center gap-1.5 bg-[#1D160B]/90 border border-amber-400/65 px-2.5 py-1 whitespace-nowrap">
            <Coins className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="font-bold text-amber-300">{gold}G</span>
            <div className="hidden md:flex items-center gap-0.5 pl-1 border-l border-amber-400/25" title={`ดอกเบี้ย +${currentInterest}G ต่อรอบ`}>
              {Array.from({ length: 5 }).map((_, pipIdx) => (
                <span
                  key={pipIdx}
                  className={`w-1.5 h-2.5 ${
                    pipIdx < Math.min(5, currentInterest) ? 'bg-amber-300' : 'bg-slate-700'
                  }`}
                />
              ))}
            </div>
          </div>

          {streak !== 0 && (
            <div
              className={`hidden sm:flex items-center gap-1 px-2 py-1 border text-[11px] font-bold whitespace-nowrap ${
                streak > 0
                  ? 'bg-amber-950/80 border-amber-400/70 text-amber-300'
                  : 'bg-sky-950/80 border-sky-400/70 text-sky-300'
              }`}
            >
              <Flame className="w-3.5 h-3.5 shrink-0" />
              <span>{Math.abs(streak)}</span>
            </div>
          )}
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {augments.map((aug) => (
            <span
              key={aug.id}
              title={`${aug.name}: ${aug.desc}`}
              className="hidden xl:inline-flex items-center gap-1 px-2 py-1 bg-violet-950/85 border border-violet-400/60 text-violet-200 text-[10px] font-mono font-bold max-w-[125px] truncate whitespace-nowrap"
            >
              ✦ {aug.name}
            </span>
          ))}

          <button
            onClick={() => {
              soundFx.tap();
              setShowRecipes(true);
            }}
            className="h-8 px-2.5 bg-[#1B1836]/90 hover:bg-[#27234D] border border-amber-400/55 text-amber-200 text-[11px] font-bold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 text-amber-300 shrink-0" />
            <span className="hidden sm:inline">สูตร Spatula</span>
          </button>

          <button
            onClick={onToggleSound}
            aria-label="Toggle Sound"
            className="h-8 w-8 bg-[#12182D]/90 hover:bg-[#1D2542] border border-slate-500/60 flex items-center justify-center cursor-pointer shrink-0"
          >
            {soundEnabled ? <Volume2 className="w-4 h-4 text-amber-300" /> : <VolumeX className="w-4 h-4 text-slate-500" />}
          </button>

          {phase === 'PREP' && (
            <button
              onClick={startCombatPhase}
              className="h-8 px-3 sm:px-3.5 bg-gradient-to-r from-[#FDE047] via-[#F59E0B] to-[#EA580C] hover:brightness-110 text-[#090B14] font-bold text-[11px] sm:text-xs pixel-btn inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap shadow-[0_0_16px_rgba(245,158,11,0.4)]"
            >
              <Swords className="w-3.5 h-3.5 shrink-0" />
              <span>เริ่มสู้ทันที</span>
            </button>
          )}
        </div>
      </header>

      {/* MAIN 3-COLUMN ARENA */}
      <div className="relative z-10 flex-1 min-h-0 flex items-stretch gap-2 p-1.5 sm:p-2.5 overflow-hidden">
        {/* LEFT COLUMN: SYNERGIES & LOBBY */}
        <aside className="chess-side-panel w-[144px] sm:w-[178px] lg:w-[214px] bg-[#080B16]/76 backdrop-blur-xs border border-[#D9B675]/35 flex flex-col min-h-0 shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-2 border-b border-[#D9B675]/25 bg-black/30 shrink-0">
            <button
              onClick={() => setLeftTab('TRAITS')}
              className={`py-1.5 text-[10px] sm:text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap transition-colors ${
                leftTab === 'TRAITS'
                  ? 'bg-gradient-to-r from-[#F3CF86] to-[#D9B675] text-[#090B14]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              SYNERGY
            </button>
            <button
              onClick={() => setLeftTab('LOBBY')}
              className={`py-1.5 text-[10px] sm:text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap transition-colors ${
                leftTab === 'LOBBY'
                  ? 'bg-gradient-to-r from-[#F3CF86] to-[#D9B675] text-[#090B14]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              LOBBY (8)
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 sm:p-2 space-y-1.5">
            {leftTab === 'TRAITS' ? (
              activeTraits.length === 0 ? (
                <div className="border border-white/10 bg-black/30 p-2.5 text-[11px] text-slate-300 text-center leading-relaxed">
                  วางไรเดอร์บนกระดาน 2 ตัวขึ้นไปเพื่อปลดล็อกโบนัส Synergy
                </div>
              ) : (
                activeTraits.map((t) => {
                  const def = CHESS_TRAITS[t.traitId];
                  const isActive = t.activeTierIndex >= 0;
                  const tierLabel = isActive ? def.tiers[t.activeTierIndex].tier : 'INACTIVE';
                  const tierColor =
                    tierLabel === 'PRISMATIC'
                      ? 'border-fuchsia-400/80 bg-fuchsia-950/55 text-fuchsia-100'
                      : tierLabel === 'GOLD'
                        ? 'border-amber-400/80 bg-amber-950/55 text-amber-100'
                        : tierLabel === 'SILVER'
                          ? 'border-slate-300/75 bg-slate-800/75 text-slate-100'
                          : tierLabel === 'BRONZE'
                            ? 'border-orange-400/70 bg-orange-950/45 text-orange-100'
                            : 'border-slate-700/80 bg-[#0E1324]/75 text-slate-300';
                  const targetCount = t.nextCount ?? t.count;
                  const progressPct = Math.min(100, Math.round((t.count / Math.max(1, targetCount)) * 100));
                  return (
                    <button
                      key={t.traitId}
                      onClick={() => setHoveredTrait((cur) => (cur === t.traitId ? null : t.traitId))}
                      className={`w-full text-left border px-2 py-1.5 transition-colors cursor-pointer ${tierColor}`}
                    >
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="text-[11px] font-bold truncate">{def.name}</span>
                        <span className="text-[10px] font-mono font-bold shrink-0 tabular-nums px-1 bg-black/35">
                          {t.nextCount ? `${t.count}/${t.nextCount}` : `${t.count} MAX`}
                        </span>
                      </div>
                      <div className="mt-1 h-1 bg-black/50 overflow-hidden">
                        <div
                          className="h-full transition-all duration-300"
                          style={{
                            width: `${progressPct}%`,
                            backgroundColor: isActive ? def.accent : '#64748B',
                          }}
                        />
                      </div>
                      {t.activeSummary && (
                        <div className="mt-1 text-[9.5px] sm:text-[10px] opacity-95 truncate">
                          {t.activeSummary}
                        </div>
                      )}
                      {hoveredTrait === t.traitId && (
                        <div className="mt-1.5 pt-1.5 border-t border-white/15 text-[10px] text-slate-200 space-y-1 leading-snug">
                          <div>{def.description}</div>
                          {def.tiers.map((tier, idx) => (
                            <div
                              key={tier.count}
                              className={idx === t.activeTierIndex ? 'text-amber-300 font-bold' : 'text-slate-400'}
                            >
                              ({tier.count}) {tier.summary}
                            </div>
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })
              )
            ) : (
              lobbyStandings.map((entry, idx) => (
                <div
                  key={entry.id}
                  className={`px-2 py-1.5 border text-[11px] space-y-1 ${
                    entry.isPlayer
                      ? 'bg-amber-950/55 border-amber-400/80 text-amber-200 font-bold'
                      : entry.eliminated
                        ? 'bg-black/45 border-slate-800 text-slate-500 line-through'
                        : 'bg-[#10162B]/80 border-slate-700/80 text-slate-200'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">
                      #{idx + 1} {entry.name}
                    </span>
                    <span className="font-mono tabular-nums shrink-0">{entry.hp}</span>
                  </div>
                  <div className="h-1 bg-black/55 overflow-hidden">
                    <div
                      className={`h-full ${
                        entry.isPlayer ? 'bg-amber-400' : entry.eliminated ? 'bg-slate-600' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, entry.hp))}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>
        </aside>

        {/* CENTER: FLOATING 6x7 HEXAGONAL BATTLE BOARD + 9-SLOT BENCH */}
        <main className="flex-1 min-w-0 flex flex-col gap-1.5 sm:gap-2 min-h-0">
          {/* HEXAGONAL TACTICAL BOARD */}
          <div className="relative flex-1 min-h-0 bg-[#060914]/28 backdrop-blur-[1px] border border-[#D9B675]/45 p-1.5 sm:p-2.5 flex flex-col justify-center items-center overflow-hidden shadow-[inset_0_0_42px_rgba(0,0,0,0.45)]">
            {/* Kamen Rider Corner Accents */}
            <div className="pointer-events-none absolute top-0 left-0 w-4 h-4 border-t-2 border-l-2 border-[#FDE047]/80" />
            <div className="pointer-events-none absolute top-0 right-0 w-4 h-4 border-t-2 border-r-2 border-[#FDE047]/80" />
            <div className="pointer-events-none absolute bottom-0 left-0 w-4 h-4 border-b-2 border-l-2 border-[#FDE047]/80" />
            <div className="pointer-events-none absolute bottom-0 right-0 w-4 h-4 border-b-2 border-r-2 border-[#FDE047]/80" />

            {/* Subtle Midline Rider Seam */}
            <div className="pointer-events-none absolute inset-x-8 top-1/2 -translate-y-1/2 h-px bg-gradient-to-r from-transparent via-[#F59E0B]/45 to-transparent" />

            {/* Merge Celebration Banner */}
            {mergeBanner && (
              <div className="absolute top-2 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-500 text-[#090B14] font-bold text-xs sm:text-sm pixel-frame-gold shadow-2xl animate-bounce whitespace-nowrap">
                ★{mergeBanner.star} UPGRADE! {CHESS_UNIT_MAP[mergeBanner.charId]?.name}{' '}
                {mergeBanner.star === 3 ? '· FINAL FORM UNLOCKED!' : ''}
              </div>
            )}

            {/* Toast Notice */}
            {toastMsg && (
              <div className="absolute top-2 right-2 z-40 px-2.5 py-1 bg-[#11162E]/95 border border-amber-400 text-amber-200 text-[10px] sm:text-[11px] font-mono font-bold shadow-lg whitespace-nowrap">
                {toastMsg}
              </div>
            )}

            {/* Board Grid (6 Rows x 7 Cols, odd rows offset) */}
            <div className="w-full max-w-[760px] flex-1 min-h-0 flex flex-col justify-center gap-0.5 sm:gap-1">
              {Array.from({ length: CHESS_ROWS }).map((_, r) => {
                const isPlayerSide = r >= 3;
                const isOffset = r % 2 === 1;

                return (
                  <div
                    key={r}
                    className={`flex items-center justify-center gap-0.5 sm:gap-1 flex-1 min-h-0 ${
                      isOffset ? 'pl-[4%] sm:pl-[5%]' : 'pr-[4%] sm:pr-[5%]'
                    }`}
                  >
                    {Array.from({ length: CHESS_COLS }).map((__, c) => {
                      const prepPlayerUnit =
                        phase === 'PREP'
                          ? boardUnits.find((u) => u.row === r && u.col === c) || null
                          : null;
                      const prepEnemyUnit =
                        phase === 'PREP'
                          ? previewEnemyUnits.find((u) => u.row === r && u.col === c) || null
                          : null;
                      const combatUnitsAtHex =
                        phase !== 'PREP' && combatState
                          ? combatState.units.filter((u) => u.row === r && u.col === c && u.hp > 0)
                          : [];
                      const activeCombatUnit: ChessCombatUnit | null = combatUnitsAtHex[0] || null;
                      const popupsAtHex =
                        phase !== 'PREP' && combatState
                          ? combatState.popups.filter((p) => p.row === r && p.col === c)
                          : [];
                      const vfxAtHex =
                        phase !== 'PREP' && combatState
                          ? combatState.vfx.filter((v) => v.toRow === r && v.toCol === c)
                          : [];

                      const isSelected = Boolean(prepPlayerUnit && prepPlayerUnit.uid === selectedUnitUid);
                      const canPlaceHere =
                        phase === 'PREP' &&
                        isPlayerSide &&
                        (selectedUnitUid !== null || dragUnitUid !== null);

                      const charDef = prepPlayerUnit
                        ? CHARACTER_MAP[prepPlayerUnit.charId]
                        : prepEnemyUnit?.charId
                          ? CHARACTER_MAP[prepEnemyUnit.charId]
                          : activeCombatUnit?.charId
                            ? CHARACTER_MAP[activeCombatUnit.charId]
                            : undefined;

                      const enemyDef = prepEnemyUnit?.enemyDef || activeCombatUnit?.enemyDef;

                      const starVal =
                        prepPlayerUnit?.star || prepEnemyUnit?.star || activeCombatUnit?.star || 1;
                      const unitItems = prepPlayerUnit?.items || activeCombatUnit?.items || [];
                      const hasOccupant = Boolean(charDef || enemyDef);

                      const starColor =
                        starVal === 3
                          ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,0.95)]'
                          : starVal === 2
                            ? 'text-sky-300'
                            : 'text-slate-200';

                      return (
                        <div
                          key={`${r}-${c}`}
                          draggable={Boolean(phase === 'PREP' && prepPlayerUnit)}
                          onDragStart={() => {
                            if (phase === 'PREP' && prepPlayerUnit) setDragUnitUid(prepPlayerUnit.uid);
                          }}
                          onDragOver={(e) => {
                            if (phase === 'PREP' && isPlayerSide) e.preventDefault();
                          }}
                          onDrop={() => {
                            if (phase === 'PREP' && isPlayerSide && dragUnitUid) {
                              moveUnitToHex(dragUnitUid, r, c);
                              setDragUnitUid(null);
                            }
                          }}
                          onClick={() => {
                            if (phase !== 'PREP') return;
                            if (selectedItemIdx !== null && prepPlayerUnit) {
                              handleEquipItemOnUnit(prepPlayerUnit.uid, selectedItemIdx);
                              return;
                            }
                            if (isPlayerSide && selectedUnitUid) {
                              if (prepPlayerUnit?.uid === selectedUnitUid) {
                                setSelectedUnitUid(null);
                              } else {
                                moveUnitToHex(selectedUnitUid, r, c);
                              }
                              return;
                            }
                            if (prepPlayerUnit) {
                              soundFx.tap();
                              setSelectedUnitUid(prepPlayerUnit.uid);
                            }
                          }}
                          className={`relative flex-1 h-full min-w-0 max-w-[96px] flex flex-col items-center justify-center transition-all ${
                            isSelected ? 'z-20' : phase === 'PREP' && (isPlayerSide || prepPlayerUnit) ? 'z-10' : ''
                          } ${phase === 'PREP' && isPlayerSide ? 'cursor-pointer' : ''}`}
                        >
                          {/* Hex Background Layer (translucent so Kamen Rider Arena floor shows through) */}
                          <div
                            className={`pointer-events-none absolute inset-0 border transition-all ${
                              isSelected
                                ? 'border-amber-300 bg-amber-500/30 ring-2 ring-amber-300/80 shadow-[0_0_16px_rgba(251,191,36,0.45)]'
                                : canPlaceHere
                                  ? 'border-emerald-400/75 bg-emerald-900/35'
                                  : isPlayerSide
                                    ? 'border-[#4A639B]/75 bg-[#0C152E]/56 hover:border-amber-300/70'
                                    : 'border-rose-600/45 bg-[#200B18]/44'
                            }`}
                            style={{
                              clipPath:
                                'polygon(12% 0%, 88% 0%, 100% 22%, 100% 78%, 88% 100%, 12% 100%, 0% 78%, 0% 22%)',
                            }}
                          />

                          {/* Subtle Ground Pedestal Spotlight */}
                          {hasOccupant && (
                            <div
                              className={`pointer-events-none absolute bottom-1 w-[68%] h-2.5 rounded-full blur-[2px] ${
                                isSelected
                                  ? 'bg-amber-300/45'
                                  : isPlayerSide || activeCombatUnit?.side === 'PLAYER'
                                    ? 'bg-sky-400/25'
                                    : 'bg-rose-500/25'
                              }`}
                            />
                          )}

                          {/* Floating Combat Popups */}
                          {popupsAtHex.map((p) => (
                            <div
                              key={p.id}
                              className={`animate-float-damage pointer-events-none absolute -top-2 left-1/2 z-40 font-mono font-bold text-[10px] sm:text-xs whitespace-nowrap drop-shadow-[0_1px_1px_#000] ${
                                p.tone === 'heal'
                                  ? 'text-emerald-300'
                                  : p.tone === 'shield'
                                    ? 'text-cyan-300'
                                    : p.tone === 'skill'
                                      ? 'text-amber-300'
                                      : p.tone === 'crit'
                                        ? 'text-orange-300'
                                        : 'text-white'
                              }`}
                            >
                              {p.text}
                            </div>
                          ))}

                          {/* Hex Impact VFX */}
                          {vfxAtHex.map((vx) => (
                            <div
                              key={vx.id}
                              className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center"
                            >
                              {vx.customVfxKind ? (
                                <PixelImpactVfx kind={vx.customVfxKind} compact />
                              ) : (
                                <div
                                  className="w-[70%] h-[70%] rounded-full animate-shockwave border-2"
                                  style={{
                                    borderColor: vx.color,
                                    backgroundColor: `${vx.color}28`,
                                  }}
                                />
                              )}
                            </div>
                          ))}

                          {(charDef || enemyDef) && (
                            <div className="relative flex flex-col items-center justify-end w-full h-full pb-0.5 pointer-events-none">
                              {/* Floating Star Badge & HP/Mana Bars */}
                              <div className="absolute -top-1.5 left-1/2 -translate-x-1/2 z-30 flex flex-col items-center w-[88%]">
                                <div className={`text-[9px] sm:text-[10px] font-bold leading-none drop-shadow-[0_1px_2px_#000] ${starColor}`}>
                                  {'★'.repeat(starVal)}
                                </div>

                                {activeCombatUnit ? (
                                  <div className="w-full space-y-[1px] mt-0.5 shadow-[0_1px_3px_rgba(0,0,0,0.9)]">
                                    <div className="h-1 sm:h-1.5 bg-black/85 border border-black/90 overflow-hidden flex">
                                      <div
                                        className={`h-full transition-all duration-100 ${
                                          activeCombatUnit.side === 'PLAYER' ? 'bg-emerald-400' : 'bg-rose-500'
                                        }`}
                                        style={{
                                          width: `${Math.max(0, Math.round((activeCombatUnit.hp / activeCombatUnit.maxHp) * 100))}%`,
                                        }}
                                      />
                                      {activeCombatUnit.shield > 0 && (
                                        <div
                                          className="h-full bg-slate-100"
                                          style={{
                                            width: `${Math.min(40, Math.round((activeCombatUnit.shield / activeCombatUnit.maxHp) * 100))}%`,
                                          }}
                                        />
                                      )}
                                    </div>
                                    <div className="h-[3px] bg-black/85 overflow-hidden">
                                      <div
                                        className="h-full bg-cyan-400 transition-all duration-100"
                                        style={{
                                          width: `${Math.min(100, Math.round((activeCombatUnit.mana / activeCombatUnit.maxMana) * 100))}%`,
                                        }}
                                      />
                                    </div>
                                  </div>
                                ) : null}
                              </div>

                              {/* Sprite */}
                              <PixelSprite
                                character={charDef}
                                enemy={enemyDef}
                                mode="BATTLE"
                                anim={activeCombatUnit?.anim || 'IDLE'}
                                size={72}
                                flipX={Boolean(prepEnemyUnit || activeCombatUnit?.facingLeft)}
                                formMode={starVal === 3 ? 'FINAL' : 'BASE'}
                                className="chess-hex-sprite relative z-10 pointer-events-none drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)]"
                              />

                              {/* Item Icons */}
                              {unitItems.length > 0 && (
                                <div className="absolute bottom-0 right-0.5 z-30 flex items-center gap-[1px] text-[9px] leading-none bg-black/85 border border-white/15 px-1 py-0.5">
                                  {unitItems.map((itemId, i) => (
                                    <span key={`${itemId}-${i}`}>{CHESS_ALL_ITEMS_MAP[itemId]?.icon || '•'}</span>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>

          {/* 9-SLOT RIDER DECK BENCH + SELL BUTTON */}
          <div className="chess-bench-bar h-[58px] sm:h-[70px] bg-[#080C18]/84 backdrop-blur-xs border border-[#D9B675]/40 px-1.5 py-1 flex items-center gap-1.5 shrink-0 shadow-[0_6px_18px_rgba(0,0,0,0.45)]">
            <div className="grid grid-cols-9 gap-1 flex-1 h-full">
              {Array.from({ length: CHESS_BENCH_SIZE }).map((_, bIdx) => {
                const unit = benchUnits.find((u) => u.benchIndex === bIdx) || null;
                const charDef = unit ? CHARACTER_MAP[unit.charId] : undefined;
                const unitDef = unit ? CHESS_UNIT_MAP[unit.charId] : undefined;
                const costStyle = unitDef ? CHESS_COST_COLORS[unitDef.cost] : null;
                const isSelected = Boolean(unit && unit.uid === selectedUnitUid);

                return (
                  <button
                    key={bIdx}
                    draggable={Boolean(phase === 'PREP' && unit)}
                    onDragStart={() => {
                      if (phase === 'PREP' && unit) setDragUnitUid(unit.uid);
                    }}
                    onDragOver={(e) => {
                      if (phase === 'PREP') e.preventDefault();
                    }}
                    onDrop={() => {
                      if (phase === 'PREP' && dragUnitUid) {
                        moveUnitToBench(dragUnitUid, bIdx);
                        setDragUnitUid(null);
                      }
                    }}
                    onClick={() => {
                      if (phase !== 'PREP') return;
                      if (selectedItemIdx !== null && unit) {
                        handleEquipItemOnUnit(unit.uid, selectedItemIdx);
                        return;
                      }
                      if (selectedUnitUid) {
                        if (unit?.uid === selectedUnitUid) {
                          setSelectedUnitUid(null);
                        } else {
                          moveUnitToBench(selectedUnitUid, bIdx);
                        }
                        return;
                      }
                      if (unit) {
                        soundFx.tap();
                        setSelectedUnitUid(unit.uid);
                      }
                    }}
                    className={`relative h-full border flex flex-col items-center justify-center transition-all cursor-pointer overflow-hidden ${
                      isSelected
                        ? 'border-amber-300 bg-amber-500/25 ring-2 ring-amber-300'
                        : unit && costStyle
                          ? `${costStyle.border} ${costStyle.bg} hover:brightness-115`
                          : 'border-slate-700/70 bg-[#0A0F1F]/70 hover:border-slate-400'
                    }`}
                  >
                    {unit && charDef ? (
                      <>
                        <span
                          className={`absolute top-0.5 left-1 text-[8px] font-bold leading-none ${
                            unit.star === 3 ? 'text-amber-300' : unit.star === 2 ? 'text-sky-300' : 'text-slate-300'
                          }`}
                        >
                          {'★'.repeat(unit.star)}
                        </span>
                        <PixelSprite
                          character={charDef}
                          mode="BATTLE"
                          anim="IDLE"
                          size={52}
                          formMode={unit.star === 3 ? 'FINAL' : 'BASE'}
                          className="chess-bench-sprite"
                        />
                        <span className="text-[8px] sm:text-[9px] font-bold text-slate-100 truncate w-full px-1 text-center leading-none">
                          {unitDef?.name}
                        </span>
                      </>
                    ) : (
                      <span className="text-[10px] font-mono text-slate-500/80">{bIdx + 1}</span>
                    )}
                  </button>
                );
              })}
            </div>

            {selectedUnit && phase === 'PREP' && (
              <button
                onClick={() => handleSellUnit(selectedUnit.uid)}
                className="h-full px-3 bg-gradient-to-b from-rose-700 to-rose-900 hover:brightness-110 border border-rose-400 text-white text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center gap-0.5 cursor-pointer shrink-0 whitespace-nowrap"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span className="font-mono">
                  ขาย +{getUnitSellValue(selectedUnit.charId, selectedUnit.star)}G
                </span>
              </button>
            )}
          </div>
        </main>

        {/* RIGHT COLUMN: ITEM ARMORY & UNIT INSPECTOR / DAMAGE METER */}
        <aside className="chess-side-panel w-[144px] sm:w-[178px] lg:w-[214px] bg-[#080B16]/76 backdrop-blur-xs border border-[#D9B675]/35 flex flex-col min-h-0 shrink-0 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
          <div className="grid grid-cols-2 border-b border-[#D9B675]/25 bg-black/30 shrink-0">
            <button
              onClick={() => setRightTab('ITEMS')}
              className={`py-1.5 text-[10px] sm:text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap transition-colors ${
                rightTab === 'ITEMS'
                  ? 'bg-gradient-to-r from-[#F3CF86] to-[#D9B675] text-[#090B14]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              ITEMS ({itemBench.length})
            </button>
            <button
              onClick={() => setRightTab('DAMAGE')}
              className={`py-1.5 text-[10px] sm:text-[11px] font-mono font-bold cursor-pointer whitespace-nowrap transition-colors ${
                rightTab === 'DAMAGE'
                  ? 'bg-gradient-to-r from-[#F3CF86] to-[#D9B675] text-[#090B14]'
                  : 'text-slate-300 hover:bg-white/5'
              }`}
            >
              DAMAGE
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-1.5 sm:p-2 space-y-2">
            {rightTab === 'ITEMS' ? (
              <>
                <div className="text-[10px] text-slate-300 leading-snug bg-black/30 border border-white/10 px-2 py-1.5">
                  {selectedItemIdx !== null
                    ? 'คลิกที่ไรเดอร์บนกระดานหรือม้านั่งเพื่อสวม/ผสมไอเทม'
                    : 'คลิกไอเทมแล้วคลิกไรเดอร์ (ใส่ชิ้นส่วน 2 ชิ้นจะผสมอัตโนมัติ)'}
                </div>

                {itemBench.length === 0 ? (
                  <div className="text-[10px] text-slate-400 text-center py-3 border border-dashed border-slate-700/70">
                    ยังไม่มีไอเทมในคลัง
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1.5">
                    {itemBench.map((itemId, idx) => {
                      const item = CHESS_ALL_ITEMS_MAP[itemId];
                      const isPicked = selectedItemIdx === idx;
                      return (
                        <button
                          key={`${itemId}-${idx}`}
                          disabled={phase !== 'PREP'}
                          onClick={() => {
                            soundFx.tap();
                            setSelectedItemIdx(isPicked ? null : idx);
                          }}
                          title={item ? `${item.name}: ${item.desc}` : itemId}
                          className={`aspect-square border flex flex-col items-center justify-center p-1 cursor-pointer transition-all ${
                            isPicked
                              ? 'border-amber-300 bg-amber-500/25 ring-2 ring-amber-300'
                              : item?.isSpatulaCraft || itemId === 'spatula'
                                ? 'border-amber-400/75 bg-amber-950/50 hover:brightness-125'
                                : 'border-slate-600/80 bg-[#10162B]/85 hover:border-sky-400'
                          }`}
                        >
                          <span className="text-base sm:text-lg leading-none">{item?.icon || '?'}</span>
                          <span className="text-[9.5px] sm:text-[10px] text-slate-100 truncate w-full text-center mt-1 font-medium">
                            {item?.name.split(' ')[0]}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {selectedItemIdx !== null && itemBench[selectedItemIdx] && (
                  <div className="bg-[#11172E]/90 border border-amber-400/60 p-2 space-y-1">
                    <div className="text-[11px] font-bold text-amber-300">
                      {CHESS_ALL_ITEMS_MAP[itemBench[selectedItemIdx]]?.icon}{' '}
                      {CHESS_ALL_ITEMS_MAP[itemBench[selectedItemIdx]]?.name}
                    </div>
                    <div className="text-[10px] text-slate-200 leading-snug">
                      {CHESS_ALL_ITEMS_MAP[itemBench[selectedItemIdx]]?.desc}
                    </div>
                  </div>
                )}

                {selectedUnit && (() => {
                  const def = CHESS_UNIT_MAP[selectedUnit.charId];
                  const charDef = CHARACTER_MAP[selectedUnit.charId];
                  if (!def) return null;
                  const traits = getUnitTraitsWithItems(selectedUnit);
                  const mult = selectedUnit.star === 1 ? 1 : selectedUnit.star === 2 ? 1.8 : 3.2;
                  return (
                    <div className="bg-[#0E1529]/90 border border-sky-400/50 p-2 space-y-1.5">
                      <div className="flex items-center gap-2">
                        {charDef && (
                          <div className="w-10 h-10 bg-black/45 border border-white/15 flex items-center justify-center shrink-0">
                            <PixelSprite
                              character={charDef}
                              mode="BATTLE"
                              anim="IDLE"
                              size={36}
                              formMode={selectedUnit.star === 3 ? 'FINAL' : 'BASE'}
                            />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-[11px] font-bold text-white truncate">{def.name}</span>
                            <span className="text-[10px] font-mono text-amber-300 shrink-0">
                              {'★'.repeat(selectedUnit.star)}
                            </span>
                          </div>
                          <div className="text-[9.5px] text-sky-200/90 truncate">
                            {traits.map((t) => CHESS_TRAITS[t].name).join(' · ')}
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-1 text-[10px] font-mono text-slate-200 tabular-nums bg-black/30 px-1.5 py-1">
                        <span>HP {Math.round(def.baseHp * mult)}</span>
                        <span>ATK {Math.round(def.baseAtk * (selectedUnit.star === 1 ? 1 : selectedUnit.star === 2 ? 1.65 : 2.8))}</span>
                        <span>RNG {def.range}</span>
                        <span>AS {def.attackSpeed}</span>
                      </div>
                      <div className="text-[9.5px] text-amber-100/95 leading-snug border-t border-white/10 pt-1">
                        <strong className="text-amber-300">{def.abilityName}:</strong> {def.abilityDesc}
                      </div>
                    </div>
                  );
                })()}
              </>
            ) : (
              <div className="space-y-2">
                {damageMeter.length === 0 ? (
                  <div className="text-[11px] text-slate-300 text-center py-4 border border-white/10 bg-black/25 px-2">
                    เริ่มต่อสู้เพื่อดูอันดับดาเมจของทีม
                  </div>
                ) : (
                  damageMeter.map((u) => (
                    <div key={u.uid} className="space-y-1 bg-black/25 p-1.5 border border-white/10">
                      <div className="flex items-center justify-between text-[10px] font-mono gap-1">
                        <span className="text-slate-100 truncate">
                          {u.name} {'★'.repeat(u.star)}
                        </span>
                        <span className="text-amber-300 font-bold tabular-nums shrink-0">{u.damageDealt}</span>
                      </div>
                      <div className="h-1.5 bg-black/70 border border-slate-700 overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-amber-400 to-rose-500"
                          style={{ width: `${Math.round((u.damageDealt / maxDamageInMeter) * 100)}%` }}
                        />
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* BOTTOM SHOP DOCK */}
      <footer className="chess-shop-dock relative z-20 h-[82px] sm:h-[98px] bg-[#080C18]/88 backdrop-blur-sm border-t border-[#D9B675]/55 px-2 sm:px-3 py-1.5 flex items-stretch gap-2 shrink-0 shadow-[0_-6px_22px_rgba(0,0,0,0.55)]">
        {/* Level / XP / Reroll / Lock Controls */}
        <div className="chess-shop-controls w-[162px] sm:w-[204px] flex flex-col justify-between gap-1 shrink-0">
          <div className="space-y-1">
            <div className="flex items-center justify-between gap-1.5 text-[10px] sm:text-[11px] font-mono whitespace-nowrap">
              <span className="font-bold text-amber-300">LV {level}</span>
              <span className="text-slate-200 tabular-nums">
                {level >= 9 ? 'MAX' : `${xp}/${CHESS_XP_TO_NEXT[level]} XP`}
              </span>
              <span className="hidden sm:inline text-[9px] text-slate-400 tabular-nums">
                {currentOdds[0]}/{currentOdds[1]}/{currentOdds[2]}/{currentOdds[3]}/{currentOdds[4]}%
              </span>
            </div>
            <div className="h-1 bg-black/60 overflow-hidden">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-amber-300 transition-all duration-300"
                style={{
                  width: level >= 9 ? '100%' : `${Math.min(100, Math.round((xp / Math.max(1, CHESS_XP_TO_NEXT[level])) * 100))}%`,
                }}
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1 flex-1">
            <button
              disabled={phase !== 'PREP' || level >= 9}
              onClick={handleBuyXp}
              className="bg-[#13264A]/90 hover:bg-[#1C386B] disabled:opacity-40 border border-sky-400/65 text-sky-100 text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer whitespace-nowrap leading-tight"
            >
              <span>BUY XP</span>
              <span className="font-mono text-amber-300">4G</span>
            </button>

            <button
              disabled={phase !== 'PREP'}
              onClick={handleRerollShop}
              className="bg-[#291B0E]/90 hover:bg-[#3F2A14] disabled:opacity-40 border border-amber-400/75 text-amber-100 text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer whitespace-nowrap leading-tight"
            >
              <span className="inline-flex items-center gap-1">
                <RefreshCw className="w-3 h-3" />
                ROLL
              </span>
              <span className="font-mono text-amber-300">
                {freeRerolls > 0 ? `FREE(${freeRerolls})` : '2G'}
              </span>
            </button>

            <button
              onClick={() => setShopLocked((l) => !l)}
              className={`border text-[10px] sm:text-[11px] font-bold flex flex-col items-center justify-center cursor-pointer whitespace-nowrap leading-tight ${
                shopLocked
                  ? 'bg-rose-950/80 border-rose-400 text-rose-200'
                  : 'bg-[#12182C]/90 border-slate-500/70 text-slate-200 hover:border-slate-300'
              }`}
            >
              {shopLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              <span>{shopLocked ? 'LOCKED' : 'LOCK'}</span>
            </button>
          </div>
        </div>

        {/* 5 SHOP UNIT CARDS */}
        <div className="flex-1 grid grid-cols-5 gap-1.5 min-w-0">
          {shopSlots.map((slot) => {
            if (!slot.charId || slot.purchased) {
              return (
                <div
                  key={slot.slotIndex}
                  className="h-full bg-[#060913]/75 border border-slate-800/80 flex items-center justify-center text-[10px] font-mono text-slate-500 whitespace-nowrap"
                >
                  {slot.purchased ? 'SOLD' : 'EMPTY'}
                </div>
              );
            }

            const def = CHESS_UNIT_MAP[slot.charId];
            const charDef = CHARACTER_MAP[slot.charId];
            if (!def || !charDef) return null;
            const style = CHESS_COST_COLORS[def.cost];
            const ownedCopies = countOwnedCopies(def.charId);
            const isUpgradeGlow = ownedCopies > 0;
            const tierStrip =
              def.cost === 5
                ? 'bg-amber-400'
                : def.cost === 4
                  ? 'bg-fuchsia-400'
                  : def.cost === 3
                    ? 'bg-sky-400'
                    : def.cost === 2
                      ? 'bg-emerald-400'
                      : 'bg-slate-400';

            return (
              <button
                key={slot.slotIndex}
                disabled={phase !== 'PREP'}
                onClick={() => handleBuyUnit(slot)}
                className={`relative h-full border px-1.5 sm:px-2 pt-2 pb-1.5 flex items-center gap-1.5 sm:gap-2 text-left transition-all cursor-pointer overflow-hidden disabled:opacity-50 ${
                  style.border
                } ${style.bg} ${
                  isUpgradeGlow ? 'ring-1 ring-amber-300 shadow-[0_0_14px_rgba(251,191,36,0.28)]' : ''
                } hover:brightness-115`}
              >
                {/* Rarity Accent Bar */}
                <span className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] ${tierStrip}`} />

                <div className="shrink-0 h-full aspect-square max-w-[54px] sm:max-w-[60px] bg-black/35 border border-white/10 flex items-center justify-center">
                  <PixelSprite character={charDef} mode="BATTLE" anim="IDLE" size={60} className="chess-shop-sprite" />
                </div>

                <div className="min-w-0 flex-1 flex flex-col justify-between h-full">
                  <div className="flex items-center justify-between gap-1">
                    <span className={`text-[11px] sm:text-xs font-bold truncate leading-tight ${style.text}`}>
                      {def.name}
                    </span>
                    <span className="text-[11px] sm:text-xs font-mono font-bold text-amber-300 shrink-0 whitespace-nowrap">
                      {def.cost}G
                    </span>
                  </div>

                  <div className="text-[10px] text-slate-300/95 truncate leading-tight">
                    {def.traits.map((t) => CHESS_TRAITS[t].name).join(' · ')}
                  </div>

                  <div className="flex items-center justify-between gap-1 text-[10px] font-mono whitespace-nowrap">
                    <span className="text-slate-400 truncate">
                      RNG {def.range} · ATK {def.baseAtk}
                    </span>
                    {isUpgradeGlow && (
                      <span className="px-1 bg-amber-400 text-[#090A0F] text-[9.5px] font-bold shrink-0">
                        มี {ownedCopies}
                      </span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </footer>

      {/* AUGMENT CHOICE MODAL (2-1, 3-1, 4-1) */}
      {pendingAugmentChoices && (
        <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-3xl max-h-[92dvh] overflow-y-auto bg-[#0D1224]/95 pixel-frame-gold p-3 sm:p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-300" />
                <h2 className="text-sm sm:text-lg font-bold text-amber-300" style={{ fontFamily: 'var(--font-display)' }}>
                  CHOOSE AUGMENT · ด่าน {currentRound.stageLabel}
                </h2>
              </div>
              {!augmentRerollUsed && (
                <button
                  onClick={() => {
                    soundFx.tap();
                    setAugmentRerollUsed(true);
                    setPendingAugmentChoices(
                      pickRandomAugments(
                        [...augments.map((a) => a.id), ...pendingAugmentChoices.map((a) => a.id)],
                        3
                      )
                    );
                  }}
                  className="px-3 py-1 bg-[#1D2542] hover:bg-[#29355E] border border-amber-400/60 text-amber-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>รีสุ่ม Augment (1 ครั้ง)</span>
                </button>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              {pendingAugmentChoices.map((aug) => {
                const tierStyle =
                  aug.tier === 'PRISMATIC'
                    ? 'border-fuchsia-400 bg-gradient-to-b from-fuchsia-950/70 to-[#111528]'
                    : aug.tier === 'GOLD'
                      ? 'border-amber-400 bg-gradient-to-b from-amber-950/60 to-[#111528]'
                      : 'border-slate-300 bg-gradient-to-b from-slate-800/70 to-[#111528]';
                return (
                  <button
                    key={aug.id}
                    onClick={() => handleSelectAugment(aug)}
                    className={`border-2 p-3 text-left flex flex-col justify-between gap-2 hover:brightness-115 cursor-pointer transition-transform active:scale-98 ${tierStyle}`}
                  >
                    <div className="space-y-1">
                      <span className="text-[10px] font-mono font-bold text-amber-300">{aug.tier}</span>
                      <div className="text-xs sm:text-sm font-bold text-white">{aug.name}</div>
                      <p className="text-[11px] sm:text-xs text-slate-200 leading-snug">{aug.desc}</p>
                    </div>
                    <div className="text-[11px] font-bold text-amber-300 pt-1.5 border-t border-white/10">
                      เลือก Augment นี้ →
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* GOLDEN SPATULA & ITEM RECIPES MODAL */}
      {showRecipes && (
        <div className="fixed inset-0 z-[90] bg-black/80 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-3xl max-h-[88dvh] bg-[#0D1224]/95 pixel-frame-gold flex flex-col overflow-hidden">
            <div className="px-4 py-2.5 bg-[#171533] border-b border-black flex items-center justify-between">
              <span className="text-sm font-bold text-amber-300" style={{ fontFamily: 'var(--font-display)' }}>
                🍳 GOLDEN SPATULA & ITEM CRAFTING GUIDE
              </span>
              <button
                onClick={() => setShowRecipes(false)}
                className="px-3 py-1 bg-rose-700 text-white text-xs font-bold pixel-btn cursor-pointer whitespace-nowrap"
              >
                ปิด
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-3 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {CHESS_COMPLETED_ITEMS.map((item) => {
                const c1 = item.recipe ? CHESS_ALL_ITEMS_MAP[item.recipe[0]] : null;
                const c2 = item.recipe ? CHESS_ALL_ITEMS_MAP[item.recipe[1]] : null;
                return (
                  <div
                    key={item.id}
                    className={`border p-2.5 space-y-1 ${
                      item.isSpatulaCraft
                        ? 'bg-amber-950/35 border-amber-400/70'
                        : 'bg-[#12172C] border-slate-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold text-white truncate">
                        {item.icon} {item.name}
                      </span>
                      {c1 && c2 && (
                        <span className="text-[10px] bg-black/50 px-1.5 border border-white/15 shrink-0 whitespace-nowrap">
                          {c1.icon}+{c2.icon}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-slate-300 leading-snug">{item.desc}</div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* MATCH OVER / VICTORY MODAL */}
      {matchResult && (
        <div className="fixed inset-0 z-[95] bg-black/85 backdrop-blur-xs flex items-center justify-center p-3">
          <div className="w-full max-w-md max-h-[92dvh] overflow-y-auto bg-[#0E1326]/95 pixel-frame-gold p-4 sm:p-5 text-center space-y-3">
            <div className="w-14 h-14 mx-auto bg-amber-500/20 border-2 border-amber-400 flex items-center justify-center">
              <Trophy className="w-8 h-8 text-amber-300" />
            </div>
            <div>
              <div className="text-xs font-mono text-amber-300 font-bold">
                RIDER CHESS · STAGE {matchResult.finalStage}
              </div>
              <h2 className="text-2xl font-bold text-white" style={{ fontFamily: 'var(--font-display)' }}>
                {matchResult.placement === 1 ? 'CHAMPION #1!' : `อันดับที่ #${matchResult.placement} / 8`}
              </h2>
              <p className="text-xs text-slate-300">
                ชนะ {matchResult.winsCount} รอบ · อัปเกรด 3★ ได้ {matchResult.threeStarCount} ตัว
              </p>
            </div>

            <div className="bg-[#090C18] border border-[#2B3556] p-3 grid grid-cols-2 gap-1.5 text-xs font-mono">
              <div className="text-sky-300">+{matchResult.rewards.gems} Gems</div>
              <div className="text-amber-300">+{matchResult.rewards.gold} Gold</div>
              <div className="text-cyan-300">+{matchResult.rewards.coreCrystal} Core Crystal</div>
              <div className="text-violet-300">+{matchResult.rewards.chessPoints} Chess Pts</div>
            </div>

            {matchResult.gashatAwarded && (
              <div className="bg-gradient-to-r from-amber-950/80 via-fuchsia-950/60 to-amber-950/80 border-2 border-[#FFD700] p-3 text-left flex items-center gap-3 shadow-[0_0_20px_rgba(255,215,0,0.3)]">
                <img
                  src={
                    matchResult.gashatAwarded === 'MAXIMUM_MIGHTY_X'
                      ? MUTEKI_ASSETS.henshinStages.gashatMaximum
                      : MUTEKI_ASSETS.henshinStages.gashatMuteki
                  }
                  alt={
                    matchResult.gashatAwarded === 'MAXIMUM_MIGHTY_X'
                      ? 'Maximum Mighty X Gashat'
                      : 'Hyper Muteki Gashat'
                  }
                  className="w-12 h-12 object-contain shrink-0 bg-black/50 p-1 border border-amber-400/60"
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-[10px] font-mono font-bold text-[#FFD700]">
                    KEY ITEM UNLOCKED! (1/1)
                  </div>
                  <div className="text-sm font-bold text-white truncate">
                    {matchResult.gashatAwarded === 'MAXIMUM_MIGHTY_X'
                      ? 'Maximum Mighty X Gashat'
                      : 'Hyper Muteki Gashat'}
                  </div>
                  <p className="text-[11px] text-amber-200/90 leading-snug">
                    {matchResult.gashatAwarded === 'MAXIMUM_MIGHTY_X'
                      ? 'ได้ Gashat ชิ้นแรกแล้ว! ชนะ #1 อีก 1 รอบเพื่อรับ Hyper Muteki Gashat'
                      : 'สะสม Gashat ครบทั้ง 2 ชิ้นแล้ว! อัป Ex-Aid (PR-020) เป็น Lv.100 เพื่อปลดล็อก Hyper Muteki (SECRET)'}
                  </p>
                </div>
              </div>
            )}

            {!matchResult.gashatAwarded &&
              matchResult.placement > 1 &&
              (!hasMaximumGashat || !hasHyperMutekiGashat) && (
                <div className="bg-amber-950/25 border border-amber-500/40 px-3 py-2 text-[11px] text-amber-200 leading-snug">
                  💡 คว้าแชมป์ <strong className="text-amber-300">#1 (CHAMPION)</strong> ใน Rider Chess
                  เพื่อดรอป <strong className="text-white">Gashat ปลดล็อก Hyper Muteki</strong>
                </div>
              )}

            <button
              onClick={() => {
                soundFx.tap();
                onExitArena();
              }}
              className="w-full min-h-[42px] bg-gradient-to-r from-[#D9B675] to-[#F3CF86] text-[#090B14] font-bold text-sm pixel-btn cursor-pointer whitespace-nowrap"
            >
              รับรางวัล &amp; กลับสู่ Mode Hub
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
