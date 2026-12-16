import kuugaRuinsBg from '../assets/images/kr_stage_kuuga_ruins_1797109688087.jpg';
import ryukiMirrorBg from '../assets/images/kr_stage_ryuki_mirror_1797109688505.jpg';
import kabutoCraterBg from '../assets/images/kr_stage_kabuto_crater_1797109689034.jpg';
import exaidGameBg from '../assets/images/kr_stage_exaid_game_1797109688874.jpg';
import buildPandoraBg from '../assets/images/kr_stage_build_pandora_1797109689222.jpg';
import zioClockBg from '../assets/images/kr_stage_zio_clock_1797109690337.jpg';
import chessColiseumBg from '../assets/images/kr_chess_arena_bg_1797161726927.jpg';
import fuutoCityBg from '../assets/stages/kr_stage_fuuto_city.svg';
import helheimForestBg from '../assets/stages/kr_stage_helheim_forest.svg';
import zeroOneArkBg from '../assets/stages/kr_stage_zeroone_ark.svg';
import geatsDgpBg from '../assets/stages/kr_stage_geats_dgp.svg';

export const STAGE_BACKGROUNDS = {
  chessColiseum: chessColiseumBg,
  kuugaRuins: kuugaRuinsBg,
  ryukiMirror: ryukiMirrorBg,
  kabutoCrater: kabutoCraterBg,
  fuutoCity: fuutoCityBg,
  helheimForest: helheimForestBg,
  exaidGame: exaidGameBg,
  buildPandora: buildPandoraBg,
  zioClock: zioClockBg,
  zeroOneArk: zeroOneArkBg,
  geatsDgp: geatsDgpBg,
} as const;

export const KAMEN_RIDER_STAGE_BACKGROUNDS: string[] = [
  kuugaRuinsBg,
  ryukiMirrorBg,
  kabutoCraterBg,
  fuutoCityBg,
  helheimForestBg,
  exaidGameBg,
  buildPandoraBg,
  zioClockBg,
  zeroOneArkBg,
  geatsDgpBg,
];
