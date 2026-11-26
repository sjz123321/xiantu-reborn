<template>
  <div class="ma-wrap">
    <div class="ma-tabs">
      <button class="btn" :class="{ primary: tab === 'market' }" @click="tab = 'market'">🏮 修仙坊市</button>
      <button class="btn" :class="{ primary: tab === 'auction' }" @click="tab = 'auction'">🔨 百宝拍卖行</button>
      <div class="stone-badge">
        当前灵石：<strong>{{ store.save?.character.spiritStones || 0 }}</strong>
      </div>
    </div>

    <!-- 坊市 -->
    <template v-if="tab === 'market'">
      <div class="market-grid">
        <section class="card box">
          <div class="box-head">
            <h3>商铺货架（{{ store.save?.locationName }}）</h3>
            <button class="btn sm" @click="store.refreshMarketNow()">刷新货架（15灵石）</button>
          </div>
          <div class="item-list">
            <div v-for="l in listings" :key="l.id" class="item-row">
              <div class="item-info">
                <div class="item-title">
                  <strong :style="{ color: qualityColor(l.itemId) }">{{ itemDef(l.itemId)?.name }}</strong>
                  <span class="chip">{{ itemDef(l.itemId)?.quality }}</span>
                  <span class="stock">库存 {{ l.stock }}</span>
                </div>
                <small>{{ itemDef(l.itemId)?.desc }}</small>
              </div>
              <button
                class="btn sm primary"
                :disabled="l.stock <= 0 || (store.save?.character.spiritStones || 0) < buyPrice(l.price)"
                @click="store.buyItem(l.id, 1)"
              >
                购入 {{ buyPrice(l.price) }} 灵石
              </button>
            </div>
          </div>
        </section>

        <section class="card box">
          <div class="box-head">
            <h3>变卖储物袋物品</h3>
            <span class="sub">按魅力与声望溢价收购</span>
          </div>
          <div v-if="!store.save?.inventory.length" class="empty">储物袋空空如也。</div>
          <div v-else class="item-list">
            <div v-for="item in store.save.inventory" :key="`${item.itemId}_${item.quality}`" class="item-row">
              <div class="item-info">
                <div class="item-title">
                  <strong :style="{ color: QUALITY_COLORS[item.quality] }">{{ item.name }}</strong>
                  <span class="chip">×{{ item.count }}</span>
                </div>
                <small>{{ itemDef(item.itemId)?.desc }}</small>
              </div>
              <button class="btn sm" @click="store.sellItem(item.itemId, 1)">
                卖出 +{{ sellPrice(item.itemId) }}
              </button>
            </div>
          </div>
        </section>
      </div>
    </template>

    <!-- 拍卖行 -->
    <template v-else>
      <div v-if="!auction || !auction.active" class="card auction-idle">
        <h3>百宝拍卖行 · 珍品盛会</h3>
        <p>每场拍卖会推出 4 件高阶稀世拍品（筑基丹、洗髓丹、玄地品法宝、稀有灵材与功法秘籍），与诸宗长老散修实时举牌竞价！</p>
        <button class="btn seal" @click="store.openNewAuction()">进入会场 · 开启新一轮拍卖会</button>
      </div>

      <div v-else class="auction-grid">
        <section class="card box">
          <div class="box-head">
            <h3>{{ auction.title }}</h3>
            <span class="chip gold">第 {{ auction.lotIndex + 1 }} / {{ auction.lots.length }} 件拍品</span>
          </div>

          <div v-if="activeLot" class="lot-stage">
            <div class="lot-head">
              <strong class="lot-name" :style="{ color: QUALITY_COLORS[activeLot.quality] }">{{ activeLot.name }}</strong>
              <span class="chip gold">{{ activeLot.quality }}</span>
            </div>
            <p class="lot-desc">{{ activeLot.desc }}</p>
            <div class="bid-panel">
              <div><span>当前最高价</span><strong class="gold-big">{{ activeLot.currentBid }} 灵石</strong></div>
              <div><span>当前出价人</span><strong>{{ activeLot.highestBidder }}</strong></div>
              <div><span>最低加价</span><strong>+{{ activeLot.minIncrement }}</strong></div>
              <div><span>落槌计数</span><strong>{{ activeLot.hammerCount }} / 2</strong></div>
            </div>

            <div class="bid-actions">
              <button class="btn seal" @click="store.doAuctionAction('bid')">
                举牌加价（{{ nextBidPrice(1) }} 灵石）
              </button>
              <button class="btn primary" @click="store.doAuctionAction('bid_big')">
                强势抬价（{{ nextBidPrice(2) }} 灵石）
              </button>
              <button class="btn" @click="store.doAuctionAction('wait')">
                观望一轮 / 等待落槌
              </button>
              <button class="btn danger" @click="store.doAuctionAction('pass')">
                放弃此件
              </button>
            </div>
          </div>

          <div class="lot-queue">
            <div v-for="(lot, i) in auction.lots" :key="lot.id" class="queue-pill" :class="lot.status">
              <span>#{{ i + 1 }} {{ lot.name }}</span>
              <small>{{ lot.status === 'active' ? '竞拍中' : lot.status === 'sold' ? `${lot.highestBidder} 成交` : lot.status === 'passed' ? '已跳过' : '待拍' }}</small>
            </div>
          </div>
        </section>

        <section class="card box">
          <div class="box-head">
            <h3>会场实况</h3>
          </div>
          <div class="auction-logs">
            <div v-for="(line, i) in reversedAuctionLogs" :key="i" class="a-log">{{ line }}</div>
          </div>
        </section>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getItemDef, QUALITY_COLORS } from '@/data/items';
import { ensureMarketStock, getBuyPrice, getSellPrice } from '@/engine/market';
import { useGameStore } from '@/stores/gameStore';

const store = useGameStore();
const tab = ref<'market' | 'auction'>(store.activePanel === 'auction' ? 'auction' : 'market');

watch(() => store.activePanel, (p) => {
  if (p === 'auction') tab.value = 'auction';
  else if (p === 'market') tab.value = 'market';
});

const listings = computed(() => (store.save ? ensureMarketStock(store.save) : []));
const auction = computed(() => store.save?.auction || null);
const activeLot = computed(() => (auction.value ? auction.value.lots[auction.value.lotIndex] : null));
const reversedAuctionLogs = computed(() => [...(auction.value?.logs || [])].reverse());

const itemDef = (id: string) => getItemDef(id);
const qualityColor = (id: string) => {
  const q = getItemDef(id)?.quality || '凡品';
  return QUALITY_COLORS[q];
};
const buyPrice = (raw: number) => (store.save ? getBuyPrice(store.save, raw) : raw);
const sellPrice = (id: string) => (store.save ? getSellPrice(store.save, id) : 10);

function nextBidPrice(mult: number) {
  const lot = activeLot.value;
  if (!lot) return 0;
  return lot.highestBidder === '起拍价'
    ? lot.startPrice + (mult === 2 ? lot.minIncrement : 0)
    : lot.currentBid + lot.minIncrement * mult;
}
</script>

<style scoped>
.ma-wrap { display: flex; flex-direction: column; gap: 14px; }
.ma-tabs { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.stone-badge { margin-left: auto; font-size: 13px; color: var(--text-2); padding: 6px 12px; border-radius: 999px; background: rgba(var(--gold-rgb), 0.14); border: 1px solid var(--border-strong); }
.stone-badge strong { color: var(--gold); font-size: 15px; }
.market-grid, .auction-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 14px; align-items: start; }
@media (max-width: 900px) { .market-grid, .auction-grid { grid-template-columns: 1fr; } }
.box { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.box-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--divider); padding-bottom: 8px; }
.box-head h3 { margin: 0; font-size: 16px; color: var(--gold); }
.sub { font-size: 12px; color: var(--text-3); }
.item-list { display: flex; flex-direction: column; gap: 8px; max-height: 520px; overflow-y: auto; }
.item-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 10px 12px; border-radius: 9px; background: var(--bg-card-2); border: 1px solid var(--border); }
.item-info { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.item-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; }
.stock { font-size: 12px; color: var(--text-3); }
.item-info small { color: var(--text-3); font-size: 12px; line-height: 1.4; }
.empty { padding: 24px; text-align: center; color: var(--text-3); font-size: 13px; }
.auction-idle { padding: 32px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.auction-idle h3 { margin: 0; color: var(--gold); }
.auction-idle p { margin: 0; color: var(--text-2); max-width: 520px; line-height: 1.7; font-size: 14px; }
.lot-stage { padding: 14px; border-radius: 10px; background: var(--bg-inset); border: 1px solid var(--border-strong); display: flex; flex-direction: column; gap: 12px; }
.lot-head { display: flex; align-items: center; justify-content: space-between; }
.lot-name { font-size: 20px; }
.lot-desc { margin: 0; font-size: 13px; color: var(--text-2); line-height: 1.6; }
.bid-panel { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; padding: 10px; border-radius: 8px; background: var(--bg-card-2); font-size: 12px; }
.bid-panel div { display: flex; flex-direction: column; gap: 2px; }
.bid-panel span { color: var(--text-3); }
.gold-big { color: var(--gold); font-size: 18px; }
.bid-actions { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.lot-queue { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
.queue-pill { padding: 7px 10px; border-radius: 8px; border: 1px solid var(--border); background: var(--bg-card-2); font-size: 12px; display: flex; justify-content: space-between; gap: 6px; }
.queue-pill.active { border-color: var(--gold); background: rgba(var(--gold-rgb), 0.14); }
.queue-pill.sold { border-color: rgba(110, 231, 183, 0.45); }
.auction-logs { display: flex; flex-direction: column; gap: 6px; max-height: 440px; overflow-y: auto; }
.a-log { padding: 8px 10px; border-radius: 7px; background: var(--bg-inset); font-size: 13px; color: var(--text-2); line-height: 1.5; }
</style>
