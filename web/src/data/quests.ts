export interface SectRankDef {
  index: number;
  title: string;
  minRealmRank: number;
  needContribution: number;
  salaryStones: number;
  desc: string;
}

export interface SectQuestDef {
  id: string;
  title: string;
  kind: 'hunt' | 'gather' | 'cultivate' | 'craft' | 'explore';
  minRankIndex: number;
  targetCount: number;
  targetItemId?: string; // 若为 gather/craft 上缴类任务
  desc: string;
  rewardStones: number;
  rewardContribution: number;
  rewardReputation: number;
  rewardItemId?: string;
}

export interface TreasuryItemDef {
  id: string;
  itemId: string;
  costContribution: number;
  minRankIndex: number;
  note: string;
}

export const SECT_RANKS: SectRankDef[] = [
  { index: 0, title: '外门杂役', minRealmRank: 0, needContribution: 0, salaryStones: 20, desc: '初入山门，需早日引气入体晋升外门弟子。' },
  { index: 1, title: '外门弟子', minRealmRank: 1, needContribution: 30, salaryStones: 55, desc: '已踏入练气境，可领外门俸禄并接取历练悬赏。' },
  { index: 2, title: '内门弟子', minRealmRank: 1, needContribution: 120, salaryStones: 120, desc: '宗门中坚，解锁藏经阁玄品功法与筑基丹兑换。' },
  { index: 3, title: '真传弟子', minRealmRank: 2, needContribution: 280, salaryStones: 260, desc: '筑基天骄，可兑换地品神剑、结金丹与高阶丹炉。' },
  { index: 4, title: '客卿长老', minRealmRank: 3, needContribution: 550, salaryStones: 550, desc: '金丹真人，威震一洲，解锁天品镇宗重宝！' },
  { index: 5, title: '太上长老', minRealmRank: 4, needContribution: 1000, salaryStones: 1200, desc: '元婴老祖，执掌宗门气运，万修敬仰。' },
];

export const SECT_QUESTS: SectQuestDef[] = [
  {
    id: 'q_gather_lingcao',
    title: '采药供奉·青灵草',
    kind: 'gather',
    minRankIndex: 0,
    targetCount: 3,
    targetItemId: 'mat_lingcao',
    desc: '丹房急需 3 株【青灵草】，可在幽雾妖林采集或坊市购得后上缴。',
    rewardStones: 65,
    rewardContribution: 35,
    rewardReputation: 10,
    rewardItemId: 'pill_juqi',
  },
  {
    id: 'q_hunt_1',
    title: '清剿山门妖患',
    kind: 'hunt',
    minRankIndex: 0,
    targetCount: 2,
    desc: '在任意地点通过回合制斗法击败 2 名妖兽或恶修，扬我宗门威名。',
    rewardStones: 95,
    rewardContribution: 45,
    rewardReputation: 18,
    rewardItemId: 'tal_jinglei',
  },
  {
    id: 'q_cultivate_3',
    title: '勤修苦练·道心考核',
    kind: 'cultivate',
    minRankIndex: 0,
    targetCount: 2,
    desc: '完成 2 次修炼/炼体/悟道/闭关，执事长老将验收你的修为进境。',
    rewardStones: 75,
    rewardContribution: 40,
    rewardReputation: 12,
  },
  {
    id: 'q_craft_pill',
    title: '丹房试炼·成丹供奉',
    kind: 'craft',
    minRankIndex: 1,
    targetCount: 1,
    desc: '在炼丹房或炼器阁成功开炉炼制 1 次丹药或法宝。',
    rewardStones: 110,
    rewardContribution: 55,
    rewardReputation: 16,
    rewardItemId: 'mat_ninglu',
  },
  {
    id: 'q_gather_xuantie',
    title: '器堂急募·寒渊玄铁',
    kind: 'gather',
    minRankIndex: 1,
    targetCount: 2,
    targetItemId: 'mat_xuantie',
    desc: '器火堂铸剑急需 2 块【寒渊玄铁】，可在寒渊古矿开采或坊市收购后上缴。',
    rewardStones: 190,
    rewardContribution: 85,
    rewardReputation: 24,
    rewardItemId: 'pill_juling',
  },
  {
    id: 'q_explore_3',
    title: '巡查四洲灵脉',
    kind: 'explore',
    minRankIndex: 1,
    targetCount: 3,
    desc: '外出探索任意地点 3 次，勘察灵脉波动与秘境异象。',
    rewardStones: 160,
    rewardContribution: 75,
    rewardReputation: 22,
  },
  {
    id: 'q_hunt_2',
    title: '斩妖除魔·二阶悬赏',
    kind: 'hunt',
    minRankIndex: 2,
    targetCount: 3,
    desc: '外出迎战并击败 3 名强敌（妖兽、劫修或魔修），护卫宗门商道。',
    rewardStones: 320,
    rewardContribution: 130,
    rewardReputation: 40,
    rewardItemId: 'mat_zhuguo',
  },
  {
    id: 'q_gather_zhuguo',
    title: '珍药征集·百年朱果',
    kind: 'gather',
    minRankIndex: 2,
    targetCount: 2,
    targetItemId: 'mat_zhuguo',
    desc: '上缴 2 枚【百年朱果】供宗门炼制筑基丹，宗门必有重赏！',
    rewardStones: 380,
    rewardContribution: 150,
    rewardReputation: 45,
    rewardItemId: 'pill_zhuji',
  },
  {
    id: 'q_gather_xingchen',
    title: '天材地宝·星辰秘砂',
    kind: 'gather',
    minRankIndex: 3,
    targetCount: 2,
    targetItemId: 'mat_xingchen',
    desc: '为太上长老搜集 2 捧【星辰秘砂】，换取巨额贡献与地品灵丹！',
    rewardStones: 680,
    rewardContribution: 240,
    rewardReputation: 75,
    rewardItemId: 'pill_wudao',
  },
];

export const SECT_TREASURY: TreasuryItemDef[] = [
  { id: 'tr_juqi', itemId: 'pill_juqi', costContribution: 20, minRankIndex: 0, note: '外门基础修炼丹' },
  { id: 'tr_jinshen', itemId: 'tech_jinshen', costContribution: 55, minRankIndex: 0, note: '体修护盾功法' },
  { id: 'tr_fur1', itemId: 'fur_qinglian', costContribution: 45, minRankIndex: 0, note: '新手丹炉（炼制+2）' },
  { id: 'tr_lieyang', itemId: 'tech_lieyang', costContribution: 110, minRankIndex: 1, note: '玄品灼烧剑诀' },
  { id: 'tr_hanbing', itemId: 'tech_hanbing', costContribution: 120, minRankIndex: 1, note: '玄品冰系震晕心法' },
  { id: 'tr_zhuji', itemId: 'pill_zhuji', costContribution: 130, minRankIndex: 1, note: '冲关筑基必备灵丹' },
  { id: 'tr_fur2', itemId: 'fur_xuanhuo', costContribution: 160, minRankIndex: 2, note: '玄品八卦宝鼎（炼制+5）' },
  { id: 'tr_qinglian', itemId: 'tech_qinglian', costContribution: 280, minRankIndex: 2, note: '地品破甲剑歌' },
  { id: 'tr_jiejin', itemId: 'pill_jiejin', costContribution: 350, minRankIndex: 3, note: '冲击金丹绝世灵丹' },
  { id: 'tr_xinghe', itemId: 'wpn_xinghe', costContribution: 360, minRankIndex: 3, note: '地品星河断水剑' },
  { id: 'tr_jiuxiao', itemId: 'tech_jiuxiao', costContribution: 720, minRankIndex: 4, note: '天品神雷御天诀' },
  { id: 'tr_taixu', itemId: 'wpn_taixu', costContribution: 780, minRankIndex: 4, note: '天品太虚斩仙剑' },
];

export function getSectRankDef(index: number): SectRankDef {
  return SECT_RANKS[Math.max(0, Math.min(SECT_RANKS.length - 1, index))];
}

export function getSectQuestDef(id: string): SectQuestDef | undefined {
  return SECT_QUESTS.find((q) => q.id === id);
}
