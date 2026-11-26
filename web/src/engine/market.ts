import { getItemDef, ITEMS } from '@/data/items';
import { getWorldNode } from '@/data/world';
import {
  addItemToInventory,
  advanceTime,
  consumeItemFromInventory,
  dayKey,
  getEffectiveSixSi,
} from '@/engine/stateUtils';
import type { AuctionLot, AuctionState, MarketListing, SaveState } from '@/types/game';

const AUCTION_RIVALS = [
  '青云阁长老',
  '黑袍散修',
  '万剑门客卿',
  '丹霞紫衣女修',
  '赤炎宗少主',
  '金戈世家管事',
];

function getBuyDiscount(state: SaveState): number {
  const eff = getEffectiveSixSi(state.character);
  // 魅力与声望越高，折扣越大（最多 20%）
  const discount = Math.min(0.2, Math.max(0, (eff.魅力 - 4) * 0.015 + Math.min(0.06, state.character.reputation * 0.0004)));
  return Number((1 - discount).toFixed(2));
}

export function getBuyPrice(state: SaveState, rawPrice: number): number {
  return Math.max(1, Math.round(rawPrice * getBuyDiscount(state)));
}

export function getSellPrice(state: SaveState, itemId: string): number {
  const def = getItemDef(itemId);
  if (!def) return 5;
  const eff = getEffectiveSixSi(state.character);
  const ratio = Math.min(0.75, 0.55 + Math.max(0, eff.魅力 - 4) * 0.015);
  return Math.max(1, Math.round(def.price * ratio));
}

export function ensureMarketStock(state: SaveState, forceRefresh = false, rng = Math.random): MarketListing[] {
  const today = dayKey(state.time);
  const locId = state.locationId;
  if (!forceRefresh && state.market.lastRefreshDayKey === today && state.market.listingsByLocation[locId]?.length) {
    return state.market.listingsByLocation[locId];
  }

  const node = getWorldNode(locId);
  const rank = state.character.realm.rank;
  const basePool = [
    'pill_juqi',
    'pill_huichun',
    'pill_qingxin',
    'mat_lingcao',
    'mat_ninglu',
    'mat_yeling',
    'mat_chitong',
    'mat_yaodan_1',
    'tal_jinglei',
    'tal_jingang',
    'wpn_qingfeng',
    'wpn_qinglian',
    'arm_qingyun',
    'fur_qinglian',
    'tech_yinqi',
    'tech_jinshen',
  ];
  const midPool = [
    'pill_juling',
    'pill_humai',
    'pill_zhuji',
    'pill_xisui',
    'mat_zhuguo',
    'mat_binglian',
    'mat_xuantie',
    'mat_yaodan_2',
    'mat_xingchen',
    'tal_liehuo',
    'tal_xuedun',
    'wpn_xuanyuan',
    'wpn_chiyan',
    'wpn_bingpo',
    'arm_xuanjia',
    'arm_hanbing',
    'fur_xuanhuo',
    'tech_lieyang',
    'tech_hanbing',
    'tech_shixue',
  ];
  const highPool = [
    'pill_wudao',
    'pill_jiejin',
    'pill_yanshou',
    'pill_huaying',
    'mat_wudaocha',
    'mat_diyanhuo',
    'mat_yaodan_3',
    'mat_jiuyoushi',
    'wpn_xinghe',
    'wpn_leiting',
    'wpn_taixu',
    'arm_zixiao',
    'fur_jiulong',
    'tech_qinglian',
    'tech_taixu',
    'tech_jiuxiao',
  ];

  const candidates = [...basePool];
  if (rank >= 1 || node.id === 'baihua_town' || node.id === 'ghost_market' || node.id === 'tiannan_port' || node.id === 'danxia_valley') {
    candidates.push(...midPool);
  }
  if (rank >= 2 || node.id === 'tiannan_port' || node.id === 'ghost_market') {
    candidates.push(...highPool);
  }

  const guaranteed = ['pill_juqi', 'pill_huichun', 'mat_lingcao', 'mat_ninglu', 'mat_chitong', 'tal_jinglei', 'tal_jingang'];
  if (node.features.includes('alchemy')) guaranteed.push('mat_zhuguo', 'mat_yeling', 'fur_qinglian');
  if (node.features.includes('forging')) guaranteed.push('mat_xuantie', 'wpn_qingfeng');
  if (node.features.includes('blackmarket')) guaranteed.push('tal_xuedun', 'tal_liehuo', 'tech_shixue', 'mat_binglian');

  const chosen = new Set<string>(guaranteed);
  const shuffled = candidates.filter((id) => !chosen.has(id)).sort(() => rng() - 0.5);
  for (const id of shuffled.slice(0, 8)) {
    chosen.add(id);
  }

  const listings: MarketListing[] = [];
  for (const itemId of chosen) {
    const def = getItemDef(itemId);
    if (!def) continue;
    const priceJitter = 0.92 + rng() * 0.18;
    const stock = def.category === 'material' || def.category === 'pill' || def.category === 'talisman'
      ? 2 + Math.floor(rng() * 5)
      : 1;
    listings.push({
      id: `${locId}_${itemId}`,
      itemId,
      stock,
      price: Math.max(5, Math.round(def.price * priceJitter)),
    });
  }

  state.market.lastRefreshDayKey = today;
  state.market.listingsByLocation[locId] = listings;
  return listings;
}

export function buyFromMarket(state: SaveState, listingId: string, qty = 1): { ok: boolean; message: string } {
  const listings = ensureMarketStock(state);
  const listing = listings.find((l) => l.id === listingId);
  if (!listing || listing.stock < qty) return { ok: false, message: '该货物已售罄或库存不足' };
  const def = getItemDef(listing.itemId);
  if (!def) return { ok: false, message: '商品数据异常' };

  const unitPrice = getBuyPrice(state, listing.price);
  const total = unitPrice * qty;
  if (state.character.spiritStones < total) {
    return { ok: false, message: `灵石不足（需 ${total}，当前 ${state.character.spiritStones}）` };
  }

  state.character.spiritStones -= total;
  listing.stock -= qty;
  addItemToInventory(state.inventory, listing.itemId, qty);
  return { ok: true, message: `花费 ${total} 灵石购得 ${def.name} ×${qty}` };
}

export function sellToMarket(state: SaveState, itemId: string, qty = 1): { ok: boolean; message: string } {
  const def = getItemDef(itemId);
  if (!def) return { ok: false, message: '未知物品' };
  if (!consumeItemFromInventory(state.inventory, itemId, qty)) {
    return { ok: false, message: '背包物品数量不足' };
  }
  const gain = getSellPrice(state, itemId) * qty;
  state.character.spiritStones += gain;
  return { ok: true, message: `出售 ${def.name} ×${qty}，获得 ${gain} 灵石` };
}

// ─── 拍卖行引擎（实时多轮竞价） ───

export function startAuctionSession(state: SaveState, rng = Math.random): AuctionState {
  const node = getWorldNode(state.locationId);
  const rank = state.character.realm.rank;
  const auctionPool = Object.values(ITEMS).filter(
    (it) => it.auctionable && (it.minRealmRank ?? 0) <= rank + 1,
  );
  const shuffled = [...auctionPool].sort(() => rng() - 0.5).slice(0, 4);

  const lots: AuctionLot[] = shuffled.map((item, idx) => {
    const startPrice = Math.max(60, Math.round(item.price * 0.72));
    const minIncrement = Math.max(15, Math.round(startPrice * 0.12));
    const npcMaxBid = Math.round(item.price * (1.05 + rng() * 0.45));
    return {
      id: `lot_${idx + 1}_${item.id}`,
      itemId: item.id,
      name: item.name,
      quality: item.quality,
      desc: item.desc,
      startPrice,
      currentBid: startPrice,
      highestBidder: '起拍价',
      minIncrement,
      npcMaxBid,
      hammerCount: 0,
      status: idx === 0 ? 'active' : 'pending',
    };
  });

  const title = node.id === 'tiannan_port' ? '天南万商阁·海外奇珍拍卖会' : '青云坊市·百宝拍卖会';
  const auction: AuctionState = {
    active: true,
    title,
    locationId: node.id,
    lotIndex: 0,
    lots,
    logs: [
      `【${title}】正式开拍！本场共有 ${lots.length} 件压轴珍品。`,
      `第 1 件拍品【${lots[0].name}】（${lots[0].quality}）登台，起拍价 ${lots[0].startPrice} 灵石，每次加价不少于 ${lots[0].minIncrement} 灵石！`,
    ],
  };
  state.auction = auction;
  return auction;
}

function advanceToNextLot(state: SaveState, auction: AuctionState): void {
  const nextIdx = auction.lotIndex + 1;
  if (nextIdx >= auction.lots.length) {
    auction.active = false;
    auction.logs.push('本场拍卖会圆满落槌！宾客陆续离席。');
    advanceTime(state.time, 90, state.character);
    return;
  }
  auction.lotIndex = nextIdx;
  const lot = auction.lots[nextIdx];
  lot.status = 'active';
  auction.logs.push(
    `第 ${nextIdx + 1} 件拍品【${lot.name}】（${lot.quality}）登场！起拍价 ${lot.startPrice} 灵石。`,
  );
}

export function stepAuctionAction(
  state: SaveState,
  action: 'bid' | 'bid_big' | 'wait' | 'pass',
  rng = Math.random,
): { ok: boolean; message: string; wonItem?: string; finished: boolean } {
  const auction = state.auction;
  if (!auction || !auction.active) return { ok: false, message: '当前没有进行中的拍卖会', finished: true };
  const lot = auction.lots[auction.lotIndex];
  if (!lot || lot.status !== 'active') return { ok: false, message: '拍品状态异常', finished: !auction.active };

  if (action === 'pass') {
    const rival = AUCTION_RIVALS[Math.floor(rng() * AUCTION_RIVALS.length)];
    const finalPrice = Math.max(lot.currentBid, Math.round(lot.startPrice * 1.1));
    lot.status = 'passed';
    lot.highestBidder = lot.highestBidder === '起拍价' ? rival : lot.highestBidder;
    lot.currentBid = finalPrice;
    auction.logs.push(`你放弃竞拍【${lot.name}】，最终由 ${lot.highestBidder} 以 ${finalPrice} 灵石收入囊中。`);
    advanceToNextLot(state, auction);
    return { ok: true, message: `已放弃【${lot.name}】`, finished: !auction.active };
  }

  if (action === 'bid' || action === 'bid_big') {
    const mult = action === 'bid_big' ? 2 : 1;
    const nextBid = lot.highestBidder === '起拍价'
      ? lot.startPrice + (mult === 2 ? lot.minIncrement : 0)
      : lot.currentBid + lot.minIncrement * mult;

    if (state.character.spiritStones < nextBid) {
      return { ok: false, message: `灵石不足（需 ${nextBid}，当前 ${state.character.spiritStones}）`, finished: false };
    }
    lot.currentBid = nextBid;
    lot.highestBidder = '你';
    lot.hammerCount = 0;
    auction.logs.push(`你举牌报价 ${nextBid} 灵石！全场目光齐聚过来。`);
  }

  // NPC 竞价判定
  const rivalWantsBid =
    lot.highestBidder !== '起拍价'
      ? lot.currentBid + lot.minIncrement <= lot.npcMaxBid && rng() < (action === 'bid_big' ? 0.45 : 0.7)
      : rng() < 0.75;

  if (rivalWantsBid && lot.highestBidder !== AUCTION_RIVALS[0]) {
    const rival = AUCTION_RIVALS[Math.floor(rng() * AUCTION_RIVALS.length)];
    const rivalBid = lot.highestBidder === '起拍价'
      ? lot.startPrice + lot.minIncrement
      : lot.currentBid + lot.minIncrement;
    if (rivalBid <= lot.npcMaxBid) {
      lot.currentBid = rivalBid;
      lot.highestBidder = rival;
      lot.hammerCount = 0;
      auction.logs.push(`${rival}沉声叫价：“${rivalBid} 灵石！”`);
      return { ok: true, message: `${rival}加价至 ${rivalBid} 灵石`, finished: false };
    }
  }

  // 无人继续叫价 -> 拍卖师落槌倒数
  lot.hammerCount += 1;
  if (lot.hammerCount < 2) {
    auction.logs.push(`拍卖师高呼：“${lot.currentBid} 灵石第一次！还有道友加价吗？”`);
    return { ok: true, message: `${lot.currentBid} 灵石第一次，无人应价`, finished: false };
  }

  // 落槌成交！
  lot.status = 'sold';
  if (lot.highestBidder === '你') {
    if (state.character.spiritStones < lot.currentBid) {
      lot.status = 'passed';
      auction.logs.push('你灵石不足，拍品流拍！');
      advanceToNextLot(state, auction);
      return { ok: false, message: '灵石不足，流拍', finished: !auction.active };
    }
    state.character.spiritStones -= lot.currentBid;
    addItemToInventory(state.inventory, lot.itemId, 1);
    state.character.reputation += 8;
    auction.logs.push(`咚！恭喜你以 ${lot.currentBid} 灵石拍得【${lot.name}】（${lot.quality}）！`);
    const wonName = lot.name;
    advanceToNextLot(state, auction);
    return { ok: true, message: `成功拍得【${wonName}】！`, wonItem: wonName, finished: !auction.active };
  }

  auction.logs.push(`咚！【${lot.name}】以 ${lot.currentBid} 灵石落入 ${lot.highestBidder} 手中。`);
  advanceToNextLot(state, auction);
  return { ok: true, message: `${lot.highestBidder}拍得【${lot.name}】`, finished: !auction.active };
}
