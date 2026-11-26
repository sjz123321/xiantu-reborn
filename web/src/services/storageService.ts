import type { LlmConfig, SaveState } from '@/types/game';

export interface SaveSummary {
  id: string;
  name: string;
  realm: string;
  location: string;
  turn_count: number;
  updated_at: number;
}

export const DEFAULT_LLM_CONFIG: LlmConfig = {
  provider: 'ollama',
  baseUrl: 'http://127.0.0.1:11434',
  apiKey: 'ollama',
  model: 'qwen3-8b-roleplay-cn:v7',
  temperature: 0.72,
  maxTokens: 900,
  presencePenalty: 0.45,
  frequencyPenalty: 0.15,
  enablePenalties: false,
  stream: true,
  offlineMode: false,
  narrativeStyle: 'classic',
};

const LS_CONFIG_KEY = 'xiantu_reborn_llm_config';

export async function loadLlmConfig(): Promise<LlmConfig> {
  try {
    const resp = await fetch('/api/config');
    if (resp.ok) {
      const data = await resp.json();
      const merged = { ...DEFAULT_LLM_CONFIG, ...data };
      localStorage.setItem(LS_CONFIG_KEY, JSON.stringify(merged));
      return merged;
    }
  } catch {
    // fallback to localStorage
  }
  try {
    const raw = localStorage.getItem(LS_CONFIG_KEY);
    if (raw) return { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  return { ...DEFAULT_LLM_CONFIG };
}

export async function saveLlmConfig(config: LlmConfig): Promise<void> {
  localStorage.setItem(LS_CONFIG_KEY, JSON.stringify(config));
  try {
    await fetch('/api/config', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(config),
    });
  } catch {
    // keep local copy
  }
}

export async function testLlmConfig(config: LlmConfig): Promise<{ ok: boolean; latencyMs?: number; reply?: string; error?: string }> {
  const resp = await fetch('/api/llm/test', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ config }),
  });
  return resp.json();
}

export async function listSaves(): Promise<SaveSummary[]> {
  const resp = await fetch('/api/saves');
  if (!resp.ok) throw new Error('获取存档列表失败');
  const data = await resp.json();
  return Array.isArray(data.saves) ? data.saves : [];
}

export async function loadSave(id: string): Promise<SaveState> {
  const resp = await fetch(`/api/saves/${encodeURIComponent(id)}`);
  if (!resp.ok) throw new Error('读取存档失败');
  return resp.json();
}

export async function persistSave(state: SaveState): Promise<void> {
  const resp = await fetch('/api/saves', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!resp.ok) throw new Error('保存存档失败');
}

export async function deleteSave(id: string): Promise<void> {
  const resp = await fetch(`/api/saves/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!resp.ok) throw new Error('删除存档失败');
}
