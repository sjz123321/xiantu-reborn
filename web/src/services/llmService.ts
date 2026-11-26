import { formatRealmLabel } from '@/data/realms';
import { getWorldNode } from '@/data/world';
import { formatGameTime } from '@/engine/stateUtils';
import { detectStorageMode } from '@/services/runtimeEnv';
import type { JudgementCard, LlmConfig, SaveState } from '@/types/game';

export interface NarrateRequest {
  state: SaveState;
  playerInput: string;
  actionTag: string;
  engineFact: string;
  judgement?: JudgementCard;
  config: LlmConfig;
  onChunk: (fullText: string) => void;
  signal?: AbortSignal;
}

type ChatMessage = { role: 'system' | 'user'; content: string };

const STYLE_HINTS: Record<LlmConfig['narrativeStyle'], string> = {
  classic: '古典仙侠小说笔法，画面感强、有具体动作细节、环境意境与生动人物对话，280-460字，分3-4个自然段。',
  fast: '节奏明快的爽文修仙笔法，动作干脆、招式凌厉、收获与突破反馈极具爽感，240-380字，分3个自然段。',
  poetic: '空灵古风诗意笔法，注重山水灵气意境、剑意丹香与人物微妙神态，300-480字，分3-4个自然段。',
};

function buildNarratorMessages(req: NarrateRequest): ChatMessage[] {
  const { state, playerInput, actionTag, engineFact, judgement, config } = req;
  const char = state.character;
  const node = getWorldNode(state.locationId);
  const localNpcs = Object.values(state.npcs)
    .filter((n) => n.locationId === node.id)
    .map((n) => `${n.name}（${n.title}，${n.realmLabel}，性格：${n.personality}，好感${n.affinity}）`)
    .join('；');

  const recentFacts = state.director.recentFacts.slice(-5).map((f, i) => `${i + 1}. ${f}`).join('\n');
  const judgeLine = judgement
    ? `本回合引擎判定：${judgement.type}【${judgement.grade}】（判定值${judgement.finalValue} vs 难度${judgement.difficulty}）`
    : '本回合无额外判定';
  const encounterLine = state.activeEncounter
    ? `当前刚触发奇遇【${state.activeEncounter.title}】：${state.activeEncounter.intro}（结尾停在亟待主角抉择的悬念处）`
    : '';

  const systemPrompt = [
    '你是修仙文字冒险游戏《仙途·重铸版》的专属小说叙事者。',
    '所有数值结算、判定结果、物品得失、境界突破与奇遇分支均已由游戏引擎精确完成。你只需把引擎结算好的本回合结果，写成身临其境的中文修仙小说正文。',
    '',
    '[硬性要求]',
    `1. 文风与篇幅：${STYLE_HINTS[config.narrativeStyle] || STYLE_HINTS.classic}`,
    '2. 写出鲜活细节：包含环境光影/气息变化、具体身法动作、人物对话或神态反应，避免干巴巴复述流水账。',
    '3. 严格忠于【本回合引擎事实】中的成败、境界、位置、物品与伤害结果，绝不擅自改写结果，绝不把已突破的修士写回凡人。',
    '4. 只输出纯小说正文！禁止输出 JSON、XML 标签、Markdown 标题/列表、数值面板、〔〕判定框或行动选项（界面已独立渲染）。',
    '5. 严禁照抄或复述【近期前情】里的原句，结尾留出自然余韵或悬念。',
    '',
    '[当前角色与场景]',
    `主角：${char.name}（${char.gender}，${char.origin}，${char.spiritRoot}，宗门：${char.sect?.name || '青冥宗'}·${char.sect?.rankTitle || '外门弟子'}）`,
    `境界：${formatRealmLabel(char.realm)}（进度 ${char.realm.progress}/${char.realm.nextNeed}）｜气血 ${char.hp}/${char.maxHp}｜灵气 ${char.mp}/${char.maxMp}｜灵石 ${char.spiritStones}`,
    `当前位置：${node.name}（${node.region}，灵气浓度 ${node.auraDensity}）—— ${node.desc}`,
    `当前时间：${formatGameTime(state.time)}`,
    localNpcs ? `在场人物：${localNpcs}` : '',
    `当前主线阶段：${state.director.chapterTitle} — ${state.director.chapterGoal}`,
    encounterLine,
    '',
    '[近期前情（仅供衔接，严禁复述）]',
    recentFacts || '初入仙途。',
  ].filter(Boolean).join('\n');

  const userPrompt = [
    `玩家行动（${actionTag}）：${playerInput}`,
    judgeLine,
    `本回合引擎已结算事实：${engineFact}`,
    '请直接写出这一幕的修仙小说正文：',
  ].join('\n');

  return [
    { role: 'system', content: systemPrompt },
    { role: 'user', content: userPrompt },
  ];
}

function cleanProse(raw: string): string {
  return raw
    .replace(/<think(?:ing)?>[\s\S]*?<\/think(?:ing)?>/gi, '')
    .replace(/<\/?(?:think(?:ing)?|text|judge|summary|commands|options)>/gi, '')
    .replace(/```[\s\S]*?```/g, '')
    .replace(/^【(?:仙道|仙历)[^】]*】\s*/g, '')
    .replace(/^\s*(?:#+|>|\*|-)\s+/gm, '')
    .trim();
}

function buildDirectOpenAIUrl(baseUrl: string): string {
  const clean = (baseUrl || 'http://127.0.0.1:11434').trim().replace(/\/+$/, '');
  if (clean.endsWith('/chat/completions')) return clean;
  if (clean.endsWith('/v1')) return `${clean}/chat/completions`;
  return `${clean}/v1/chat/completions`;
}

function formatBrowserFetchError(err: unknown, baseUrl: string): string {
  const raw = err instanceof Error ? err.message : String(err);
  const lower = raw.toLowerCase();
  if (lower.includes('failed to fetch') || lower.includes('networkerror') || lower.includes('load failed')) {
    const isHttpsPage = typeof window !== 'undefined' && window.location.protocol === 'https:';
    const isHttpTarget = /^http:\/\//i.test((baseUrl || '').trim());
    const isLocalhost = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::|\/|$)/i.test((baseUrl || '').trim());
    if (isHttpsPage && isHttpTarget && !isLocalhost) {
      return '浏览器禁止 HTTPS 页面直接访问局域网 HTTP 接口，请改用 HTTPS 云端 API、本机 127.0.0.1 Ollama，或开启极速无 AI 模式';
    }
    if (isLocalhost) {
      return '无法直连本机 Ollama：请确认 Ollama 已启动并配置环境变量 OLLAMA_ORIGINS=* 允许浏览器跨域访问';
    }
    return '浏览器直连被拦截或网络不可达（常见于目标 API 未开启 CORS 或地址错误）';
  }
  return raw;
}

async function readErrorBody(resp: Response): Promise<string> {
  try {
    const txt = await resp.text();
    if (!txt) return `HTTP ${resp.status}`;
    try {
      const parsed = JSON.parse(txt);
      const msg = parsed?.error?.message || parsed?.error || parsed?.message;
      if (msg) return `HTTP ${resp.status}: ${String(msg).slice(0, 200)}`;
    } catch {
      // plain text body
    }
    return `HTTP ${resp.status}: ${txt.slice(0, 180)}`;
  } catch {
    return `HTTP ${resp.status}`;
  }
}

async function callDirectOpenAI(
  config: LlmConfig,
  messages: ChatMessage[],
  maxTokens: number,
  stream: boolean,
  onChunk: (fullText: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const url = buildDirectOpenAIUrl(config.baseUrl);
  const body: Record<string, unknown> = {
    model: config.model,
    messages,
    temperature: Math.min(config.temperature, 1.3),
    max_tokens: Math.min(maxTokens || 900, 1400),
    stream,
  };

  const uLower = (config.baseUrl || '').toLowerCase();
  const isOllama = config.provider === 'ollama' || uLower.includes(':11434');
  if (isOllama) {
    body.temperature = Math.min(config.temperature, 0.85);
    body.reasoning_effort = 'none';
  } else if (config.enablePenalties) {
    body.presence_penalty = config.presencePenalty;
    body.frequency_penalty = config.frequencyPenalty;
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw new Error(formatBrowserFetchError(err, config.baseUrl));
  }

  if (!resp.ok) throw new Error(await readErrorBody(resp));

  if (!stream || !resp.body) {
    const data = await resp.json();
    const cleaned = cleanProse(String(data?.choices?.[0]?.message?.content || ''));
    if (cleaned) onChunk(cleaned);
    return cleaned;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let acc = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonPart = trimmed.slice(5).trim();
      if (!jsonPart || jsonPart === '[DONE]') continue;
      try {
        const ev = JSON.parse(jsonPart);
        const delta = ev?.choices?.[0]?.delta?.content;
        if (delta) {
          acc += String(delta);
          const cleaned = cleanProse(acc);
          if (cleaned) onChunk(cleaned);
        }
      } catch {
        // ignore partial chunk
      }
    }
  }
  return cleanProse(acc);
}

async function callDirectGemini(
  config: LlmConfig,
  messages: ChatMessage[],
  maxTokens: number,
  stream: boolean,
  onChunk: (fullText: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const base = (config.baseUrl || 'https://generativelanguage.googleapis.com').trim().replace(/\/+$/, '');
  const model = encodeURIComponent(config.model || 'gemini-2.5-flash');
  const key = encodeURIComponent(config.apiKey || '');
  const action = stream ? 'streamGenerateContent?alt=sse&' : 'generateContent?';
  const url = `${base}/v1beta/models/${model}:${action}key=${key}`;

  const sysMsg = messages.find((m) => m.role === 'system')?.content || '';
  const userParts = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: 'user', parts: [{ text: m.content }] }));

  const body: Record<string, unknown> = {
    contents: userParts,
    generationConfig: {
      temperature: config.temperature,
      maxOutputTokens: Math.min(maxTokens || 900, 1400),
    },
  };
  if (sysMsg) {
    body.systemInstruction = { parts: [{ text: sysMsg }] };
  }

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw new Error(formatBrowserFetchError(err, config.baseUrl));
  }

  if (!resp.ok) throw new Error(await readErrorBody(resp));

  if (!stream || !resp.body) {
    const data = await resp.json();
    const parts: Array<{ text?: string }> = data?.candidates?.[0]?.content?.parts || [];
    const cleaned = cleanProse(parts.map((p) => p.text || '').join(''));
    if (cleaned) onChunk(cleaned);
    return cleaned;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let acc = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonPart = trimmed.slice(5).trim();
      if (!jsonPart || jsonPart === '[DONE]') continue;
      try {
        const ev = JSON.parse(jsonPart);
        const parts: Array<{ text?: string }> = ev?.candidates?.[0]?.content?.parts || [];
        const piece = parts.map((p) => p.text || '').join('');
        if (piece) {
          acc += piece;
          const cleaned = cleanProse(acc);
          if (cleaned) onChunk(cleaned);
        }
      } catch {
        // ignore partial chunk
      }
    }
  }
  return cleanProse(acc);
}

async function callDirectClaude(
  config: LlmConfig,
  messages: ChatMessage[],
  maxTokens: number,
  stream: boolean,
  onChunk: (fullText: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  const base = (config.baseUrl || 'https://api.anthropic.com').trim().replace(/\/+$/, '');
  const url = base.endsWith('/v1/messages') ? base : `${base}/v1/messages`;
  const sysMsg = messages.find((m) => m.role === 'system')?.content || '';
  const chatMessages = messages
    .filter((m) => m.role !== 'system')
    .map((m) => ({ role: m.role, content: m.content }));

  const body: Record<string, unknown> = {
    model: config.model,
    max_tokens: Math.min(maxTokens || 900, 1400),
    temperature: Math.min(config.temperature, 1.0),
    stream,
    messages: chatMessages,
  };
  if (sysMsg) body.system = sysMsg;

  let resp: Response;
  try {
    resp = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey || '',
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
      signal,
    });
  } catch (err) {
    throw new Error(formatBrowserFetchError(err, config.baseUrl));
  }

  if (!resp.ok) throw new Error(await readErrorBody(resp));

  if (!stream || !resp.body) {
    const data = await resp.json();
    const blocks: Array<{ text?: string }> = data?.content || [];
    const cleaned = cleanProse(blocks.map((b) => b.text || '').join(''));
    if (cleaned) onChunk(cleaned);
    return cleaned;
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';
  let acc = '';
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() || '';
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('data:')) continue;
      const jsonPart = trimmed.slice(5).trim();
      if (!jsonPart || jsonPart === '[DONE]') continue;
      try {
        const ev = JSON.parse(jsonPart);
        if (ev?.type === 'content_block_delta' && ev?.delta?.text) {
          acc += String(ev.delta.text);
          const cleaned = cleanProse(acc);
          if (cleaned) onChunk(cleaned);
        }
      } catch {
        // ignore partial chunk
      }
    }
  }
  return cleanProse(acc);
}

async function callDirectProvider(
  config: LlmConfig,
  messages: ChatMessage[],
  maxTokens: number,
  stream: boolean,
  onChunk: (fullText: string) => void,
  signal?: AbortSignal,
): Promise<string> {
  if (config.provider === 'gemini') {
    return callDirectGemini(config, messages, maxTokens, stream, onChunk, signal);
  }
  if (config.provider === 'claude') {
    return callDirectClaude(config, messages, maxTokens, stream, onChunk, signal);
  }
  return callDirectOpenAI(config, messages, maxTokens, stream, onChunk, signal);
}

export async function testLlmDirect(
  config: LlmConfig,
): Promise<{ ok: boolean; latencyMs?: number; reply?: string; error?: string }> {
  if (config.offlineMode) {
    return { ok: true, latencyMs: 0, reply: '当前已开启极速无 AI 模式（纯引擎离线运行）' };
  }
  const started = performance.now();
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 15000);
  try {
    const reply = await callDirectProvider(
      config,
      [{ role: 'user', content: '请只回复“道友安好”四个字。' }],
      32,
      false,
      () => {},
      controller.signal,
    );
    const latencyMs = Math.round(performance.now() - started);
    return { ok: true, latencyMs, reply: reply || '连接成功' };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function narrateTurn(req: NarrateRequest): Promise<{ text: string; usedFallback: boolean; error?: string }> {
  const { config, engineFact, onChunk, signal } = req;
  if (config.offlineMode) {
    onChunk(engineFact);
    return { text: engineFact, usedFallback: true };
  }

  const messages = buildNarratorMessages(req);
  const mode = await detectStorageMode();

  const runViaProxy = async (): Promise<string> => {
    if (!config.stream) {
      const resp = await fetch('/api/llm/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config, messages, maxTokens: config.maxTokens }),
        signal,
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
        throw new Error(err.error || `HTTP ${resp.status}`);
      }
      const data = await resp.json();
      const cleaned = cleanProse(String(data.text || ''));
      if (cleaned) onChunk(cleaned);
      return cleaned;
    }

    const resp = await fetch('/api/llm/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config, messages, maxTokens: config.maxTokens }),
      signal,
    });
    if (!resp.ok || !resp.body) {
      const err = await resp.json().catch(() => ({ error: `HTTP ${resp.status}` }));
      throw new Error(err.error || `HTTP ${resp.status}`);
    }

    const reader = resp.body.getReader();
    const decoder = new TextDecoder('utf-8');
    let buffer = '';
    let acc = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonPart = trimmed.slice(5).trim();
        if (!jsonPart) continue;
        try {
          const ev = JSON.parse(jsonPart);
          if (ev.error) throw new Error(String(ev.error));
          if (ev.delta) {
            acc += String(ev.delta);
            const cleaned = cleanProse(acc);
            if (cleaned) onChunk(cleaned);
          }
        } catch (parseErr) {
          if (parseErr instanceof Error && !parseErr.message.includes('JSON')) throw parseErr;
        }
      }
    }
    return cleanProse(acc);
  };

  const runOnce = async (): Promise<string> => {
    // 纯静态托管（如 GitHub Pages）下直接由浏览器发起请求；有 Python 后端时优先走代理并在失败时降级直连
    if (mode === 'local') {
      return callDirectProvider(config, messages, config.maxTokens, config.stream, onChunk, signal);
    }
    try {
      return await runViaProxy();
    } catch (proxyErr) {
      if (signal?.aborted) throw proxyErr;
      return callDirectProvider(config, messages, config.maxTokens, config.stream, onChunk, signal);
    }
  };

  try {
    let text = await runOnce();
    // Qwen3 非思考模式极偶发吐出空 </think> 时，静默快速重发一次
    if (!text && !signal?.aborted) {
      text = await runOnce();
    }
    if (!text) {
      onChunk(engineFact);
      return { text: engineFact, usedFallback: true, error: '模型返回空正文，已自动使用引擎纪实文本' };
    }
    return { text, usedFallback: false };
  } catch (err) {
    if (signal?.aborted) {
      return { text: engineFact, usedFallback: true };
    }
    const msg = err instanceof Error ? err.message : String(err);
    onChunk(engineFact);
    return { text: engineFact, usedFallback: true, error: msg };
  }
}
