import { getItemDef, QUALITY_ORDER } from '@/data/items';
import { getRecipeDef } from '@/data/recipes';
import { getWorldNode } from '@/data/world';
import { isSuccessGrade, rollJudgement } from '@/engine/judgement';
import { progressSectQuest } from '@/engine/sect';
import {
  addItemToInventory,
  addOrRefreshEffect,
  advanceTime,
  consumeItemFromInventory,
  getItemCount,
  tickEffects,
} from '@/engine/stateUtils';
import type { DeltaChip, JudgementCard, QualityTier, SaveState } from '@/types/game';

export interface CraftOutcome {
  ok: boolean;
  message: string;
  judgement?: JudgementCard;
  deltas: DeltaChip[];
  engineFact: string;
}

function upgradeQuality(q: QualityTier): QualityTier {
  const idx = QUALITY_ORDER.indexOf(q);
  if (idx < 0 || idx >= QUALITY_ORDER.length - 1) return q;
  return QUALITY_ORDER[idx + 1];
}

export function canCraftRecipe(state: SaveState, recipeId: string): { ok: boolean; missing: string[] } {
  const recipe = getRecipeDef(recipeId);
  if (!recipe) return { ok: false, missing: ['未知配方'] };
  const missing: string[] = [];
  for (const m of recipe.materials) {
    const have = getItemCount(state.inventory, m.itemId);
    if (have < m.count) {
      const def = getItemDef(m.itemId);
      missing.push(`${def?.name || m.itemId} (${have}/${m.count})`);
    }
  }
  return { ok: missing.length === 0, missing };
}

export function getCraftExtraBonus(state: SaveState, kind: 'alchemy' | 'forging'): { total: number; label: string } {
  const char = state.character;
  const node = getWorldNode(state.locationId);
  const parts: string[] = [];
  let total = 0;

  if (char.equipment.furnace) {
    const def = getItemDef(char.equipment.furnace.itemId);
    const b = def?.craftBonus || 0;
    if (b > 0) {
      total += b;
      parts.push(`${char.equipment.furnace.name}+${b}`);
    }
  }

  const exp = kind === 'alchemy' ? char.alchemyExp : char.forgingExp;
  const masteryBonus = Math.min(8, Math.floor(exp / 35));
  if (masteryBonus > 0) {
    total += masteryBonus;
    parts.push(`熟练+${masteryBonus}`);
  }

  if ((kind === 'alchemy' && node.features.includes('alchemy')) || (kind === 'forging' && node.features.includes('forging'))) {
    const locBonus = node.id === 'flame_cavern' ? 4 : 2;
    total += locBonus;
    parts.push(`地火/灵炉+${locBonus}`);
  }

  return { total, label: parts.join('、') };
}

export function executeCraft(state: SaveState, recipeId: string, rng = Math.random): CraftOutcome {
  const recipe = getRecipeDef(recipeId);
  if (!recipe) {
    return { ok: false, message: '配方不存在', deltas: [], engineFact: '' };
  }
  const check = canCraftRecipe(state, recipeId);
  if (!check.ok) {
    return { ok: false, message: `材料不足：缺少 ${check.missing.join('、')}`, deltas: [], engineFact: '' };
  }

  const char = state.character;
  const node = getWorldNode(state.locationId);
  const outDef = getItemDef(recipe.outputItemId);
  if (!outDef) {
    return { ok: false, message: '产出物品配置缺失', deltas: [], engineFact: '' };
  }

  // 扣除材料与消耗少量灵气
  for (const m of recipe.materials) {
    consumeItemFromInventory(state.inventory, m.itemId, m.count);
  }
  const mpCost = Math.min(char.mp, 15 + recipe.minRealmRank * 20);
  char.mp = Math.max(0, char.mp - mpCost);

  const bonus = getCraftExtraBonus(state, recipe.kind);
  const jType = recipe.kind === 'alchemy' ? '炼丹' : '炼器';
  const judgement = rollJudgement({
    char,
    type: jType,
    auraDensity: node.auraDensity,
    customDifficultyOffset: recipe.difficultyOffset,
    extraBonus: bonus.total,
    extraLabel: bonus.label || undefined,
    note: `开炉炼制【${outDef.name}】`,
    rng,
  });

  advanceTime(state.time, recipe.hours * 60, char);
  tickEffects(char);

  const deltas: DeltaChip[] = [{ label: `耗时 ${recipe.hours} 时辰`, tone: 'info' }];
  const verb = recipe.kind === 'alchemy' ? '炼丹' : '炼器';

  if (isSuccessGrade(judgement.grade)) {
    let outCount = recipe.outputCount;
    let outQuality = outDef.quality;
    let customPower: number | undefined;
    let bonusNote = '';

    if (judgement.grade === '完美') {
      if (recipe.kind === 'alchemy') {
        outCount += 1;
        outQuality = upgradeQuality(outDef.quality);
        bonusNote = `天降丹纹，品质跃升为【${outQuality}】且多成一丹！`;
      } else {
        outQuality = upgradeQuality(outDef.quality);
        const basePow = outDef.attack || outDef.defense || 20;
        customPower = Math.round(basePow * 1.35);
        bonusNote = `器鸣九霄，品质跃升为【${outQuality}】（威能 +35%）！`;
      }
    } else if (judgement.grade === '大成功') {
      if (recipe.kind === 'alchemy') {
        outCount += 1;
        bonusNote = '火候绝佳，额外多成一枚灵丹！';
      } else {
        const basePow = outDef.attack || outDef.defense || 20;
        customPower = Math.round(basePow * 1.18);
        bonusNote = '灵纹浑然天成，成器威能 +18%！';
      }
    }

    addItemToInventory(state.inventory, outDef.id, outCount, {
      quality: outQuality,
      customPower,
    });
    const expGain = judgement.grade === '完美' ? Math.round(recipe.expReward * 1.5) : recipe.expReward;
    if (recipe.kind === 'alchemy') char.alchemyExp += expGain;
    else char.forgingExp += expGain;
    progressSectQuest(state, 'craft', 1);

    deltas.push(
      { label: `获得 ${outDef.name}（${outQuality}）×${outCount}`, tone: 'gold' },
      { label: `${verb}熟练 +${expGain}`, tone: 'success' },
    );

    const msg = `${verb}${judgement.grade}！成功炼出【${outDef.name}（${outQuality}）】×${outCount}。${bonusNote}`;
    return {
      ok: true,
      message: msg,
      judgement,
      deltas,
      engineFact: `在${node.name}耗费${recipe.hours}时辰开炉${verb}（${recipe.name}），判定${judgement.grade}，成功炼得${outQuality}${outDef.name}×${outCount}。${bonusNote}`,
    };
  }

  // 失败 / 大失败
  const consolationExp = Math.max(5, Math.round(recipe.expReward * 0.35));
  if (recipe.kind === 'alchemy') char.alchemyExp += consolationExp;
  else char.forgingExp += consolationExp;
  deltas.push({ label: `${verb}熟练 +${consolationExp}`, tone: 'info' });

  if (judgement.grade === '大失败') {
    const dmg = Math.max(8, Math.min(char.hp - 1, Math.round(char.maxHp * 0.12)));
    char.hp = Math.max(1, char.hp - dmg);
    addOrRefreshEffect(char, {
      id: 'debuff_furnace_burn',
      name: recipe.kind === 'alchemy' ? '丹火反噬' : '炸炉灼伤',
      type: 'debuff',
      intensity: 2,
      turnsLeft: 2,
      desc: '炸炉反噬，全判定 -2',
    });
    deltas.push({ label: `炸炉反噬 -${dmg} 气血`, tone: 'danger' });
    const msg = `轰隆一声！火候失控导致炸炉，材料化作飞灰，你被反噬灼伤（气血 -${dmg}）。`;
    return {
      ok: false,
      message: msg,
      judgement,
      deltas,
      engineFact: `开炉炼制${outDef.name}时判定大失败发生炸炉，材料损毁且气血-${dmg}，但也积累了些许火候教训。`,
    };
  }

  const msg = `收火稍慢半拍，炉中灵材凝成一团废渣，${verb}未能成器，但你摸清了些许火候规律。`;
  deltas.push({ label: `${verb}失败（材料损耗）`, tone: 'danger' });
  return {
    ok: false,
    message: msg,
    judgement,
    deltas,
    engineFact: `开炉炼制${outDef.name}时判定失败，材料损耗未能成器，积累了少量${verb}心得。`,
  };
}
