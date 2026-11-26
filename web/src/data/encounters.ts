import type { JudgementType, SixSiKey } from '@/types/game';

export interface EncounterReward {
  stones?: number;
  reputation?: number;
  progress?: number;
  contribution?: number;
  hpDelta?: number;
  mpDelta?: number;
  itemId?: string;
  itemCount?: number;
  sixSi?: Partial<Record<SixSiKey, number>>;
  startEnemyId?: string;
  buff?: { id: string; name: string; intensity: number; turns: number; desc: string };
  debuff?: { id: string; name: string; intensity: number; turns: number; desc: string };
}

export interface EncounterOptionDef {
  id: string;
  label: string;
  tag: string;
  hint: string;
  judgeType: JudgementType;
  tier: '极易' | '简单' | '普通' | '困难' | '艰难';
  successFact: string;
  failFact: string;
  successReward: EncounterReward;
  failPenalty: EncounterReward;
}

export interface EncounterDef {
  id: string;
  title: string;
  category: '奇遇' | '危机' | '秘闻' | '宗门' | '黑市' | '心魔';
  minRealmRank?: number;
  locations?: string[]; // 若留空则全图均可触发
  intro: string;
  options: EncounterOptionDef[];
}

export const ENCOUNTERS: EncounterDef[] = [
  {
    id: 'enc_ancient_bones',
    title: '崖缝古修遗骸',
    category: '奇遇',
    intro: '你在山壁藤蔓后发现一具盘坐百年的古修白骨，指骨上仍套着一枚微光未绝的储物玉戒，身旁石壁隐约刻有残缺剑阵。',
    options: [
      {
        id: 'opt_bury',
        label: '先行三叩安葬遗骨，再恭敬取走遗泽',
        tag: '善缘·心性',
        hint: '稳健稳妥，易获前辈残魂认可与心性提升',
        judgeType: '社交',
        tier: '简单',
        successFact: '你礼敬安葬古修遗骸，玉戒禁制竟自行解开，不仅得其留存灵石与丹药，更感一阵清朗道韵洗礼心神！',
        failFact: '你将遗骸妥善掩埋，虽未触发禁制秘宝，但也收获了些许灵石与内心的宁静。',
        successReward: { stones: 65, itemId: 'pill_juling', itemCount: 1, sixSi: { 心性: 1 }, reputation: 12 },
        failPenalty: { stones: 25, progress: 12 },
      },
      {
        id: 'opt_decode',
        label: '凝神参悟石壁残缺剑阵，破解阵眼取宝',
        tag: '破阵·悟性',
        hint: '高收益！成功可获灵剑/功法或悟性精进',
        judgeType: '感知',
        tier: '普通',
        successFact: '你以神识推演阵纹，一指点破残阵阵眼！壁龛轰然开启，露出一匣寒渊玄铁与前辈剑道心得！',
        failFact: '残阵反噬出一道凌厉剑气擦伤护体真元，你急忙退后，只抢到几块散落灵石。',
        successReward: { stones: 95, itemId: 'mat_xuantie', itemCount: 2, progress: 30, sixSi: { 悟性: 1 } },
        failPenalty: { hpDelta: -28, stones: 15 },
      },
      {
        id: 'opt_grab',
        label: '直接以灵力强扯玉戒，速取速离',
        tag: '豪夺·根骨',
        hint: '快狠准，但可能触发护宝机关',
        judgeType: '战斗攻',
        tier: '普通',
        successFact: '你果断震碎禁制灵光，将玉戒与随身宝物尽数收入囊中，扬长而去！',
        failFact: '玉戒骤然爆开一道禁制惊雷，震得你气血翻涌，狼狈撤出山缝。',
        successReward: { stones: 130, itemId: 'tal_jinglei', itemCount: 2 },
        failPenalty: { hpDelta: -36, debuff: { id: 'debuff_shock', name: '雷禁震伤', intensity: 2, turns: 2, desc: '全判定 -2' } },
      },
    ],
  },
  {
    id: 'enc_market_bargain',
    title: '地摊蒙尘古玉',
    category: '黑市',
    locations: ['baihua_town', 'ghost_market', 'tiannan_port'],
    intro: '坊市角落一名邋遢老摊主正甩卖一堆破铜烂铁，其中一块灰扑扑的残玉竟引动你体内灵气微微共鸣，旁边已有两名修士凑过来打量。',
    options: [
      {
        id: 'opt_sense_jade',
        label: '不动声色以神识细探残玉内里玄机',
        tag: '鉴宝·感知',
        hint: '看穿真伪再低价捡漏，稳赚不赔',
        judgeType: '感知',
        tier: '简单',
        successFact: '你神识一扫便识破这是一块裹着石皮的星辰秘砂原矿！不动声色以低价买下，大赚一笔！',
        failFact: '你神识被石皮所阻，只隐约察觉有些灵性，顺手以寻常价格买下几枚灵草作罢。',
        successReward: { stones: 80, itemId: 'mat_xingchen', itemCount: 1, reputation: 8 },
        failPenalty: { stones: -15, itemId: 'mat_lingcao', itemCount: 2 },
      },
      {
        id: 'opt_haggle',
        label: '巧舌砍价，连带摊上几件旧物打包拿下',
        tag: '议价·社交',
        hint: '拼魅力与口才，说不定一锅端出意外奇珍',
        judgeType: '社交',
        tier: '普通',
        successFact: '你几句话把摊主说得连连点头，不仅便宜打包带走残玉，还顺手淘出一枚品相完好的百年朱果！',
        failFact: '摊主见你热切反而坐地起价，你只好付了些灵石买了个教训。',
        successReward: { itemId: 'mat_zhuguo', itemCount: 1, stones: 45, sixSi: { 魅力: 1 } },
        failPenalty: { stones: -25, progress: 8 },
      },
      {
        id: 'opt_gamble',
        label: '当众加价竞买，豪赌石皮里藏有重宝',
        tag: '豪赌·气运',
        hint: '凭气运一搏，赢了血赚！',
        judgeType: '探索',
        tier: '困难',
        successFact: '石皮当场切开，霞光四溢！竟是一枚极品洗髓丹胚与大批灵石，四周修士惊呼连连！',
        failFact: '切开后只是一块普通灵石矿，虽略亏本钱，倒也博了个豪爽之名。',
        successReward: { itemId: 'pill_xisui', itemCount: 1, stones: 120, reputation: 18 },
        failPenalty: { stones: -40, reputation: 5 },
      },
    ],
  },
  {
    id: 'enc_rescue_cultivator',
    title: '山道劫修围杀',
    category: '危机',
    intro: '前方林道刀光剑影，两名蒙面劫修正围攻一名受伤的年轻散修，对方怀中紧紧护着一只溢散药香的玉盒，朝你高呼求救！',
    options: [
      {
        id: 'opt_help_fight',
        label: '拔剑挺身相助，迎战黑风劫修！',
        tag: '侠义·开战',
        hint: '直接进入回合战斗，获胜可得丰厚谢礼与声望',
        judgeType: '战斗攻',
        tier: '简单',
        successFact: '你剑气横扫逼退一名劫修，趁势抢占先手，与剩余强敌正式交锋！',
        failFact: '劫修反应极快反手迎击，你只能仓促接招进入恶战！',
        successReward: { reputation: 20, contribution: 15, startEnemyId: 'rogue_bandit', buff: { id: 'buff_first_strike', name: '先声夺人', intensity: 3, turns: 2, desc: '战斗判定 +3' } },
        failPenalty: { reputation: 10, startEnemyId: 'rogue_bandit' },
      },
      {
        id: 'opt_bluff',
        label: '佯装宗门巡山长老喝退劫修',
        tag: '威慑·社交',
        hint: '不战而屈人之兵，靠魅力与气势吓退恶徒',
        judgeType: '社交',
        tier: '普通',
        successFact: '你冷哼一声震出灵压，劫修误以为宗门强者降临，仓皇遁逃！受伤散修感激涕零，奉上玉盒中的凝露花与灵石！',
        failFact: '劫修一眼看穿你修为虚实，恼羞成怒向你扑杀过来！',
        successReward: { stones: 85, itemId: 'mat_ninglu', itemCount: 2, reputation: 18 },
        failPenalty: { startEnemyId: 'rogue_bandit' },
      },
      {
        id: 'opt_loot_quiet',
        label: '按兵不动，待两败俱伤后暗中截胡',
        tag: '暗算·探索',
        hint: '高风险冷酷手段，气运佳可渔翁得利',
        judgeType: '探索',
        tier: '普通',
        successFact: '双方拼得筋疲力尽，你悄然现身顺走散落的灵石与符箓，全身而退。',
        failFact: '你藏身处被劫修察觉，反被对方怒喝围堵，被迫仓促撤离。',
        successReward: { stones: 110, itemId: 'tal_jingang', itemCount: 1 },
        failPenalty: { hpDelta: -25, reputation: -8 },
      },
    ],
  },
  {
    id: 'enc_spirit_spring',
    title: '无主灵脉泉眼',
    category: '奇遇',
    intro: '拨开乱石丛，一泓乳白色的天然灵泉正咕嘟冒泡，浓郁灵气几乎化作白雾。但泉眼即将随地脉变动闭合，你只能择一法门抓紧利用！',
    options: [
      {
        id: 'opt_soak_body',
        label: '跃入泉眼以灵液淬炼筋骨肉身',
        tag: '淬体·根骨',
        hint: '强化气血上限，成功可永久+1根骨',
        judgeType: '修炼',
        tier: '简单',
        successFact: '温热灵液渗入四肢百骸，筋骨发出清脆玉鸣，气血圆满且后天根骨永久+1！',
        failFact: '灵液冲击稍猛，你勉强稳住经脉，恢复了全部气血并进境些许修为。',
        successReward: { sixSi: { 根骨: 1 }, hpDelta: 200, progress: 25 },
        failPenalty: { hpDelta: 120, progress: 15 },
      },
      {
        id: 'opt_absorb_qi',
        label: '盘坐泉边鲸吞灵雾，狂冲修为进度',
        tag: '吐纳·修炼',
        hint: '瞬间获得巨额修为进度与满灵气',
        judgeType: '修炼',
        tier: '简单',
        successFact: '灵雾如长鲸吸水般涌入丹田，修为暴涨一大截，浑身灵气充盈欲溢！',
        failFact: '泉眼闭合稍快，你只来得及吸纳一半灵气，但也推进了不少修为。',
        successReward: { progress: 48, mpDelta: 300 },
        failPenalty: { progress: 22, mpDelta: 150 },
      },
      {
        id: 'opt_bottle',
        label: '以玉瓶采集灵泉精华与泉边灵花',
        tag: '采宝·探索',
        hint: '带走高阶灵材用于炼丹或变卖',
        judgeType: '探索',
        tier: '普通',
        successFact: '你在泉眼闭合前一息采下泉畔伴生的百年朱果与凝露花，满载而归！',
        failFact: '灵泉骤然干涸，你只抢摘下两株月华灵叶。',
        successReward: { itemId: 'mat_zhuguo', itemCount: 1, stones: 50 },
        failPenalty: { itemId: 'mat_yeling', itemCount: 2 },
      },
    ],
  },
  {
    id: 'enc_alchemy_debate',
    title: '游方丹师论道',
    category: '奇遇',
    intro: '一名背负紫金药葫芦的游方丹师正在炉前皱眉苦思，见你路过便招手道：“小友，这味火候我总差一分灵韵，可愿指点一二？”',
    options: [
      {
        id: 'opt_fire_ctrl',
        label: '以神识示范控火收丹之法，与丹师切磋',
        tag: '控火·炼丹',
        hint: '展示炼丹造诣，成功可得极品灵丹与大量炼丹熟练',
        judgeType: '炼丹',
        tier: '普通',
        successFact: '你指尖灵火收放自如，助其一炉成丹！丹师抚掌大喜，当场赠你碧玉聚灵丹与控火心得！',
        failFact: '火候微偏令丹药略焦，丹师虽摇头叹息，却也指出了你的不足，让你收获不少丹道经验。',
        successReward: { itemId: 'pill_juling', itemCount: 1, stones: 70, sixSi: { 悟性: 1 }, reputation: 15 },
        failPenalty: { progress: 15, stones: 20 },
      },
      {
        id: 'opt_humble_ask',
        label: '虚心请教丹道诀窍，顺手赠一株灵草结缘',
        tag: '请益·社交',
        hint: '稳妥讨喜，必得灵丹或悟道指点',
        judgeType: '社交',
        tier: '简单',
        successFact: '丹师见你谦逊好学，倾囊传授数条控火秘诀，并回赠两枚聚气丹！',
        failFact: '丹师匆匆讲了几句基础口诀便启程远去。',
        successReward: { itemId: 'pill_juqi', itemCount: 2, progress: 22, reputation: 10 },
        failPenalty: { progress: 12 },
      },
    ],
  },
  {
    id: 'enc_sword_wall',
    title: '太古剑意残壁',
    category: '奇遇',
    intro: '山崖深处立着一面布满斩痕的青黑石壁，凌厉剑意跨越千年仍在嗡鸣。凝视片刻，似有虚幻剑影在眼前演练杀招！',
    options: [
      {
        id: 'opt_comprehend_sword',
        label: '闭目神游，以悟性临摹石壁剑意',
        tag: '悟剑·感知',
        hint: '成功可大增修为并提升悟性，极佳可悟得剑道增益',
        judgeType: '感知',
        tier: '普通',
        successFact: '刹那间剑影入心！你如醍醐灌顶，不仅修为大涨、悟性+1，更得【剑意加持】三回合！',
        failFact: '剑意过于凌厉刺痛神识，你急忙收回心神，勉强记下两式起手式。',
        successReward: { progress: 38, sixSi: { 悟性: 1 }, buff: { id: 'buff_sword_intent', name: '太古剑意', intensity: 4, turns: 3, desc: '全判定 +4' } },
        failPenalty: { hpDelta: -20, progress: 12 },
      },
      {
        id: 'opt_resist_sword',
        label: '硬抗剑意威压，借以磨砺道心与战意',
        tag: '砺心·修炼',
        hint: '锤炼心性与实战修为',
        judgeType: '修炼',
        tier: '简单',
        successFact: '你迎着万千无形剑气巍然不动，道心愈发通透，心性+1且战意高昂！',
        failFact: '你被剑压震退三步，虽气血微动，却也磨去了几分浮躁。',
        successReward: { sixSi: { 心性: 1 }, progress: 28, reputation: 12 },
        failPenalty: { hpDelta: -18, progress: 14 },
      },
    ],
  },
  {
    id: 'enc_sect_arena',
    title: '宗门演武擂台赛',
    category: '宗门',
    locations: ['qingming_gate', 'qingming_square', 'luoxia_sect'],
    intro: '演武场锣鼓喧天，众多外门与内门弟子正摆擂切磋，台下彩头堆满灵石与灵丹，司仪长老高声询问可有人上台挑战！',
    options: [
      {
        id: 'opt_enter_ring',
        label: '纵身跃上擂台，迎战台主扬名立万！',
        tag: '登台·斗法',
        hint: '进入实战切磋，赢取声望、贡献与灵石彩头',
        judgeType: '战斗攻',
        tier: '简单',
        successFact: '你身法飘逸落于擂台中央，满堂喝彩！对手抱剑迎战！',
        failFact: '对手抢先出剑压阵，你稳住步法仓促接战！',
        successReward: { reputation: 22, contribution: 25, startEnemyId: 'sect_rival', buff: { id: 'buff_arena', name: '众望所归', intensity: 2, turns: 2, desc: '战斗判定 +2' } },
        failPenalty: { reputation: 8, startEnemyId: 'rogue_disciple' },
      },
      {
        id: 'opt_bet',
        label: '细观擂台双方破绽，下注押宝赚灵石',
        tag: '押注·感知',
        hint: '眼力够毒就能轻轻松松大赚灵石',
        judgeType: '感知',
        tier: '普通',
        successFact: '你一眼看穿台主下盘虚浮，果断反押挑战者，三招之后果然翻盘，赢回一大袋灵石！',
        failFact: '战局突发变数，押注落空略损几十块灵石。',
        successReward: { stones: 145 },
        failPenalty: { stones: -35 },
      },
      {
        id: 'opt_watch_learn',
        label: '静立台下拆解招式，默默汲取斗法经验',
        tag: '观战·修炼',
        hint: '零风险稳步提升修为与实战眼界',
        judgeType: '修炼',
        tier: '极易',
        successFact: '观摩十数场精彩交手后，你对灵力运转豁然开朗，修为精进！',
        failFact: '场中招式平平，你也权当散心放松。',
        successReward: { progress: 26, contribution: 10 },
        failPenalty: { progress: 12 },
      },
    ],
  },
  {
    id: 'enc_heart_demon',
    title: '心魔幻境骤临',
    category: '心魔',
    minRealmRank: 1,
    intro: '吐纳行功之际，周遭景象忽地扭曲成漫天血雾，一道与你容貌一模一样的心魔踏雾而出，冷笑低语：“放弃苦修吧，与我合道便可得无穷魔威！”',
    options: [
      {
        id: 'opt_firm_dao',
        label: '稳守灵台清明，以无上道心斩破虚妄！',
        tag: '斩魔·修炼',
        hint: '成功后心性大涨、修为暴进并得顿悟增益',
        judgeType: '修炼',
        tier: '普通',
        successFact: '你一声清喝震散血雾，心魔化作漫天金芒反哺灵台！心性+1，修为大涨！',
        failFact: '心魔趁隙扰乱真元，你虽勉强挣脱幻境，神识仍隐隐作痛。',
        successReward: { progress: 45, sixSi: { 心性: 1 }, buff: { id: 'buff_clear_mind', name: '道心通明', intensity: 4, turns: 3, desc: '全判定 +4' } },
        failPenalty: { hpDelta: -30, debuff: { id: 'debuff_demon', name: '心魔余悸', intensity: 2, turns: 2, desc: '全判定 -2' } },
      },
      {
        id: 'opt_devour_demon',
        label: '反客为主，以功法强行炼化心魔化作资粮！',
        tag: '炼魔·突破',
        hint: '险中求富贵！成功得巨额修为与灵性提升',
        judgeType: '突破',
        tier: '困难',
        successFact: '你竟反手镇压心魔并将其炼作精纯神魂之力，灵性+1、修为暴涨 65 点！',
        failFact: '心魔反扑凶猛，经脉受创吐出一口淤血。',
        successReward: { progress: 65, sixSi: { 灵性: 1 }, reputation: 15 },
        failPenalty: { hpDelta: -55, mpDelta: -60 },
      },
    ],
  },
  {
    id: 'enc_black_auction_tip',
    title: '黑市神秘密信',
    category: '秘闻',
    intro: '一只纸鹤悄无声息落于你肩头，展开一看竟是黑市情报客留下的密信：城外暗巷藏有一处走私灵矿窖藏，今夜守卫换防！',
    options: [
      {
        id: 'opt_raid_stash',
        label: '夜探暗巷窖藏，顺手牵羊取走灵矿',
        tag: '夜探·探索',
        hint: '成功可得大量炼器灵材与灵石',
        judgeType: '探索',
        tier: '普通',
        successFact: '你趁换防空隙潜入地窖，神不知鬼不觉卷走寒渊玄铁与百余灵石！',
        failFact: '触动暗哨警铃，暗影刺客瞬间围了上来！',
        successReward: { stones: 125, itemId: 'mat_xuantie', itemCount: 2 },
        failPenalty: { startEnemyId: 'black_assassin' },
      },
      {
        id: 'opt_report_sect',
        label: '将密信禀报宗门执事，换取功勋与赏赐',
        tag: '正道·社交',
        hint: '零风险换取宗门贡献、声望与灵石奖励',
        judgeType: '社交',
        tier: '简单',
        successFact: '宗门依信查抄私矿大获全胜，赐你宗门贡献+45、灵石+90与惊雷符！',
        failFact: '私矿早已被转移，宗门仍嘉奖你的警觉，赏下些许贡献。',
        successReward: { contribution: 45, stones: 90, reputation: 20, itemId: 'tal_jinglei', itemCount: 1 },
        failPenalty: { contribution: 15, reputation: 6 },
      },
    ],
  },
  {
    id: 'enc_spirit_pet',
    title: '受伤的灵狐幼崽',
    category: '奇遇',
    intro: '林间草丛传来微弱哀鸣，一只通体雪白、尾生三绒的灵狐幼崽腿部中了毒箭，正警惕而乞怜地望着你，不远处树洞里隐约闪着灵光。',
    options: [
      {
        id: 'opt_heal_fox',
        label: '以灵力逼毒疗伤，温柔安抚幼狐',
        tag: '结缘·社交',
        hint: '高概率获得灵狐引路寻宝，气运大增',
        judgeType: '社交',
        tier: '简单',
        successFact: '幼狐伤愈后亲昵蹭了蹭你的掌心，欢快领你从树洞叼出一枚千年灵果与护身玉佩，气运+1！',
        failFact: '幼狐受惊叼着草药窜入深林，但留下一株凝露花作谢礼。',
        successReward: { itemId: 'mat_zhuguo', itemCount: 1, sixSi: { 气运: 1 }, reputation: 15 },
        failPenalty: { itemId: 'mat_ninglu', itemCount: 1 },
      },
      {
        id: 'opt_search_hole',
        label: '趁幼狐无力反抗，直接探查树洞灵光',
        tag: '寻宝·探索',
        hint: '直接拿宝，但可能引来成年母狐怒袭',
        judgeType: '探索',
        tier: '普通',
        successFact: '你从树洞掏出一堆妖兽囤积的灵石与一阶妖丹，趁母狐未归迅速离去。',
        failFact: '林梢骤响凄厉狐啸，附近妖兽闻声扑来！',
        successReward: { stones: 95, itemId: 'mat_yaodan_1', itemCount: 2 },
        failPenalty: { startEnemyId: 'shadow_panther' },
      },
    ],
  },
  {
    id: 'enc_forge_master',
    title: '废铁堆中的剑胚',
    category: '奇遇',
    intro: '路过荒废铁匠炉，你在灰烬中踢到一截半成品灵剑胚，剑身寒光隐现，只需重新淬火锻打便可能重焕锋芒。',
    options: [
      {
        id: 'opt_reforge',
        label: '就地引火重锻，试图修复这截灵剑胚',
        tag: '重锻·炼器',
        hint: '成功直接入手玄品灵剑或大批珍稀玄铁！',
        judgeType: '炼器',
        tier: '普通',
        successFact: '火星四溅间剑胚重燃灵纹！你竟亲手将其重铸为一柄寒光凛冽的玄铁重剑！',
        failFact: '剑胚年久脆裂，但你提炼出两块精纯赤铜精矿并长进了炼器手感。',
        successReward: { itemId: 'wpn_xuanyuan', itemCount: 1, reputation: 15 },
        failPenalty: { itemId: 'mat_chitong', itemCount: 2, progress: 10 },
      },
      {
        id: 'opt_salvage',
        label: '稳妥拆解剑胚，提取其中稀有灵材',
        tag: '拆解·感知',
        hint: '稳定收获玄铁与灵石，零失败风险',
        judgeType: '感知',
        tier: '极易',
        successFact: '你小心剥离剑胚精华，稳稳收获两块寒渊玄铁与不少灵石！',
        failFact: '只拆出些许赤铜精矿。',
        successReward: { itemId: 'mat_xuantie', itemCount: 2, stones: 40 },
        failPenalty: { itemId: 'mat_chitong', itemCount: 2 },
      },
    ],
  },
  {
    id: 'enc_ancient_altar',
    title: '星辰残阵祭坛',
    category: '秘闻',
    minRealmRank: 2,
    intro: '荒原深处矗立着一座残破星辰祭坛，中央凹槽刚好可嵌灵石启动，星辉隐隐映照出一条通往未知宝库的虚影！',
    options: [
      {
        id: 'opt_activate_altar',
        label: '投入灵石催动星阵，窥探古宝库传承',
        tag: '启阵·感知',
        hint: '高阶奇遇！大概率得星辰秘砂、地火晶或天品线索',
        judgeType: '感知',
        tier: '普通',
        successFact: '星阵光芒冲霄！虚空落下两捧星辰秘砂与一缕星辰感悟，修为暴涨！',
        failFact: '星阵半途崩碎，唤醒了沉睡一旁的星陨守卫傀儡！',
        successReward: { itemId: 'mat_xingchen', itemCount: 2, progress: 50, sixSi: { 灵性: 1 } },
        failPenalty: { startEnemyId: 'star_puppet' },
      },
      {
        id: 'opt_absorb_starlight',
        label: '不触机关，只静坐祭坛旁汲取星辉修炼',
        tag: '沐星·修炼',
        hint: '稳赚大量修为与灵气恢复',
        judgeType: '修炼',
        tier: '简单',
        successFact: '星辉如瀑洗练经脉，你连破瓶颈瓶颈松动，修为进度大幅推进！',
        failFact: '星辉转瞬即逝，你小有所得。',
        successReward: { progress: 42, mpDelta: 500 },
        failPenalty: { progress: 18 },
      },
    ],
  },
];

export function getEncounterDef(id: string): EncounterDef | undefined {
  return ENCOUNTERS.find((e) => e.id === id);
}
