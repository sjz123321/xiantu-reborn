import type { RealmState } from '@/types/game';

export interface RealmDef {
  rank: number;
  name: string;
  hasStages: boolean;
  judgementBonus: number;
  combatCoef: number;
  baseHp: number;
  baseMp: number;
  baseSense: number;
  lifespan: number;
  breakthroughDesc: string;
}

export const STAGES = ['初期', '中期', '后期', '圆满'] as const;

export const REALMS: RealmDef[] = [
  { rank: 0, name: '凡人', hasStages: false, judgementBonus: 0, combatCoef: 0.6, baseHp: 120, baseMp: 50, baseSense: 25, lifespan: 85, breakthroughDesc: '引气入体，感悟天地灵气，踏入仙途' },
  { rank: 1, name: '练气', hasStages: true, judgementBonus: 5, combatCoef: 1.0, baseHp: 220, baseMp: 320, baseSense: 50, lifespan: 140, breakthroughDesc: '灵气化液，气海凝丹台，冲击筑基' },
  { rank: 2, name: '筑基', hasStages: true, judgementBonus: 12, combatCoef: 2.0, baseHp: 520, baseMp: 900, baseSense: 120, lifespan: 260, breakthroughDesc: '液态真元坍缩成丹，凝结金丹大道' },
  { rank: 3, name: '金丹', hasStages: true, judgementBonus: 20, combatCoef: 4.0, baseHp: 1300, baseMp: 2400, baseSense: 300, lifespan: 520, breakthroughDesc: '碎丹成婴，神魂化胎，证就元婴真君' },
  { rank: 4, name: '元婴', hasStages: true, judgementBonus: 30, combatCoef: 8.0, baseHp: 3200, baseMp: 6000, baseSense: 750, lifespan: 1200, breakthroughDesc: '元婴合道，神游太虚，踏入化神' },
  { rank: 5, name: '化神', hasStages: true, judgementBonus: 42, combatCoef: 14.0, baseHp: 7500, baseMp: 14000, baseSense: 1600, lifespan: 2600, breakthroughDesc: '返璞归真，炼虚合道' },
  { rank: 6, name: '炼虚', hasStages: true, judgementBonus: 55, combatCoef: 22.0, baseHp: 16000, baseMp: 32000, baseSense: 3400, lifespan: 5200, breakthroughDesc: '肉身神魂相融，晋升合体' },
  { rank: 7, name: '合体', hasStages: true, judgementBonus: 70, combatCoef: 35.0, baseHp: 35000, baseMp: 70000, baseSense: 7000, lifespan: 10000, breakthroughDesc: '万法归一，大乘圆满' },
  { rank: 8, name: '大乘', hasStages: true, judgementBonus: 82, combatCoef: 50.0, baseHp: 75000, baseMp: 150000, baseSense: 14000, lifespan: 20000, breakthroughDesc: '感应九霄雷劫，准备飞升渡劫' },
  { rank: 9, name: '渡劫', hasStages: true, judgementBonus: 95, combatCoef: 70.0, baseHp: 150000, baseMp: 320000, baseSense: 28000, lifespan: 50000, breakthroughDesc: '渡过飞升天劫，羽化登仙' },
];

export function getRealmDef(rank: number): RealmDef {
  return REALMS[Math.max(0, Math.min(REALMS.length - 1, rank))];
}

export function formatRealmLabel(realm: RealmState): string {
  return realm.stage ? `${realm.name}${realm.stage}` : realm.name;
}

export function createInitialRealm(): RealmState {
  return {
    rank: 0,
    name: '凡人',
    stageIndex: 0,
    stage: '',
    progress: 0,
    nextNeed: 100,
  };
}

export function getNextRealmPreview(realm: RealmState): {
  isMajor: boolean;
  nextRank: number;
  nextStageIndex: number;
  label: string;
} {
  const def = getRealmDef(realm.rank);
  if (!def.hasStages || realm.stageIndex >= STAGES.length - 1) {
    const nextRank = Math.min(REALMS.length - 1, realm.rank + 1);
    const nextDef = getRealmDef(nextRank);
    return {
      isMajor: true,
      nextRank,
      nextStageIndex: 0,
      label: nextDef.hasStages ? `${nextDef.name}${STAGES[0]}` : nextDef.name,
    };
  }
  const nextStageIndex = realm.stageIndex + 1;
  return {
    isMajor: false,
    nextRank: realm.rank,
    nextStageIndex,
    label: `${def.name}${STAGES[nextStageIndex]}`,
  };
}

export function calcRealmStats(rank: number, stageIndex: number, rootBone: number, spirit: number, comprehension: number) {
  const def = getRealmDef(rank);
  const stageMult = def.hasStages ? 1 + stageIndex * 0.22 : 1;
  return {
    maxHp: Math.round((def.baseHp + rootBone * 12 * (rank + 1)) * stageMult),
    maxMp: Math.round((def.baseMp + spirit * 16 * (rank + 1)) * stageMult),
    maxSense: Math.round((def.baseSense + comprehension * 6 * (rank + 1)) * stageMult),
    maxAge: def.lifespan,
  };
}
