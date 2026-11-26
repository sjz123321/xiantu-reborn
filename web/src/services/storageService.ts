import { formatRealmLabel } from '@/data/realms';
import { ensureSectState } from '@/engine/sect';
import { testLlmDirect } from '@/services/llmService';
import { detectStorageMode, type StorageMode } from '@/services/runtimeEnv';
import type { LlmConfig, SaveState } from '@/types/game';

export type { StorageMode };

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
const LS_SAVES_KEY = 'xiantu_reborn_local_saves_v1';
const IDB_NAME = 'xiantu_reborn_db';
const IDB_VERSION = 1;
const IDB_STORE = 'saves';

interface StoredLocalSave {
  id: string;
  summary: SaveSummary;
  state: SaveState;
}

function toSaveSummary(state: SaveState): SaveSummary {
  const updatedSec = state.updatedAt
    ? state.updatedAt > 1e12
      ? Math.floor(state.updatedAt / 1000)
      : Math.floor(state.updatedAt)
    : Math.floor(Date.now() / 1000);
  return {
    id: state.id,
    name: state.character?.name || '无名道友',
    realm: state.character?.realm ? formatRealmLabel(state.character.realm) : '凡人',
    location: state.locationName || '青冥山脚',
    turn_count: state.turn || 0,
    updated_at: updatedSec,
  };
}

function clonePlain<T>(obj: T): T {
  return JSON.parse(JSON.stringify(obj)) as T;
}

// ---------- IndexedDB + localStorage 浏览器本地持久化 ----------

let idbPromise: Promise<IDBDatabase | null> | null = null;

function openLocalDb(): Promise<IDBDatabase | null> {
  if (idbPromise) return idbPromise;
  if (typeof indexedDB === 'undefined') {
    idbPromise = Promise.resolve(null);
    return idbPromise;
  }
  idbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(IDB_NAME, IDB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return idbPromise;
}

function readLsMap(): Record<string, StoredLocalSave> {
  try {
    const raw = localStorage.getItem(LS_SAVES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLsMap(map: Record<string, StoredLocalSave>): void {
  try {
    localStorage.setItem(LS_SAVES_KEY, JSON.stringify(map));
  } catch {
    // 浏览器配额不足时尽力保留，IndexedDB 为主存储
  }
}

async function localListSaves(): Promise<SaveSummary[]> {
  const db = await openLocalDb();
  if (db) {
    try {
      const records = await new Promise<StoredLocalSave[]>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => resolve((req.result || []) as StoredLocalSave[]);
        req.onerror = () => reject(req.error);
      });
      return records
        .map((r) => r.summary || toSaveSummary(r.state))
        .sort((a, b) => b.updated_at - a.updated_at);
    } catch {
      // fall through to localStorage
    }
  }
  const map = readLsMap();
  return Object.values(map)
    .map((r) => r.summary || toSaveSummary(r.state))
    .sort((a, b) => b.updated_at - a.updated_at);
}

async function localLoadSave(id: string): Promise<SaveState> {
  const db = await openLocalDb();
  if (db) {
    try {
      const rec = await new Promise<StoredLocalSave | undefined>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).get(id);
        req.onsuccess = () => resolve(req.result as StoredLocalSave | undefined);
        req.onerror = () => reject(req.error);
      });
      if (rec?.state) return clonePlain(rec.state);
    } catch {
      // fall through to localStorage
    }
  }
  const map = readLsMap();
  if (map[id]?.state) return clonePlain(map[id].state);
  throw new Error('本地未找到该存档');
}

async function localPersistSave(state: SaveState): Promise<void> {
  const copy = clonePlain(state);
  copy.updatedAt = Date.now();
  const record: StoredLocalSave = {
    id: copy.id,
    summary: toSaveSummary(copy),
    state: copy,
  };

  const db = await openLocalDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      return;
    } catch {
      // fall through to localStorage
    }
  }
  const map = readLsMap();
  map[copy.id] = record;
  writeLsMap(map);
}

async function localDeleteSave(id: string): Promise<void> {
  const db = await openLocalDb();
  if (db) {
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
    } catch {
      // ignore
    }
  }
  const map = readLsMap();
  if (map[id]) {
    delete map[id];
    writeLsMap(map);
  }
}

// ---------- 对外统一 API（自动适配服务端 SQLite / 浏览器本地存储） ----------

export async function getStorageMode(): Promise<StorageMode> {
  return detectStorageMode();
}

export async function loadLlmConfig(): Promise<LlmConfig> {
  const mode = await detectStorageMode();
  if (mode === 'server') {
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
  }
  try {
    const raw = localStorage.getItem(LS_CONFIG_KEY);
    if (raw) return { ...DEFAULT_LLM_CONFIG, ...JSON.parse(raw) };
  } catch {
    // ignore
  }
  // GitHub Pages 等纯静态环境下首次访问默认启用极速无 AI 模式，零配置即开即玩
  if (mode === 'local') {
    return {
      ...DEFAULT_LLM_CONFIG,
      provider: 'deepseek',
      baseUrl: 'https://api.deepseek.com',
      apiKey: '',
      model: 'deepseek-chat',
      temperature: 1.0,
      enablePenalties: true,
      offlineMode: true,
    };
  }
  return { ...DEFAULT_LLM_CONFIG };
}

export async function saveLlmConfig(config: LlmConfig): Promise<void> {
  localStorage.setItem(LS_CONFIG_KEY, JSON.stringify(config));
  const mode = await detectStorageMode();
  if (mode === 'server') {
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
}

export async function testLlmConfig(
  config: LlmConfig,
): Promise<{ ok: boolean; latencyMs?: number; reply?: string; error?: string }> {
  if (config.offlineMode) {
    return { ok: true, latencyMs: 0, reply: '当前已启用极速无 AI 模式（纯引擎离线运行）' };
  }
  const mode = await detectStorageMode();
  if (mode === 'server') {
    try {
      const resp = await fetch('/api/llm/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config }),
      });
      if (resp.ok) return resp.json();
    } catch {
      // fallback to direct test
    }
  }
  return testLlmDirect(config);
}

export async function listSaves(): Promise<SaveSummary[]> {
  const mode = await detectStorageMode();
  if (mode === 'local') {
    return localListSaves();
  }
  const resp = await fetch('/api/saves');
  if (!resp.ok) throw new Error('获取存档列表失败');
  const data = await resp.json();
  return Array.isArray(data.saves) ? data.saves : [];
}

export async function loadSave(id: string): Promise<SaveState> {
  const mode = await detectStorageMode();
  if (mode === 'local') {
    return localLoadSave(id);
  }
  const resp = await fetch(`/api/saves/${encodeURIComponent(id)}`);
  if (!resp.ok) throw new Error('读取存档失败');
  return resp.json();
}

export async function persistSave(state: SaveState): Promise<void> {
  const mode = await detectStorageMode();
  if (mode === 'local') {
    await localPersistSave(state);
    return;
  }
  const resp = await fetch('/api/saves', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(state),
  });
  if (!resp.ok) throw new Error('保存存档失败');
}

export async function deleteSave(id: string): Promise<void> {
  const mode = await detectStorageMode();
  if (mode === 'local') {
    await localDeleteSave(id);
    return;
  }
  const resp = await fetch(`/api/saves/${encodeURIComponent(id)}`, { method: 'DELETE' });
  if (!resp.ok) throw new Error('删除存档失败');
}

// ---------- 存档导出 / 导入（JSON 备份与跨设备迁移） ----------

export function serializeSaveForExport(state: SaveState): string {
  return JSON.stringify(
    {
      format: 'xiantu-reborn-save',
      exportedAt: new Date().toISOString(),
      save: state,
    },
    null,
    2,
  );
}

export function parseImportedSave(rawText: string): SaveState {
  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new Error('文件不是有效的 JSON 格式');
  }
  const candidate =
    parsed && typeof parsed === 'object' && 'save' in parsed
      ? (parsed as { save: unknown }).save
      : parsed;

  if (!candidate || typeof candidate !== 'object') {
    throw new Error('存档内容为空或格式不正确');
  }

  const state = candidate as Partial<SaveState>;
  if (!state.character?.name || !state.character?.realm || !state.locationId || !state.time) {
    throw new Error('缺少关键角色或世界状态字段，不是有效的《仙途·重铸版》存档');
  }

  const normalized = clonePlain(state) as SaveState;
  if (!normalized.id || typeof normalized.id !== 'string') {
    normalized.id = `save_imp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  }
  normalized.updatedAt = Date.now();
  normalized.history = Array.isArray(normalized.history) ? normalized.history : [];
  normalized.snapshots = Array.isArray(normalized.snapshots) ? normalized.snapshots : [];
  normalized.inventory = Array.isArray(normalized.inventory) ? normalized.inventory : [];
  normalized.visitedLocations = Array.isArray(normalized.visitedLocations)
    ? normalized.visitedLocations
    : [normalized.locationId];
  ensureSectState(normalized);
  return normalized;
}
