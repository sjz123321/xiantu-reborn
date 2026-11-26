<template>
  <div class="judge-card" :class="gradeClass">
    <div class="jc-head">
      <div class="jc-title-wrap">
        <span class="jc-seal">{{ card.type }}</span>
        <span v-if="card.note" class="jc-note">{{ card.note }}</span>
      </div>
      <span class="jc-badge">{{ card.grade }}</span>
    </div>
    <div class="jc-stats">
      <div class="jc-stat main">
        <span class="lbl">判定值</span>
        <strong class="val">{{ card.finalValue }}</strong>
      </div>
      <div class="jc-stat">
        <span class="lbl">难度({{ card.difficultyLabel }})</span>
        <strong class="val">{{ card.difficulty }}</strong>
      </div>
      <div class="jc-stat">
        <span class="lbl">基础</span>
        <span class="val">{{ card.baseValue }}</span>
      </div>
      <div class="jc-stat" :class="{ pos: card.lucky >= 0, neg: card.lucky < 0 }">
        <span class="lbl">幸运</span>
        <span class="val">{{ signed(card.lucky) }}</span>
      </div>
      <div v-if="card.environment !== 0" class="jc-stat">
        <span class="lbl">环境</span>
        <span class="val">{{ signed(card.environment) }}</span>
      </div>
      <div v-if="card.statusMod !== 0" class="jc-stat">
        <span class="lbl">状态</span>
        <span class="val">{{ signed(card.statusMod) }}</span>
      </div>
      <div v-if="card.extraBonus" class="jc-stat pos">
        <span class="lbl">{{ card.extraLabel || '加成' }}</span>
        <span class="val">{{ signed(card.extraBonus) }}</span>
      </div>
      <div v-if="card.damage !== undefined" class="jc-stat dmg">
        <span class="lbl">伤害</span>
        <strong class="val">{{ card.damage }}</strong>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import type { JudgementCard } from '@/types/game';

const props = defineProps<{ card: JudgementCard }>();

const signed = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

const gradeClass = computed(() => {
  switch (props.card.grade) {
    case '完美': return 'is-perfect';
    case '大成功': return 'is-great';
    case '成功': return 'is-success';
    case '大失败': return 'is-crit-fail';
    default: return 'is-fail';
  }
});
</script>

<style scoped>
.judge-card {
  border-radius: 10px;
  border: 1px solid var(--border-strong);
  background: linear-gradient(135deg, rgba(var(--gold-rgb), 0.08), rgba(var(--accent-rgb), 0.05));
  padding: 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.judge-card.is-perfect { border-color: #f59e0b; background: linear-gradient(135deg, rgba(245, 158, 11, 0.16), rgba(212, 184, 120, 0.08)); }
.judge-card.is-great { border-color: #34d399; background: linear-gradient(135deg, rgba(52, 211, 153, 0.14), rgba(157, 184, 255, 0.06)); }
.judge-card.is-success { border-color: rgba(110, 231, 183, 0.55); }
.judge-card.is-fail { border-color: rgba(248, 113, 113, 0.45); background: rgba(248, 113, 113, 0.07); }
.judge-card.is-crit-fail { border-color: #ef4444; background: rgba(239, 68, 68, 0.14); }

.jc-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.jc-title-wrap {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.jc-seal {
  padding: 2px 8px;
  border-radius: 4px;
  background: rgba(var(--gold-rgb), 0.18);
  border: 1px solid rgba(var(--gold-rgb), 0.45);
  color: var(--gold);
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.08em;
}
.jc-note {
  font-size: 13px;
  color: var(--text-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.jc-badge {
  padding: 2px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.08em;
  background: rgba(var(--gold-rgb), 0.18);
  color: var(--gold);
}
.is-perfect .jc-badge { background: rgba(245, 158, 11, 0.25); color: #fbbf24; }
.is-great .jc-badge, .is-success .jc-badge { background: rgba(110, 231, 183, 0.2); color: var(--success); }
.is-fail .jc-badge, .is-crit-fail .jc-badge { background: rgba(248, 113, 113, 0.22); color: var(--danger); }

.jc-stats {
  display: flex;
  flex-wrap: wrap;
  gap: 8px 14px;
  font-size: 12px;
}
.jc-stat {
  display: inline-flex;
  align-items: baseline;
  gap: 4px;
}
.jc-stat .lbl { color: var(--text-3); }
.jc-stat .val { color: var(--text); font-variant-numeric: tabular-nums; }
.jc-stat.main .val { color: var(--gold); font-size: 15px; }
.jc-stat.pos .val { color: var(--success); }
.jc-stat.neg .val { color: var(--danger); }
.jc-stat.dmg .val { color: #fb923c; }
</style>
