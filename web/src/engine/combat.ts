import { getItemDef } from '@/data/items';
import { ENEMY_TEMPLATES, getWorldNode } from '@/data/world';
import { isSuccessGrade, rollJudgement, type DifficultyTier } from '@/engine/judgement';
import { progressSectQuest } from '@/engine/sect';
import {
  addItemToInventory,
  addOrRefreshEffect,
  advanceTime,
  consumeItemFromInventory,
  getPlayerAttackPower,
  getPlayerDefensePower,
  tickEffects,
  useConsumableItem,
} from '@/engine/stateUtils';
import type { CombatState, DeltaChip, EnemyState, JudgementCard, SaveState } from '@/types/game';

export type CombatPlayerAction =
  | { kind: 'attack' }
  | { kind: 'skill' }
  | { kind: 'defend' }
  | { kind: 'talisman'; itemId?: string }
  | { kind: 'pill'; itemId: string }
  | { kind: 'flee' };

export interface CombatStepOutcome {
  judgement: JudgementCard;
  playerSummary: string;
  enemySummary: string;
  engineFact: string;
  deltas: DeltaChip[];
  finished: boolean;
  result?: 'victory' | 'fled' | 'defeated';
}

function rollEnemyIntent(enemy: EnemyState, round: number, rng = Math.random): void {
  const r = rng();
  if (round % 3 === 0 || r < 0.26) {
    enemy.intent = 'heavy';
    enemy.intentText = '蓄力重击（高额爆发，建议防御或用金刚符/震晕打断）';
  } else if (r < 0.46) {
    enemy.intent = 'defend';
    enemy.intentText = '运转护体灵盾（减伤并反手试探）';
  } else if (r < 0.68) {
    enemy.intent = 'spirit';
    enemy.intentText = '施展妖法/术法远程袭杀';
  } else {
    enemy.intent = 'attack';
    enemy.intentText = '正面扑杀攻伐';
  }
}

export function spawnEnemyForLocation(locationId: string, playerRank: number, specificEnemyId?: string, rng = Math.random): EnemyState {
  const node = getWorldNode(locationId);
  const pool = node.enemyPool.length ? node.enemyPool : ['wild_wolf'];
  let chosenId = specificEnemyId && ENEMY_TEMPLATES[specificEnemyId] ? specificEnemyId : '';
  if (!chosenId) {
    const fair = pool.filter((id) => {
      const tpl = ENEMY_TEMPLATES[id];
      return tpl && tpl.realmRank <= playerRank + 1;
    });
    const list = fair.length ? fair : pool;
    chosenId = list[Math.floor(rng() * list.length)];
  }
  const tpl = ENEMY_TEMPLATES[chosenId] || ENEMY_TEMPLATES.wild_wolf;
  const enemy: EnemyState = {
    ...tpl,
    lootStones: [...tpl.lootStones] as [number, number],
    lootItems: tpl.lootItems.map((x) => ({ ...x })),
    intent: 'attack',
    intentText: '正面扑杀攻伐',
    shield: 0,
    burnTurns: 0,
    poisonTurns: 0,
    armorBrokenTurns: 0,
    stunned: false,
  };
  rollEnemyIntent(enemy, 1, rng);
  return enemy;
}

export function startCombat(
  state: SaveState,
  specificEnemyId?: string,
  rng = Math.random,
  opts?: { isSpar?: boolean; sparNpcId?: string },
): CombatState {
  const enemy = spawnEnemyForLocation(state.locationId, state.character.realm.rank, specificEnemyId, rng);
  const combat: CombatState = {
    active: true,
    round: 1,
    enemy,
    playerShield: 0,
    canFlee: true,
    isSpar: opts?.isSpar,
    sparNpcId: opts?.sparNpcId,
    logs: [
      {
        round: 1,
        actor: 'system',
        summary: `${opts?.isSpar ? '切磋开始' : '遭遇强敌'}【${enemy.name}】（${enemy.realmLabel}，气血 ${enemy.hp}/${enemy.maxHp}）！${enemy.intro}`,
      },
    ],
  };
  state.combat = combat;
  return combat;
}

function getCombatTier(playerRank: number, enemyRank: number): DifficultyTier {
  const diff = enemyRank - playerRank;
  if (diff <= -2) return '极易';
  if (diff === -1) return '简单';
  if (diff === 0) return '普通';
  if (diff === 1) return '困难';
  if (diff === 2) return '艰难';
  return '极难';
}

export function resolveCombatRound(state: SaveState, action: CombatPlayerAction, rng = Math.random): CombatStepOutcome {
  const combat = state.combat;
  if (!combat || !combat.active) {
    throw new Error('当前不在战斗中');
  }
  const char = state.character;
  const enemy = combat.enemy;
  const node = getWorldNode(state.locationId);
  const tier = getCombatTier(char.realm.rank, enemy.realmRank);
  const deltas: DeltaChip[] = [];
  const round = combat.round;

  let judgement: JudgementCard;
  let playerSummary = '';
  let enemySummary = '';

  const baseAtk = getPlayerAttackPower(char);
  const baseDef = getPlayerDefensePower(char);
  const effectiveEnemyDef = (enemy.armorBrokenTurns || 0) > 0 ? Math.round(enemy.defense * 0.45) : enemy.defense;

  // ─── 1. 玩家行动 ───
  if (action.kind === 'flee') {
    const fleeOffset = Math.max(-10, (enemy.realmRank - char.realm.rank) * 3 - 5);
    judgement = rollJudgement({
      char,
      type: '逃跑',
      auraDensity: node.auraDensity,
      customDifficultyOffset: fleeOffset,
      note: `脱离与${enemy.name}的战斗`,
      rng,
    });
    if (isSuccessGrade(judgement.grade)) {
      combat.active = false;
      combat.result = 'fled';
      playerSummary = `你身法一晃，借灵气腾挪成功摆脱了${enemy.name}！`;
      combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
      advanceTime(state.time, 15, char);
      state.combat = null;
      return {
        judgement,
        playerSummary,
        enemySummary: `${enemy.name}终究未能拦下你的遁光。`,
        engineFact: `第${round}回合撤退判定${judgement.grade}，成功脱离与${enemy.name}的战斗。`,
        deltas: [{ label: '成功撤退', tone: 'info' }],
        finished: true,
        result: 'fled',
      };
    }
    playerSummary = `你试图撤退，却被${enemy.name}封住退路！`;
    combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
  } else if (action.kind === 'defend') {
    judgement = rollJudgement({ char, type: '战斗防', auraDensity: node.auraDensity, tier: '简单', note: '护体调息', rng });
    const shieldGain = Math.round((baseDef * 1.45 + 28) * (isSuccessGrade(judgement.grade) ? 1.25 : 0.85));
    const mpRecover = Math.round(char.maxMp * 0.2);
    combat.playerShield += shieldGain;
    char.mp = Math.min(char.maxMp, char.mp + mpRecover);
    playerSummary = `你凝神守御，凝起 ${shieldGain} 点护体灵盾，并调息恢复 ${mpRecover} 点灵气。`;
    deltas.push({ label: `护盾 +${shieldGain}`, tone: 'info' }, { label: `灵气 +${mpRecover}`, tone: 'success' });
    combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
  } else if (action.kind === 'pill') {
    const res = useConsumableItem(state, action.itemId);
    judgement = rollJudgement({ char, type: '战斗防', auraDensity: node.auraDensity, tier: '极易', note: '战中服丹', rng });
    playerSummary = res.ok ? `你在战隙间吞服灵丹：${res.message}` : `储物袋中未找到该丹药，只能仓促戒备。`;
    res.deltas.forEach((d) => deltas.push({ label: d, tone: 'success' }));
    combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
  } else if (action.kind === 'talisman') {
    const talId = action.itemId || 'tal_jinglei';
    const talDef = getItemDef(talId);
    const hasTal = consumeItemFromInventory(state.inventory, talId, 1);
    judgement = rollJudgement({
      char,
      type: talDef?.talismanType === 'shield' ? '战斗防' : talDef?.talismanType === 'escape' ? '逃跑' : '战斗攻',
      auraDensity: node.auraDensity,
      tier: '极易',
      extraBonus: hasTal ? 5 : 0,
      extraLabel: hasTal ? (talDef?.name || '符箓') : undefined,
      note: hasTal ? `激发【${talDef?.name}】` : '仓促挥击',
      rng,
    });

    if (hasTal && talDef?.talismanType === 'escape') {
      combat.active = false;
      combat.result = 'fled';
      state.combat = null;
      playerSummary = `你捏碎【${talDef.name}】，化作一道血虹瞬息万里，安然脱战！`;
      return {
        judgement,
        playerSummary,
        enemySummary: `${enemy.name}劈了个空，徒留原地怒吼。`,
        engineFact: `激发【${talDef.name}】瞬息脱战，安然摆脱${enemy.name}。`,
        deltas: [{ label: `消耗 ${talDef.name}`, tone: 'info' }, { label: '瞬息遁走', tone: 'success' }],
        finished: true,
        result: 'fled',
      };
    } else if (hasTal && talDef?.talismanType === 'shield') {
      const sh = talDef.talismanValue || 140;
      combat.playerShield += sh;
      playerSummary = `你祭出【${talDef.name}】，金色佛光罩体，瞬间获得 ${sh} 点厚重护盾！`;
      deltas.push({ label: `金刚护盾 +${sh}`, tone: 'gold' });
    } else if (hasTal) {
      const baseTal = talDef?.talismanValue || 95;
      const mult = judgement.grade === '完美' ? 1.55 : judgement.grade === '大成功' ? 1.3 : 1.05;
      const realDmg = Math.max(12, Math.round((baseTal + baseAtk * 0.75) * mult - effectiveEnemyDef * 0.3));
      enemy.hp = Math.max(0, enemy.hp - realDmg);
      judgement.damage = realDmg;
      let extraText = '';
      if (talDef?.talismanType === 'burn') {
        enemy.burnTurns = 3;
        extraText = '并引燃三昧真火（灼烧3回合）！';
        deltas.push({ label: '烈焰灼烧(3)', tone: 'gold' });
      }
      playerSummary = `你甩出【${talDef?.name}】，狂暴灵威轰落，对${enemy.name}造成 ${realDmg} 点重创！${extraText}`;
      deltas.push({ label: `符威 -${realDmg}`, tone: 'gold' });
    } else {
      const fallbackDmg = Math.max(6, Math.round(baseAtk * 0.5));
      enemy.hp = Math.max(0, enemy.hp - fallbackDmg);
      playerSummary = `符箓已耗尽，你仓促挥出灵光造成 ${fallbackDmg} 点伤害。`;
    }
    combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
  } else {
    // 普攻 或 功法神通
    const techDef = action.kind === 'skill' && char.activeTechniqueId ? getItemDef(char.activeTechniqueId) : undefined;
    const mpCost = techDef?.skillMpCost || 24;
    const useSkill = action.kind === 'skill' && char.mp >= mpCost;
    if (useSkill) {
      char.mp -= mpCost;
      deltas.push({ label: `灵气 -${mpCost}`, tone: 'info' });
    }
    judgement = rollJudgement({
      char,
      type: '战斗攻',
      auraDensity: node.auraDensity,
      tier,
      extraBonus: useSkill ? 2 : 0,
      extraLabel: useSkill ? (techDef?.skillName || '功法神通') : undefined,
      note: useSkill ? `施展【${techDef?.skillName || '灵力斩'}】` : '正面攻伐',
      rng,
    });

    const multByGrade: Record<string, number> = { 完美: 1.85, 大成功: 1.45, 成功: 1.05, 失败: 0.48, 大失败: 0.2 };
    const skillMult = useSkill ? (techDef?.skillPower || 1.5) : 1.0;
    const rawDmg = baseAtk * skillMult * (multByGrade[judgement.grade] || 1.0);
    const enemyMit = effectiveEnemyDef * 0.62 + enemy.shield;
    const realDmg = Math.max(isSuccessGrade(judgement.grade) ? 10 : 4, Math.round(rawDmg - enemyMit * 0.48));
    if (enemy.shield > 0) {
      enemy.shield = Math.max(0, enemy.shield - realDmg);
    }
    enemy.hp = Math.max(0, enemy.hp - realDmg);
    judgement.damage = realDmg;

    let effectNote = '';
    if (useSkill && techDef?.skillEffect && isSuccessGrade(judgement.grade)) {
      if (techDef.skillEffect === 'burn') {
        enemy.burnTurns = 2;
        effectNote = '，炽烈剑火引燃敌身（灼烧2回合）！';
        deltas.push({ label: '灼烧(2)', tone: 'gold' });
      } else if (techDef.skillEffect === 'armor_break') {
        enemy.armorBrokenTurns = 2;
        effectNote = '，凌厉剑气撕裂敌方护体（破甲2回合）！';
        deltas.push({ label: '破甲(2)', tone: 'gold' });
      } else if (techDef.skillEffect === 'stun' && (judgement.grade === '大成功' || judgement.grade === '完美' || rng() < 0.55)) {
        enemy.stunned = true;
        effectNote = '，狂暴灵威震慑神魂，令其本回合陷入眩晕！';
        deltas.push({ label: '震晕打断！', tone: 'success' });
      } else if (techDef.skillEffect === 'lifesteal') {
        const heal = Math.max(8, Math.round(realDmg * 0.35));
        char.hp = Math.min(char.maxHp, char.hp + heal);
        effectNote = `，血影反哺吸回 ${heal} 点气血！`;
        deltas.push({ label: `吸血 +${heal}`, tone: 'success' });
      } else if (techDef.skillEffect === 'shield') {
        const sh = Math.round(baseDef * 0.8 + 22);
        combat.playerShield += sh;
        effectNote = `，拳势化作 ${sh} 点金刚护盾！`;
        deltas.push({ label: `护盾 +${sh}`, tone: 'info' });
      }
    }

    const moveLabel = useSkill ? `施展【${techDef?.skillName || '灵力斩'}】` : '挥刃直击';
    playerSummary = `你${moveLabel}（${judgement.grade}），对${enemy.name}造成 ${realDmg} 点伤害${effectNote}（敌方余血 ${enemy.hp}/${enemy.maxHp}）`;
    deltas.push({ label: `伤害 ${realDmg}`, tone: isSuccessGrade(judgement.grade) ? 'gold' : 'info' });
    combat.logs.push({ round, actor: 'player', summary: playerSummary, judgement });
  }

  // ─── 1.5 灼烧/持续伤害结算 ───
  if (enemy.hp > 0 && (enemy.burnTurns || 0) > 0) {
    const burnDmg = Math.max(10, Math.round(enemy.maxHp * 0.08));
    enemy.hp = Math.max(0, enemy.hp - burnDmg);
    enemy.burnTurns = (enemy.burnTurns || 1) - 1;
    deltas.push({ label: `灼烧 -${burnDmg}`, tone: 'gold' });
    combat.logs.push({ round, actor: 'system', summary: `烈焰灼烧持续侵蚀${enemy.name}，造成 ${burnDmg} 点伤害！` });
  }
  if ((enemy.armorBrokenTurns || 0) > 0) enemy.armorBrokenTurns = (enemy.armorBrokenTurns || 1) - 1;

  // ─── 2. 胜负结算：敌方倒下 ───
  if (enemy.hp <= 0) {
    const stones = enemy.lootStones[0] + Math.floor(rng() * (enemy.lootStones[1] - enemy.lootStones[0] + 1));
    char.spiritStones += stones;
    char.reputation += enemy.reputationReward;
    const progGain = Math.min(char.realm.nextNeed - char.realm.progress, 20 + Math.max(0, enemy.realmRank - char.realm.rank + 1) * 9);
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + progGain);
    deltas.push(
      { label: `灵石 +${stones}`, tone: 'gold' },
      { label: `声望 +${enemy.reputationReward}`, tone: 'success' },
    );
    if (progGain > 0) deltas.push({ label: `实战修为 +${progGain}`, tone: 'success' });

    const droppedNames: string[] = [];
    for (const drop of enemy.lootItems) {
      if (rng() <= drop.chance) {
        const added = addItemToInventory(state.inventory, drop.itemId, 1);
        if (added) {
          droppedNames.push(added.name);
          deltas.push({ label: `缴获 ${added.name}`, tone: 'gold' });
        }
      }
    }

    let sparNote = '';
    if (combat.isSpar && combat.sparNpcId && state.npcs[combat.sparNpcId]) {
      const npc = state.npcs[combat.sparNpcId];
      npc.affinity = Math.min(100, npc.affinity + 18);
      deltas.push({ label: `${npc.name}好感 +18`, tone: 'success' });
      sparNote = `${npc.name}拱手服输，对你佩服不已，好感大增！`;
    }

    const questMsg = progressSectQuest(state, 'hunt', 1);
    if (questMsg) deltas.push({ label: '宗门悬赏推进', tone: 'info' });

    advanceTime(state.time, 20, char);
    tickEffects(char);
    combat.active = false;
    combat.result = 'victory';
    state.combat = null;
    const lootDesc = droppedNames.length ? `，缴获 ${droppedNames.join('、')}` : '';
    return {
      judgement,
      playerSummary,
      enemySummary: combat.isSpar ? `${enemy.name}收剑拱手认输！${sparNote}` : `${enemy.name}气息溃散轰然倒地！`,
      engineFact: `激战第${round}回合，你击败了${enemy.name}（${enemy.realmLabel}），获得灵石+${stones}、声望+${enemy.reputationReward}${lootDesc}。${sparNote}${questMsg ? ' ' + questMsg : ''}`,
      deltas,
      finished: true,
      result: 'victory',
    };
  }

  // ─── 3. 敌方反击回合 ───
  let enemyDmg = 0;
  if (enemy.stunned) {
    enemy.stunned = false;
    enemySummary = `${enemy.name}被震晕在原地，错失本回合反击良机！`;
    combat.logs.push({ round, actor: 'enemy', summary: enemySummary });
  } else {
    if (enemy.intent === 'defend') {
      enemy.shield = Math.round(enemy.defense * 1.2 + 20);
      enemyDmg = Math.max(4, Math.round(enemy.attack * 0.55 - baseDef * 0.5));
      enemySummary = `${enemy.name}凝聚 ${enemy.shield} 点护盾，同时反手扫出一击`;
    } else if (enemy.intent === 'heavy') {
      enemyDmg = Math.max(8, Math.round(enemy.attack * 1.45 - baseDef * 0.55));
      enemySummary = `${enemy.name}蓄力爆发凶猛重击`;
    } else if (enemy.intent === 'spirit') {
      enemyDmg = Math.max(6, Math.round(enemy.attack * 1.15 - baseDef * 0.45));
      enemySummary = `${enemy.name}催动灵力/妖法凌空轰来`;
    } else {
      enemyDmg = Math.max(5, Math.round(enemy.attack - baseDef * 0.55));
      enemySummary = `${enemy.name}悍然扑击反攻`;
    }

    if (combat.playerShield > 0) {
      const blocked = Math.min(combat.playerShield, enemyDmg);
      combat.playerShield -= blocked;
      enemyDmg -= blocked;
      enemySummary += `，被你的护体灵盾抵消 ${blocked} 点`;
    }

    const hpBefore = char.hp;
    if (hpBefore > char.maxHp * 0.25 && hpBefore - enemyDmg <= 0) {
      enemyDmg = Math.max(1, hpBefore - Math.max(10, Math.round(char.maxHp * 0.1)));
    }

    char.hp = Math.max(0, char.hp - enemyDmg);
    judgement.remainingHp = char.hp;
    enemySummary += `，你承受 ${enemyDmg} 点伤害（余血 ${char.hp}/${char.maxHp}）。`;
    if (enemyDmg > 0) deltas.push({ label: `气血 -${enemyDmg}`, tone: 'danger' });
    combat.logs.push({ round, actor: 'enemy', summary: enemySummary });
  }

  // ─── 4. 战败保底 ───
  if (char.hp <= 0) {
    char.hp = Math.max(20, Math.round(char.maxHp * 0.25));
    const lostStones = combat.isSpar ? 0 : Math.min(char.spiritStones, Math.round(char.spiritStones * 0.1));
    char.spiritStones -= lostStones;
    if (!combat.isSpar) {
      addOrRefreshEffect(char, {
        id: 'debuff_injured',
        name: '内腑轻伤',
        type: 'debuff',
        intensity: 3,
        turnsLeft: 2,
        desc: '气血受创，判定 -3（服回春丹或调息可愈）',
      });
    }
    advanceTime(state.time, 50, char);
    combat.active = false;
    combat.result = 'defeated';
    state.combat = null;
    deltas.push({ label: combat.isSpar ? '切磋惜败' : '重伤突围', tone: 'danger' });
    return {
      judgement,
      playerSummary,
      enemySummary: combat.isSpar ? `${enemy.name}点到为止收手，切磋就此落幕。` : `${enemySummary} 危急关头你引爆真元撕开缺口带伤突围！`,
      engineFact: combat.isSpar
        ? `切磋第${round}回合惜败于${enemy.name}，但也窥见几分对方剑路奥妙。`
        : `第${round}回合不敌${enemy.name}，危急间带伤突围脱离险境（余血 ${char.hp}/${char.maxHp}）。`,
      deltas,
      finished: true,
      result: 'defeated',
    };
  }

  // ─── 5. 下一回合 ───
  combat.round += 1;
  rollEnemyIntent(enemy, combat.round, rng);
  advanceTime(state.time, 5, char);
  tickEffects(char);

  return {
    judgement,
    playerSummary,
    enemySummary,
    engineFact: `战斗第${round}回合：${playerSummary} ${enemySummary} 下回合${enemy.name}意图：${enemy.intentText}。`,
    deltas,
    finished: false,
  };
}
