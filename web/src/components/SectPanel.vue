<template>
  <div v-if="save && sect" class="sect-wrap">
    <!-- 顶部宗门身份与晋升条 -->
    <section class="card sect-hero">
      <div class="sh-left">
        <span class="chip gold">{{ sect.name }}</span>
        <h2>{{ sect.rankTitle }}</h2>
        <span class="sub">已完成悬赏 {{ sect.completedQuestCount }} 次 · 贡献 {{ sect.contribution }} 点</span>
      </div>
      <div class="sh-right">
        <div v-if="nextRank" class="promote-info">
          <small>下一职阶：<strong>{{ nextRank.title }}</strong>（需{{ realmName(nextRank.minRealmRank) }}境 · 贡献 {{ nextRank.needContribution }}）</small>
          <button class="btn seal sm" :disabled="!canPromote" @click="store.doPromoteSect()">晋升 {{ nextRank.title }}</button>
        </div>
        <span v-else class="chip gold">已登宗门绝顶</span>
      </div>
    </section>

    <div class="sect-grid">
      <!-- 左侧：宗门悬赏任务堂 -->
      <section class="card box">
        <div class="box-head">
          <h3>🏛️ 宗门任务堂</h3>
          <span class="sub">接取悬赏赚灵石、声望与宗门贡献</span>
        </div>

        <div v-if="activeQuest" class="active-quest">
          <div class="aq-top">
            <div>
              <span class="chip info">进行中</span>
              <strong>{{ activeQuest.title }}</strong>
            </div>
            <strong>{{ questProgress.progress }} / {{ questProgress.target }}</strong>
          </div>
          <p>{{ activeQuest.desc }}</p>
          <div class="bar-track">
            <div class="bar-fill exp" :style="{ width: pct(questProgress.progress, questProgress.target) }"></div>
          </div>
          <div class="aq-foot">
            <span class="rewards">奖：灵石+{{ activeQuest.rewardStones }} · 贡献+{{ activeQuest.rewardContribution }} · 声望+{{ activeQuest.rewardReputation }}<template v-if="activeQuest.rewardItemId"> · {{ itemName(activeQuest.rewardItemId) }}</template></span>
            <button class="btn seal sm" :disabled="!questProgress.ready" @click="store.doCompleteQuest()">
              {{ questProgress.ready ? '交付任务领赏！' : '尚未达成' }}
            </button>
          </div>
        </div>

        <div class="quest-list">
          <div v-for="q in availableQuests" :key="q.id" class="q-card" :class="{ active: sect.activeQuestId === q.id }">
            <div class="q-top">
              <strong>{{ q.title }}</strong>
              <button
                class="btn sm primary"
                :disabled="sect.activeQuestId === q.id"
                @click="store.doAcceptQuest(q.id)"
              >
                {{ sect.activeQuestId === q.id ? '已接取' : '接取悬赏' }}
              </button>
            </div>
            <p>{{ q.desc }}</p>
            <div class="q-meta">
              <span class="chip gold">灵石 +{{ q.rewardStones }}</span>
              <span class="chip info">贡献 +{{ q.rewardContribution }}</span>
              <span v-if="q.rewardItemId" class="chip success">赠 {{ itemName(q.rewardItemId) }}</span>
            </div>
          </div>
        </div>
      </section>

      <!-- 右侧：藏经阁与宗门宝库 -->
      <section class="card box">
        <div class="box-head">
          <h3>📚 藏经阁与宗门宝库</h3>
          <span class="chip gold">可用贡献 {{ sect.contribution }}</span>
        </div>
        <div class="treasury-list">
          <div v-for="t in SECT_TREASURY" :key="t.id" class="tr-row">
            <div class="tr-info">
              <div class="tr-title">
                <strong :style="{ color: qualityColor(t.itemId) }">{{ itemName(t.itemId) }}</strong>
                <span class="chip">{{ getItemDef(t.itemId)?.quality }}</span>
                <span class="chip">{{ rankTitle(t.minRankIndex) }}可兑</span>
              </div>
              <small>{{ t.note }} — {{ getItemDef(t.itemId)?.desc }}</small>
            </div>
            <button
              class="btn sm primary"
              :disabled="sect.rankIndex < t.minRankIndex || sect.contribution < t.costContribution"
              @click="store.doExchangeTreasury(t.id)"
            >
              兑换 {{ t.costContribution }} 贡献
            </button>
          </div>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { getItemDef, QUALITY_COLORS } from '@/data/items';
import { getSectQuestDef, getSectRankDef, SECT_RANKS, SECT_TREASURY } from '@/data/quests';
import { getRealmDef } from '@/data/realms';
import { ensureSectState, getAvailableQuests, getQuestCurrentProgress } from '@/engine/sect';
import { useGameStore } from '@/stores/gameStore';

const store = useGameStore();
const save = computed(() => store.save);
const sect = computed(() => (save.value ? ensureSectState(save.value) : null));
const availableQuests = computed(() => (save.value ? getAvailableQuests(save.value) : []));
const activeQuest = computed(() => (sect.value?.activeQuestId ? getSectQuestDef(sect.value.activeQuestId) : null));
const questProgress = computed(() => (save.value ? getQuestCurrentProgress(save.value) : { progress: 0, target: 1, ready: false }));

const nextRank = computed(() => {
  if (!sect.value || sect.value.rankIndex >= SECT_RANKS.length - 1) return null;
  return getSectRankDef(sect.value.rankIndex + 1);
});

const canPromote = computed(() => {
  if (!save.value || !sect.value || !nextRank.value) return false;
  return save.value.character.realm.rank >= nextRank.value.minRealmRank && sect.value.contribution >= nextRank.value.needContribution;
});

const itemName = (id: string) => getItemDef(id)?.name || id;
const qualityColor = (id: string) => QUALITY_COLORS[getItemDef(id)?.quality || '凡品'];
const rankTitle = (idx: number) => getSectRankDef(idx).title;
const realmName = (rank: number) => getRealmDef(rank).name;
const pct = (a: number, b: number) => `${Math.min(100, Math.round((a / Math.max(1, b)) * 100))}%`;
</script>

<style scoped>
.sect-wrap { display: flex; flex-direction: column; gap: 14px; }
.sect-hero { padding: 14px 18px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 12px; }
.sh-left { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.sh-left h2 { margin: 0; font-size: 20px; color: var(--gold); }
.sub { font-size: 12px; color: var(--text-3); }
.promote-info { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 12px; color: var(--text-2); }
.promote-info strong { color: var(--gold); }
.sect-grid { display: grid; grid-template-columns: 1.15fr 1fr; gap: 14px; align-items: start; }
@media (max-width: 900px) { .sect-grid { grid-template-columns: 1fr; } }
.box { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.box-head { display: flex; justify-content: space-between; align-items: center; border-bottom: 1px solid var(--divider); padding-bottom: 8px; }
.box-head h3 { margin: 0; font-size: 16px; color: var(--gold); }
.active-quest { padding: 12px; border-radius: 10px; background: rgba(var(--gold-rgb), 0.12); border: 1px solid var(--gold); display: flex; flex-direction: column; gap: 8px; }
.aq-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.aq-top > div { display: flex; align-items: center; gap: 6px; }
.active-quest p { margin: 0; font-size: 13px; color: var(--text-2); }
.aq-foot { display: flex; justify-content: space-between; align-items: center; gap: 8px; flex-wrap: wrap; }
.rewards { font-size: 12px; color: var(--gold); }
.quest-list, .treasury-list { display: flex; flex-direction: column; gap: 9px; max-height: 520px; overflow-y: auto; }
.q-card { padding: 11px 12px; border-radius: 9px; background: var(--bg-card-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; }
.q-card.active { border-color: var(--gold); }
.q-top { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.q-card p { margin: 0; font-size: 12px; color: var(--text-2); line-height: 1.5; }
.q-meta { display: flex; flex-wrap: wrap; gap: 6px; }
.tr-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 12px; border-radius: 9px; background: var(--bg-card-2); border: 1px solid var(--border); }
.tr-info { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.tr-title { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; font-size: 14px; }
.tr-info small { color: var(--text-3); font-size: 12px; line-height: 1.4; }
</style>
