import { ENCOUNTERS, getEncounterDef, type EncounterReward } from '@/data/encounters';
import { getWorldNode } from '@/data/world';
import { startCombat } from '@/engine/combat';
import { isSuccessGrade, rollJudgement } from '@/engine/judgement';
import { ensureSectState } from '@/engine/sect';
import {
  addItemToInventory,
  addOrRefreshEffect,
  advanceTime,
  recomputeCharacterCaps,
  tickEffects,
} from '@/engine/stateUtils';
import type { ActiveEncounter, DeltaChip, JudgementCard, SaveState, SixSiKey } from '@/types/game';

export function pickEncounterForState(state: SaveState, rng = Math.random): ActiveEncounter | null {
  const rank = state.character.realm.rank;
  const loc = state.locationId;
  const seen = state.director.seenEncounterIds || [];

  const eligible = ENCOUNTERS.filter((e) => {
    if ((e.minRealmRank ?? 0) > rank) return false;
    if (e.locations && e.locations.length > 0 && !e.locations.includes(loc)) return false;
    return true;
  });
  if (!eligible.length) return null;

  const fresh = eligible.filter((e) => !seen.slice(-5).includes(e.id));
  const pool = fresh.length ? fresh : eligible;
  const picked = pool[Math.floor(rng() * pool.length)];

  if (!state.director.seenEncounterIds) state.director.seenEncounterIds = [];
  state.director.seenEncounterIds.push(picked.id);
  if (state.director.seenEncounterIds.length > 10) {
    state.director.seenEncounterIds.splice(0, state.director.seenEncounterIds.length - 10);
  }

  return {
    id: picked.id,
    title: picked.title,
    category: picked.category,
    intro: picked.intro,
    options: picked.options.map((o) => ({
      id: o.id,
      label: o.label,
      tag: o.tag,
      hint: o.hint,
      judgeType: o.judgeType,
      tier: o.tier,
    })),
  };
}

function applyReward(
  state: SaveState,
  r: EncounterReward,
  deltas: DeltaChip[],
  grade: string,
  rng = Math.random,
): { startedCombat: boolean } {
  const char = state.character;
  const mult = grade === '完美' ? 1.5 : grade === '大成功' ? 1.25 : 1.0;

  if (r.stones) {
    const val = r.stones > 0 ? Math.round(r.stones * mult) : r.stones;
    char.spiritStones = Math.max(0, char.spiritStones + val);
    deltas.push({ label: `灵石 ${val >= 0 ? '+' : ''}${val}`, tone: val >= 0 ? 'gold' : 'danger' });
  }
  if (r.reputation) {
    char.reputation = Math.max(0, char.reputation + r.reputation);
    deltas.push({ label: `声望 ${r.reputation >= 0 ? '+' : ''}${r.reputation}`, tone: r.reputation >= 0 ? 'success' : 'danger' });
  }
  if (r.contribution) {
    const sect = ensureSectState(state);
    sect.contribution += r.contribution;
    deltas.push({ label: `宗门贡献 +${r.contribution}`, tone: 'gold' });
  }
  if (r.progress) {
    const gain = Math.round(r.progress * mult);
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
    deltas.push({ label: `修为 +${gain}`, tone: 'success' });
  }
  if (r.hpDelta) {
    if (r.hpDelta > 0) {
      char.hp = Math.min(char.maxHp, char.hp + r.hpDelta);
      deltas.push({ label: `气血 +${r.hpDelta}`, tone: 'success' });
    } else {
      const loss = Math.min(char.hp - 1, Math.abs(r.hpDelta));
      char.hp = Math.max(1, char.hp - loss);
      deltas.push({ label: `气血 -${loss}`, tone: 'danger' });
    }
  }
  if (r.mpDelta) {
    char.mp = Math.max(0, Math.min(char.maxMp, char.mp + r.mpDelta));
    deltas.push({ label: `灵气 ${r.mpDelta >= 0 ? '+' : ''}${r.mpDelta}`, tone: r.mpDelta >= 0 ? 'info' : 'danger' });
  }
  if (r.itemId) {
    const count = (r.itemCount || 1) + (grade === '完美' ? 1 : 0);
    const added = addItemToInventory(state.inventory, r.itemId, count);
    if (added) deltas.push({ label: `获得 ${added.name}×${count}`, tone: 'gold' });
  }
  if (r.sixSi) {
    for (const [k, v] of Object.entries(r.sixSi)) {
      if (!v) continue;
      char.acquired[k as SixSiKey] = (char.acquired[k as SixSiKey] || 0) + v;
      deltas.push({ label: `${k} +${v}`, tone: 'gold' });
    }
    recomputeCharacterCaps(char, true);
  }
  if (r.buff) {
    addOrRefreshEffect(char, { ...r.buff, type: 'buff', turnsLeft: r.buff.turns });
    deltas.push({ label: `增益·${r.buff.name}`, tone: 'success' });
  }
  if (r.debuff) {
    addOrRefreshEffect(char, { ...r.debuff, type: 'debuff', turnsLeft: r.debuff.turns });
    deltas.push({ label: `减益·${r.debuff.name}`, tone: 'danger' });
  }
  if (r.startEnemyId) {
    startCombat(state, r.startEnemyId, rng);
    deltas.push({ label: `进入战斗`, tone: 'danger' });
    return { startedCombat: true };
  }
  return { startedCombat: false };
}

export function resolveEncounterChoice(
  state: SaveState,
  optionId: string,
  rng = Math.random,
): {
  judgement: JudgementCard;
  deltas: DeltaChip[];
  engineFact: string;
  playerInput: string;
  actionTag: string;
  startedCombat: boolean;
} {
  const active = state.activeEncounter;
  if (!active) throw new Error('当前没有触发奇遇事件');
  const def = getEncounterDef(active.id);
  const opt = def?.options.find((o) => o.id === optionId) || def?.options[0];
  if (!def || !opt) throw new Error('奇遇分支不存在');

  const node = getWorldNode(state.locationId);
  const judgement = rollJudgement({
    char: state.character,
    type: opt.judgeType,
    auraDensity: node.auraDensity,
    tier: opt.tier,
    note: `${def.title}·${opt.tag}`,
    rng,
  });

  const deltas: DeltaChip[] = [];
  const success = isSuccessGrade(judgement.grade);
  const reward = success ? opt.successReward : opt.failPenalty;
  const { startedCombat } = applyReward(state, reward, deltas, judgement.grade, rng);

  advanceTime(state.time, 60, state.character);
  tickEffects(state.character);
  state.activeEncounter = null;

  const baseFact = success ? opt.successFact : opt.failFact;
  return {
    judgement,
    deltas,
    engineFact: `【${def.title}】你选择“${opt.label}”，${opt.judgeType}判定${judgement.grade}！${baseFact}`,
    playerInput: opt.label,
    actionTag: `${def.category}·抉择`,
    startedCombat,
  };
}
