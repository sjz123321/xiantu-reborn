<template>
  <div class="modal-mask" @click.self="$emit('close')">
    <div class="card modal-box">
      <div class="modal-head">
        <h3>模型 API 与叙事设置</h3>
        <button class="btn sm" @click="$emit('close')">关闭</button>
      </div>

      <div v-if="store.storageMode === 'local'" class="static-notice">
        <strong>当前为纯前端静态模式（如 GitHub Pages）</strong>：所有存档与 API Key 均仅保存在当前浏览器本地，不会上传服务器。
        可直接勾选下方「极速无 AI 模式」免配置畅玩；若需开启 AI 小说文笔，可填写支持浏览器直连（CORS）的云端接口（如 DeepSeek / OpenAI / Gemini / OpenRouter）或已设置 <code>OLLAMA_ORIGINS=*</code> 的本机 Ollama。
      </div>

      <div class="preset-row">
        <button class="btn sm" @click="applyPreset('ollama')">本机 Ollama (8B)</button>
        <button class="btn sm" @click="applyPreset('deepseek')">DeepSeek 云端</button>
        <button class="btn sm" @click="applyPreset('openai')">OpenAI 兼容</button>
        <button class="btn sm" @click="applyPreset('claude')">Claude</button>
        <button class="btn sm" @click="applyPreset('gemini')">Gemini</button>
      </div>

      <div class="form-grid">
        <label class="field">
          <span>接口类型</span>
          <select v-model="draft.provider" class="input">
            <option value="ollama">Ollama（本地 OpenAI 兼容）</option>
            <option value="deepseek">DeepSeek</option>
            <option value="openai">OpenAI</option>
            <option value="claude">Claude</option>
            <option value="gemini">Gemini</option>
            <option value="custom">自定义 OpenAI 兼容</option>
          </select>
        </label>

        <label class="field">
          <span>模型名称</span>
          <input v-model="draft.model" class="input" placeholder="qwen3-8b-roleplay-cn:v7" />
        </label>

        <label class="field full">
          <span>API 地址</span>
          <input v-model="draft.baseUrl" class="input" placeholder="http://127.0.0.1:11434" />
        </label>

        <label class="field full">
          <span>API Key（本地 Ollama 任意填如 ollama）</span>
          <input v-model="draft.apiKey" type="password" class="input" placeholder="sk-... 或 ollama" />
        </label>

        <label class="field">
          <span>温度 Temperature ({{ draft.temperature }})</span>
          <input v-model.number="draft.temperature" type="range" min="0.2" max="1.3" step="0.05" />
        </label>

        <label class="field">
          <span>文风偏好</span>
          <select v-model="draft.narrativeStyle" class="input">
            <option value="classic">古典仙侠（沉稳有画面感）</option>
            <option value="fast">爽文快节奏（干脆利落）</option>
            <option value="poetic">古风诗意（意境空灵）</option>
          </select>
        </label>
      </div>

      <div class="toggle-group">
        <label class="check-row">
          <input v-model="draft.stream" type="checkbox" />
          <span>启用流式输出（边生成边看）</span>
        </label>
        <label class="check-row">
          <input v-model="draft.offlineMode" type="checkbox" />
          <span>极速无 AI 模式（纯引擎纪实文本，0 秒出结果）</span>
        </label>
        <label class="check-row">
          <input v-model="draft.enablePenalties" type="checkbox" />
          <span>为云端模型启用防复读惩罚（presence_penalty={{ draft.presencePenalty }} / frequency_penalty={{ draft.frequencyPenalty }}）</span>
        </label>
      </div>

      <div v-if="draft.enablePenalties" class="form-grid">
        <label class="field">
          <span>presence_penalty ({{ draft.presencePenalty }})</span>
          <input v-model.number="draft.presencePenalty" type="range" min="0" max="1" step="0.05" />
        </label>
        <label class="field">
          <span>frequency_penalty ({{ draft.frequencyPenalty }})</span>
          <input v-model.number="draft.frequencyPenalty" type="range" min="0" max="0.8" step="0.05" />
        </label>
      </div>

      <div v-if="testResult" class="test-box" :class="{ ok: testResult.ok, err: !testResult.ok }">
        <span v-if="testResult.ok">连接成功（{{ testResult.latencyMs }}ms）：{{ testResult.reply }}</span>
        <span v-else>连接失败：{{ testResult.error }}</span>
      </div>

      <div class="modal-foot">
        <button class="btn" :disabled="testing" @click="runTest">{{ testing ? '测试中...' : '测试连接' }}</button>
        <button class="btn primary" @click="save">保存设置</button>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { reactive, ref } from 'vue';
import { testLlmConfig } from '@/services/storageService';
import { useGameStore } from '@/stores/gameStore';
import type { LlmConfig } from '@/types/game';

const emit = defineEmits<{ (e: 'close'): void }>();
const store = useGameStore();
const draft = reactive<LlmConfig>({ ...store.llmConfig });
const testing = ref(false);
const testResult = ref<{ ok: boolean; latencyMs?: number; reply?: string; error?: string } | null>(null);

function applyPreset(kind: LlmConfig['provider']) {
  draft.provider = kind;
  if (kind === 'ollama') {
    draft.baseUrl = 'http://127.0.0.1:11434';
    draft.apiKey = 'ollama';
    draft.model = 'qwen3-8b-roleplay-cn:v7';
    draft.temperature = 0.72;
    draft.enablePenalties = false;
  } else if (kind === 'deepseek') {
    draft.baseUrl = 'https://api.deepseek.com';
    draft.model = 'deepseek-chat';
    draft.temperature = 1.0;
    draft.enablePenalties = true;
    draft.presencePenalty = 0.45;
    draft.frequencyPenalty = 0.15;
  } else if (kind === 'openai') {
    draft.baseUrl = 'https://api.openai.com';
    draft.model = 'gpt-4o-mini';
    draft.temperature = 0.85;
    draft.enablePenalties = true;
  } else if (kind === 'claude') {
    draft.baseUrl = 'https://api.anthropic.com';
    draft.model = 'claude-3-5-sonnet-latest';
    draft.temperature = 0.8;
    draft.enablePenalties = false;
  } else if (kind === 'gemini') {
    draft.baseUrl = 'https://generativelanguage.googleapis.com';
    draft.model = 'gemini-2.5-flash';
    draft.temperature = 0.85;
    draft.enablePenalties = false;
  }
}

async function runTest() {
  testing.value = true;
  testResult.value = null;
  try {
    testResult.value = await testLlmConfig({ ...draft });
  } catch (e) {
    testResult.value = { ok: false, error: e instanceof Error ? e.message : String(e) };
  } finally {
    testing.value = false;
  }
}

async function save() {
  await store.updateConfig({ ...draft });
  emit('close');
}
</script>

<style scoped>
.modal-mask {
  position: fixed;
  inset: 0;
  z-index: 60;
  background: rgba(5, 8, 16, 0.72);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
}
.modal-box {
  width: min(620px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  padding: 18px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.modal-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--divider);
  padding-bottom: 10px;
}
.modal-head h3 { margin: 0; color: var(--gold); }
.static-notice {
  padding: 10px 12px;
  border-radius: 8px;
  border: 1px solid rgba(var(--gold-rgb), 0.35);
  background: rgba(var(--gold-rgb), 0.08);
  color: var(--text-2);
  font-size: 12px;
  line-height: 1.55;
}
.static-notice strong { color: var(--gold); }
.static-notice code {
  padding: 1px 5px;
  border-radius: 4px;
  background: var(--bg-inset);
  color: var(--text);
}
.preset-row { display: flex; flex-wrap: wrap; gap: 6px; }
.form-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
}
.field { display: flex; flex-direction: column; gap: 5px; font-size: 13px; color: var(--text-2); }
.field.full { grid-column: 1 / -1; }
.input {
  padding: 8px 10px;
  border-radius: 8px;
  border: 1px solid var(--border-strong);
  background: var(--bg-inset);
  font-size: 13px;
}
.toggle-group { display: flex; flex-direction: column; gap: 8px; }
.check-row { display: flex; align-items: center; gap: 8px; font-size: 13px; color: var(--text); cursor: pointer; }
.test-box { padding: 9px 12px; border-radius: 8px; font-size: 12px; }
.test-box.ok { background: rgba(110, 231, 183, 0.12); border: 1px solid rgba(110, 231, 183, 0.45); color: var(--success); }
.test-box.err { background: rgba(248, 113, 113, 0.12); border: 1px solid rgba(248, 113, 113, 0.45); color: var(--danger); }
.modal-foot { display: flex; justify-content: flex-end; gap: 10px; padding-top: 6px; border-top: 1px solid var(--divider); }
</style>
