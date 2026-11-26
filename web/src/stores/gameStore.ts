import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { resolveCombatRound, startCombat, type CombatPlayerAction } from '@/engine/combat';
import { executeCraft } from '@/engine/crafting';
import { buildTurnChoices, createNewSave, pushDirectorFact, resolveTurnAction, type CreateCharacterInput } from '@/engine/director';
import { pickEncounterForState } from '@/engine/encounters';
import { buyFromMarket, ensureMarketStock, sellToMarket, startAuctionSession, stepAuctionAction } from '@/engine/market';
import { acceptSectQuest, completeSectQuest, ensureSectState, exchangeTreasuryItem, promoteSectRank } from '@/engine/sect';
import { formatGameTime, giftItemToNpc, pushSnapshot, restoreFromSnapshot, useConsumableItem } from '@/engine/stateUtils';
import { narrateTurn } from '@/services/llmService';
import {
  DEFAULT_LLM_CONFIG,
  deleteSave,
  getStorageMode,
  listSaves,
  loadLlmConfig,
  loadSave,
  parseImportedSave,
  persistSave,
  saveLlmConfig,
  serializeSaveForExport,
  type SaveSummary,
  type StorageMode,
} from '@/services/storageService';
import type { ActionChoice, LlmConfig, SaveState, TurnRecord } from '@/types/game';

export type ActivePanel = 'story' | 'map' | 'sect' | 'combat' | 'market' | 'auction' | 'crafting' | 'bag';

export const useGameStore = defineStore('game', () => {
  const save = ref<SaveState | null>(null);
  const savesList = ref<SaveSummary[]>([]);
  const storageMode = ref<StorageMode>('local');
  const llmConfig = ref<LlmConfig>({ ...DEFAULT_LLM_CONFIG });
  const activePanel = ref<ActivePanel>('story');
  const showSettings = ref(false);
  const theme = ref<'dark' | 'light'>((localStorage.getItem('xiantu_reborn_theme') as 'dark' | 'light') || 'dark');

  const isNarrating = ref(false);
  const streamingText = ref('');
  const toastMessage = ref('');
  const toastTone = ref<'info' | 'success' | 'danger'>('info');
  let toastTimer: number | null = null;
  let currentAbort: AbortController | null = null;

  const currentTurn = computed<TurnRecord | null>(() => {
    const h = save.value?.history;
    if (!h || !h.length) return null;
    return h[h.length - 1];
  });

  function showToast(msg: string, tone: 'info' | 'success' | 'danger' = 'info') {
    toastMessage.value = msg;
    toastTone.value = tone;
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
      toastMessage.value = '';
    }, 3200);
  }

  function applyTheme(t: 'dark' | 'light') {
    theme.value = t;
    localStorage.setItem('xiantu_reborn_theme', t);
    document.documentElement.dataset.theme = t;
  }

  async function init() {
    applyTheme(theme.value);
    storageMode.value = await getStorageMode();
    llmConfig.value = await loadLlmConfig();
    await refreshSaves();
  }

  async function refreshSaves() {
    try {
      savesList.value = await listSaves();
    } catch {
      savesList.value = [];
    }
  }

  async function updateConfig(next: LlmConfig) {
    llmConfig.value = { ...next };
    await saveLlmConfig(llmConfig.value);
    showToast('模型与叙事设置已保存', 'success');
  }

  async function startNewGame(input: CreateCharacterInput) {
    const fresh = createNewSave(input);
    save.value = fresh;
    activePanel.value = 'story';
    await persistSave(fresh);
    await refreshSaves();
    showToast(`道友【${fresh.character.name}】已踏入仙途！`, 'success');
  }

  async function openSave(id: string) {
    const loaded = await loadSave(id);
    ensureSectState(loaded);
    save.value = loaded;
    activePanel.value = loaded.combat?.active ? 'combat' : 'story';
    showToast(`已载入存档：${loaded.character.name}`, 'success');
  }

  async function removeSave(id: string) {
    await deleteSave(id);
    if (save.value?.id === id) save.value = null;
    await refreshSaves();
    showToast('存档已删除', 'info');
  }

  async function exportSaveById(id?: string) {
    try {
      const target = id ? await loadSave(id) : save.value;
      if (!target) {
        showToast('暂无可导出的存档', 'danger');
        return;
      }
      const json = serializeSaveForExport(target);
      const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const safeName = (target.character?.name || 'xiantu').replace(/[\\/:*?"<>|]/g, '_');
      const a = document.createElement('a');
      a.href = url;
      a.download = `xiantu-${safeName}-turn${target.turn || 0}.json`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      showToast(`已导出存档【${target.character.name}】`, 'success');
    } catch (e) {
      showToast(`导出失败：${e instanceof Error ? e.message : String(e)}`, 'danger');
    }
  }

  async function importSaveFromText(rawText: string) {
    try {
      const imported = parseImportedSave(rawText);
      await persistSave(imported);
      await refreshSaves();
      showToast(`已导入存档【${imported.character.name}】`, 'success');
    } catch (e) {
      showToast(`导入失败：${e instanceof Error ? e.message : String(e)}`, 'danger');
    }
  }

  function returnToTitle() {
    abortNarration();
    save.value = null;
    activePanel.value = 'story';
    void refreshSaves();
  }

  function abortNarration() {
    if (currentAbort) {
      currentAbort.abort();
      currentAbort = null;
    }
    isNarrating.value = false;
  }

  async function commitTurnWithNarration(args: {
    playerInput: string;
    actionTag: string;
    engineFact: string;
    judgement?: TurnRecord['judgement'];
    deltas: TurnRecord['deltas'];
    choices: ActionChoice[];
    targetPanel?: ActivePanel;
  }) {
    if (!save.value) return;
    const record: TurnRecord = {
      turn: save.value.turn,
      timeText: formatGameTime(save.value.time),
      locationName: save.value.locationName,
      playerInput: args.playerInput,
      actionTag: args.actionTag,
      judgement: args.judgement,
      deltas: args.deltas,
      engineFact: args.engineFact,
      narrative: '',
      choices: args.choices,
    };
    save.value.history.push(record);
    if (save.value.history.length > 80) {
      save.value.history.splice(0, save.value.history.length - 80);
    }
    if (args.targetPanel) activePanel.value = args.targetPanel;

    // 引擎结算结果已立即写入状态，立刻持久化，绝不会因 AI 异常而丢失/撤回！
    await persistSave(save.value).catch(() => {});

    abortNarration();
    const controller = new AbortController();
    currentAbort = controller;
    isNarrating.value = true;
    streamingText.value = '';

    const res = await narrateTurn({
      state: save.value,
      playerInput: args.playerInput,
      actionTag: args.actionTag,
      engineFact: args.engineFact,
      judgement: args.judgement,
      config: llmConfig.value,
      signal: controller.signal,
      onChunk: (txt) => {
        streamingText.value = txt;
        record.narrative = txt;
      },
    });

    record.narrative = res.text;
    isNarrating.value = false;
    streamingText.value = '';
    currentAbort = null;

    if (res.error) {
      showToast(`叙事降级为纪实：${res.error}`, 'info');
    }
    if (save.value) {
      await persistSave(save.value).catch(() => {});
    }
  }

  async function performAction(choiceOrText: ActionChoice | string) {
    if (!save.value || isNarrating.value) return;
    const resolution = resolveTurnAction(save.value, choiceOrText);

    if (resolution.openedPanel && !resolution.deltas.length) {
      activePanel.value = resolution.openedPanel;
      await persistSave(save.value).catch(() => {});
      return;
    }

    await commitTurnWithNarration({
      playerInput: resolution.playerInput,
      actionTag: resolution.actionTag,
      engineFact: resolution.engineFact,
      judgement: resolution.judgement,
      deltas: resolution.deltas,
      choices: resolution.choices,
      targetPanel: resolution.openedPanel || 'story',
    });
  }

  async function travelTo(locationId: string) {
    if (!save.value || isNarrating.value) return;
    if (locationId === save.value.locationId) {
      showToast('你已身处此地', 'info');
      return;
    }
    if (save.value.combat?.active) {
      showToast('战斗中无法直接赶路，请先迎战或撤退', 'danger');
      return;
    }
    await performAction({
      id: `map_travel_${locationId}`,
      kind: 'travel',
      label: `启程前往目标地点`,
      tag: '赶路',
      targetId: locationId,
    });
  }

  async function doCombatAction(action: CombatPlayerAction) {
    if (!save.value || !save.value.combat?.active || isNarrating.value) return;
    const labelMap: Record<CombatPlayerAction['kind'], string> = {
      attack: '正面攻伐',
      skill: '施展功法神通',
      defend: '防御调息',
      talisman: '激发惊雷符',
      pill: '战中服丹',
      flee: '身法撤退',
    };
    const outcome = resolveCombatRound(save.value, action);
    save.value.turn += 1;
    pushDirectorFact(save.value.director, outcome.engineFact);

    await commitTurnWithNarration({
      playerInput: labelMap[action.kind],
      actionTag: outcome.finished ? (outcome.result === 'victory' ? '战捷' : outcome.result === 'fled' ? '脱身' : '突围') : '斗法',
      engineFact: outcome.engineFact,
      judgement: outcome.judgement,
      deltas: outcome.deltas,
      choices: buildTurnChoices(save.value),
      targetPanel: outcome.finished ? 'story' : 'combat',
    });
  }

  async function triggerQuickCombat() {
    if (!save.value || isNarrating.value) return;
    startCombat(save.value);
    activePanel.value = 'combat';
    await persistSave(save.value).catch(() => {});
  }

  async function doCraft(recipeId: string) {
    if (!save.value || isNarrating.value) return;
    pushSnapshot(save.value, '炼制');
    const res = executeCraft(save.value, recipeId);
    if (!res.judgement) {
      showToast(res.message, 'danger');
      return;
    }
    save.value.turn += 1;
    pushDirectorFact(save.value.director, res.engineFact);
    showToast(res.message, res.ok ? 'success' : 'danger');

    await commitTurnWithNarration({
      playerInput: res.judgement.note || '开炉炼制',
      actionTag: res.judgement.type,
      engineFact: res.engineFact,
      judgement: res.judgement,
      deltas: res.deltas,
      choices: buildTurnChoices(save.value),
      targetPanel: 'crafting',
    });
  }

  async function buyItem(listingId: string, qty = 1) {
    if (!save.value) return;
    const res = buyFromMarket(save.value, listingId, qty);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) await persistSave(save.value).catch(() => {});
  }

  async function sellItem(itemId: string, qty = 1) {
    if (!save.value) return;
    const res = sellToMarket(save.value, itemId, qty);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) await persistSave(save.value).catch(() => {});
  }

  async function refreshMarketNow() {
    if (!save.value) return;
    const cost = 15;
    if (save.value.character.spiritStones < cost) {
      showToast(`刷新坊市货架需 ${cost} 灵石`, 'danger');
      return;
    }
    save.value.character.spiritStones -= cost;
    ensureMarketStock(save.value, true);
    showToast('商铺已换上一批新货！', 'success');
    await persistSave(save.value).catch(() => {});
  }

  async function openNewAuction() {
    if (!save.value) return;
    startAuctionSession(save.value);
    activePanel.value = 'auction';
    await persistSave(save.value).catch(() => {});
  }

  async function doAuctionAction(act: 'bid' | 'bid_big' | 'wait' | 'pass') {
    if (!save.value) return;
    const res = stepAuctionAction(save.value, act);
    showToast(res.message, res.wonItem ? 'success' : res.ok ? 'info' : 'danger');
    if (res.wonItem) {
      pushDirectorFact(save.value.director, `在拍卖会上力压群雄，成功拍得【${res.wonItem}】！`);
    }
    await persistSave(save.value).catch(() => {});
  }

  async function useItem(itemId: string) {
    if (!save.value) return;
    const res = useConsumableItem(save.value, itemId);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      if (currentTurn.value) {
        currentTurn.value.choices = buildTurnChoices(save.value);
      }
      await persistSave(save.value).catch(() => {});
    }
  }

  async function rollbackTo(snapshotIndex: number) {
    if (!save.value || isNarrating.value) return;
    const restored = restoreFromSnapshot(save.value, snapshotIndex);
    if (!restored) return;
    save.value = restored;
    activePanel.value = restored.combat?.active ? 'combat' : 'story';
    await persistSave(restored).catch(() => {});
    showToast(`已回退至第 ${restored.turn} 回合`, 'success');
  }

  function refreshTurnChoices() {
    if (!save.value || !currentTurn.value || save.value.activeEncounter) return;
    save.value.director.choiceSeed = (save.value.director.choiceSeed || 0) + 1;
    currentTurn.value.choices = buildTurnChoices(save.value);
    showToast('已刷新一批新的行动思路', 'info');
  }

  async function seekEncounterNow() {
    if (!save.value || isNarrating.value) return;
    if (save.value.activeEncounter) {
      activePanel.value = 'story';
      return;
    }
    const enc = pickEncounterForState(save.value);
    if (!enc) {
      showToast('此处风平浪静，暂未感应到新奇遇', 'info');
      return;
    }
    pushSnapshot(save.value, '奇遇');
    save.value.turn += 1;
    save.value.activeEncounter = enc;
    const fact = `你放开神识四处寻觅机缘，忽逢【${enc.title}】：${enc.intro}`;
    pushDirectorFact(save.value.director, fact);
    await commitTurnWithNarration({
      playerInput: '以神识搜寻周遭奇遇机缘',
      actionTag: enc.category,
      engineFact: fact,
      deltas: [{ label: `触发·${enc.title}`, tone: 'gold' }],
      choices: buildTurnChoices(save.value),
      targetPanel: 'story',
    });
  }

  async function doAcceptQuest(questId: string) {
    if (!save.value) return;
    const res = acceptSectQuest(save.value, questId);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) await persistSave(save.value).catch(() => {});
  }

  async function doCompleteQuest() {
    if (!save.value) return;
    const res = completeSectQuest(save.value);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      if (res.fact) pushDirectorFact(save.value.director, res.fact);
      if (currentTurn.value) currentTurn.value.choices = buildTurnChoices(save.value);
      await persistSave(save.value).catch(() => {});
    }
  }

  async function doPromoteSect() {
    if (!save.value) return;
    const res = promoteSectRank(save.value);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      if (res.fact) pushDirectorFact(save.value.director, res.fact);
      await persistSave(save.value).catch(() => {});
    }
  }

  async function doExchangeTreasury(treasuryId: string) {
    if (!save.value) return;
    const res = exchangeTreasuryItem(save.value, treasuryId);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) await persistSave(save.value).catch(() => {});
  }

  async function doGiftNpc(npcId: string, itemId: string) {
    if (!save.value) return;
    const res = giftItemToNpc(save.value, npcId, itemId);
    showToast(res.message, res.ok ? 'success' : 'danger');
    if (res.ok) {
      if (res.fact) pushDirectorFact(save.value.director, res.fact);
      await persistSave(save.value).catch(() => {});
    }
  }

  async function doSparWithNpc(npcId: string) {
    if (!save.value || isNarrating.value) return;
    await performAction({
      id: `panel_spar_${npcId}`,
      kind: 'spar_npc',
      label: `向${save.value.npcs[npcId]?.name || '道友'}抱拳邀战切磋`,
      tag: '切磋',
      targetId: npcId,
    });
  }

  return {
    save,
    savesList,
    storageMode,
    llmConfig,
    activePanel,
    showSettings,
    theme,
    isNarrating,
    streamingText,
    toastMessage,
    toastTone,
    currentTurn,
    init,
    applyTheme,
    refreshSaves,
    updateConfig,
    startNewGame,
    openSave,
    removeSave,
    exportSaveById,
    importSaveFromText,
    returnToTitle,
    abortNarration,
    performAction,
    travelTo,
    doCombatAction,
    triggerQuickCombat,
    doCraft,
    buyItem,
    sellItem,
    refreshMarketNow,
    openNewAuction,
    doAuctionAction,
    useItem,
    rollbackTo,
    refreshTurnChoices,
    seekEncounterNow,
    doAcceptQuest,
    doCompleteQuest,
    doPromoteSect,
    doExchangeTreasury,
    doGiftNpc,
    doSparWithNpc,
    showToast,
  };
});
