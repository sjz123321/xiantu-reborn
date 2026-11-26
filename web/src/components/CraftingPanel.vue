<template>
  <div class="craft-wrap">
    <div class="craft-head">
      <div class="tabs">
        <button class="btn" :class="{ primary: kind === 'alchemy' }" @click="kind = 'alchemy'">🔥 炼丹房（熟练 {{ char?.alchemyExp || 0 }}）</button>
        <button class="btn" :class="{ primary: kind === 'forging' }" @click="kind = 'forging'">⚒️ 炼器阁（熟练 {{ char?.forgingExp || 0 }}）</button>
      </div>
      <div class="bonus-pill chip gold">
        当前加成：{{ bonusInfo.total > 0 ? `+${bonusInfo.total}（${bonusInfo.label}）` : '无额外加成（装备丹炉或前往药谷/地火窟可增幅）' }}
      </div>
    </div>

    <div class="craft-grid">
      <section class="card box">
        <h3>{{ kind === 'alchemy' ? '可炼制丹方' : '可锻造图谱' }}</h3>
        <div class="recipe-list">
          <div v-for="rec in filteredRecipes" :key="rec.id" class="recipe-card">
            <div class="rec-top">
              <div>
                <strong :style="{ color: QUALITY_COLORS[rec.quality] }">{{ rec.name }}</strong>
                <span class="chip">{{ rec.quality }} · {{ rec.hours }}时辰</span>
              </div>
              <button
                class="btn sm seal"
                :disabled="store.isNarrating || !canCraft(rec.id).ok"
                @click="store.doCraft(rec.id)"
              >
                开炉炼制
              </button>
            </div>
            <p class="rec-desc">{{ rec.desc }}</p>
            <div class="mats">
              <span
                v-for="m in rec.materials"
                :key="m.itemId"
                class="chip"
                :class="haveCount(m.itemId) >= m.count ? 'success' : 'danger'"
              >
                {{ itemName(m.itemId) }} {{ haveCount(m.itemId) }}/{{ m.count }}
              </span>
            </div>
          </div>
        </div>
      </section>

      <section class="card box">
        <h3>开炉纪实与判定</h3>
        <div v-if="store.currentTurn && (store.currentTurn.actionTag === '炼丹' || store.currentTurn.actionTag === '炼器')" class="craft-result">
          <JudgementCardView v-if="store.currentTurn.judgement" :card="store.currentTurn.judgement" />
          <div class="deltas">
            <span v-for="(d, i) in store.currentTurn.deltas" :key="i" class="chip" :class="d.tone">{{ d.label }}</span>
          </div>
          <div class="prose">
            <div v-if="store.isNarrating" class="streaming-tip">炉火升腾，推演成丹/成器异象中...</div>
            <p v-for="(p, i) in proseLines" :key="i">{{ p }}</p>
          </div>
        </div>
        <div v-else class="empty-tip">
          选择左侧丹方或图谱点击「开炉炼制」，引擎将结合你的悟性、丹炉、熟练度与地火灵脉实时掷骰结算！大成功/完美可出双丹或升品，大失败则会炸炉反噬。
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { getItemDef, QUALITY_COLORS } from '@/data/items';
import { RECIPES } from '@/data/recipes';
import { canCraftRecipe, getCraftExtraBonus } from '@/engine/crafting';
import { getItemCount } from '@/engine/stateUtils';
import { useGameStore } from '@/stores/gameStore';
import JudgementCardView from './JudgementCardView.vue';

const store = useGameStore();
const kind = ref<'alchemy' | 'forging'>('alchemy');
const char = computed(() => store.save?.character || null);
const filteredRecipes = computed(() => RECIPES.filter((r) => r.kind === kind.value));
const bonusInfo = computed(() => (store.save ? getCraftExtraBonus(store.save, kind.value) : { total: 0, label: '' }));

const haveCount = (itemId: string) => (store.save ? getItemCount(store.save.inventory, itemId) : 0);
const itemName = (itemId: string) => getItemDef(itemId)?.name || itemId;
const canCraft = (id: string) => (store.save ? canCraftRecipe(store.save, id) : { ok: false, missing: [] });

const proseLines = computed(() => {
  const txt = store.isNarrating ? (store.streamingText || '') : (store.currentTurn?.narrative || '');
  return txt.split(/\n+/).map((s) => s.trim()).filter(Boolean);
});
</script>

<style scoped>
.craft-wrap { display: flex; flex-direction: column; gap: 14px; }
.craft-head { display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.tabs { display: flex; gap: 8px; flex-wrap: wrap; }
.craft-grid { display: grid; grid-template-columns: 1.25fr 1fr; gap: 14px; align-items: start; }
@media (max-width: 900px) { .craft-grid { grid-template-columns: 1fr; } }
.box { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.box h3 { margin: 0; font-size: 16px; color: var(--gold); border-bottom: 1px solid var(--divider); padding-bottom: 8px; }
.recipe-list { display: flex; flex-direction: column; gap: 10px; max-height: 540px; overflow-y: auto; }
.recipe-card { padding: 12px; border-radius: 10px; background: var(--bg-card-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 8px; }
.rec-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.rec-top > div { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rec-desc { margin: 0; font-size: 12px; color: var(--text-2); line-height: 1.5; }
.mats { display: flex; flex-wrap: wrap; gap: 6px; }
.craft-result { display: flex; flex-direction: column; gap: 12px; }
.deltas { display: flex; flex-wrap: wrap; gap: 6px; }
.prose { font-family: var(--font-serif); font-size: 15px; line-height: 1.9; color: var(--text); }
.prose p { margin: 0 0 10px; }
.streaming-tip { font-size: 12px; color: var(--gold); margin-bottom: 6px; }
.empty-tip { padding: 20px 8px; color: var(--text-3); font-size: 13px; line-height: 1.75; }
</style>
