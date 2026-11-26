<template>
  <div class="start-wrap">
    <header class="hero">
      <div class="hero-top">
        <span class="chip gold">引擎驱动 · 零复读 · 零卡死</span>
        <div class="hero-actions">
          <button class="btn sm" @click="store.applyTheme(store.theme === 'dark' ? 'light' : 'dark')">
            {{ store.theme === 'dark' ? '宣纸浅色' : '夜山暗色' }}
          </button>
          <button class="btn sm primary" @click="store.showSettings = true">模型与 API 设置</button>
        </div>
      </div>
      <h1 class="calligraphy title">仙途 · 重铸版</h1>
      <p class="subtitle">确定性修仙引擎 + 剧情导演 + 纯正文流式 AI 叙事 · 兼容本地 8B 与云端大模型</p>
    </header>

    <div class="grid-two">
      <!-- 左侧：已有存档 -->
      <section class="card panel">
        <div class="panel-head">
          <h2>续前世因缘（{{ store.storageMode === 'local' ? '浏览器本地存档' : '服务端存档' }}）</h2>
          <div class="head-btns">
            <button class="btn sm" @click="triggerImport">导入</button>
            <button class="btn sm" @click="store.refreshSaves()">刷新</button>
            <input ref="fileInput" type="file" accept=".json,application/json" style="display: none" @change="onImportFile" />
          </div>
        </div>
        <div v-if="store.storageMode === 'local'" class="storage-tip">
          存档自动保存在当前浏览器本地（IndexedDB），支持随时导出 JSON 备份或跨设备导入。
        </div>
        <div v-if="store.savesList.length === 0" class="empty-box">
          暂无存档，请在右侧创建新道友踏入仙途。
        </div>
        <div v-else class="save-list">
          <div v-for="s in store.savesList" :key="s.id" class="save-item">
            <div class="save-main" @click="store.openSave(s.id)">
              <div class="save-row">
                <strong>{{ s.name }}</strong>
                <span class="chip gold">{{ s.realm }}</span>
              </div>
              <div class="save-meta">
                <span>{{ s.location }}</span>
                <span>第 {{ s.turn_count }} 回合</span>
                <span>{{ formatTime(s.updated_at) }}</span>
              </div>
            </div>
            <div class="save-ops">
              <button class="btn sm" title="导出 JSON 备份" @click="store.exportSaveById(s.id)">导出</button>
              <button class="btn sm danger" title="删除存档" @click="confirmDelete(s.id, s.name)">删除</button>
            </div>
          </div>
        </div>
      </section>

      <!-- 右侧：创建角色 -->
      <section class="card panel">
        <div class="panel-head">
          <h2>重塑道胎 · 开创新存档</h2>
          <button class="btn sm" @click="randomize">随机掷骰</button>
        </div>

        <div class="form-grid">
          <div class="field">
            <label>道号 / 姓名</label>
            <input v-model="form.name" class="input" maxlength="12" placeholder="输入道号，如林清瑶" />
          </div>
          <div class="field">
            <label>性别</label>
            <div class="seg">
              <button type="button" :class="{ active: form.gender === '男' }" @click="form.gender = '男'">男修</button>
              <button type="button" :class="{ active: form.gender === '女' }" @click="form.gender = '女'">女修</button>
            </div>
          </div>
        </div>

        <div class="field">
          <label>出身背景</label>
          <div class="option-grid">
            <button
              v-for="o in ORIGINS"
              :key="o.id"
              type="button"
              class="opt-card"
              :class="{ selected: form.originId === o.id }"
              @click="form.originId = o.id"
            >
              <strong>{{ o.name }}</strong>
              <small>{{ o.desc }}</small>
            </button>
          </div>
        </div>

        <div class="field">
          <label>先天灵根</label>
          <div class="option-grid">
            <button
              v-for="r in SPIRIT_ROOTS"
              :key="r.id"
              type="button"
              class="opt-card"
              :class="{ selected: form.spiritRootId === r.id }"
              @click="form.spiritRootId = r.id"
            >
              <strong>{{ r.name }}</strong>
              <small>{{ r.desc }}</small>
            </button>
          </div>
        </div>

        <div class="field">
          <label>先天道韵天赋（最多选 2 项）</label>
          <div class="talent-grid">
            <button
              v-for="t in TALENTS"
              :key="t.id"
              type="button"
              class="talent-pill"
              :class="{ selected: form.talentIds.includes(t.id) }"
              @click="toggleTalent(t.id)"
            >
              <span>{{ t.name }}</span>
              <small>{{ t.desc }}</small>
            </button>
          </div>
        </div>

        <div class="field">
          <div class="six-head">
            <label>先天六司加点（剩余点数：<strong class="gold-num">{{ pointsLeft }}</strong>）</label>
            <button type="button" class="btn sm" @click="resetPoints">重置</button>
          </div>
          <div class="six-grid">
            <div v-for="k in SIX_KEYS" :key="k" class="six-row">
              <span>{{ k }}</span>
              <div class="stepper">
                <button type="button" :disabled="form.innate[k] <= 3" @click="form.innate[k] -= 1">-</button>
                <strong>{{ form.innate[k] }}</strong>
                <button type="button" :disabled="pointsLeft <= 0 || form.innate[k] >= 10" @click="form.innate[k] += 1">+</button>
              </div>
            </div>
          </div>
        </div>

        <div class="submit-row">
          <button class="btn seal lg" @click="submitCreate">踏入仙途 · 立即开始</button>
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref } from 'vue';
import { ORIGINS, SPIRIT_ROOTS, TALENTS } from '@/data/origins';
import { useGameStore } from '@/stores/gameStore';
import type { SixSi, SixSiKey } from '@/types/game';

const store = useGameStore();
const fileInput = ref<HTMLInputElement | null>(null);
const SIX_KEYS: SixSiKey[] = ['根骨', '灵性', '悟性', '气运', '魅力', '心性'];
const TOTAL_POINTS = 38;

const form = reactive({
  name: '林清瑶',
  gender: '女' as '男' | '女',
  originId: ORIGINS[0].id,
  spiritRootId: SPIRIT_ROOTS[0].id,
  talentIds: ['t_alch', 't_luck'] as string[],
  innate: { 根骨: 6, 灵性: 7, 悟性: 7, 气运: 7, 魅力: 5, 心性: 6 } as SixSi,
});

const pointsLeft = computed(() => {
  const used = SIX_KEYS.reduce((s, k) => s + form.innate[k], 0);
  return TOTAL_POINTS - used;
});

function toggleTalent(id: string) {
  const idx = form.talentIds.indexOf(id);
  if (idx >= 0) {
    form.talentIds.splice(idx, 1);
  } else if (form.talentIds.length < 2) {
    form.talentIds.push(id);
  } else {
    form.talentIds.shift();
    form.talentIds.push(id);
  }
}

function resetPoints() {
  form.innate = { 根骨: 6, 灵性: 6, 悟性: 6, 气运: 6, 魅力: 6, 心性: 6 };
}

function randomize() {
  const names = ['林清瑶', '顾长风', '苏墨白', '沈青禾', '叶知秋', '秦洛川', '白灵犀'];
  form.name = names[Math.floor(Math.random() * names.length)];
  form.gender = Math.random() > 0.5 ? '男' : '女';
  form.originId = ORIGINS[Math.floor(Math.random() * ORIGINS.length)].id;
  form.spiritRootId = SPIRIT_ROOTS[Math.floor(Math.random() * SPIRIT_ROOTS.length)].id;
  const shuffledT = [...TALENTS].sort(() => Math.random() - 0.5);
  form.talentIds = [shuffledT[0].id, shuffledT[1].id];
  const base: SixSi = { 根骨: 4, 灵性: 4, 悟性: 4, 气运: 4, 魅力: 4, 心性: 4 };
  let left = TOTAL_POINTS - 24;
  while (left > 0) {
    const k = SIX_KEYS[Math.floor(Math.random() * SIX_KEYS.length)];
    if (base[k] < 10) {
      base[k] += 1;
      left -= 1;
    }
  }
  form.innate = base;
}

function formatTime(ts: number) {
  if (!ts) return '';
  return new Date(ts * 1000).toLocaleString('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function confirmDelete(id: string, name: string) {
  if (window.confirm(`确定删除存档【${name}】吗？`)) {
    void store.removeSave(id);
  }
}

function triggerImport() {
  fileInput.value?.click();
}

async function onImportFile(ev: Event) {
  const input = ev.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  const text = await file.text();
  await store.importSaveFromText(text);
}

async function submitCreate() {
  await store.startNewGame({
    name: form.name.trim() || '林清瑶',
    gender: form.gender,
    originId: form.originId,
    spiritRootId: form.spiritRootId,
    talentIds: [...form.talentIds],
    innate: { ...form.innate },
  });
}
</script>

<style scoped>
.start-wrap {
  max-width: 1180px;
  margin: 0 auto;
  padding: 20px 18px 40px;
}
.hero {
  text-align: center;
  margin-bottom: 22px;
}
.hero-top {
  display: flex;
  justify-content: space-between;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 10px;
}
.hero-actions {
  display: flex;
  gap: 8px;
}
.title {
  margin: 6px 0 4px;
  font-size: clamp(34px, 5vw, 52px);
  font-weight: 400;
  letter-spacing: 0.22em;
  color: var(--gold);
}
.subtitle {
  margin: 0;
  color: var(--text-2);
  font-size: 14px;
}
.grid-two {
  display: grid;
  grid-template-columns: 340px 1fr;
  gap: 18px;
  align-items: start;
}
@media (max-width: 900px) {
  .grid-two { grid-template-columns: 1fr; }
}
.panel {
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.panel-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  border-bottom: 1px solid var(--divider);
  padding-bottom: 10px;
}
.panel-head h2 {
  margin: 0;
  font-size: 16px;
  color: var(--gold);
  letter-spacing: 0.08em;
}
.head-btns {
  display: flex;
  gap: 6px;
}
.storage-tip {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px dashed var(--border-strong);
  background: var(--bg-inset);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.5;
}
.save-ops {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.empty-box {
  padding: 26px 12px;
  text-align: center;
  color: var(--text-3);
  font-size: 13px;
}
.save-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.save-item {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 12px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  transition: border-color 0.16s;
}
.save-item:hover {
  border-color: var(--gold);
}
.save-main {
  flex: 1;
  cursor: pointer;
}
.save-row {
  display: flex;
  align-items: center;
  gap: 8px;
  margin-bottom: 4px;
}
.save-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 12px;
  color: var(--text-3);
}
.form-grid {
  display: grid;
  grid-template-columns: 1fr 180px;
  gap: 12px;
}
@media (max-width: 600px) {
  .form-grid { grid-template-columns: 1fr; }
}
.field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.field > label, .six-head label {
  font-size: 13px;
  color: var(--text-2);
}
.input {
  padding: 9px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  background: var(--bg-inset);
  font-size: 14px;
  outline: none;
}
.input:focus { border-color: var(--gold); }
.seg {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 6px;
}
.seg button {
  padding: 9px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  cursor: pointer;
}
.seg button.active {
  border-color: var(--gold);
  background: rgba(var(--gold-rgb), 0.18);
  color: var(--gold);
  font-weight: 600;
}
.option-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}
@media (max-width: 600px) {
  .option-grid { grid-template-columns: 1fr; }
}
.opt-card {
  text-align: left;
  padding: 10px 12px;
  border-radius: 9px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.opt-card small { color: var(--text-3); font-size: 12px; line-height: 1.45; }
.opt-card.selected {
  border-color: var(--gold);
  background: rgba(var(--gold-rgb), 0.14);
}
.talent-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
@media (max-width: 700px) {
  .talent-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.talent-pill {
  text-align: left;
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.talent-pill span { font-size: 13px; font-weight: 600; }
.talent-pill small { font-size: 11px; color: var(--text-3); }
.talent-pill.selected {
  border-color: var(--accent);
  background: rgba(var(--accent-rgb), 0.16);
}
.six-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.gold-num { color: var(--gold); }
.six-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
}
@media (max-width: 600px) {
  .six-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
.six-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 7px 10px;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--bg-inset);
  font-size: 13px;
}
.stepper {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}
.stepper button {
  width: 24px;
  height: 24px;
  border-radius: 6px;
  border: 1px solid var(--border-strong);
  background: var(--bg-card-2);
  cursor: pointer;
}
.stepper button:disabled { opacity: 0.35; cursor: not-allowed; }
.submit-row {
  display: flex;
  justify-content: flex-end;
  padding-top: 4px;
}
.btn.lg {
  padding: 11px 26px;
  font-size: 15px;
  letter-spacing: 0.12em;
}
</style>
