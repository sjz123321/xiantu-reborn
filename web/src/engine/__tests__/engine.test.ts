import { createNewSave, resolveTurnAction } from '../director';
import { resolveCombatRound, startCombat } from '../combat';
import { buyFromMarket, ensureMarketStock, sellToMarket, startAuctionSession, stepAuctionAction } from '../market';
import { executeCraft } from '../crafting';
import { pickEncounterForState, resolveEncounterChoice } from '../encounters';
import { acceptSectQuest, completeSectQuest, exchangeTreasuryItem, promoteSectRank } from '../sect';
import { addItemToInventory, giftItemToNpc, restoreFromSnapshot } from '../stateUtils';

function assertOk(cond: unknown, msg = 'assertion failed'): asserts cond {
  if (!cond) throw new Error(msg);
}

function assertEqual<T>(actual: T, expected: T, msg?: string): void {
  if (actual !== expected) {
    throw new Error(msg || `Expected ${String(expected)}, got ${String(actual)}`);
  }
}

// 确定性伪随机，保证测试完全可复现
let seed = 42;
const rng = () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};

console.log('1) 测试建角与凡人快速引气突破（1-2回合必破练气）...');
const save = createNewSave({
  name: '林清瑶',
  gender: '女',
  originId: 'herb_apprentice',
  spiritRootId: 'heaven',
  talentIds: ['t_alch', 't_luck'],
  innate: { 根骨: 6, 灵性: 7, 悟性: 7, 气运: 7, 魅力: 6, 心性: 6 },
});
assertEqual(save.character.realm.rank, 0);
const t1 = resolveTurnAction(save, { id: 'c1', kind: 'cultivate', label: '引气入体', tag: '修炼', payload: { hours: 2 } }, rng);
assertOk(t1.judgement, '修炼必须产出判定卡片');
if (save.character.realm.rank === 0) {
  resolveTurnAction(save, { id: 'c2', kind: 'cultivate', label: '继续引气入体', tag: '修炼', payload: { hours: 2 } }, rng);
}
assertOk(save.character.realm.rank >= 1, `凡人应在2回合内踏入练气初期，当前 rank=${save.character.realm.rank}`);
console.log(`   -> 突破成功！当前境界：${save.character.realm.name}${save.character.realm.stage}`);

console.log('2) 测试世界地图移动与坊市买卖...');
const tr = resolveTurnAction(save, { id: 'mv1', kind: 'travel', label: '前往青云坊市', tag: '赶路', targetId: 'baihua_town' }, rng);
assertEqual(save.locationId, 'baihua_town');
assertOk(tr.judgement);
const listings = ensureMarketStock(save, true, rng);
assertOk(listings.length >= 6);
const stonesBefore = save.character.spiritStones;
const buyRes = buyFromMarket(save, listings[0].id, 1);
assertEqual(buyRes.ok, true);
assertOk(save.character.spiritStones < stonesBefore);
const sellRes = sellToMarket(save, listings[0].itemId, 1);
assertEqual(sellRes.ok, true);
console.log(`   -> 坊市买卖正常，余灵石 ${save.character.spiritStones}`);

console.log('3) 测试拍卖行实时竞价...');
save.character.spiritStones = 3000;
const auc = startAuctionSession(save, rng);
assertEqual(auc.active, true);
assertEqual(auc.lots.length, 4);
let safety = 0;
while (auc.active && safety < 40) {
  safety += 1;
  const lot = auc.lots[auc.lotIndex];
  const act = lot.highestBidder === '你' ? 'wait' : auc.lotIndex === 0 ? 'bid' : 'pass';
  stepAuctionAction(save, act, rng);
}
assertEqual(auc.active, false);
assertOk(save.character.spiritStones < 3000, '应成功拍下第1件拍品并扣除灵石');
console.log(`   -> 拍卖会结算完成，日志数=${auc.logs.length}，余灵石=${save.character.spiritStones}`);

console.log('4) 测试炼丹与炼器引擎...');
addItemToInventory(save.inventory, 'mat_lingcao', 4);
addItemToInventory(save.inventory, 'mat_chitong', 4);
addItemToInventory(save.inventory, 'mat_yaodan_1', 2);
const alch = executeCraft(save, 'rec_juqi', rng);
assertOk(alch.judgement && alch.judgement.type === '炼丹');
const forge = executeCraft(save, 'rec_qingfeng', rng);
assertOk(forge.judgement && forge.judgement.type === '炼器');
console.log(`   -> 炼丹=${alch.judgement.grade}，炼器=${forge.judgement.grade}`);

console.log('5) 测试回合制战斗引擎与胜负结算...');
startCombat(save, 'wild_wolf', rng);
assertOk(save.combat?.active);
let rounds = 0;
let finalRes: string | undefined;
while (save.combat?.active && rounds < 15) {
  rounds += 1;
  const step = resolveCombatRound(save, rounds % 2 === 1 ? { kind: 'skill' } : { kind: 'attack' }, rng);
  assertOk(step.judgement);
  if (step.finished) finalRes = step.result;
}
assertEqual(finalRes, 'victory', `练气打凡阶妖狼应取胜，实际=${finalRes}`);
console.log(`   -> 战斗 ${rounds} 回合获胜，气血=${save.character.hp}/${save.character.maxHp}`);

console.log('6) 测试奇遇分支抉择、炼体/悟道/闭关7日...');
const enc = pickEncounterForState(save, rng);
assertOk(enc && enc.options.length >= 2, '应成功抽出一桩多分支奇遇');
save.activeEncounter = enc;
const encRes = resolveEncounterChoice(save, enc.options[0].id, rng);
assertOk(encRes.judgement && !save.activeEncounter);
const secl = resolveTurnAction(save, { id: 's1', kind: 'seclude', label: '闭关七日', tag: '闭关7日' }, rng);
assertOk(secl.judgement);
console.log(`   -> 奇遇【${enc.title}】结算=${encRes.judgement.grade}，闭关7日完成`);

console.log('7) 测试宗门任务堂、职阶晋升、宝库兑换与 NPC 赠礼...');
addItemToInventory(save.inventory, 'mat_lingcao', 4);
const accQ = acceptSectQuest(save, 'q_gather_lingcao');
assertEqual(accQ.ok, true);
const compQ = completeSectQuest(save);
assertEqual(compQ.ok, true, compQ.message);
save.character.sect!.contribution += 150;
const prom = promoteSectRank(save);
assertEqual(prom.ok, true, prom.message);
const exch = exchangeTreasuryItem(save, 'tr_juqi');
assertEqual(exch.ok, true, exch.message);
addItemToInventory(save.inventory, 'mat_zhuguo', 1);
const gift = giftItemToNpc(save, 'npc_elder_mo', 'mat_zhuguo');
assertEqual(gift.ok, true);
assertOk(gift.affinityGain >= 20);
console.log(`   -> 宗门职阶=${save.character.sect!.rankTitle}，NPC赠礼好感+${gift.affinityGain}`);

console.log('8) 测试快照回退...');
assertOk(save.snapshots.length >= 1);
const rolled = restoreFromSnapshot(save, 0);
assertOk(rolled && rolled.turn < save.turn);
console.log(`   -> 快照回退成功：${save.turn} -> ${rolled.turn}`);

console.log('\nALL V2.0 ENGINE TESTS PASSED!');
