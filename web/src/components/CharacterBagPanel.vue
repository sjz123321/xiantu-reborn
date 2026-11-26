<template>
  <div v-if="save" class="bag-wrap">
    <div class="bag-grid">
      <!-- 左侧：人物面板 + 装备 + 功法 -->
      <section class="card box">
        <h3>人物道躯 · {{ char.name }}</h3>
        <div class="info-tags">
          <span class="chip gold">{{ formatRealmLabel(char.realm) }}</span>
          <span class="chip">{{ char.origin }}</span>
          <span class="chip info">{{ char.spiritRoot }}</span>
          <span class="chip">寿元 {{ char.age }}/{{ char.maxAge }}</span>
          <span class="chip">声望 {{ char.reputation }}</span>
        </div>

        <div class="six-grid">
          <div v-for="k in SIX_KEYS" :key="k" class="six-item">
            <span>{{ k }}</span>
            <strong>{{ effSix[k] }}</strong>
            <small>先{{ char.innate[k] }} / 后{{ acqSix[k] }}</small>
          </div>
        </div>

        <h4>已装备法宝</h4>
        <div class="eq-grid">
          <div class="eq-slot">
            <span class="slot-lbl">武器</span>
            <strong>{{ char.equipment.weapon?.name || '空' }}</strong>
            <small>{{ char.equipment.weapon?.quality || '可于坊市/炼器获取' }}</small>
          </div>
          <div class="eq-slot">
            <span class="slot-lbl">护甲</span>
            <strong>{{ char.equipment.armor?.name || '空' }}</strong>
            <small>{{ char.equipment.armor?.quality || '可于坊市/炼器获取' }}</small>
          </div>
          <div class="eq-slot">
            <span class="slot-lbl">丹炉</span>
            <strong>{{ char.equipment.furnace?.name || '空' }}</strong>
            <small>{{ char.equipment.furnace?.quality || '装备可加炼制成功率' }}</small>
          </div>
        </div>

        <h4>已修功法</h4>
        <div class="tech-list">
          <div v-for="tid in char.learnedTechniques" :key="tid" class="tech-row" :class="{ active: char.activeTechniqueId === tid }">
            <div>
              <strong>{{ getItemDef(tid)?.name }}</strong>
              <small>{{ getItemDef(tid)?.desc }}</small>
            </div>
            <button
              class="btn sm"
              :disabled="char.activeTechniqueId === tid"
              @click="store.useItem(tid)"
            >
              {{ char.activeTechniqueId === tid ? '主修中' : '切换主修' }}
            </button>
          </div>
        </div>
      </section>

      <!-- 右侧：储物袋 + NPC + 快照回退 -->
      <section class="card box">
        <h3>储物袋（灵石 {{ char.spiritStones }}）</h3>
        <div v-if="!save.inventory.length" class="empty">储物袋暂空。</div>
        <div v-else class="inv-list">
          <div v-for="item in save.inventory" :key="`${item.itemId}_${item.quality}`" class="inv-row">
            <div>
              <div class="inv-name">
                <strong :style="{ color: QUALITY_COLORS[item.quality] }">{{ item.name }}</strong>
                <span class="chip">{{ item.quality }} ×{{ item.count }}</span>
              </div>
              <small>{{ getItemDef(item.itemId)?.desc }}</small>
            </div>
            <button
              v-if="canUse(item.category)"
              class="btn sm primary"
              @click="store.useItem(item.itemId)"
            >
              {{ useLabel(item.category) }}
            </button>
          </div>
        </div>

        <h4>结识人物（好感 / 赠礼 / 切磋）</h4>
        <div class="npc-list">
          <div v-for="npc in Object.values(save.npcs)" :key="npc.id" class="npc-card">
            <div class="npc-top">
              <div>
                <strong>{{ npc.name }}</strong>
                <small>{{ npc.title }} · {{ npc.realmLabel }} · {{ locationName(npc.locationId) }}</small>
              </div>
              <span class="chip gold">好感 {{ npc.affinity }}/100</span>
            </div>
            <div class="npc-actions">
              <select v-model="giftSelection[npc.id]" class="gift-select">
                <option value="">选择储物袋物品赠礼…</option>
                <option v-for="it in save.inventory" :key="`${it.itemId}_${it.quality}`" :value="it.itemId">
                  {{ it.name }}（{{ it.quality }}×{{ it.count }}）
                </option>
              </select>
              <button
                class="btn sm primary"
                :disabled="!giftSelection[npc.id]"
                @click="sendGift(npc.id)"
              >
                赠礼
              </button>
              <button
                v-if="npc.sparEnemyId"
                class="btn sm"
                :disabled="store.isNarrating"
                @click="store.doSparWithNpc(npc.id)"
              >
                切磋
              </button>
            </div>
          </div>
        </div>

        <h4>回合快照回退（最近 12 步）</h4>
        <div v-if="!save.snapshots.length" class="empty">尚无历史快照。</div>
        <div v-else class="snap-list">
          <div v-for="(s, idx) in save.snapshots" :key="idx" class="snap-row">
            <span>第 {{ s.turn }} 回合 · {{ s.label }}（{{ s.timeText }}）</span>
            <button class="btn sm danger" :disabled="store.isNarrating" @click="store.rollbackTo(idx)">回退到此</button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive } from 'vue';
import { getItemDef, QUALITY_COLORS } from '@/data/items';
import { formatRealmLabel } from '@/data/realms';
import { getWorldNode } from '@/data/world';
import { getEffectiveSixSi, getTotalAcquiredSixSi } from '@/engine/stateUtils';
import { useGameStore } from '@/stores/gameStore';
import type { ItemCategory, SixSiKey } from '@/types/game';

const store = useGameStore();
const SIX_KEYS: SixSiKey[] = ['根骨', '灵性', '悟性', '气运', '魅力', '心性'];
const save = computed(() => store.save);
const char = computed(() => store.save!.character);
const effSix = computed(() => getEffectiveSixSi(char.value));
const acqSix = computed(() => getTotalAcquiredSixSi(char.value));
const giftSelection = reactive<Record<string, string>>({});

const canUse = (c: ItemCategory) => c === 'pill' || c === 'weapon' || c === 'armor' || c === 'furnace' || c === 'technique';
const useLabel = (c: ItemCategory) => (c === 'pill' ? '服用' : c === 'technique' ? '参悟' : '装备');
const locationName = (id: string) => getWorldNode(id).name.split('·')[0];

async function sendGift(npcId: string) {
  const itemId = giftSelection[npcId];
  if (!itemId) return;
  await store.doGiftNpc(npcId, itemId);
  giftSelection[npcId] = '';
}
</script>

<style scoped>
.bag-wrap { display: flex; flex-direction: column; gap: 14px; }
.bag-grid { display: grid; grid-template-columns: 1fr 1.1fr; gap: 14px; align-items: start; }
@media (max-width: 900px) { .bag-grid { grid-template-columns: 1fr; } }
.box { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.box h3 { margin: 0; font-size: 16px; color: var(--gold); border-bottom: 1px solid var(--divider); padding-bottom: 8px; }
.box h4 { margin: 6px 0 0; font-size: 14px; color: var(--gold); }
.info-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.six-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.six-item { padding: 8px 10px; border-radius: 8px; background: var(--bg-inset); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 2px; font-size: 12px; }
.six-item strong { color: var(--gold); font-size: 16px; }
.six-item small { color: var(--text-3); font-size: 11px; }
.eq-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
.eq-slot { padding: 10px; border-radius: 8px; background: var(--bg-card-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 4px; font-size: 12px; }
.slot-lbl { color: var(--text-3); }
.eq-slot strong { color: var(--text); font-size: 13px; }
.eq-slot small { color: var(--text-3); font-size: 11px; }
.tech-list, .inv-list, .npc-list, .snap-list { display: flex; flex-direction: column; gap: 8px; max-height: 290px; overflow-y: auto; }
.tech-row, .inv-row, .snap-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 9px 11px; border-radius: 8px; background: var(--bg-card-2); border: 1px solid var(--border); font-size: 13px; }
.npc-card { display: flex; flex-direction: column; gap: 7px; padding: 9px 11px; border-radius: 8px; background: var(--bg-card-2); border: 1px solid var(--border); font-size: 13px; }
.npc-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.npc-top small { display: block; color: var(--text-3); font-size: 11px; margin-top: 2px; }
.npc-actions { display: flex; gap: 6px; align-items: center; }
.gift-select { flex: 1; min-width: 0; padding: 5px 8px; border-radius: 6px; border: 1px solid var(--border-strong); background: var(--bg-inset); font-size: 12px; }
.tech-row.active { border-color: var(--gold); background: rgba(var(--gold-rgb), 0.12); }
.tech-row small, .inv-row small, .npc-row small { display: block; color: var(--text-3); font-size: 11px; margin-top: 2px; }
.inv-name { display: flex; align-items: center; gap: 6px; }
.empty { font-size: 12px; color: var(--text-3); padding: 10px 0; }
</style>
