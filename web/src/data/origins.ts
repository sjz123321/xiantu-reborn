import type { SixSi } from '@/types/game';

export interface OriginPreset {
  id: string;
  name: string;
  desc: string;
  spiritStones: number;
  bonus: Partial<SixSi>;
  startItems: Array<{ itemId: string; count: number }>;
  startTechnique?: string;
}

export interface SpiritRootPreset {
  id: string;
  name: string;
  desc: string;
  mult: number;
  bonus: Partial<SixSi>;
}

export interface TalentPreset {
  id: string;
  name: string;
  desc: string;
  bonus: Partial<SixSi>;
}

export const ORIGINS: OriginPreset[] = [
  {
    id: 'sect_outer',
    name: '青冥外门杂役',
    desc: '自幼在宗门山脚挑水砍柴，熟识门规与外门执事，开局获赠《青冥引气诀》与基础灵草。',
    spiritStones: 80,
    bonus: { 根骨: 1, 心性: 1 },
    startItems: [
      { itemId: 'pill_juqi', count: 2 },
      { itemId: 'mat_lingcao', count: 4 },
      { itemId: 'pill_huichun', count: 1 },
    ],
    startTechnique: 'tech_yinqi',
  },
  {
    id: 'fallen_clan',
    name: '落魄修仙世家',
    desc: '家族虽已没落，却留下一柄祖传灵剑、一笔灵石与不俗的悟性底蕴。',
    spiritStones: 180,
    bonus: { 悟性: 1, 魅力: 1 },
    startItems: [
      { itemId: 'wpn_qingfeng', count: 1 },
      { itemId: 'pill_juqi', count: 2 },
      { itemId: 'pill_huichun', count: 1 },
    ],
    startTechnique: 'tech_yinqi',
  },
  {
    id: 'herb_apprentice',
    name: '药谷炼丹学徒',
    desc: '曾随游方丹师采药控火，自带一尊青铜丹炉与数味灵草，炼丹起步极顺。',
    spiritStones: 110,
    bonus: { 悟性: 2 },
    startItems: [
      { itemId: 'fur_qinglian', count: 1 },
      { itemId: 'mat_lingcao', count: 5 },
      { itemId: 'mat_ninglu', count: 2 },
      { itemId: 'pill_huichun', count: 1 },
    ],
    startTechnique: 'tech_yinqi',
  },
  {
    id: 'rogue_heir',
    name: '散修洞府遗孤',
    desc: '偶得前辈散修遗泽，身怀灵石、符箓与赤铜玄铁，机缘气运过人。',
    spiritStones: 140,
    bonus: { 气运: 2 },
    startItems: [
      { itemId: 'tal_jinglei', count: 2 },
      { itemId: 'mat_chitong', count: 3 },
      { itemId: 'mat_yaodan_1', count: 1 },
      { itemId: 'pill_juqi', count: 2 },
    ],
    startTechnique: 'tech_yinqi',
  },
];

export const SPIRIT_ROOTS: SpiritRootPreset[] = [
  { id: 'heaven', name: '天灵根（单系纯灵）', desc: '万里挑一的绝世资质，修炼效率 +45%，突破顺畅。', mult: 1.45, bonus: { 灵性: 2 } },
  { id: 'dual', name: '地灵根（双系互补）', desc: '宗门核心弟子水准，修炼效率 +25%，攻防均衡。', mult: 1.25, bonus: { 灵性: 1, 悟性: 1 } },
  { id: 'thunder', name: '变异雷灵根', desc: '杀伐果断的罕见异灵根，修炼效率 +35%，战力强横。', mult: 1.35, bonus: { 根骨: 1, 灵性: 1 } },
  { id: 'five', name: '混沌五行根', desc: '大器晚成的五行全根，底蕴深厚，气运与心性俱佳。', mult: 1.15, bonus: { 气运: 1, 心性: 1 } },
];

export const TALENTS: TalentPreset[] = [
  { id: 't_sword', name: '天生剑骨', desc: '根骨 +2，近战与剑诀威能突出。', bonus: { 根骨: 2 } },
  { id: 't_alch', name: '丹火灵瞳', desc: '悟性 +2，炼丹炼器时更易捕捉火候。', bonus: { 悟性: 2 } },
  { id: 't_luck', name: '天道眷顾', desc: '气运 +2，判定幸运区间大幅抬高，易逢奇遇。', bonus: { 气运: 2 } },
  { id: 't_charm', name: '道韵亲和', desc: '魅力 +2，坊市议价折扣更高，NPC更易倾心相助。', bonus: { 魅力: 2 } },
  { id: 't_mind', name: '道心如磐', desc: '心性 +2，突破不易走火入魔，防线稳固。', bonus: { 心性: 2 } },
  { id: 't_spirit', name: '灵海通明', desc: '灵性 +2，灵气恢复与法术输出显著提升。', bonus: { 灵性: 2 } },
];
