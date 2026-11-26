import { getItemDef } from '@/data/items';
import { calcRealmStats, formatRealmLabel } from '@/data/realms';
import type { Character, GameTime, InventoryItem, SaveState, SixSi, SixSiKey, StatusEffect } from '@/types/game';

const SIX_KEYS: SixSiKey[] = ['根骨', '灵性', '悟性', '气运', '魅力', '心性'];

export function cloneState<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

export function formatGameTime(t: GameTime): string {
  const hh = String(t.hour).padStart(2, '0');
  const mm = String(t.minute).padStart(2, '0');
  return `仙道${t.year}年${t.month}月${t.day}日 ${hh}:${mm}`;
}

export function dayKey(t: GameTime): string {
  return `${t.year}-${t.month}-${t.day}`;
}

export function advanceTime(t: GameTime, addMinutes: number, char?: Character): void {
  const totalMin = t.minute + Math.max(0, Math.round(addMinutes));
  t.minute = totalMin % 60;
  const totalHours = t.hour + Math.floor(totalMin / 60);
  t.hour = totalHours % 24;
  const addDays = Math.floor(totalHours / 24);
  if (addDays <= 0) return;

  let day = t.day + addDays;
  let month = t.month;
  let year = t.year;
  while (day > 30) {
    day -= 30;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
      if (char) char.age += 1;
    }
  }
  t.day = day;
  t.month = month;
  t.year = year;
}

export function getEquipmentSixSiBonus(char: Character): SixSi {
  const bonus: SixSi = { 根骨: 0, 灵性: 0, 悟性: 0, 气运: 0, 魅力: 0, 心性: 0 };
  const slots = [char.equipment.weapon, char.equipment.armor, char.equipment.furnace];
  for (const eq of slots) {
    if (!eq) continue;
    const def = getItemDef(eq.itemId);
    if (!def?.sixSiBonus) continue;
    for (const k of SIX_KEYS) {
      bonus[k] += def.sixSiBonus[k] || 0;
    }
  }
  return bonus;
}

export function getEffectiveSixSi(char: Character): SixSi {
  const eqBonus = getEquipmentSixSiBonus(char);
  const out = {} as SixSi;
  for (const k of SIX_KEYS) {
    const acquired = (char.acquired[k] || 0) + (eqBonus[k] || 0);
    out[k] = Number((char.innate[k] * 0.7 + acquired * 0.3).toFixed(2));
  }
  return out;
}

export function getTotalAcquiredSixSi(char: Character): SixSi {
  const eqBonus = getEquipmentSixSiBonus(char);
  const out = {} as SixSi;
  for (const k of SIX_KEYS) {
    out[k] = (char.acquired[k] || 0) + (eqBonus[k] || 0);
  }
  return out;
}

export function recomputeCharacterCaps(char: Character, keepRatio = false): void {
  const hpRatio = char.maxHp > 0 ? char.hp / char.maxHp : 1;
  const mpRatio = char.maxMp > 0 ? char.mp / char.maxMp : 1;
  const eff = getEffectiveSixSi(char);
  const base = calcRealmStats(char.realm.rank, char.realm.stageIndex, eff.根骨, eff.灵性, eff.悟性);

  let extraHp = 0;
  let extraMp = 0;
  for (const eq of [char.equipment.weapon, char.equipment.armor, char.equipment.furnace]) {
    if (!eq) continue;
    const def = getItemDef(eq.itemId);
    if (def?.maxHpBonus) extraHp += def.maxHpBonus;
    if (def?.maxMpBonus) extraMp += def.maxMpBonus;
  }

  char.maxHp = base.maxHp + extraHp;
  char.maxMp = base.maxMp + extraMp;
  char.maxSense = base.maxSense;
  char.maxAge = base.maxAge;

  if (keepRatio) {
    char.hp = Math.min(char.maxHp, Math.max(1, Math.round(char.maxHp * hpRatio)));
    char.mp = Math.min(char.maxMp, Math.max(0, Math.round(char.maxMp * mpRatio)));
  } else {
    char.hp = Math.min(char.maxHp, char.hp);
    char.mp = Math.min(char.maxMp, char.mp);
  }
  char.sense = Math.min(char.maxSense, char.sense || char.maxSense);
}

export function getItemCount(inventory: InventoryItem[], itemId: string): number {
  return inventory
    .filter((i) => i.itemId === itemId)
    .reduce((sum, i) => sum + i.count, 0);
}

export function addItemToInventory(
  inventory: InventoryItem[],
  itemId: string,
  count = 1,
  overrides?: Partial<Pick<InventoryItem, 'quality' | 'customPower' | 'customDesc' | 'name'>>,
): InventoryItem | null {
  const def = getItemDef(itemId);
  if (!def || count <= 0) return null;
  const quality = overrides?.quality || def.quality;
  const name = overrides?.name || def.name;
  const stackable = !overrides?.customPower && (def.category === 'pill' || def.category === 'material' || def.category === 'talisman' || def.category === 'treasure');
  if (stackable) {
    const existing = inventory.find((i) => i.itemId === itemId && i.quality === quality && !i.customPower);
    if (existing) {
      existing.count += count;
      return existing;
    }
  }
  const entry: InventoryItem = {
    itemId: def.id,
    name,
    category: def.category,
    quality,
    count,
    customPower: overrides?.customPower,
    customDesc: overrides?.customDesc,
  };
  inventory.push(entry);
  return entry;
}

export function consumeItemFromInventory(inventory: InventoryItem[], itemId: string, count = 1): boolean {
  if (getItemCount(inventory, itemId) < count) return false;
  let remaining = count;
  for (let i = 0; i < inventory.length && remaining > 0; i++) {
    const item = inventory[i];
    if (item.itemId !== itemId) continue;
    const take = Math.min(item.count, remaining);
    item.count -= take;
    remaining -= take;
  }
  for (let i = inventory.length - 1; i >= 0; i--) {
    if (inventory[i].count <= 0) inventory.splice(i, 1);
  }
  return true;
}

export function addOrRefreshEffect(char: Character, eff: StatusEffect): void {
  const idx = char.effects.findIndex((e) => e.id === eff.id);
  if (idx >= 0) {
    char.effects[idx] = { ...eff };
  } else {
    char.effects.push({ ...eff });
  }
}

export function tickEffects(char: Character): string[] {
  const expired: string[] = [];
  for (let i = char.effects.length - 1; i >= 0; i--) {
    char.effects[i].turnsLeft -= 1;
    if (char.effects[i].turnsLeft <= 0) {
      expired.push(char.effects[i].name);
      char.effects.splice(i, 1);
    }
  }
  return expired;
}

export function useConsumableItem(state: SaveState, itemId: string): { ok: boolean; message: string; deltas: string[] } {
  const def = getItemDef(itemId);
  if (!def) return { ok: false, message: '未知物品', deltas: [] };

  if (def.category === 'technique') {
    if (state.character.learnedTechniques.includes(itemId)) {
      state.character.activeTechniqueId = itemId;
      return { ok: true, message: `已切换主修功法为${def.name}`, deltas: [`主修·${def.name}`] };
    }
    if (!consumeItemFromInventory(state.inventory, itemId, 1)) {
      return { ok: false, message: '背包中缺少该功法秘籍', deltas: [] };
    }
    state.character.learnedTechniques.push(itemId);
    state.character.activeTechniqueId = itemId;
    return { ok: true, message: `成功参悟并习得${def.name}！`, deltas: [`习得·${def.name}`] };
  }

  if (def.category === 'weapon' || def.category === 'armor' || def.category === 'furnace') {
    const idx = state.inventory.findIndex((i) => i.itemId === itemId);
    if (idx < 0) return { ok: false, message: '背包中未找到该装备', deltas: [] };
    const picked = state.inventory[idx];
    const eqItem: InventoryItem = { ...picked, count: 1 };
    if (picked.count > 1) picked.count -= 1;
    else state.inventory.splice(idx, 1);

    const slotKey = def.category;
    const oldEq = state.character.equipment[slotKey];
    if (oldEq) {
      state.inventory.push({ ...oldEq, count: 1 });
    }
    state.character.equipment[slotKey] = eqItem;
    recomputeCharacterCaps(state.character, true);
    return { ok: true, message: `已装备 ${eqItem.name}（${eqItem.quality}）`, deltas: [`装备·${eqItem.name}`] };
  }

  if (def.category !== 'pill') {
    return { ok: false, message: `${def.name} 不能直接服用`, deltas: [] };
  }

  if (!consumeItemFromInventory(state.inventory, itemId, 1)) {
    return { ok: false, message: `背包中缺少 ${def.name}`, deltas: [] };
  }

  const char = state.character;
  const deltas: string[] = [`消耗 ${def.name}`];
  if (def.healHp) {
    const before = char.hp;
    char.hp = Math.min(char.maxHp, char.hp + def.healHp);
    if (char.hp > before) deltas.push(`气血 +${char.hp - before}`);
  }
  if (def.healMp) {
    const before = char.mp;
    char.mp = Math.min(char.maxMp, char.mp + def.healMp);
    if (char.mp > before) deltas.push(`灵气 +${char.mp - before}`);
  }
  if (def.removeDebuff) {
    const beforeLen = char.effects.length;
    char.effects = char.effects.filter((e) => e.type !== 'debuff');
    if (char.effects.length < beforeLen) deltas.push('清除负面状态');
  }
  if (def.progressGain) {
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + def.progressGain);
    deltas.push(`修为 +${def.progressGain}`);
  }
  if (def.breakthroughBonus) {
    addOrRefreshEffect(char, {
      id: 'buff_breakthrough_pill',
      name: '丹力护持',
      type: 'buff',
      intensity: def.breakthroughBonus,
      turnsLeft: 3,
      desc: `突破判定 +${def.breakthroughBonus}`,
    });
    deltas.push(`丹力护持 +${def.breakthroughBonus}`);
  }
  if (def.sixSiBonus) {
    for (const [k, v] of Object.entries(def.sixSiBonus)) {
      if (!v) continue;
      const key = k as SixSiKey;
      char.acquired[key] = (char.acquired[key] || 0) + v;
      deltas.push(`${key} +${v}`);
    }
    recomputeCharacterCaps(char, true);
  }
  if (def.lifespanGain) {
    char.maxAge += def.lifespanGain;
    deltas.push(`寿元上限 +${def.lifespanGain}年`);
  }
  return { ok: true, message: `服下${def.name}，药力化开融入四肢百骸！`, deltas };
}

export function giftItemToNpc(
  state: SaveState,
  npcId: string,
  itemId: string,
): { ok: boolean; message: string; fact?: string; affinityGain: number; giftBack?: string } {
  const npc = state.npcs[npcId];
  const def = getItemDef(itemId);
  if (!npc || !def) return { ok: false, message: '人物或物品不存在', affinityGain: 0 };
  if (!consumeItemFromInventory(state.inventory, itemId, 1)) {
    return { ok: false, message: `储物袋中缺少 ${def.name}`, affinityGain: 0 };
  }

  const qualityScore: Record<string, number> = { 凡品: 6, 黄品: 12, 玄品: 22, 地品: 35, 天品: 50, 仙品: 65 };
  let gain = qualityScore[def.quality] || 10;
  const liked = npc.favoriteCategory === def.category;
  if (liked) gain = Math.round(gain * 1.45);
  npc.affinity = Math.min(100, npc.affinity + gain);

  let giftBack: string | undefined;
  if (!npc.highGiftGiven && npc.affinity >= 60) {
    npc.highGiftGiven = true;
    const rewardMap: Record<string, string> = {
      mentor: 'pill_zhuji',
      rival: 'tech_qinglian',
      merchant: 'pill_xisui',
      alchemist: 'pill_wudao',
      blacksmith: 'fur_xuanhuo',
      wanderer: 'tech_taixu',
      broker: 'tal_xuedun',
      elder: 'pill_jiejin',
      demon: 'tech_shixue',
    };
    const rewardId = rewardMap[npc.role] || 'pill_juling';
    const added = addItemToInventory(state.inventory, rewardId, 1);
    if (added) giftBack = added.name;
  }

  const msg = `将【${def.name}】赠予${npc.name}${liked ? '（正合心意！）' : ''}，好感 +${gain}（当前 ${npc.affinity}）${giftBack ? `；对方大喜回赠【${giftBack}】！` : ''}`;
  return {
    ok: true,
    message: msg,
    affinityGain: gain,
    giftBack,
    fact: `你将【${def.name}】赠予${npc.name}，${liked ? '甚合对方心意，' : ''}好感升至 ${npc.affinity}${giftBack ? `，对方珍重回赠【${giftBack}】！` : '。'}`,
  };
}

export function pushSnapshot(state: SaveState, label: string): void {
  const copy = cloneState({ ...state, snapshots: [] });
  state.snapshots.push({
    turn: state.turn,
    timeText: formatGameTime(state.time),
    label: `${formatRealmLabel(state.character.realm)} · ${label}`,
    stateJson: JSON.stringify(copy),
  });
  if (state.snapshots.length > 12) {
    state.snapshots.splice(0, state.snapshots.length - 12);
  }
}

export function restoreFromSnapshot(state: SaveState, snapshotIndex: number): SaveState | null {
  if (snapshotIndex < 0 || snapshotIndex >= state.snapshots.length) return null;
  const snap = state.snapshots[snapshotIndex];
  const restored = JSON.parse(snap.stateJson) as SaveState;
  restored.snapshots = state.snapshots.slice(0, snapshotIndex);
  return restored;
}

export function getActiveTechniqueMult(char: Character): number {
  if (!char.activeTechniqueId) return 1.0;
  const def = getItemDef(char.activeTechniqueId);
  return def?.cultivationMult || 1.0;
}

export function getPlayerAttackPower(char: Character): number {
  const eff = getEffectiveSixSi(char);
  const realmCoef = [0.6, 1.0, 2.0, 4.0, 8.0, 14.0, 22.0, 35.0, 50.0, 70.0][char.realm.rank] || 1;
  const wpnDef = char.equipment.weapon ? getItemDef(char.equipment.weapon.itemId) : undefined;
  const wpnAtk = char.equipment.weapon?.customPower || wpnDef?.attack || 0;
  return Math.round((eff.根骨 * 1.4 + eff.灵性 * 1.1 + 12) * realmCoef + wpnAtk);
}

export function getPlayerDefensePower(char: Character): number {
  const eff = getEffectiveSixSi(char);
  const realmCoef = [0.6, 1.0, 2.0, 4.0, 8.0, 14.0, 22.0, 35.0, 50.0, 70.0][char.realm.rank] || 1;
  const armDef = char.equipment.armor ? getItemDef(char.equipment.armor.itemId) : undefined;
  const armVal = char.equipment.armor?.customPower || armDef?.defense || 0;
  return Math.round((eff.根骨 * 0.9 + eff.心性 * 0.5 + 6) * realmCoef + armVal);
}
