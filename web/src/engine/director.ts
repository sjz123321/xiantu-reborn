import { ORIGINS, SPIRIT_ROOTS, TALENTS } from '@/data/origins';
import { calcRealmStats, createInitialRealm, formatRealmLabel, getNextRealmPreview, getRealmDef, STAGES } from '@/data/realms';
import { getWorldNode, INITIAL_NPCS, WORLD_NODES } from '@/data/world';
import { startCombat } from '@/engine/combat';
import { pickEncounterForState, resolveEncounterChoice } from '@/engine/encounters';
import { isSuccessGrade, rollJudgement } from '@/engine/judgement';
import { ensureMarketStock, startAuctionSession } from '@/engine/market';
import { ensureSectState, getQuestCurrentProgress, progressSectQuest } from '@/engine/sect';
import {
  addItemToInventory,
  addOrRefreshEffect,
  advanceTime,
  cloneState,
  formatGameTime,
  getActiveTechniqueMult,
  pushSnapshot,
  recomputeCharacterCaps,
  tickEffects,
} from '@/engine/stateUtils';
import type {
  ActionChoice,
  Character,
  DeltaChip,
  DirectorState,
  JudgementCard,
  SaveState,
  SixSi,
  SixSiKey,
} from '@/types/game';

export interface CreateCharacterInput {
  name: string;
  gender: '男' | '女';
  originId: string;
  spiritRootId: string;
  talentIds: string[];
  innate: SixSi;
}

export interface TurnResolution {
  playerInput: string;
  actionTag: string;
  judgement?: JudgementCard;
  deltas: DeltaChip[];
  engineFact: string;
  choices: ActionChoice[];
  openedPanel?: 'combat' | 'market' | 'auction' | 'crafting' | 'sect';
  encounterTitle?: string;
}

function updateDirectorChapter(state: SaveState): void {
  const rank = state.character.realm.rank;
  const stageIdx = state.character.realm.stageIndex;
  const d = state.director;
  if (rank === 0) {
    d.chapterIndex = 1;
    d.chapterTitle = '第一卷 · 初踏仙途';
    d.chapterGoal = state.character.realm.progress >= 100
      ? '灵气已蓄满！立即冲击【练气初期】'
      : '吐纳灵气完成引气入体，踏入练气初期';
  } else if (rank === 1 && stageIdx < 2) {
    d.chapterIndex = 2;
    d.chapterTitle = '第二卷 · 外门问道';
    d.chapterGoal = '接取宗门悬赏、前往坊市/药谷/试剑台历练，磨砺剑诀与丹器，冲击练气后期';
  } else if (rank === 1) {
    d.chapterIndex = 3;
    d.chapterTitle = '第三卷 · 筑基之机';
    d.chapterGoal = '于拍卖行或丹霞药谷筹备筑基丹，积攒贡献晋升内门，练气圆满后冲击筑基大道';
  } else if (rank === 2) {
    d.chapterIndex = 4;
    d.chapterTitle = '第四卷 · 纵横四洲';
    d.chapterGoal = '探秘赤炎地火窟、玄冰雪原与碎星海，淬炼地品法宝，谋求结金丹冲击金丹';
  } else {
    d.chapterIndex = 5;
    d.chapterTitle = '第五卷 · 大道争锋';
    d.chapterGoal = '征战太古剑冢与九幽魔渊，炼天品神兵化婴丹，步步登峰直指飞升！';
  }
}

export function pushDirectorFact(director: DirectorState, fact: string): void {
  const clean = fact.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!clean) return;
  director.recentFacts.push(clean);
  if (director.recentFacts.length > 8) {
    director.recentFacts.splice(0, director.recentFacts.length - 8);
  }
}

export function createNewSave(input: CreateCharacterInput): SaveState {
  const origin = ORIGINS.find((o) => o.id === input.originId) || ORIGINS[0];
  const root = SPIRIT_ROOTS.find((r) => r.id === input.spiritRootId) || SPIRIT_ROOTS[0];
  const talents = TALENTS.filter((t) => input.talentIds.includes(t.id));

  const innate: SixSi = { ...input.innate };
  const applyBonus = (bonus?: Partial<SixSi>) => {
    if (!bonus) return;
    for (const [k, v] of Object.entries(bonus)) {
      if (!v) continue;
      innate[k as SixSiKey] = Math.min(12, Math.max(1, innate[k as SixSiKey] + v));
    }
  };
  applyBonus(origin.bonus);
  applyBonus(root.bonus);
  talents.forEach((t) => applyBonus(t.bonus));

  const realm = createInitialRealm();
  const baseStats = calcRealmStats(0, 0, innate.根骨 * 0.7, innate.灵性 * 0.7, innate.悟性 * 0.7);
  const char: Character = {
    name: input.name.trim() || '林清瑶',
    gender: input.gender,
    origin: origin.name,
    spiritRoot: root.name,
    spiritRootBonus: root.mult,
    talents: talents.map((t) => t.name),
    innate,
    acquired: { 根骨: 0, 灵性: 0, 悟性: 0, 气运: 0, 魅力: 0, 心性: 0 },
    realm,
    hp: baseStats.maxHp,
    maxHp: baseStats.maxHp,
    mp: baseStats.maxMp,
    maxMp: baseStats.maxMp,
    sense: baseStats.maxSense,
    maxSense: baseStats.maxSense,
    age: 16,
    maxAge: baseStats.maxAge,
    reputation: 0,
    spiritStones: origin.spiritStones,
    alchemyExp: origin.id === 'herb_apprentice' ? 35 : 0,
    forgingExp: 0,
    equipment: { weapon: null, armor: null, furnace: null },
    learnedTechniques: origin.startTechnique ? [origin.startTechnique] : [],
    activeTechniqueId: origin.startTechnique || null,
    effects: [],
    sect: {
      name: '青冥宗',
      rankIndex: 0,
      rankTitle: '外门杂役',
      contribution: 20,
      activeQuestId: null,
      activeQuestProgress: 0,
      completedQuestCount: 0,
      completedQuestIds: [],
    },
  };

  const inventory = [] as SaveState['inventory'];
  for (const item of origin.startItems) {
    addItemToInventory(inventory, item.itemId, item.count);
  }
  const autoEquip = (cat: 'weapon' | 'armor' | 'furnace') => {
    const idx = inventory.findIndex((i) => i.category === cat);
    if (idx >= 0) {
      char.equipment[cat] = { ...inventory[idx], count: 1 };
      if (inventory[idx].count > 1) inventory[idx].count -= 1;
      else inventory.splice(idx, 1);
    }
  };
  autoEquip('weapon');
  autoEquip('armor');
  autoEquip('furnace');
  recomputeCharacterCaps(char, false);
  char.hp = char.maxHp;
  char.mp = char.maxMp;

  const startNode = getWorldNode('qingming_gate');
  const now = Math.floor(Date.now() / 1000);
  const state: SaveState = {
    id: `save_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    version: 2,
    createdAt: now,
    updatedAt: now,
    turn: 1,
    time: { year: 1050, month: 3, day: 1, hour: 8, minute: 0 },
    locationId: startNode.id,
    locationName: startNode.name,
    visitedLocations: [startNode.id],
    character: char,
    inventory,
    npcs: cloneState(INITIAL_NPCS),
    combat: null,
    activeEncounter: null,
    market: { lastRefreshDayKey: '', listingsByLocation: {} },
    auction: null,
    director: {
      chapterIndex: 1,
      chapterTitle: '第一卷 · 初踏仙途',
      chapterGoal: '吐纳灵气完成引气入体，踏入练气初期',
      turnsInCurrentLocation: 0,
      lastActionKind: '',
      consecutiveSameAction: 0,
      recentFacts: [
        `${char.name}（${origin.name}，${root.name}）抵达青冥宗外门山门，正式开启修仙之路。`,
      ],
      seenEncounterIds: [],
      choiceSeed: 0,
    },
    history: [],
    snapshots: [],
  };

  ensureMarketStock(state);
  updateDirectorChapter(state);
  const choices = buildTurnChoices(state);
  const openingText =
    `晨雾漫过白玉石阶，青冥宗山门巍然矗立于云海之上。测灵石碑前灵气微微荡漾，身着青袍的外门执事墨长老扫了你一眼，颔首道：“${char.name}，你身具${char.spiritRoot}，正合我青冥大道。山门灵脉充沛，你可就地吐纳引气，亦可先去宗门任务堂接悬赏，或下山逛逛青云坊市与幽雾妖林历练。”\n\n微风拂袖，远方云雾间剑光掠过，各路修士往来不绝。属于你的修仙大世界，就此展开。`;

  state.history.push({
    turn: 1,
    timeText: formatGameTime(state.time),
    locationName: startNode.name,
    playerInput: '初入青冥山门',
    actionTag: '开局',
    deltas: [
      { label: `灵石 ${char.spiritStones}`, tone: 'gold' },
      { label: char.spiritRoot, tone: 'info' },
    ],
    engineFact: state.director.recentFacts[0],
    narrative: openingText,
    choices,
  });

  return state;
}

export function buildTurnChoices(state: SaveState): ActionChoice[] {
  // 若当前处于【多分支奇遇抉择】中，直接呈现专属剧情分支选项！
  if (state.activeEncounter) {
    const enc = state.activeEncounter;
    return enc.options.map((o) => ({
      id: `enc_${enc.id}_${o.id}`,
      kind: 'encounter_choice',
      label: o.label,
      tag: o.tag,
      hint: `${o.hint}（${o.judgeType}·${o.tier}）`,
      targetId: o.id,
    }));
  }

  const char = state.character;
  const node = getWorldNode(state.locationId);
  const sect = ensureSectState(state);
  const seed = (state.director.choiceSeed || 0) + state.turn;
  const choices: ActionChoice[] = [];
  const nextRealm = getNextRealmPreview(char.realm);

  // 1. 突破或多样化修行（吐纳 / 炼体 / 悟道 / 闭关7日 轮换呈现）
  if (char.realm.progress >= char.realm.nextNeed && char.realm.rank < 9) {
    choices.push({
      id: 'act_breakthrough',
      kind: 'breakthrough',
      label: `凝神冲关，突破至【${nextRealm.label}】！`,
      tag: '突破',
      hint: nextRealm.isMajor ? '大境界突破，寿元气血灵气全面暴涨' : '小境界晋升，稳固战力',
    });
  } else {
    choices.push({
      id: 'act_cultivate',
      kind: 'cultivate',
      label: char.realm.rank === 0
        ? '运转心法吐纳天地灵气，完成引气入体（2时辰）'
        : `运功打坐吐纳灵气，精进${formatRealmLabel(char.realm)}修为（3时辰）`,
      tag: '修炼',
      hint: `灵气浓度 ${node.auraDensity} · 进度 ${char.realm.progress}/${char.realm.nextNeed}`,
      payload: { hours: char.realm.rank === 0 ? 2 : 3 },
    });

    // 第二条差异化修行方式：按 seed 在「炼体淬骨 / 参悟剑意 / 闭关7日」中轮换
    const altCult = seed % 3;
    if (altCult === 0) {
      choices.push({
        id: 'act_body_train',
        kind: 'body_train',
        label: '以灵气淬炼筋骨体魄，打磨肉身根基',
        tag: '炼体',
        hint: '推进修为并有较高概率永久提升【根骨】与气血上限',
      });
    } else if (altCult === 1) {
      choices.push({
        id: 'act_comprehend',
        kind: 'comprehend',
        label: '观想功法奥义与天地灵纹，寻求顿悟',
        tag: '悟道',
        hint: '提升修为并有机会永久【悟性+1】或获得悟道增益',
      });
    } else {
      choices.push({
        id: 'act_seclude',
        kind: 'seclude',
        label: '辟谷闭关苦修七日，一口气猛冲修为！',
        tag: '闭关7日',
        hint: '大跨度时间推进，单次获取巨额修为，偶遇顿悟或心魔试炼',
      });
    }
  }

  // 2. 宗门任务堂 / 特色设施快捷入口
  const questStatus = getQuestCurrentProgress(state);
  if (node.features.includes('sect') || questStatus.ready) {
    choices.push({
      id: 'act_sect',
      kind: 'open_sect',
      label: questStatus.ready
        ? '返回宗门任务堂，交付悬赏领取灵石与贡献！'
        : `步入【${sect.name}】任务堂与藏经阁（当前：${sect.rankTitle} · 贡献 ${sect.contribution}）`,
      tag: questStatus.ready ? '交任务' : '宗门',
      hint: '接悬赏、晋升职阶、兑换高阶功法与筑基丹',
    });
  }
  if (node.features.includes('auction')) {
    choices.push({
      id: 'act_auction',
      kind: 'open_auction',
      label: `步入拍卖大厅，参与【${node.name.split('·')[0]}】珍品竞拍`,
      tag: '拍卖行',
      hint: '多轮实时举牌，角逐筑基丹、高阶法宝与天品秘籍',
    });
  }
  if (node.features.includes('market') || node.features.includes('blackmarket')) {
    choices.push({
      id: 'act_market',
      kind: 'open_market',
      label: node.features.includes('blackmarket') ? '潜入黑水鬼市暗摊淘货或变卖宝物' : '逛逛坊市商铺，采购灵丹灵材或变卖战利品',
      tag: node.features.includes('blackmarket') ? '鬼市' : '坊市',
      hint: `当前持有 ${char.spiritStones} 灵石`,
    });
  }
  if (node.features.includes('alchemy') || node.features.includes('forging')) {
    choices.push({
      id: 'act_craft',
      kind: 'open_crafting',
      label: '借此地灵火开炉炼丹或锻造法宝（含地点加成）',
      tag: '丹器',
      hint: `炼丹熟练 ${char.alchemyExp} · 炼器熟练 ${char.forgingExp}`,
    });
  }

  // 3. 本地 NPC 深度交互（交谈打探 / 邀战切磋）
  const localNpcs = Object.values(state.npcs).filter((n) => n.locationId === node.id);
  const localNpc = localNpcs.length ? localNpcs[seed % localNpcs.length] : null;
  if (localNpc) {
    choices.push({
      id: `act_npc_${localNpc.id}`,
      kind: 'talk_npc',
      label: `拜访${localNpc.name}（${localNpc.title}），论道请益或打探秘闻`,
      tag: '结交',
      targetId: localNpc.id,
      hint: `好感 ${localNpc.affinity}（可在人物面板赠礼，好感60获稀世回礼）`,
    });
    if (localNpc.sparEnemyId && char.realm.rank >= 1) {
      choices.push({
        id: `act_spar_${localNpc.id}`,
        kind: 'spar_npc',
        label: `向${localNpc.name}抱拳邀战，切磋三招验证所学`,
        tag: '切磋',
        targetId: localNpc.id,
        hint: '点到为止不损灵石，胜出大幅提升好感与实战修为',
      });
    }
  }

  // 4. 探索奇遇 & 猎妖斗法
  choices.push({
    id: 'act_explore',
    kind: 'explore',
    label: node.dangerLevel === '安全'
      ? `在${node.name}四处寻访，探查隐藏奇遇与灵草`
      : `深入${node.name}秘地探险，寻宝采药并触发奇遇抉择`,
    tag: '探索奇遇',
    hint: `危险度：${node.dangerLevel} · 高概率触发多分支奇遇`,
  });

  choices.push({
    id: 'act_combat',
    kind: 'start_combat',
    label: node.dangerLevel === '安全'
      ? '前往演武场/郊外寻修士妖兽斗法，以战养道'
      : `主动巡猎${node.name}强敌，斩妖夺丹赚灵石`,
    tag: '斗法',
    hint: '进入回合制战斗，同时推进宗门猎妖悬赏',
  });

  // 5. 调息或随机推荐相邻特色地点
  if (char.hp < char.maxHp * 0.7 || char.mp < char.maxMp * 0.5 || char.effects.some((e) => e.type === 'debuff')) {
    choices.push({
      id: 'act_rest',
      kind: 'rest',
      label: '寻一处静室打坐调息，恢复气血灵气并祛除暗伤',
      tag: '调息',
      hint: `气血 ${char.hp}/${char.maxHp} · 灵气 ${char.mp}/${char.maxMp}`,
    });
  } else {
    const neighbors = node.connections.map((id) => getWorldNode(id));
    const suitable = neighbors.filter((n) => n.minRealmRank <= char.realm.rank + 1);
    const pool = suitable.length ? suitable : neighbors;
    const picked = pool[seed % pool.length];
    if (picked) {
      choices.push({
        id: `act_travel_${picked.id}`,
        kind: 'travel',
        label: `启程前往【${picked.name}】（灵气 ${picked.auraDensity} · ${picked.dangerLevel}）`,
        tag: '游历',
        targetId: picked.id,
        hint: picked.desc.slice(0, 26) + '…',
      });
    }
  }

  // 去重并输出 6~8 个丰富且互不重复的行动选项
  const seenIds = new Set<string>();
  const unique = choices.filter((c) => {
    if (seenIds.has(c.id)) return false;
    seenIds.add(c.id);
    return true;
  });
  return unique.slice(0, 8);
}

function pickWeighted<T extends { weight: number }>(items: T[], rng = Math.random): T {
  const sum = items.reduce((acc, x) => acc + x.weight, 0);
  let r = rng() * sum;
  for (const it of items) {
    r -= it.weight;
    if (r <= 0) return it;
  }
  return items[items.length - 1];
}

function classifyFreeInput(text: string, state: SaveState): ActionChoice {
  const t = text.trim();
  // 若当前有活跃奇遇，检查输入是否贴合某个分支关键词
  if (state.activeEncounter) {
    const matched = state.activeEncounter.options.find(
      (o) => t.includes(o.tag.split('·')[0]) || o.label.includes(t) || t.includes(o.label.slice(0, 4)),
    );
    if (matched) {
      return { id: `free_enc_${matched.id}`, kind: 'encounter_choice', label: t, tag: matched.tag, targetId: matched.id };
    }
  }

  for (const n of WORLD_NODES) {
    const parts = n.name.split('·');
    if (n.id !== state.locationId && parts.some((p) => p.length >= 2 && t.includes(p))) {
      if (/去|前往|出发|赶往|动身|移步|进|游历|飞往/.test(t)) {
        return { id: 'free_travel', kind: 'travel', label: t, tag: '游历', targetId: n.id };
      }
    }
  }
  if (/突破|冲关|晋升|筑基|结丹|凝丹|化婴/.test(t) && state.character.realm.progress >= 70) {
    return { id: 'free_break', kind: 'breakthrough', label: t, tag: '突破' };
  }
  if (/闭关|苦修|七日|数日/.test(t)) {
    return { id: 'free_seclude', kind: 'seclude', label: t, tag: '闭关7日' };
  }
  if (/炼体|淬体|淬骨|锻体|打熬/.test(t)) {
    return { id: 'free_body', kind: 'body_train', label: t, tag: '炼体' };
  }
  if (/悟道|参悟|剑意|领悟|观想/.test(t)) {
    return { id: 'free_comp', kind: 'comprehend', label: t, tag: '悟道' };
  }
  if (/宗门|任务堂|悬赏|贡献|藏经阁/.test(t)) {
    return { id: 'free_sect', kind: 'open_sect', label: t, tag: '宗门' };
  }
  if (/拍卖|竞拍|举牌/.test(t)) {
    return { id: 'free_auction', kind: 'open_auction', label: t, tag: '拍卖行' };
  }
  if (/坊市|鬼市|买|卖|商铺|商店|购物/.test(t)) {
    return { id: 'free_market', kind: 'open_market', label: t, tag: '坊市' };
  }
  if (/炼丹|炼器|开炉|锻造|铸剑|画符/.test(t)) {
    return { id: 'free_craft', kind: 'open_crafting', label: t, tag: '丹器' };
  }
  if (/切磋|讨教|比试/.test(t)) {
    const sparNpc = Object.values(state.npcs).find((n) => n.locationId === state.locationId && n.sparEnemyId);
    if (sparNpc) return { id: 'free_spar', kind: 'spar_npc', label: t, tag: '切磋', targetId: sparNpc.id };
  }
  if (/战斗|攻击|斗法|击杀|猎妖|挑战|拔剑|斩妖/.test(t)) {
    return { id: 'free_combat', kind: 'start_combat', label: t, tag: '斗法' };
  }
  if (/修炼|打坐|吐纳|引气/.test(t)) {
    return { id: 'free_cultivate', kind: 'cultivate', label: t, tag: '修炼', payload: { hours: 3 } };
  }
  if (/休息|疗伤|调息|恢复|静室/.test(t)) {
    return { id: 'free_rest', kind: 'rest', label: t, tag: '调息' };
  }
  if (/拜访|请教|交谈|询问|对话|聊聊|打听/.test(t)) {
    const localNpc = Object.values(state.npcs).find((n) => n.locationId === state.locationId);
    if (localNpc) {
      return { id: 'free_npc', kind: 'talk_npc', label: t, tag: '结交', targetId: localNpc.id };
    }
  }
  if (/探索|寻宝|采药|挖矿|搜索|奇遇|秘境/.test(t)) {
    return { id: 'free_explore', kind: 'explore', label: t, tag: '探索奇遇' };
  }
  return { id: 'free_custom', kind: 'free_action', label: t, tag: '自由行动' };
}

export function resolveTurnAction(
  state: SaveState,
  inputChoice: ActionChoice | string,
  rng = Math.random,
): TurnResolution {
  const choice = typeof inputChoice === 'string' ? classifyFreeInput(inputChoice, state) : inputChoice;
  const char = state.character;
  const node = getWorldNode(state.locationId);

  // 打开独立玩法面板
  if (choice.kind === 'open_market') {
    ensureMarketStock(state);
    return { playerInput: choice.label, actionTag: '坊市', deltas: [], engineFact: `步入${node.name}坊市商铺。`, choices: buildTurnChoices(state), openedPanel: 'market' };
  }
  if (choice.kind === 'open_auction') {
    if (!state.auction || !state.auction.active) startAuctionSession(state, rng);
    return { playerInput: choice.label, actionTag: '拍卖行', deltas: [], engineFact: `步入${node.name}拍卖行会场。`, choices: buildTurnChoices(state), openedPanel: 'auction' };
  }
  if (choice.kind === 'open_crafting') {
    return { playerInput: choice.label, actionTag: '丹器', deltas: [], engineFact: `步入炼丹房与器火阁。`, choices: buildTurnChoices(state), openedPanel: 'crafting' };
  }
  if (choice.kind === 'open_sect') {
    ensureSectState(state);
    return { playerInput: choice.label, actionTag: '宗门', deltas: [], engineFact: `前往宗门任务堂与藏经阁。`, choices: buildTurnChoices(state), openedPanel: 'sect' };
  }

  pushSnapshot(state, choice.tag);
  state.turn += 1;
  state.director.choiceSeed = (state.director.choiceSeed || 0) + 1;
  if (state.director.lastActionKind === choice.kind) {
    state.director.consecutiveSameAction += 1;
  } else {
    state.director.lastActionKind = choice.kind;
    state.director.consecutiveSameAction = 1;
  }
  state.director.turnsInCurrentLocation += 1;

  const deltas: DeltaChip[] = [];
  let judgement: JudgementCard | undefined;
  let engineFact = '';
  let openedPanel: TurnResolution['openedPanel'];
  let encounterTitle: string | undefined;

  // 若选了普通行动，自动结束未选的旧奇遇以免卡死
  if (choice.kind !== 'encounter_choice' && state.activeEncounter) {
    state.activeEncounter = null;
  }

  // ─── 0. 奇遇分支抉择 ───
  if (choice.kind === 'encounter_choice') {
    const res = resolveEncounterChoice(state, choice.targetId || '', rng);
    judgement = res.judgement;
    deltas.push(...res.deltas);
    engineFact = res.engineFact;
    if (res.startedCombat) openedPanel = 'combat';
  }

  // ─── 1. 吐纳修炼 ───
  else if (choice.kind === 'cultivate') {
    const hours = Number(choice.payload?.hours || (char.realm.rank === 0 ? 2 : 3));
    judgement = rollJudgement({ char, type: '修炼', auraDensity: node.auraDensity, tier: '简单', note: char.realm.rank === 0 ? '引气入体' : `${formatRealmLabel(char.realm)}吐纳修炼`, rng });
    const gradeMult: Record<string, number> = { 完美: 1.75, 大成功: 1.4, 成功: 1.0, 失败: 0.55, 大失败: 0.3 };
    const auraMult = 0.75 + node.auraDensity / 140;
    const baseGain = char.realm.rank === 0 ? 55 : 32;
    const gain = Math.max(15, Math.round(baseGain * char.spiritRootBonus * getActiveTechniqueMult(char) * auraMult * (gradeMult[judgement.grade] || 1)));
    const before = char.realm.progress;
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
    const actualGain = char.realm.progress - before;
    const mpHeal = Math.round(char.maxMp * 0.35);
    char.mp = Math.min(char.maxMp, char.mp + mpHeal);
    advanceTime(state.time, hours * 60, char);
    tickEffects(char);
    const qNote = progressSectQuest(state, 'cultivate', 1);

    deltas.push(
      { label: `修为 +${actualGain} (${char.realm.progress}/${char.realm.nextNeed})`, tone: 'gold' },
      { label: `灵气 +${mpHeal}`, tone: 'info' },
      { label: `耗时 ${hours} 时辰`, tone: 'info' },
    );

    if (char.realm.rank === 0 && char.realm.progress >= char.realm.nextNeed) {
      const nextDef = getRealmDef(1);
      char.realm = { rank: 1, name: nextDef.name, stageIndex: 0, stage: STAGES[0], progress: 0, nextNeed: 100 };
      recomputeCharacterCaps(char, false);
      char.hp = char.maxHp;
      char.mp = char.maxMp;
      char.reputation += 15;
      const sect = ensureSectState(state);
      if (sect.rankIndex === 0) {
        sect.rankIndex = 1;
        sect.rankTitle = '外门弟子';
      }
      deltas.push({ label: '🎉 突破至【练气初期】！', tone: 'success' });
      engineFact = `你在${node.name}打坐${hours}时辰引气入体，判定${judgement.grade}！天地灵气轰然贯通丹田，正式踏入【练气初期】并晋升青冥宗外门弟子！`;
    } else if (char.realm.progress >= char.realm.nextNeed) {
      const preview = getNextRealmPreview(char.realm);
      engineFact = `你在${node.name}静修${hours}时辰，判定${judgement.grade}，修为推进+${actualGain}并已达圆满，随时可冲关突破【${preview.label}】！${qNote ? ' ' + qNote : ''}`;
    } else {
      engineFact = `你在${node.name}静修${hours}时辰，判定${judgement.grade}，经脉中灵气奔涌，修为推进+${actualGain}（${char.realm.progress}/${char.realm.nextNeed}）。${qNote ? ' ' + qNote : ''}`;
    }
  }

  // ─── 1B. 炼体淬骨 ───
  else if (choice.kind === 'body_train') {
    judgement = rollJudgement({ char, type: '修炼', auraDensity: node.auraDensity, tier: '普通', note: '炼体淬骨', rng });
    advanceTime(state.time, 180, char);
    tickEffects(char);
    const gain = isSuccessGrade(judgement.grade) ? 26 : 12;
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
    deltas.push({ label: `修为 +${gain}`, tone: 'gold' });
    let rootNote = '';
    if (judgement.grade === '完美' || judgement.grade === '大成功' || (judgement.grade === '成功' && rng() < 0.55)) {
      char.acquired.根骨 += 1;
      recomputeCharacterCaps(char, true);
      char.hp = Math.min(char.maxHp, char.hp + 40);
      deltas.push({ label: '根骨永久 +1', tone: 'success' });
      rootNote = '筋骨齐鸣间杂质排出，后天根骨永久 +1，气血上限随之攀升！';
    }
    progressSectQuest(state, 'cultivate', 1);
    engineFact = `你在${node.name}以狂暴灵气冲刷筋骨炼体（判定${judgement.grade}），修为+${gain}。${rootNote || '肉身愈发坚韧，气血运转如汞。'}`;
  }

  // ─── 1C. 参悟悟道 ───
  else if (choice.kind === 'comprehend') {
    judgement = rollJudgement({ char, type: '感知', auraDensity: node.auraDensity, tier: '普通', note: '观想悟道', rng });
    advanceTime(state.time, 180, char);
    tickEffects(char);
    const gain = isSuccessGrade(judgement.grade) ? 28 : 12;
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
    deltas.push({ label: `修为 +${gain}`, tone: 'gold' });
    let insightNote = '';
    if (judgement.grade === '完美' || judgement.grade === '大成功') {
      char.acquired.悟性 += 1;
      recomputeCharacterCaps(char, true);
      addOrRefreshEffect(char, { id: 'buff_enlight', name: '顿悟灵光', type: 'buff', intensity: 3, turnsLeft: 3, desc: '全判定 +3' });
      deltas.push({ label: '悟性永久 +1', tone: 'gold' }, { label: '顿悟灵光 +3', tone: 'success' });
      insightNote = '刹那间心湖豁然贯通，后天悟性永久 +1，并进入三回合【顿悟灵光】状态！';
    }
    progressSectQuest(state, 'cultivate', 1);
    engineFact = `你在${node.name}静坐观想功法与天地灵纹（感知判定${judgement.grade}），修为+${gain}。${insightNote || '灵台愈发澄澈，对功法招式又多出几分领悟。'}`;
  }

  // ─── 1D. 闭关苦修七日 ───
  else if (choice.kind === 'seclude') {
    judgement = rollJudgement({ char, type: '修炼', auraDensity: node.auraDensity, tier: '普通', note: '闭关苦修七日', rng });
    advanceTime(state.time, 7 * 24 * 60, char);
    tickEffects(char);
    const mult = judgement.grade === '完美' ? 1.5 : judgement.grade === '大成功' ? 1.25 : isSuccessGrade(judgement.grade) ? 1.0 : 0.6;
    const gain = Math.round(68 * char.spiritRootBonus * getActiveTechniqueMult(char) * mult);
    const before = char.realm.progress;
    char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
    char.hp = char.maxHp;
    char.mp = char.maxMp;
    deltas.push(
      { label: '闭关 7 日', tone: 'info' },
      { label: `修为 +${char.realm.progress - before} (${char.realm.progress}/${char.realm.nextNeed})`, tone: 'gold' },
      { label: '气血灵气全满', tone: 'success' },
    );
    progressSectQuest(state, 'cultivate', 2);

    if (char.realm.rank === 0 && char.realm.progress >= char.realm.nextNeed) {
      const nextDef = getRealmDef(1);
      char.realm = { rank: 1, name: nextDef.name, stageIndex: 0, stage: STAGES[0], progress: 15, nextNeed: 100 };
      recomputeCharacterCaps(char, false);
      char.hp = char.maxHp;
      char.mp = char.maxMp;
      deltas.push({ label: '🎉 出关即破【练气初期】！', tone: 'success' });
      engineFact = `你在${node.name}闭死关七日（判定${judgement.grade}），出关之日灵气贯体，一举打破凡胎踏入【练气初期】！`;
    } else {
      engineFact = `你在${node.name}辟谷闭关七日（判定${judgement.grade}），昼夜搬运周天，修为猛涨至 ${char.realm.progress}/${char.realm.nextNeed}，出关时气息浑厚如渊！`;
      // 闭关出关 40% 触发一次奇遇或心魔试炼
      if (rng() < 0.4) {
        const enc = pickEncounterForState(state, rng);
        if (enc) {
          state.activeEncounter = enc;
          encounterTitle = enc.title;
          deltas.push({ label: `触发·${enc.title}`, tone: 'gold' });
          engineFact += ` 刚踏出静室，忽逢异变——【${enc.title}】：${enc.intro}`;
        }
      }
    }
  }

  // ─── 2. 突破境界 ───
  else if (choice.kind === 'breakthrough') {
    const preview = getNextRealmPreview(char.realm);
    const hasProgress = char.realm.progress >= char.realm.nextNeed;
    const tier = !hasProgress ? '极难' : preview.isMajor ? '普通' : '简单';
    judgement = rollJudgement({ char, type: '突破', auraDensity: node.auraDensity, tier, note: `冲击${preview.label}`, rng });
    advanceTime(state.time, (preview.isMajor ? 6 : 3) * 60, char);
    char.effects = char.effects.filter((e) => e.id !== 'buff_breakthrough_pill');
    tickEffects(char);

    if (isSuccessGrade(judgement.grade)) {
      const nextDef = getRealmDef(preview.nextRank);
      char.realm = {
        rank: preview.nextRank,
        name: nextDef.name,
        stageIndex: preview.nextStageIndex,
        stage: nextDef.hasStages ? STAGES[preview.nextStageIndex] : '',
        progress: judgement.grade === '完美' ? 22 : judgement.grade === '大成功' ? 12 : 0,
        nextNeed: 100,
      };
      recomputeCharacterCaps(char, false);
      char.hp = char.maxHp;
      char.mp = char.maxMp;
      const repGain = preview.isMajor ? 50 : 18;
      char.reputation += repGain;
      deltas.push(
        { label: `🎉 晋升【${preview.label}】`, tone: 'gold' },
        { label: '气血/灵气全满', tone: 'success' },
        { label: `声望 +${repGain}`, tone: 'success' },
      );
      engineFact = `你在${node.name}闭关冲关，突破判定${judgement.grade}！体内真元轰然蜕变，一举踏入【${preview.label}】，寿元增至${char.maxAge}载，气血${char.maxHp}、灵气${char.maxMp}！`;
    } else {
      const hpLoss = Math.min(char.hp - 1, Math.round(char.maxHp * 0.12));
      char.hp = Math.max(1, char.hp - hpLoss);
      char.realm.progress = Math.max(72, char.realm.progress - 10);
      deltas.push({ label: '冲关受挫', tone: 'danger' }, { label: `气血 -${hpLoss}`, tone: 'danger' });
      engineFact = `冲击【${preview.label}】时真元略有散逸（判定${judgement.grade}），经脉微震（气血-${hpLoss}），可服筑基丹/结金丹或调息后再冲。`;
    }
  }

  // ─── 3. 探索奇遇 ───
  else if (choice.kind === 'explore') {
    judgement = rollJudgement({ char, type: '探索', auraDensity: node.auraDensity, tier: node.dangerLevel === '安全' ? '简单' : '普通', note: `探索${node.name}`, rng });
    advanceTime(state.time, 120, char);
    tickEffects(char);
    progressSectQuest(state, 'explore', 1);

    const roll = rng();
    // 45% 触发多分支修仙奇遇事件！
    if (roll < 0.45) {
      const enc = pickEncounterForState(state, rng);
      if (enc) {
        state.activeEncounter = enc;
        encounterTitle = enc.title;
        deltas.push({ label: `奇遇·${enc.title}`, tone: 'gold' });
        engineFact = `你在${node.name}深入探查时（探索判定${judgement.grade}），忽逢【${enc.title}】！${enc.intro}（请在下方做出抉择）`;
      }
    }

    if (!state.activeEncounter) {
      const combatChance = node.dangerLevel === '安全' ? 0.14 : node.dangerLevel === '低危' ? 0.34 : 0.46;
      if (roll > 1 - combatChance) {
        const combat = startCombat(state, undefined, rng);
        openedPanel = 'combat';
        deltas.push({ label: `遭遇 ${combat.enemy.name}`, tone: 'danger' });
        engineFact = `你在${node.name}深入探查时（探索判定${judgement.grade}），骤然杀机逼近——遭遇【${combat.enemy.name}】（${combat.enemy.realmLabel}）！${combat.enemy.intro}`;
      } else {
        const picked = pickWeighted(node.gatherPool, rng);
        const qty = judgement.grade === '完美' ? 3 : judgement.grade === '大成功' ? 2 : 1;
        const added = addItemToInventory(state.inventory, picked.itemId, qty);
        const foundStones = isSuccessGrade(judgement.grade) ? 18 + Math.floor(rng() * (28 + node.auraDensity * 0.5)) : 6;
        char.spiritStones += foundStones;
        deltas.push({ label: `灵石 +${foundStones}`, tone: 'gold' });
        if (added) deltas.push({ label: `采集 ${added.name}×${qty}`, tone: 'success' });

        let extraDesc = '';
        if (judgement.grade === '完美') {
          char.acquired.悟性 += 1;
          recomputeCharacterCaps(char, true);
          deltas.push({ label: '顿悟 · 悟性 +1', tone: 'gold' });
          extraDesc = '更意外发现一处前辈残刻碑文，参悟后悟性永久 +1！';
        }
        engineFact = `你在${node.name}细细搜寻（探索判定${judgement.grade}），觅得${added ? `${added.name}×${qty}与` : ''}${foundStones}块灵石。${extraDesc}`;
      }
    }
  }

  // ─── 4. 地图赶路 ───
  else if (choice.kind === 'travel') {
    const dest = getWorldNode(choice.targetId || node.connections[0]);
    const dist = Math.hypot(dest.x - node.x, dest.y - node.y);
    const travelHours = Math.max(1, Math.round(dist / 75));
    judgement = rollJudgement({ char, type: '感知', auraDensity: dest.auraDensity, tier: '简单', note: `前往${dest.name}`, rng });

    state.locationId = dest.id;
    state.locationName = dest.name;
    if (!state.visitedLocations.includes(dest.id)) state.visitedLocations.push(dest.id);
    state.director.turnsInCurrentLocation = 0;
    advanceTime(state.time, travelHours * 60, char);
    tickEffects(char);
    ensureMarketStock(state);

    deltas.push({ label: `抵达 ${dest.name}`, tone: 'gold' }, { label: `耗时 ${travelHours} 时辰`, tone: 'info' });

    const roadRoll = rng();
    if (dest.dangerLevel !== '安全' && judgement.grade === '失败' && roadRoll < 0.45) {
      const combat = startCombat(state, undefined, rng);
      openedPanel = 'combat';
      deltas.push({ label: `途中遇袭 · ${combat.enemy.name}`, tone: 'danger' });
      engineFact = `历经${travelHours}时辰跋涉抵达【${dest.name}】外围，感知判定${judgement.grade}，未及落脚便遭【${combat.enemy.name}】拦路伏击！`;
    } else if (roadRoll < 0.32) {
      const enc = pickEncounterForState(state, rng);
      if (enc) {
        state.activeEncounter = enc;
        encounterTitle = enc.title;
        deltas.push({ label: `旅途奇遇·${enc.title}`, tone: 'gold' });
        engineFact = `你御风赶路${travelHours}时辰抵达【${dest.name}】（灵气浓度${dest.auraDensity}），刚落脚便撞上一桩奇遇【${enc.title}】：${enc.intro}`;
      }
    }
    if (!engineFact) {
      let roadBonus = '';
      if (judgement.grade === '完美' || judgement.grade === '大成功') {
        const picked = pickWeighted(dest.gatherPool, rng);
        const added = addItemToInventory(state.inventory, picked.itemId, 1);
        if (added) {
          deltas.push({ label: `沿途拾得 ${added.name}`, tone: 'success' });
          roadBonus = `沿途顺手采得一株${added.name}。`;
        }
      }
      engineFact = `你御风赶路${travelHours}时辰，顺利抵达【${dest.name}】（${dest.region}，灵气浓度${dest.auraDensity}）。${dest.desc}${roadBonus}`;
    }
  }

  // ─── 5. 拜访 NPC ───
  else if (choice.kind === 'talk_npc') {
    const npc = (choice.targetId && state.npcs[choice.targetId])
      || Object.values(state.npcs).find((n) => n.locationId === node.id);
    judgement = rollJudgement({ char, type: '社交', auraDensity: node.auraDensity, tier: '简单', note: npc ? `与${npc.name}论道` : '打探消息', rng });
    advanceTime(state.time, 45, char);
    tickEffects(char);

    if (npc) {
      const affGain = judgement.grade === '完美' ? 18 : judgement.grade === '大成功' ? 12 : isSuccessGrade(judgement.grade) ? 8 : 3;
      npc.affinity = Math.min(100, npc.affinity + affGain);
      deltas.push({ label: `${npc.name}好感 +${affGain}`, tone: 'success' });

      let giftNote = '';
      if (!npc.giftGiven && npc.affinity >= 22) {
        npc.giftGiven = true;
        const giftMap: Record<string, string> = {
          mentor: 'pill_juqi',
          rival: 'tal_jinglei',
          merchant: 'mat_zhuguo',
          alchemist: 'pill_xisui',
          blacksmith: 'mat_xuantie',
          wanderer: 'mat_xingchen',
          broker: 'tal_jingang',
          elder: 'mat_binglian',
          demon: 'mat_diyanhuo',
        };
        const giftId = giftMap[npc.role] || 'pill_juqi';
        const added = addItemToInventory(state.inventory, giftId, 1);
        if (added) {
          deltas.push({ label: `获赠 ${added.name}`, tone: 'gold' });
          giftNote = `对方甚为赏识你，随手赠予【${added.name}】！`;
        }
      } else if (isSuccessGrade(judgement.grade)) {
        const expBoost = 14;
        char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + expBoost);
        deltas.push({ label: `论道修为 +${expBoost}`, tone: 'info' });
        giftNote = '一番论道令你茅塞顿开，修为精进。';
      }
      const rumorPart = npc.rumor ? ` 对方还顺口透露一则秘闻：“${npc.rumor}”` : '';
      engineFact = `你在${node.name}与【${npc.name}】（${npc.title}，${npc.realmLabel}）畅谈请教，社交判定${judgement.grade}，好感升至 ${npc.affinity}。${giftNote}${rumorPart}`;
    } else {
      engineFact = `你在${node.name}与过往修士攀谈（社交判定${judgement.grade}），打听到各洲坊市与鬼市近期风波不断，奇珍频出。`;
    }
  }

  // ─── 5B. 向 NPC 切磋 ───
  else if (choice.kind === 'spar_npc') {
    const npc = (choice.targetId && state.npcs[choice.targetId])
      || Object.values(state.npcs).find((n) => n.locationId === node.id && n.sparEnemyId);
    const combat = startCombat(state, npc?.sparEnemyId || 'sect_rival', rng, { isSpar: true, sparNpcId: npc?.id });
    openedPanel = 'combat';
    deltas.push({ label: `切磋 · ${npc?.name || combat.enemy.name}`, tone: 'info' });
    engineFact = `你向${npc?.name || combat.enemy.name}抱拳请教，二人移步空地展开切磋斗法！${combat.enemy.intro}`;
  }

  // ─── 6. 主动斗法 ───
  else if (choice.kind === 'start_combat') {
    const combat = startCombat(state, choice.targetId, rng);
    openedPanel = 'combat';
    deltas.push({ label: `开战 · ${combat.enemy.name}`, tone: 'danger' });
    engineFact = `你在${node.name}亮出兵刃迎战【${combat.enemy.name}】（${combat.enemy.realmLabel}，气血 ${combat.enemy.maxHp}）！${combat.enemy.intro}`;
  }

  // ─── 7. 调息休整 ───
  else if (choice.kind === 'rest') {
    const hpGain = char.maxHp - char.hp;
    const mpGain = char.maxMp - char.mp;
    char.hp = char.maxHp;
    char.mp = char.maxMp;
    char.effects = char.effects.filter((e) => e.type !== 'debuff');
    advanceTime(state.time, 240, char);
    deltas.push({ label: `气血恢复 +${hpGain}`, tone: 'success' }, { label: `灵气恢复 +${mpGain}`, tone: 'info' }, { label: '伤势痊愈', tone: 'success' });
    engineFact = `你在${node.name}寻静室调息四个时辰，气血与灵气尽数恢复至巅峰，暗伤与减益尽消。`;
  }

  // ─── 8. 自由文本行动 ───
  else {
    judgement = rollJudgement({ char, type: '感知', auraDensity: node.auraDensity, tier: '简单', note: choice.label.slice(0, 22), rng });
    advanceTime(state.time, 60, char);
    tickEffects(char);
    if (isSuccessGrade(judgement.grade)) {
      const gain = judgement.grade === '完美' ? 30 : judgement.grade === '大成功' ? 22 : 15;
      char.realm.progress = Math.min(char.realm.nextNeed, char.realm.progress + gain);
      const stones = 12 + Math.floor(rng() * 28);
      char.spiritStones += stones;
      deltas.push({ label: `历练感悟 +${gain}`, tone: 'gold' }, { label: `灵石 +${stones}`, tone: 'success' });
      engineFact = `你尝试“${choice.label}”，判定${judgement.grade}，行动大有所获，修为+${gain}，并收获灵石+${stones}。`;
    } else {
      deltas.push({ label: '试探波折', tone: 'info' });
      engineFact = `你尝试“${choice.label}”，判定${judgement.grade}，过程略有波折但摸清了周遭局势。`;
    }
  }

  // ─── 9. 导演防单调机制：同地连续 3 回合无奇遇/战斗时，主动抛出一桩新鲜奇遇抉择！ ───
  if (!openedPanel && !state.activeEncounter && state.director.turnsInCurrentLocation >= 3 && state.director.turnsInCurrentLocation % 3 === 0) {
    const enc = pickEncounterForState(state, rng);
    if (enc) {
      state.activeEncounter = enc;
      encounterTitle = enc.title;
      deltas.push({ label: `突发奇遇·${enc.title}`, tone: 'gold' });
      engineFact += ` 恰在此时，变故突生——【${enc.title}】：${enc.intro}`;
    }
  }

  updateDirectorChapter(state);
  pushDirectorFact(state.director, engineFact);
  const choices = buildTurnChoices(state);

  if (node.features.includes('market') || node.features.includes('blackmarket')) {
    ensureMarketStock(state);
  }

  return {
    playerInput: choice.label,
    actionTag: choice.tag,
    judgement,
    deltas,
    engineFact,
    choices,
    openedPanel,
    encounterTitle,
  };
}
