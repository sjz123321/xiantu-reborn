import { getItemDef } from '@/data/items';
import { getSectQuestDef, getSectRankDef, SECT_QUESTS, SECT_RANKS, SECT_TREASURY } from '@/data/quests';
import { addItemToInventory, consumeItemFromInventory, getItemCount } from '@/engine/stateUtils';
import type { SaveState, SectState } from '@/types/game';

export function ensureSectState(state: SaveState): SectState {
  if (!state.character.sect) {
    state.character.sect = {
      name: '青冥宗',
      rankIndex: state.character.realm.rank >= 1 ? 1 : 0,
      rankTitle: state.character.realm.rank >= 1 ? SECT_RANKS[1].title : SECT_RANKS[0].title,
      contribution: 20,
      activeQuestId: null,
      activeQuestProgress: 0,
      completedQuestCount: 0,
      completedQuestIds: [],
    };
  }
  return state.character.sect;
}

export function getAvailableQuests(state: SaveState) {
  const sect = ensureSectState(state);
  return SECT_QUESTS.filter((q) => q.minRankIndex <= sect.rankIndex + 1);
}

export function acceptSectQuest(state: SaveState, questId: string): { ok: boolean; message: string } {
  const sect = ensureSectState(state);
  const q = getSectQuestDef(questId);
  if (!q) return { ok: false, message: '未知宗门任务' };
  if (sect.activeQuestId === questId) return { ok: false, message: '你已接取该任务' };
  sect.activeQuestId = q.id;
  sect.activeQuestProgress = q.kind === 'gather' && q.targetItemId ? getItemCount(state.inventory, q.targetItemId) : 0;
  return { ok: true, message: `已接取宗门任务【${q.title}】！` };
}

export function progressSectQuest(state: SaveState, kind: 'hunt' | 'cultivate' | 'craft' | 'explore', amount = 1): string | null {
  const sect = ensureSectState(state);
  if (!sect.activeQuestId) return null;
  const q = getSectQuestDef(sect.activeQuestId);
  if (!q || q.kind !== kind) return null;
  sect.activeQuestProgress = Math.min(q.targetCount, sect.activeQuestProgress + amount);
  if (sect.activeQuestProgress >= q.targetCount) {
    return `宗门任务【${q.title}】已达成，可前往宗门任务堂交付领赏！`;
  }
  return `宗门任务【${q.title}】进度 ${sect.activeQuestProgress}/${q.targetCount}`;
}

export function getQuestCurrentProgress(state: SaveState): { progress: number; target: number; ready: boolean } {
  const sect = ensureSectState(state);
  if (!sect.activeQuestId) return { progress: 0, target: 0, ready: false };
  const q = getSectQuestDef(sect.activeQuestId);
  if (!q) return { progress: 0, target: 0, ready: false };
  const prog = q.kind === 'gather' && q.targetItemId ? getItemCount(state.inventory, q.targetItemId) : sect.activeQuestProgress;
  return { progress: Math.min(prog, q.targetCount), target: q.targetCount, ready: prog >= q.targetCount };
}

export function completeSectQuest(state: SaveState): { ok: boolean; message: string; fact?: string } {
  const sect = ensureSectState(state);
  if (!sect.activeQuestId) return { ok: false, message: '当前未接取宗门任务' };
  const q = getSectQuestDef(sect.activeQuestId);
  if (!q) return { ok: false, message: '任务数据异常' };

  const status = getQuestCurrentProgress(state);
  if (!status.ready) {
    return { ok: false, message: `任务尚未达成（${status.progress}/${status.target}）` };
  }

  if (q.kind === 'gather' && q.targetItemId) {
    if (!consumeItemFromInventory(state.inventory, q.targetItemId, q.targetCount)) {
      return { ok: false, message: '上缴灵材数量不足' };
    }
  }

  state.character.spiritStones += q.rewardStones;
  state.character.reputation += q.rewardReputation;
  sect.contribution += q.rewardContribution;
  sect.completedQuestCount += 1;
  if (!sect.completedQuestIds.includes(q.id)) sect.completedQuestIds.push(q.id);
  sect.activeQuestId = null;
  sect.activeQuestProgress = 0;

  let extra = '';
  if (q.rewardItemId) {
    const added = addItemToInventory(state.inventory, q.rewardItemId, 1);
    if (added) extra = `，并获赏【${added.name}】`;
  }
  const msg = `交付【${q.title}】成功！灵石+${q.rewardStones}、贡献+${q.rewardContribution}、声望+${q.rewardReputation}${extra}`;
  return { ok: true, message: msg, fact: `在青冥宗任务堂圆满交付【${q.title}】，获灵石+${q.rewardStones}、宗门贡献+${q.rewardContribution}${extra}。` };
}

export function promoteSectRank(state: SaveState): { ok: boolean; message: string; fact?: string } {
  const sect = ensureSectState(state);
  if (sect.rankIndex >= SECT_RANKS.length - 1) {
    return { ok: false, message: '你已是宗门最高尊位！' };
  }
  const next = getSectRankDef(sect.rankIndex + 1);
  if (state.character.realm.rank < next.minRealmRank) {
    return { ok: false, message: `境界不足，晋升【${next.title}】需先突破对应大境界` };
  }
  if (sect.contribution < next.needContribution) {
    return { ok: false, message: `宗门贡献不足（需 ${next.needContribution}，当前 ${sect.contribution}）` };
  }
  sect.contribution -= next.needContribution;
  sect.rankIndex = next.index;
  sect.rankTitle = next.title;
  state.character.reputation += 35;
  state.character.spiritStones += next.salaryStones;
  const msg = `🎉 恭喜晋升【${sect.name}·${next.title}】！获发晋升俸禄 ${next.salaryStones} 灵石，声望 +35！`;
  return { ok: true, message: msg, fact: `凭借赫赫功勋与修为，正式晋升为【${sect.name}·${next.title}】，解锁更高阶藏经阁与宝库权限！` };
}

export function exchangeTreasuryItem(state: SaveState, treasuryId: string): { ok: boolean; message: string } {
  const sect = ensureSectState(state);
  const entry = SECT_TREASURY.find((t) => t.id === treasuryId);
  if (!entry) return { ok: false, message: '宝库中未找到此物品' };
  if (sect.rankIndex < entry.minRankIndex) {
    return { ok: false, message: `职阶不足，需晋升【${getSectRankDef(entry.minRankIndex).title}】方可兑换` };
  }
  if (sect.contribution < entry.costContribution) {
    return { ok: false, message: `宗门贡献不足（需 ${entry.costContribution}，当前 ${sect.contribution}）` };
  }
  const def = getItemDef(entry.itemId);
  if (!def) return { ok: false, message: '物品配置缺失' };
  sect.contribution -= entry.costContribution;
  addItemToInventory(state.inventory, entry.itemId, 1);
  return { ok: true, message: `消耗 ${entry.costContribution} 宗门贡献，成功兑换【${def.name}】！` };
}
