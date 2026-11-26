<template>
  <div class="map-wrap">
    <div class="map-head">
      <div>
        <h2>修仙大世界舆图</h2>
        <p class="sub">当前身处：<strong class="gold">{{ currentNode.name }}</strong>（{{ currentNode.region }} · 灵气 {{ currentNode.auraDensity }}）</p>
      </div>
      <div class="legend">
        <span class="chip gold">● 当前位置</span>
        <span class="chip info">○ 可直达</span>
        <span class="chip">危险：安全 / 低危 / 中危 / 高危 / 绝地</span>
      </div>
    </div>

    <div class="map-layout">
      <div class="card svg-box">
        <svg viewBox="0 0 980 580" class="world-svg">
          <defs>
            <radialGradient id="auraGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="rgba(212,184,120,0.45)" />
              <stop offset="100%" stop-color="rgba(212,184,120,0)" />
            </radialGradient>
          </defs>
          <!-- 大洲水印 -->
          <text x="115" y="85" class="region-watermark">青冥洲</text>
          <text x="480" y="560" class="region-watermark">金戈洲</text>
          <text x="720" y="380" class="region-watermark">天南海域</text>
          <text x="690" y="65" class="region-watermark">极北/禁地</text>

          <!-- 连线 -->
          <line
            v-for="edge in edges"
            :key="edge.key"
            :x1="edge.x1"
            :y1="edge.y1"
            :x2="edge.x2"
            :y2="edge.y2"
            class="map-edge"
            :class="{ reachable: edge.reachable }"
          />

          <!-- 地点节点 -->
          <g
            v-for="node in WORLD_NODES"
            :key="node.id"
            class="map-node"
            :class="{
              current: node.id === currentNode.id,
              selected: node.id === selectedId,
              adjacent: isAdjacent(node.id),
            }"
            @click="selectedId = node.id"
          >
            <circle v-if="node.id === currentNode.id" :cx="node.x" :cy="node.y" r="30" fill="url(#auraGlow)" />
            <circle :cx="node.x" :cy="node.y" :r="node.id === currentNode.id ? 14 : 11" class="node-dot" :data-danger="node.dangerLevel" />
            <text :x="node.x" :y="node.y - 18" text-anchor="middle" class="node-name">{{ node.name.split('·')[0] }}</text>
            <text :x="node.x" :y="node.y + 26" text-anchor="middle" class="node-sub">灵气{{ node.auraDensity }} · {{ node.dangerLevel }}</text>
          </g>
        </svg>
      </div>

      <aside class="card inspector">
        <div class="insp-top">
          <span class="chip gold">{{ selectedNode.region }}</span>
          <span class="chip" :class="dangerTone(selectedNode.dangerLevel)">{{ selectedNode.dangerLevel }}</span>
        </div>
        <h3>{{ selectedNode.name }}</h3>
        <p class="insp-desc">{{ selectedNode.desc }}</p>

        <div class="insp-meta">
          <div><span>灵气浓度</span><strong>{{ selectedNode.auraDensity }}</strong></div>
          <div><span>推荐境界</span><strong>{{ realmName(selectedNode.minRealmRank) }}及以上</strong></div>
          <div><span>预计耗时</span><strong>{{ travelHours(selectedNode.id) }} 时辰</strong></div>
        </div>

        <div class="feat-list">
          <span v-for="f in selectedNode.features" :key="f" class="chip info">{{ featureLabel(f) }}</span>
        </div>

        <div v-if="npcsAtSelected.length" class="npc-box">
          <div class="npc-label">此地人物</div>
          <div v-for="n in npcsAtSelected" :key="n.id" class="npc-row">
            <strong>{{ n.name }}</strong>
            <span>{{ n.title }}（{{ n.realmLabel }}）</span>
          </div>
        </div>

        <div class="insp-actions">
          <button
            v-if="selectedNode.id !== currentNode.id"
            class="btn seal full"
            :disabled="store.isNarrating || !!store.save?.combat?.active"
            @click="store.travelTo(selectedNode.id)"
          >
            启程前往【{{ selectedNode.name }}】
          </button>
          <button v-else class="btn primary full" @click="store.activePanel = 'story'">
            已身处此地 · 返回主剧情
          </button>
        </div>
      </aside>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { getRealmDef } from '@/data/realms';
import { getWorldNode, WORLD_NODES } from '@/data/world';
import { useGameStore } from '@/stores/gameStore';

const store = useGameStore();
const currentNode = computed(() => getWorldNode(store.save?.locationId || 'qingming_gate'));
const selectedId = ref(currentNode.value.id);

watch(() => store.save?.locationId, (id) => {
  if (id) selectedId.value = id;
});

const selectedNode = computed(() => getWorldNode(selectedId.value));
const isAdjacent = (id: string) => currentNode.value.connections.includes(id);

const edges = computed(() => {
  const seen = new Set<string>();
  const list: Array<{ key: string; x1: number; y1: number; x2: number; y2: number; reachable: boolean }> = [];
  for (const a of WORLD_NODES) {
    for (const bid of a.connections) {
      const key = [a.id, bid].sort().join('--');
      if (seen.has(key)) continue;
      seen.add(key);
      const b = getWorldNode(bid);
      const reachable = a.id === currentNode.value.id || b.id === currentNode.value.id;
      list.push({ key, x1: a.x, y1: a.y, x2: b.x, y2: b.y, reachable });
    }
  }
  return list;
});

const npcsAtSelected = computed(() => {
  if (!store.save) return [];
  return Object.values(store.save.npcs).filter((n) => n.locationId === selectedNode.value.id);
});

const realmName = (rank: number) => getRealmDef(rank).name;

function travelHours(targetId: string) {
  if (targetId === currentNode.value.id) return 0;
  const dest = getWorldNode(targetId);
  return Math.max(1, Math.round(Math.hypot(dest.x - currentNode.value.x, dest.y - currentNode.value.y) / 75));
}

function featureLabel(f: string) {
  const map: Record<string, string> = {
    sect: '宗门驻地',
    market: '修仙坊市',
    auction: '百宝拍卖行',
    alchemy: '炼丹地火',
    forging: '炼器器堂',
    explore: '历练采药',
    secret: '高阶秘境',
    blackmarket: '法外鬼市',
  };
  return map[f] || f;
}

function dangerTone(d: string) {
  if (d === '安全') return 'success';
  if (d === '高危' || d === '绝地') return 'danger';
  return 'info';
}
</script>

<style scoped>
.map-wrap { display: flex; flex-direction: column; gap: 14px; }
.map-head { display: flex; justify-content: space-between; align-items: flex-end; flex-wrap: wrap; gap: 10px; }
.map-head h2 { margin: 0; color: var(--gold); font-size: 18px; }
.sub { margin: 4px 0 0; font-size: 13px; color: var(--text-2); }
.gold { color: var(--gold); }
.legend { display: flex; flex-wrap: wrap; gap: 6px; }
.map-layout { display: grid; grid-template-columns: 1fr 310px; gap: 14px; align-items: start; }
@media (max-width: 960px) { .map-layout { grid-template-columns: 1fr; } }
.svg-box { padding: 10px; overflow: hidden; }
.world-svg { width: 100%; height: auto; display: block; border-radius: 8px; background: radial-gradient(circle at 45% 40%, rgba(45, 70, 120, 0.22), rgba(8, 12, 24, 0.55)); }
.region-watermark { fill: rgba(212, 184, 120, 0.14); font-size: 32px; font-family: var(--font-calligraphy); letter-spacing: 0.2em; pointer-events: none; }
.map-edge { stroke: rgba(212, 184, 120, 0.2); stroke-width: 2; stroke-dasharray: 5 5; }
.map-edge.reachable { stroke: rgba(157, 184, 255, 0.7); stroke-width: 2.6; stroke-dasharray: none; }
.map-node { cursor: pointer; }
.node-dot { fill: #2b3a58; stroke: var(--gold); stroke-width: 2; transition: all 0.2s; }
.node-dot[data-danger='安全'] { fill: #1f5f4e; }
.node-dot[data-danger='低危'] { fill: #2c4a75; }
.node-dot[data-danger='中危'] { fill: #7c5922; }
.node-dot[data-danger='高危'], .node-dot[data-danger='绝地'] { fill: #7f2424; }
.map-node.adjacent .node-dot { stroke: var(--accent); stroke-width: 2.6; }
.map-node.selected .node-dot { stroke: #fff; stroke-width: 3; }
.map-node.current .node-dot { fill: var(--gold); stroke: #fff; stroke-width: 3; }
.node-name { fill: var(--text); font-size: 13px; font-weight: 600; pointer-events: none; }
.node-sub { fill: var(--text-3); font-size: 11px; pointer-events: none; }
.inspector { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.insp-top { display: flex; justify-content: space-between; gap: 6px; }
.inspector h3 { margin: 0; font-size: 17px; color: var(--gold); }
.insp-desc { margin: 0; font-size: 13px; line-height: 1.65; color: var(--text-2); }
.insp-meta { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; padding: 10px; border-radius: 8px; background: var(--bg-inset); font-size: 12px; }
.insp-meta div { display: flex; flex-direction: column; gap: 2px; }
.insp-meta span { color: var(--text-3); }
.insp-meta strong { color: var(--text); }
.feat-list { display: flex; flex-wrap: wrap; gap: 6px; }
.npc-box { padding: 10px; border-radius: 8px; background: var(--bg-card-2); border: 1px solid var(--border); display: flex; flex-direction: column; gap: 6px; font-size: 12px; }
.npc-label { color: var(--gold); font-weight: 600; }
.npc-row { display: flex; justify-content: space-between; gap: 8px; color: var(--text-2); }
.full { width: 100%; }
</style>
