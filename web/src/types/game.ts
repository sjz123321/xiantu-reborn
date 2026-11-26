export type SixSiKey = '根骨' | '灵性' | '悟性' | '气运' | '魅力' | '心性';

export interface SixSi {
  根骨: number;
  灵性: number;
  悟性: number;
  气运: number;
  魅力: number;
  心性: number;
}

export type QualityTier = '凡品' | '黄品' | '玄品' | '地品' | '天品' | '仙品';

export type ItemCategory = 'pill' | 'material' | 'weapon' | 'armor' | 'furnace' | 'technique' | 'talisman' | 'treasure';

export interface ItemDef {
  id: string;
  name: string;
  category: ItemCategory;
  quality: QualityTier;
  price: number;
  desc: string;
  /** 装备/法宝加成 */
  attack?: number;
  defense?: number;
  maxHpBonus?: number;
  maxMpBonus?: number;
  craftBonus?: number;
  sixSiBonus?: Partial<SixSi>;
  /** 丹药/消耗品效果 */
  healHp?: number;
  healMp?: number;
  progressGain?: number;
  breakthroughBonus?: number;
  removeDebuff?: boolean;
  lifespanGain?: number;
  /** 功法技能 */
  skillName?: string;
  skillMpCost?: number;
  skillPower?: number;
  skillEffect?: 'burn' | 'poison' | 'armor_break' | 'lifesteal' | 'stun' | 'shield';
  cultivationMult?: number;
  /** 符箓效果 */
  talismanType?: 'damage' | 'shield' | 'escape' | 'burn';
  talismanValue?: number;
  /** 是否可作为拍卖品 */
  auctionable?: boolean;
  minRealmRank?: number;
}

export interface InventoryItem {
  itemId: string;
  name: string;
  category: ItemCategory;
  quality: QualityTier;
  count: number;
  customPower?: number;
  customDesc?: string;
}

export interface StatusEffect {
  id: string;
  name: string;
  type: 'buff' | 'debuff';
  intensity: number;
  turnsLeft: number;
  desc: string;
}

export interface RealmState {
  rank: number;
  name: string;
  stageIndex: number;
  stage: string;
  progress: number;
  nextNeed: number;
}

export interface GameTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export interface SectState {
  name: string;
  rankIndex: number; // 0 外门杂役, 1 外门弟子, 2 内门弟子, 3 真传弟子, 4 客卿长老, 5 太上长老
  rankTitle: string;
  contribution: number;
  activeQuestId: string | null;
  activeQuestProgress: number;
  completedQuestCount: number;
  completedQuestIds: string[];
}

export interface Character {
  name: string;
  gender: '男' | '女';
  origin: string;
  spiritRoot: string;
  spiritRootBonus: number;
  talents: string[];
  innate: SixSi;
  acquired: SixSi;
  realm: RealmState;
  hp: number;
  maxHp: number;
  mp: number;
  maxMp: number;
  sense: number;
  maxSense: number;
  age: number;
  maxAge: number;
  reputation: number;
  spiritStones: number;
  alchemyExp: number;
  forgingExp: number;
  equipment: {
    weapon: InventoryItem | null;
    armor: InventoryItem | null;
    furnace: InventoryItem | null;
  };
  learnedTechniques: string[];
  activeTechniqueId: string | null;
  effects: StatusEffect[];
  sect?: SectState;
}

export type JudgementType = '修炼' | '突破' | '战斗攻' | '战斗防' | '炼丹' | '炼器' | '探索' | '社交' | '逃跑' | '感知';
export type JudgementGrade = '大失败' | '失败' | '成功' | '大成功' | '完美';

export interface JudgementCard {
  type: JudgementType;
  grade: JudgementGrade;
  finalValue: number;
  difficulty: number;
  difficultyLabel: string;
  baseValue: number;
  lucky: number;
  environment: number;
  statusMod: number;
  extraBonus?: number;
  extraLabel?: string;
  damage?: number;
  remainingHp?: number;
  note?: string;
}

export interface DeltaChip {
  label: string;
  tone: 'gold' | 'success' | 'danger' | 'info';
}

export type ActionKind =
  | 'cultivate'
  | 'body_train'
  | 'comprehend'
  | 'seclude'
  | 'breakthrough'
  | 'explore'
  | 'travel'
  | 'talk_npc'
  | 'spar_npc'
  | 'rest'
  | 'start_combat'
  | 'encounter_choice'
  | 'open_market'
  | 'open_auction'
  | 'open_crafting'
  | 'open_sect'
  | 'free_action';

export interface ActionChoice {
  id: string;
  kind: ActionKind;
  label: string;
  tag: string;
  hint?: string;
  targetId?: string;
  payload?: Record<string, unknown>;
}

export interface ActiveEncounter {
  id: string;
  title: string;
  category: '奇遇' | '危机' | '秘闻' | '宗门' | '黑市' | '心魔';
  intro: string;
  options: Array<{
    id: string;
    label: string;
    tag: string;
    hint: string;
    judgeType: JudgementType;
    tier: '极易' | '简单' | '普通' | '困难' | '艰难';
  }>;
}

export interface EnemyState {
  id: string;
  name: string;
  title: string;
  realmRank: number;
  realmLabel: string;
  hp: number;
  maxHp: number;
  attack: number;
  defense: number;
  intent: 'attack' | 'heavy' | 'defend' | 'spirit';
  intentText: string;
  shield: number;
  burnTurns?: number;
  poisonTurns?: number;
  armorBrokenTurns?: number;
  stunned?: boolean;
  lootStones: [number, number];
  lootItems: Array<{ itemId: string; chance: number }>;
  reputationReward: number;
  intro: string;
}

export interface CombatLogEntry {
  round: number;
  actor: 'player' | 'enemy' | 'system';
  summary: string;
  judgement?: JudgementCard;
}

export interface CombatState {
  active: boolean;
  round: number;
  enemy: EnemyState;
  playerShield: number;
  canFlee: boolean;
  isSpar?: boolean;
  sparNpcId?: string;
  logs: CombatLogEntry[];
  result?: 'victory' | 'fled' | 'defeated';
}

export interface MarketListing {
  id: string;
  itemId: string;
  stock: number;
  price: number;
}

export interface MarketState {
  lastRefreshDayKey: string;
  listingsByLocation: Record<string, MarketListing[]>;
}

export interface AuctionLot {
  id: string;
  itemId: string;
  name: string;
  quality: QualityTier;
  desc: string;
  startPrice: number;
  currentBid: number;
  highestBidder: string;
  minIncrement: number;
  npcMaxBid: number;
  hammerCount: number;
  status: 'pending' | 'active' | 'sold' | 'passed';
}

export interface AuctionState {
  active: boolean;
  title: string;
  locationId: string;
  lotIndex: number;
  lots: AuctionLot[];
  logs: string[];
}

export interface RecipeDef {
  id: string;
  kind: 'alchemy' | 'forging';
  name: string;
  outputItemId: string;
  outputCount: number;
  quality: QualityTier;
  minRealmRank: number;
  difficultyOffset: number;
  materials: Array<{ itemId: string; count: number }>;
  hours: number;
  expReward: number;
  desc: string;
}

export interface WorldNode {
  id: string;
  name: string;
  region: string;
  x: number;
  y: number;
  auraDensity: number;
  minRealmRank: number;
  dangerLevel: '安全' | '低危' | '中危' | '高危' | '绝地';
  features: Array<'sect' | 'market' | 'auction' | 'alchemy' | 'forging' | 'explore' | 'secret' | 'blackmarket'>;
  connections: string[];
  desc: string;
  enemyPool: string[];
  gatherPool: Array<{ itemId: string; weight: number }>;
}

export interface NpcState {
  id: string;
  name: string;
  title: string;
  locationId: string;
  realmLabel: string;
  personality: string;
  affinity: number;
  role: 'mentor' | 'merchant' | 'alchemist' | 'blacksmith' | 'rival' | 'elder' | 'wanderer' | 'demon' | 'broker';
  favoriteCategory?: ItemCategory;
  sparEnemyId?: string;
  giftGiven?: boolean;
  highGiftGiven?: boolean;
  rumor?: string;
}

export interface DirectorState {
  chapterIndex: number;
  chapterTitle: string;
  chapterGoal: string;
  turnsInCurrentLocation: number;
  lastActionKind: ActionKind | '';
  consecutiveSameAction: number;
  recentFacts: string[];
  seenEncounterIds?: string[];
  choiceSeed?: number;
}

export interface TurnRecord {
  turn: number;
  timeText: string;
  locationName: string;
  playerInput: string;
  actionTag: string;
  judgement?: JudgementCard;
  deltas: DeltaChip[];
  engineFact: string;
  narrative: string;
  choices: ActionChoice[];
  encounterTitle?: string;
}

export interface TurnSnapshot {
  turn: number;
  timeText: string;
  label: string;
  stateJson: string;
}

export interface SaveState {
  id: string;
  version: number;
  createdAt: number;
  updatedAt: number;
  turn: number;
  time: GameTime;
  locationId: string;
  locationName: string;
  visitedLocations: string[];
  character: Character;
  inventory: InventoryItem[];
  npcs: Record<string, NpcState>;
  combat: CombatState | null;
  activeEncounter?: ActiveEncounter | null;
  market: MarketState;
  auction: AuctionState | null;
  director: DirectorState;
  history: TurnRecord[];
  snapshots: TurnSnapshot[];
}

export interface LlmConfig {
  provider: 'ollama' | 'deepseek' | 'openai' | 'claude' | 'gemini' | 'custom';
  baseUrl: string;
  apiKey: string;
  model: string;
  temperature: number;
  maxTokens: number;
  presencePenalty: number;
  frequencyPenalty: number;
  enablePenalties: boolean;
  stream: boolean;
  offlineMode: boolean;
  narrativeStyle: 'classic' | 'fast' | 'poetic';
}
