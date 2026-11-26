<template>
  <div class="combat-wrap">
    <div v-if="!combat || !combat.active" class="card idle-box">
      <h3>当前并无战事</h3>
      <p>你可在此地主动巡猎妖兽或邀修士切磋斗法，以战养道、夺取妖丹与灵石。</p>
      <div class="idle-actions">
        <button class="btn seal" :disabled="store.isNarrating" @click="store.triggerQuickCombat()">巡猎强敌 · 立即开战</button>
        <button class="btn" @click="store.activePanel = 'story'">返回主剧情</button>
      </div>
    </div>

    <template v-else>
      <div class="arena-grid">
        <!-- 敌方状态卡 -->
        <section class="card fighter enemy">
          <div class="f-head">
            <div>
              <h3>{{ combat.enemy.name }}</h3>
              <span class="sub">{{ combat.enemy.title }} · {{ combat.enemy.realmLabel }}</span>
            </div>
            <span class="chip danger">第 {{ combat.round }} 回合</span>
          </div>
          <div class="stat-bar">
            <div class="bar-label"><span>敌方气血</span><strong>{{ combat.enemy.hp }} / {{ combat.enemy.maxHp }}</strong></div>
            <div class="bar-track"><div class="bar-fill hp" :style="{ width: pct(combat.enemy.hp, combat.enemy.maxHp) }"></div></div>
          </div>
          <div class="f-tags">
            <span class="chip">攻 {{ combat.enemy.attack }}</span>
            <span class="chip">防 {{ combat.enemy.defense }}</span>
            <span v-if="combat.enemy.shield > 0" class="chip info">护盾 {{ combat.enemy.shield }}</span>
            <span v-if="(combat.enemy.burnTurns || 0) > 0" class="chip danger">🔥 灼烧({{ combat.enemy.burnTurns }})</span>
            <span v-if="(combat.enemy.armorBrokenTurns || 0) > 0" class="chip gold">💔 破甲({{ combat.enemy.armorBrokenTurns }})</span>
            <span v-if="combat.enemy.stunned" class="chip success">💫 眩晕</span>
          </div>
          <div class="intent-box">
            <strong>下回合敌方意图：</strong>{{ combat.enemy.intentText }}
          </div>
        </section>

        <!-- 玩家状态卡 -->
        <section class="card fighter player" v-if="char">
          <div class="f-head">
            <div>
              <h3>{{ char.name }}</h3>
              <span class="sub">{{ formatRealmLabel(char.realm) }} · 攻 {{ atkPower }} / 防 {{ defPower }}</span>
            </div>
            <span v-if="combat.playerShield > 0" class="chip info">护体灵盾 {{ combat.playerShield }}</span>
          </div>
          <div class="stat-bar">
            <div class="bar-label"><span>气血</span><strong>{{ char.hp }} / {{ char.maxHp }}</strong></div>
            <div class="bar-track"><div class="bar-fill hp" :style="{ width: pct(char.hp, char.maxHp) }"></div></div>
          </div>
          <div class="stat-bar">
            <div class="bar-label"><span>灵气</span><strong>{{ char.mp }} / {{ char.maxMp }}</strong></div>
            <div class="bar-track"><div class="bar-fill mp" :style="{ width: pct(char.mp, char.maxMp) }"></div></div>
          </div>

          <div class="combat-actions">
            <button class="btn primary" :disabled="store.isNarrating" @click="store.doCombatAction({ kind: 'attack' })">
              ⚔️ 普攻出招
            </button>
            <button
              class="btn seal"
              :disabled="store.isNarrating || char.mp < skillMpCost"
              @click="store.doCombatAction({ kind: 'skill' })"
            >
              ✨ {{ activeSkillName }}{{ skillEffectBadge }}（灵 {{ skillMpCost }}）
            </button>
            <button class="btn" :disabled="store.isNarrating" @click="store.doCombatAction({ kind: 'defend' })">
              🛡️ 防御调息（+盾+灵）
            </button>
            <button
              v-for="tal in ownedTalismans"
              :key="tal.itemId"
              class="btn"
              :disabled="store.isNarrating"
              @click="store.doCombatAction({ kind: 'talisman', itemId: tal.itemId })"
            >
              ⚡ {{ tal.name }}（余 {{ tal.count }}）
            </button>
            <button
              class="btn"
              :disabled="store.isNarrating || healPills.length === 0"
              @click="useBestPill"
            >
              💊 战中服丹（余 {{ healPills.reduce((s, i) => s + i.count, 0) }}）
            </button>
            <button class="btn danger" :disabled="store.isNarrating" @click="store.doCombatAction({ kind: 'flee' })">
              💨 身法撤退
            </button>
          </div>
        </section>
      </div>

      <!-- 最新判定与 AI 战况叙事 -->
      <section v-if="store.currentTurn" class="card battle-prose">
        <JudgementCardView v-if="store.currentTurn.judgement" :card="store.currentTurn.judgement" />
        <div class="prose-body">
          <div v-if="store.isNarrating" class="stream-badge">
            <span>⚔️ 战况推演中...</span>
            <button class="btn sm" @click="store.abortNarration()">跳过润色</button>
          </div>
          <p v-for="(para, i) in proseParagraphs" :key="i">{{ para }}</p>
        </div>
      </section>

      <!-- 战报时间线 -->
      <section class="card log-box">
        <h4>回合战报</h4>
        <div class="log-list">
          <div v-for="(entry, idx) in reversedLogs" :key="idx" class="log-row" :class="entry.actor">
            <span class="round-tag">R{{ entry.round }}</span>
            <span>{{ entry.summary }}</span>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed } from 'vue';
import { getItemDef } from '@/data/items';
import { formatRealmLabel } from '@/data/realms';
import { getPlayerAttackPower, getPlayerDefensePower } from '@/engine/stateUtils';
import { useGameStore } from '@/stores/gameStore';
import JudgementCardView from './JudgementCardView.vue';

const store = useGameStore();
const combat = computed(() => store.save?.combat || null);
const char = computed(() => store.save?.character || null);

const atkPower = computed(() => (char.value ? getPlayerAttackPower(char.value) : 0));
const defPower = computed(() => (char.value ? getPlayerDefensePower(char.value) : 0));

const activeTech = computed(() => (char.value?.activeTechniqueId ? getItemDef(char.value.activeTechniqueId) : undefined));
const activeSkillName = computed(() => activeTech.value?.skillName || '灵力斩');
const skillEffectBadge = computed(() => {
  const eff = activeTech.value?.skillEffect;
  if (!eff) return '';
  const map: Record<string, string> = { burn: '·灼烧', stun: '·震晕', armor_break: '·破甲', lifesteal: '·吸血', shield: '·护盾', poison: '·剧毒' };
  return map[eff] || '';
});
const skillMpCost = computed(() => activeTech.value?.skillMpCost || 24);
const ownedTalismans = computed(() =>
  (store.save?.inventory || []).filter((i) => i.category === 'talisman' && i.count > 0),
);

const healPills = computed(() =>
  (store.save?.inventory || []).filter((i) => i.itemId === 'pill_humai' || i.itemId === 'pill_huichun' || i.itemId === 'pill_juqi' || i.itemId === 'pill_qingxin'),
);

const reversedLogs = computed(() => [...(combat.value?.logs || [])].reverse().slice(0, 12));

const proseParagraphs = computed(() => {
  const txt = store.isNarrating ? (store.streamingText || '剑光交错，灵气激荡...') : (store.currentTurn?.narrative || '');
  return txt.split(/\n+/).map((p) => p.trim()).filter(Boolean);
});

const pct = (a: number, b: number) => `${Math.max(0, Math.min(100, Math.round((a / Math.max(1, b)) * 100)))}%`;

function useBestPill() {
  const huichun = healPills.value.find((i) => i.itemId === 'pill_huichun');
  const chosen = huichun || healPills.value[0];
  if (chosen) void store.doCombatAction({ kind: 'pill', itemId: chosen.itemId });
}
</script>

<style scoped>
.combat-wrap { display: flex; flex-direction: column; gap: 14px; }
.idle-box { padding: 30px; text-align: center; display: flex; flex-direction: column; align-items: center; gap: 12px; }
.idle-box h3 { margin: 0; color: var(--gold); }
.idle-box p { margin: 0; color: var(--text-2); font-size: 14px; }
.idle-actions { display: flex; gap: 10px; }
.arena-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
@media (max-width: 820px) { .arena-grid { grid-template-columns: 1fr; } }
.fighter { padding: 16px; display: flex; flex-direction: column; gap: 10px; }
.fighter.enemy { border-color: rgba(248, 113, 113, 0.35); }
.f-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
.f-head h3 { margin: 0; font-size: 17px; color: var(--gold); }
.sub { font-size: 12px; color: var(--text-3); }
.stat-bar { display: flex; flex-direction: column; gap: 4px; }
.bar-label { display: flex; justify-content: space-between; font-size: 12px; color: var(--text-2); }
.f-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.intent-box { padding: 9px 11px; border-radius: 8px; background: rgba(248, 113, 113, 0.1); border: 1px solid rgba(248, 113, 113, 0.3); font-size: 12px; color: var(--text); }
.combat-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin-top: 4px; }
.battle-prose { padding: 16px; display: flex; flex-direction: column; gap: 12px; }
.prose-body { font-family: var(--font-serif); font-size: 15px; line-height: 1.9; color: var(--text); }
.prose-body p { margin: 0 0 10px; }
.prose-body p:last-child { margin-bottom: 0; }
.stream-badge { display: flex; align-items: center; gap: 8px; font-family: var(--font-sans); font-size: 12px; color: var(--gold); margin-bottom: 8px; }
.log-box { padding: 14px 16px; }
.log-box h4 { margin: 0 0 10px; font-size: 14px; color: var(--gold); }
.log-list { display: flex; flex-direction: column; gap: 6px; max-height: 200px; overflow-y: auto; }
.log-row { display: flex; gap: 8px; font-size: 12px; color: var(--text-2); padding: 6px 8px; border-radius: 6px; background: var(--bg-inset); }
.log-row.enemy { border-left: 2px solid var(--danger); }
.log-row.player { border-left: 2px solid var(--success); }
.round-tag { color: var(--gold); font-weight: 700; flex-shrink: 0; }
</style>
