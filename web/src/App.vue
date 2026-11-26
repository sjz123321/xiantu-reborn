<template>
  <div class="app-root">
    <!-- Toast -->
    <div v-if="store.toastMessage" class="toast" :class="store.toastTone">
      {{ store.toastMessage }}
    </div>

    <!-- 开始与创角界面 -->
    <StartAndCreate v-if="!store.save" />

    <!-- 主游戏界面 -->
    <div v-else class="game-shell">
      <header class="topbar card">
        <div class="brand">
          <span class="calligraphy logo">仙途</span>
          <span class="chip gold">{{ formatRealmLabel(store.save.character.realm) }}</span>
          <span class="loc-text">{{ store.save.locationName }}</span>
        </div>

        <nav class="nav-tabs">
          <button class="tab-btn" :class="{ active: store.activePanel === 'story' }" @click="store.activePanel = 'story'">📜 剧情</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'map' }" @click="store.activePanel = 'map'">🗺️ 世界地图</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'sect' }" @click="store.activePanel = 'sect'">🏛️ 宗门</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'combat', alert: !!store.save.combat?.active }" @click="store.activePanel = 'combat'">
            ⚔️ 斗法{{ store.save.combat?.active ? '·激战' : '' }}
          </button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'market' }" @click="store.activePanel = 'market'">🏮 坊市</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'auction' }" @click="store.activePanel = 'auction'">🔨 拍卖</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'crafting' }" @click="store.activePanel = 'crafting'">🔥 丹器</button>
          <button class="tab-btn" :class="{ active: store.activePanel === 'bag' }" @click="store.activePanel = 'bag'">🎒 人物背包</button>
        </nav>

        <div class="top-right">
          <button class="btn sm" @click="store.showSettings = true">API设置</button>
          <button class="btn sm" title="导出当前存档为 JSON 文件" @click="store.exportSaveById()">导出</button>
          <button class="btn sm" @click="store.applyTheme(store.theme === 'dark' ? 'light' : 'dark')">
            {{ store.theme === 'dark' ? '浅色' : '暗色' }}
          </button>
          <button class="btn sm" @click="store.returnToTitle()">换档</button>
        </div>
      </header>

      <div class="main-body">
        <!-- 左侧常驻状态栏 -->
        <aside class="card sidebar">
          <div class="side-name">
            <strong>{{ store.save.character.name }}</strong>
            <span class="chip gold">{{ formatRealmLabel(store.save.character.realm) }}</span>
          </div>

          <div class="meter">
            <div class="m-lbl"><span>修为进度</span><strong>{{ store.save.character.realm.progress }}/{{ store.save.character.realm.nextNeed }}</strong></div>
            <div class="bar-track"><div class="bar-fill exp" :style="{ width: pct(store.save.character.realm.progress, store.save.character.realm.nextNeed) }"></div></div>
          </div>
          <div class="meter">
            <div class="m-lbl"><span>气血</span><strong>{{ store.save.character.hp }}/{{ store.save.character.maxHp }}</strong></div>
            <div class="bar-track"><div class="bar-fill hp" :style="{ width: pct(store.save.character.hp, store.save.character.maxHp) }"></div></div>
          </div>
          <div class="meter">
            <div class="m-lbl"><span>灵气</span><strong>{{ store.save.character.mp }}/{{ store.save.character.maxMp }}</strong></div>
            <div class="bar-track"><div class="bar-fill mp" :style="{ width: pct(store.save.character.mp, store.save.character.maxMp) }"></div></div>
          </div>

          <div class="side-stats">
            <div><span>灵石</span><strong class="gold">{{ store.save.character.spiritStones }}</strong></div>
            <div><span>贡献</span><strong class="gold">{{ store.save.character.sect?.contribution ?? 0 }}</strong></div>
            <div><span>声望</span><strong>{{ store.save.character.reputation }}</strong></div>
            <div><span>寿元</span><strong>{{ store.save.character.age }}/{{ store.save.character.maxAge }}</strong></div>
          </div>

          <div v-if="store.save.character.effects.length" class="effects-box">
            <span
              v-for="e in store.save.character.effects"
              :key="e.id"
              class="chip"
              :class="e.type === 'buff' ? 'success' : 'danger'"
              :title="e.desc"
            >
              {{ e.name }}({{ e.turnsLeft }})
            </span>
          </div>

          <div class="model-foot">
            <small>叙事引擎：{{ store.llmConfig.offlineMode ? '极速离线纪实' : store.llmConfig.model }}</small>
          </div>
        </aside>

        <!-- 主内容区 -->
        <main class="stage">
          <StoryPanel v-if="store.activePanel === 'story'" />
          <WorldMapPanel v-else-if="store.activePanel === 'map'" />
          <SectPanel v-else-if="store.activePanel === 'sect'" />
          <CombatPanel v-else-if="store.activePanel === 'combat'" />
          <MarketAuctionPanel v-else-if="store.activePanel === 'market' || store.activePanel === 'auction'" />
          <CraftingPanel v-else-if="store.activePanel === 'crafting'" />
          <CharacterBagPanel v-else-if="store.activePanel === 'bag'" />
        </main>
      </div>
    </div>

    <SettingsModal v-if="store.showSettings" @close="store.showSettings = false" />
  </div>
</template>

<script setup lang="ts">
import { onMounted } from 'vue';
import { formatRealmLabel } from '@/data/realms';
import { useGameStore } from '@/stores/gameStore';
import CharacterBagPanel from './components/CharacterBagPanel.vue';
import CombatPanel from './components/CombatPanel.vue';
import CraftingPanel from './components/CraftingPanel.vue';
import MarketAuctionPanel from './components/MarketAuctionPanel.vue';
import SectPanel from './components/SectPanel.vue';
import SettingsModal from './components/SettingsModal.vue';
import StartAndCreate from './components/StartAndCreate.vue';
import StoryPanel from './components/StoryPanel.vue';
import WorldMapPanel from './components/WorldMapPanel.vue';

const store = useGameStore();
const pct = (a: number, b: number) => `${Math.max(0, Math.min(100, Math.round((a / Math.max(1, b)) * 100)))}%`;

onMounted(() => {
  void store.init();
});
</script>

<style scoped>
.app-root { min-height: 100%; }
.toast {
  position: fixed;
  top: 16px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 80;
  padding: 9px 18px;
  border-radius: 999px;
  font-size: 13px;
  border: 1px solid var(--border-strong);
  background: var(--solid-bg);
  color: var(--text);
  box-shadow: 0 12px 32px rgba(0, 0, 0, 0.45);
}
.toast.success { border-color: var(--success); color: var(--success); }
.toast.danger { border-color: var(--danger); color: var(--danger); }

.game-shell {
  max-width: 1320px;
  margin: 0 auto;
  padding: 12px 14px 28px;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.topbar {
  padding: 10px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
}
.brand { display: flex; align-items: center; gap: 8px; }
.logo { font-size: 26px; color: var(--gold); letter-spacing: 0.14em; }
.loc-text { font-size: 13px; color: var(--text-2); }
.nav-tabs { display: flex; flex-wrap: wrap; gap: 6px; }
.tab-btn {
  padding: 6px 11px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  font-size: 13px;
  cursor: pointer;
  transition: all 0.15s;
}
.tab-btn:hover { border-color: var(--gold); }
.tab-btn.active { border-color: var(--gold); background: rgba(var(--gold-rgb), 0.18); color: var(--gold); font-weight: 600; }
.tab-btn.alert { border-color: var(--danger); color: var(--danger); }
.top-right { display: flex; gap: 6px; }

.main-body {
  display: grid;
  grid-template-columns: 235px 1fr;
  gap: 14px;
  align-items: start;
}
@media (max-width: 960px) {
  .main-body { grid-template-columns: 1fr; }
}
.sidebar {
  padding: 14px;
  display: flex;
  flex-direction: column;
  gap: 11px;
  position: sticky;
  top: 12px;
}
@media (max-width: 960px) { .sidebar { position: static; } }
.side-name { display: flex; justify-content: space-between; align-items: center; gap: 6px; }
.side-name strong { font-size: 16px; color: var(--gold); }
.meter { display: flex; flex-direction: column; gap: 4px; }
.m-lbl { display: flex; justify-content: space-between; font-size: 12px; color: var(--text-2); }
.side-stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; padding: 9px; border-radius: 8px; background: var(--bg-inset); font-size: 12px; }
.side-stats div { display: flex; flex-direction: column; gap: 2px; }
.side-stats span { color: var(--text-3); }
.gold { color: var(--gold); }
.effects-box { display: flex; flex-wrap: wrap; gap: 5px; }
.model-foot { border-top: 1px solid var(--divider); padding-top: 8px; color: var(--text-3); font-size: 11px; word-break: break-all; }
.stage { min-width: 0; }
</style>
