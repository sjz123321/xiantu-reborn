import { getRealmDef } from '@/data/realms';
import { getEffectiveSixSi } from '@/engine/stateUtils';
import type { Character, JudgementCard, JudgementGrade, JudgementType, SixSiKey } from '@/types/game';

const TYPE_WEIGHTS: Record<JudgementType, [SixSiKey, SixSiKey, SixSiKey]> = {
  战斗攻: ['根骨', '灵性', '气运'],
  战斗防: ['根骨', '心性', '灵性'],
  修炼: ['悟性', '灵性', '心性'],
  突破: ['悟性', '灵性', '心性'],
  炼丹: ['悟性', '灵性', '心性'],
  炼器: ['悟性', '根骨', '灵性'],
  探索: ['气运', '灵性', '悟性'],
  社交: ['魅力', '悟性', '心性'],
  逃跑: ['灵性', '气运', '根骨'],
  感知: ['灵性', '悟性', '气运'],
};

export type DifficultyTier = '极易' | '简单' | '普通' | '困难' | '艰难' | '极难';

const DIFF_OFFSET: Record<DifficultyTier, number> = {
  极易: -10,
  简单: -5,
  普通: 0,
  困难: 3,
  艰难: 6,
  极难: 10,
};

export function rollLucky(fortune: number, rng: () => number = Math.random): number {
  const f = Math.min(12, Math.max(0, Math.round(fortune)));
  const min = -6 + Math.floor(f * 0.5);
  const max = 6 + f;
  return min + Math.floor(rng() * (max - min + 1));
}

export function computeEnvMod(type: JudgementType, auraDensity: number): number {
  if (type === '探索' || type === '社交' || type === '逃跑') return 0;
  const divisor = type === '修炼' || type === '突破' ? 10 : type === '炼丹' || type === '炼器' ? 14 : 20;
  return Math.round((auraDensity - 50) / divisor);
}

export function computeStatusMod(char: Character): number {
  let injury = 0;
  const hpRatio = char.maxHp > 0 ? char.hp / char.maxHp : 1;
  const mpRatio = char.maxMp > 0 ? char.mp / char.maxMp : 1;
  if (hpRatio < 0.25) injury = -6;
  else if (hpRatio < 0.5) injury = -3;
  if (mpRatio < 0.25) injury = Math.min(injury, -2);

  let mod = injury;
  for (const eff of char.effects) {
    mod += eff.type === 'buff' ? Math.abs(eff.intensity) : -Math.abs(eff.intensity);
  }
  return Math.max(-10, Math.min(15, mod));
}

export function computeGrade(finalValue: number, difficulty: number): JudgementGrade {
  if (finalValue >= difficulty + 14) return '完美';
  if (finalValue >= difficulty + 7) return '大成功';
  if (finalValue >= difficulty) return '成功';
  if (finalValue < difficulty - 11) return '大失败';
  return '失败';
}

export function isSuccessGrade(grade: JudgementGrade): boolean {
  return grade === '成功' || grade === '大成功' || grade === '完美';
}

export function rollJudgement(args: {
  char: Character;
  type: JudgementType;
  auraDensity: number;
  tier?: DifficultyTier;
  customDifficultyOffset?: number;
  extraBonus?: number;
  extraLabel?: string;
  note?: string;
  rng?: () => number;
}): JudgementCard {
  const { char, type, auraDensity, tier = '简单', customDifficultyOffset, extraBonus = 0, extraLabel, note, rng = Math.random } = args;
  const eff = getEffectiveSixSi(char);
  const [m, s, a] = TYPE_WEIGHTS[type];
  const weighted = Math.round(eff[m] * 0.5 + eff[s] * 0.3 + eff[a] * 0.2);
  const realmBonus = getRealmDef(char.realm.rank).judgementBonus;
  const baseValue = 10 + weighted + realmBonus;
  const lucky = rollLucky(eff.气运, rng);
  const environment = computeEnvMod(type, auraDensity);
  const statusMod = computeStatusMod(char);
  const finalValue = baseValue + lucky + environment + statusMod + extraBonus;

  const offset = customDifficultyOffset !== undefined ? customDifficultyOffset : DIFF_OFFSET[tier];
  const difficulty = Math.max(1, baseValue + offset);
  const difficultyLabel = customDifficultyOffset !== undefined
    ? (offset <= -8 ? '极易' : offset <= -3 ? '简单' : offset <= 1 ? '普通' : offset <= 4 ? '困难' : offset <= 7 ? '艰难' : '极难')
    : tier;

  const grade = computeGrade(finalValue, difficulty);

  return {
    type,
    grade,
    finalValue,
    difficulty,
    difficultyLabel,
    baseValue,
    lucky,
    environment,
    statusMod,
    extraBonus: extraBonus || undefined,
    extraLabel: extraBonus ? extraLabel : undefined,
    note,
  };
}
