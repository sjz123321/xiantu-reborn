<template>
  <div v-if="save && turn" class="story-wrap">
    <!-- 卷目目标与回合印记 -->
    <div class="chapter-bar card">
      <div class="ch-left">
        <span class="chip gold">{{ save.director.chapterTitle }}</span>
        <span class="ch-goal">当前目标：{{ save.director.chapterGoal }}</span>
      </div>
      <div class="ch-right">
        <span class="turn-time">{{ turn.timeText }} · 第 {{ turn.turn }} 回合</span>
        <button
          v-if="save.snapshots.length > 0"
          class="btn sm"
          :disabled="store.isNarrating"
          @click="store.rollbackTo(save.snapshots.length - 1)"
        >
          回退上回合
        </button>
      </div>
    </div>

    <!-- 奇遇抉择高亮横幅 -->
    <div v-if="save.activeEncounter" class="card encounter-banner">
      <div class="eb-head">
        <span class="chip gold">⚡ {{ save.activeEncounter.category }}事件</span>
        <strong>{{ save.activeEncounter.title }}</strong>
      </div>
      <p>{{ save.activeEncounter.intro }}</p>
    </div>

    <!-- 主叙事页 -->
    <article class="card story-card">
      <div v-if="turn.playerInput" class="intent-row">
        <span class="seal-dot">我</span>
        <span class="intent-txt">{{ turn.playerInput }}</span>
        <span class="chip info">{{ turn.actionTag }}</span>
      </div>

      <!-- 每回合确定性判定卡片 -->
      <JudgementCardView v-if="turn.judgement" :card="turn.judgement" />

      <!-- 数值与事件变更标签 -->
      <div v-if="turn.deltas.length" class="delta-row">
        <span v-for="(d, i) in turn.deltas" :key="i" class="chip" :class="d.tone">{{ d.label }}</span>
      </div>

      <!-- 流式纯净修仙正文 -->
      <div class="prose">
        <div v-if="store.isNarrating" class="stream-head">
          <span class="pulse"></span>
          <span>天机流转中 · {{ displayText.length }} 字</span>
          <button class="btn sm" @click="store.abortNarration()">跳过润色</button>
        </div>
        <p v-for="(p, idx) in paragraphs" :key="idx">{{ p }}</p>
      </div>

      <!-- 引擎直驱的丰富行动选项（6~8条 + 奇遇分支 + 换一批/寻奇遇） -->
      <section v-if="turn.choices.length" class="choices-box">
        <div class="choices-head">
          <h3 class="calligraphy choices-title">{{ save.activeEncounter ? '奇遇抉择' : '何去何从' }}</h3>
          <div v-if="!save.activeEncounter" class="choice-tools">
            <button class="btn sm" :disabled="store.isNarrating" @click="store.refreshTurnChoices()">🎲 换一批思路</button>
            <button class="btn sm primary" :disabled="store.isNarrating" @click="store.seekEncounterNow()">✨ 寻觅奇遇</button>
          </div>
        </div>
        <div class="choice-grid">
          <button
            v-for="(c, idx) in turn.choices"
            :key="c.id"
            class="choice-btn"
            :class="{ encounter: c.kind === 'encounter_choice' }"
            :disabled="store.isNarrating"
            @click="store.performAction(c)"
          >
            <span class="choice-no">{{ NUMERALS[idx] || idx + 1 }}</span>
            <div class="choice-content">
              <div class="choice-top">
                <span class="chip" :class="c.kind === 'encounter_choice' ? 'danger' : 'gold'">{{ c.tag }}</span>
                <span class="choice-label">{{ c.label }}</span>
              </div>
              <small v-if="c.hint">{{ c.hint }}</small>
            </div>
          </button>
        </div>
      </section>
    </article>

    <!-- 自由输入栏 -->
    <form class="card composer" @submit.prevent="submitFreeText">
      <input
        v-model="freeText"
        class="free-input"
        :disabled="store.isNarrating"
        placeholder="输入任意自由行动（如：闭关七日 / 炼体淬骨 / 悟道参剑 / 前往黑水鬼市 / 切磋 / 拔剑迎战）..."
      />
      <button type="submit" class="btn seal" :disabled="store.isNarrating || !freeText.trim()">
        {{ store.isNarrating ? '推演中...' : '落笔行动' }}
      </button>
    </form>

    <!-- 近期纪实历史折叠条 -->
    <details class="card history-box">
      <summary>近期前情纪要（{{ save.director.recentFacts.length }} 条）</summary>
      <ol>
        <li v-for="(f, i) in save.director.recentFacts" :key="i">{{ f }}</li>
      </ol>
    </details>
  </div>
</template>

<script setup lang="ts">
import { computed, ref } from 'vue';
import { useGameStore } from '@/stores/gameStore';
import JudgementCardView from './JudgementCardView.vue';

const store = useGameStore();
const NUMERALS = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌'];
const freeText = ref('');

const save = computed(() => store.save);
const turn = computed(() => store.currentTurn);

const displayText = computed(() => {
  if (store.isNarrating) {
    return store.streamingText || turn.value?.engineFact || '天道推演中...';
  }
  return turn.value?.narrative || turn.value?.engineFact || '';
});

const paragraphs = computed(() =>
  displayText.value.split(/\n+/).map((p) => p.trim()).filter(Boolean),
);

async function submitFreeText() {
  const txt = freeText.value.trim();
  if (!txt || store.isNarrating) return;
  freeText.value = '';
  await store.performAction(txt);
}
</script>

<style scoped>
.story-wrap { display: flex; flex-direction: column; gap: 12px; }
.chapter-bar { padding: 10px 14px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; }
.ch-left, .ch-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ch-goal { font-size: 13px; color: var(--text-2); }
.turn-time { font-size: 12px; color: var(--text-3); }
.encounter-banner {
  padding: 13px 16px;
  border-color: var(--gold);
  background: linear-gradient(135deg, rgba(var(--gold-rgb), 0.16), rgba(192, 57, 43, 0.1));
  display: flex;
  flex-direction: column;
  gap: 6px;
}
.eb-head { display: flex; align-items: center; gap: 8px; font-size: 15px; color: var(--gold); }
.encounter-banner p { margin: 0; font-size: 13px; line-height: 1.65; color: var(--text); }
.story-card { padding: 18px 20px; display: flex; flex-direction: column; gap: 14px; }
.intent-row { display: flex; align-items: center; gap: 8px; padding: 8px 11px; border-radius: 8px; background: var(--bg-inset); }
.seal-dot { width: 22px; height: 22px; border-radius: 5px; background: var(--seal); color: var(--seal-text); font-size: 12px; display: inline-flex; align-items: center; justify-content: center; flex-shrink: 0; }
.intent-txt { flex: 1; font-size: 14px; color: var(--text-2); }
.delta-row { display: flex; flex-wrap: wrap; gap: 6px; }
.prose { font-family: var(--font-serif); font-size: 16.5px; line-height: 1.98; letter-spacing: 0.03em; color: var(--text); }
.prose p { margin: 0 0 12px; text-indent: 2em; }
.prose p:last-child { margin-bottom: 0; }
.stream-head { display: flex; align-items: center; gap: 8px; font-family: var(--font-sans); font-size: 12px; color: var(--gold); margin-bottom: 10px; }
.pulse { width: 8px; height: 8px; border-radius: 50%; background: var(--gold); animation: blink 1.2s infinite; }
@keyframes blink { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }
.choices-box { margin-top: 4px; }
.choices-head { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-bottom: 10px; }
.choices-title { margin: 0; font-size: 21px; font-weight: 400; color: var(--gold); letter-spacing: 0.28em; }
.choice-tools { display: flex; gap: 6px; }
.choice-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 9px; }
@media (max-width: 720px) { .choice-grid { grid-template-columns: 1fr; } }
.choice-btn:last-child:nth-child(odd) { grid-column: 1 / -1; }
.choice-btn {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  text-align: left;
  padding: 11px 13px;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--bg-card-2);
  cursor: pointer;
  transition: all 0.16s ease;
}
.choice-btn.encounter {
  border-color: rgba(var(--gold-rgb), 0.52);
  background: rgba(var(--gold-rgb), 0.09);
}
.choice-btn:hover:not(:disabled) { border-color: var(--gold); background: var(--bg-hover); transform: translateY(-1px); }
.choice-btn:disabled { opacity: 0.5; cursor: not-allowed; }
.choice-no {
  width: 26px;
  height: 26px;
  border-radius: 5px;
  border: 1px solid rgba(var(--gold-rgb), 0.55);
  color: var(--gold);
  font-family: var(--font-calligraphy);
  font-size: 16px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.choice-content { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.choice-top { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.choice-label { font-size: 14px; color: var(--text); line-height: 1.45; }
.choice-content small { font-size: 12px; color: var(--text-3); }
.composer { padding: 10px 12px; display: flex; gap: 10px; align-items: center; }
.free-input {
  flex: 1;
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  background: var(--bg-inset);
  font-size: 14px;
  outline: none;
}
.free-input:focus { border-color: var(--gold); }
.history-box { padding: 10px 14px; font-size: 13px; color: var(--text-2); }
.history-box summary { cursor: pointer; color: var(--gold); }
.history-box ol { margin: 8px 0 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
</style>
