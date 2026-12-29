/* 纯逻辑验证：用最小 DOM/localStorage 桩把 game.js 跑起来（v2 覆盖新玩法） */
const fs = require('fs');
const vm = require('vm');

function mkEl() {
  const el = {
    _html: '', _text: '', dataset: {}, style: {}, classList: { add(){}, remove(){}, toggle(){} },
    set innerHTML(v){ this._html = String(v); }, get innerHTML(){ return this._html; },
    set textContent(v){ this._text = String(v); }, get textContent(){ return this._text; },
    onclick: null, disabled: false,
    insertAdjacentHTML(pos, h){ this._html += h; },
    appendChild(c){ (this._children||(this._children=[])).push(c); },
    remove(){}, offsetWidth: 100,
    querySelectorAll(){ return []; },
    querySelector(){ return null; },
    select(){}, setSelectionRange(){}, focus(){},
  };
  return el;
}
const els = {};
const document = {
  readyState: 'complete',
  getElementById(id){ return els[id] || (els[id] = mkEl()); },
  querySelectorAll(){ return []; },
  createElement(){ return mkEl(); },
  addEventListener(){},
  execCommand(){ return true; },
  body: { appendChild(){}, },
};
const store = {};
const localStorage = {
  getItem(k){ return store[k] || null; },
  setItem(k,v){ store[k] = String(v); },
};
const window = {};
const ctx = {
  window, document, localStorage, console,
  Math, Date, JSON, Object, Array, String, Number, Set,
  btoa, atob, escape, unescape, confirm: function(){ return true; },
  setTimeout, clearTimeout,
  AudioContext: function(){ throw new Error('no audio'); },
  webkitAudioContext: undefined,
};
ctx.globalThis = ctx;
vm.createContext(ctx);

global.window = window;
require('./data/packs.js');

const code = fs.readFileSync('./game.js', 'utf8');
vm.runInContext(code, ctx);
const G = expr => vm.runInContext(expr, ctx);

let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS', name); }
  else { fail++; console.log('FAIL', name, extra === undefined ? '' : extra); }
}

// ---------- 初始状态 ----------
ok('初始金币600', G('S').coins === 600, G('S').coins);
ok('初始券(含首日免费)=3', G('S').tickets === 3, G('S').tickets);
ok('初始碎片仓库0', G('S').fragBank === 0, G('S').fragBank);
ok('卡包已载入', G('PACKS').length === 11, G('PACKS').length);
ok('词库总量', G('PACKS').reduce((a,p)=>a+p.words.length,0) === 24246);

// ---------- 单抽 ----------
const before = G('S').coins;
ctx.openPack('cet', 1);
ok('单抽计数=5张', G('S').draws === 5, G('S').draws);
ok('图鉴有收录', Object.keys(G('S').col).length > 0, Object.keys(G('S').col).length);
ok('最近抽取有记录', G('S').recent.length === 5, G('S').recent.length);
ok('首抽成就解锁', G('S').ach.first === true, G('S').ach.first);

// ---------- 十连（用券） ----------
const ticketsBefore = G('S').tickets;
ctx.openPack('gre', 10);
ok('十连消耗券', G('S').tickets === ticketsBefore - 1, G('S').tickets);
ok('十连累计55抽', G('S').draws === 55, G('S').draws);
ok('十连成就解锁', G('S').ach.ten === true, G('S').ach.ten);
const drawn = G('S').recent.slice(0,5);
ok('十连末张保底史诗+', drawn.some(x=>x.r>=2), JSON.stringify(drawn.map(x=>x.r)));

// ---------- 保底传说 ----------
G('S').pity = 59; G('S').coins = 100000;
ctx.openPack('gre', 1);
ok('保底触发传说', G('S').recent.slice(0,5).some(x=>x.r===3));
ok('传说成就解锁', G('S').ach.legend === true, G('S').ach.legend);
ok('保底后pity重置(<=5)', G('S').pity <= 5, G('S').pity);

// ---------- 万能碎片：每抽必掉（与词新旧无关） ----------
const fragBefore = G('S').fragBank || 0;
G('S').coins = 100000;
ctx.openPack('gre', 1);
ok('单抽掉2万能碎片', (G('S').fragBank||0) === fragBefore + 2, G('S').fragBank + ' vs ' + fragBefore);
const fragBefore10 = G('S').fragBank;
ctx.openPack('gre', 10);
ok('十连掉25万能碎片', (G('S').fragBank||0) >= fragBefore10 + 25, G('S').fragBank + ' vs ' + fragBefore10);

// ---------- 掌握度：抽到是生卡 ----------
const allCards = Object.values(G('S').col);
ok('新抽的卡是生卡(m=0)', allCards.some(c=>c.m===0), allCards.map(c=>c.m).slice(0,8));
ok('生卡战力为0', (()=>{ const g=ctx.findWord(Object.keys(G('S').col).find(k=>G('S').col[k].m===0)); return g?ctx.cardPower(g.w)===0:true; })(), '');

// ---------- 升星（需先掌握） ----------
const wk = Object.keys(G('S').col)[0];
G('S').col[wk].m = 2; G('S').col[wk].frag = 99;   // 先背成熟卡
ctx.upgrade(wk);
ok('升星成功', G('S').col[wk].star === 2, G('S').col[wk].star);
ok('升2星扣15同名碎片', G('S').col[wk].frag === 84, G('S').col[wk].frag);
G('S').col[wk].frag = 0; G('S').fragBank = 500;
ctx.upgrade(wk);
ok('升3星用万能碎片(40)', G('S').col[wk].star === 3 && G('S').fragBank === 460, G('S').fragBank);
ok('三星成就解锁', G('S').ach.star3 === true, G('S').ach.star3);

// ---------- 碎片兑换 ----------
const grePack = G('PACKS').find(p=>p.id==='gre');
const notOwned = grePack.words.find(w=>!G('S').col[w[0].toLowerCase()]);
if (notOwned) {
  G('S').fragBank = 100;
  ctx.redeem(notOwned[0], 'gre');
  ok('碎片兑换解锁新卡', !!G('S').col[notOwned[0].toLowerCase()]);
  ok('兑换扣60碎片仓库', G('S').fragBank === 40, G('S').fragBank);
}

// ---------- 战力与羁绊 ----------
const fw = ctx.findWord(wk);
ok('findWord返回结构', fw && fw.w && fw.pack, JSON.stringify(Object.keys(fw||{})));
const pw = ctx.cardPower(fw.w);
ok('战力为正', pw > 0, pw);
const deck3 = [
  {w:{0:'a',3:0}}, {w:{0:'b',3:0}}, {w:{0:'c',3:0}}
];
G('S').col['a']={star:1,pack:'gre',frag:0};
G('S').col['b']={star:1,pack:'gre',frag:0};
G('S').col['c']={star:1,pack:'gre',frag:0};
ok('三同包羁绊+20%', ctx.bondBonus(deck3) === 0.2, ctx.bondBonus(deck3));
// 清掉用于测羁绊的假词，避免污染后续战斗卡组
delete G('S').col['a']; delete G('S').col['b']; delete G('S').col['c'];

// ---------- 签到 ----------
G('S').lastSign = '';
const coinBeforeSign = G('S').coins;
ctx.signDaily();
ok('签到加金币', G('S').coins > coinBeforeSign, G('S').coins - coinBeforeSign);
ok('签到天数=1', G('S').signDays === 1, G('S').signDays);
const coinAfterSign = G('S').coins;
ctx.signDaily();
ok('同日不能重复签到', G('S').coins === coinAfterSign, G('S').coins);

// ---------- 背诵系统 ----------
// 找一张生卡，用单卡速背答对两次 → 熟卡
const rawKey = Object.keys(G('S').col).find(k=>G('S').col[k].m===0) || Object.keys(G('S').col)[0];
G('S').col[rawKey].m = 0; G('S').col[rawKey].rev = Date.now();
G('S').study = {done:0,correct:0,combo:0,wrong:[]};
ctx.openQuiz(rawKey);   // 内部已调 nextStudyQ，队列第 0 题已是题目对象
ok('单卡背诵启动', G('studyQueue').length === 1 && G('studyPos') === 0, G('studyQueue'));
let q = G('studyQueue')[0];
ok('三种题型轮换', ['en2cn','cn2en','listen'].includes(q.type), q.type);
ok('选项含正确答案+3干扰', q.opts.includes(q.correct) && q.opts.length === 4, JSON.stringify(q.opts));
ctx.answerStudy(q.opts.indexOf(q.correct), true);
ok('答对掌握度+1', G('S').col[rawKey].m === 1, G('S').col[rawKey].m);
ok('答对计入统计', G('S').study.correct === 1 && G('S').study.combo === 1, G('S').study.combo);
ctx.openQuiz(rawKey); q = G('studyQueue')[0];   // 单卡速背：再点一次再考一题
ctx.answerStudy(q.opts.indexOf(q.correct), true);
ok('答对两次成熟卡', G('S').col[rawKey].m === 2, G('S').col[rawKey].m);
ok('熟卡成就解锁', G('S').ach.master1 === true, G('S').ach.master1);
ctx.openQuiz(rawKey); q = G('studyQueue')[0];
ctx.answerStudy(q.opts.indexOf(q.correct), true);
ok('答对三次精通', G('S').col[rawKey].m === 3, G('S').col[rawKey].m);
ok('精通战力=熟卡1.5倍', Math.abs(ctx.cardPower(ctx.findWord(rawKey).w) - Math.round(10*(1+0)*1.5)) < 100, ctx.cardPower(ctx.findWord(rawKey).w));
// 答错进错词本
const wrongKey = Object.keys(G('S').col).find(k=>G('S').col[k].m===1) || Object.keys(G('S').col)[1];
G('S').col[wrongKey].m = 1;
ctx.openQuiz(wrongKey);
q = G('studyQueue')[0];
const wrongAns = q.opts.find(o=>o!==q.correct);
ctx.answerStudy(q.opts.indexOf(wrongAns), false);
ok('答错进错词本', (G('S').study.wrong||[]).includes(wrongKey), G('S').study.wrong);
ok('答错连对清零', G('S').study.combo === 0, G('S').study.combo);

// ---------- C方案：难度＝回报（价格战力不动，难词背会回报更高） ----------
const cSnap=JSON.parse(JSON.stringify(G('S').col)), studySnap=JSON.parse(JSON.stringify(G('S').study)), coinSnap=G('S').coins;
ok('难度倍率 青铜1.0/GRE1.8', ctx.diffOf('zk').m === 1 && ctx.diffOf('gre').m === 1.8, ctx.diffOf('gre').m);
function gainOf(packId) {
  const p=G('PACKS').find(x=>x.id===packId);
  const key=p.words[0][0].toLowerCase();
  G('S').col[key]={star:1,frag:0,pack:packId,m:0,rev:Date.now(),t:Date.now()};
  G('S').study={done:0,correct:0,combo:0,wrong:[]};
  ctx.openQuiz(key);
  const qq=G('studyQueue')[0], before=G('S').coins;
  ctx.answerStudy(qq.opts.indexOf(qq.correct),true);
  return G('S').coins-before;
}
const easyGain=gainOf('zk'), hardGain=gainOf('gre');
ok('难词背会金币更多', hardGain>easyGain, easyGain+' -> '+hardGain);
ok('价格未随难度改变', G('ECON').drawCost === 100 && G('ECON').tenCost === 900, G('ECON').drawCost);
G('S').col=cSnap; G('S').study=studySnap; G('S').coins=coinSnap;   // 恢复现场，避免污染后续战斗测试

// ---------- 星星彩蛋：随机小骚话 + 计数 ----------
const pokeBefore=G('S').starPokes||0;
const starEl=document.getElementById('heroStar');
ctx.pokeStar(starEl);
ok('戳星星计数+1', (G('S').starPokes||0) === pokeBefore+1, G('S').starPokes);
ok('星星蹦出台词气泡', starEl._children && starEl._children.length > 0 && /★/.test(starEl._children[0]._text), starEl._children && starEl._children.length);
ok('台词库≥30句', G('STAR_QUIPS').length >= 30, G('STAR_QUIPS').length);

// 遗忘退化：7 天未复习
const fadeKey = Object.keys(G('S').col).find(k=>G('S').col[k].m===2);
if (fadeKey) {
  G('S').col[fadeKey].rev = Date.now() - 8*86400000;
  const beforeM = G('S').col[fadeKey].m;
  ctx.save();                 // 必须先落盘，load 才能读到过期的 rev
  const S3 = ctx.load();      // 重新载入触发遗忘结算
  ok('7天未复习退一级', S3.col[fadeKey].m === beforeM - 1, S3.col[fadeKey].m+' vs '+beforeM);
}
// 空包 / 全精通 / 错词跨包 的提示逻辑
const toastTxt = () => els['toast'] ? els['toast']._text : '';
// 找一个完全没有卡的包
const emptyPack = G('PACKS').find(p=>p.words.every(w=>!G('S').col[w[0].toLowerCase()]));
if (emptyPack) {
  ctx.startStudy(emptyPack.id, 'mix');
  ok('空包提示去开包', toastTxt().includes('空的') || toastTxt().includes('开两包'), toastTxt());
  ok('空包不误报精通', !toastTxt().includes('精通'), toastTxt());
}
// 把某包的卡全设为精通，提示应是精通而非没卡
const fullPack = G('PACKS').find(p=>p.words.some(w=>G('S').col[w[0].toLowerCase()]));
if (fullPack) {
  fullPack.words.forEach(w=>{ const k=w[0].toLowerCase(); if(G('S').col[k]) G('S').col[k].m=3; });
  ctx.startStudy(fullPack.id, 'mix');
  ok('全精通提示换包', toastTxt().includes('拿捏') || toastTxt().includes('换个包'), toastTxt());
}
// 错词本跨包：错词属于 A 包，切到 B 包专攻仍应挑到该题
const allKeys = Object.keys(G('S').col);
const crossKey = allKeys[0];
const crossPack = ctx.findWord(crossKey).pack.id;
const otherPack = G('PACKS').find(p=>p.id!==crossPack).id;
G('S').col[crossKey].m = 1;
G('S').study.wrong = [crossKey];
const crossQ = ctx.pickStudy(otherPack, 'wrong');
ok('错词本跨包挑题', crossQ.length === 1 && crossQ[0] === crossKey, JSON.stringify(crossQ));

// 熟卡才能升星
const rawForUp = Object.keys(G('S').col).find(k=>G('S').col[k].m===0);
if (rawForUp) {
  G('S').col[rawForUp].frag = 999; G('S').fragBank = 999;
  const starBefore = G('S').col[rawForUp].star;
  ctx.upgrade(rawForUp);
  ok('生卡不能升星', G('S').col[rawForUp].star === starBefore, G('S').col[rawForUp].star);
}

// ---------- 闯关（答题对决）----------
vm.runInContext('stageIdx=0', ctx);
ctx.resetBattle();
ok('战斗初始化', G('battle') && G('battle').eh === 120, G('battle').eh);
ok('战斗初始无题', G('battle').q === null, G('battle').q);
vm.runInContext('battle.eh = 99999', ctx);   // 避免高战力卡一题秒杀，保证后续答错流程可测
// 出题：从出战卡组里出题，题型合法
ctx.nextBattleQ();
ok('战斗能出题', !!G('battle').q && ['en2cn','cn2en','listen'].includes(G('battle').q.type), JSON.stringify(G('battle').q&&G('battle').q.type));
ok('题目四选项', G('battle').q && G('battle').q.opts.length === 4, G('battle').q&&G('battle').q.opts.length);
// 答对：敌人掉血 + 连击+1 + 我方不掉血
const ehBefore = G('battle').eh, mhBefore = G('battle').mh;
G('battle').q = G('battle').q; // 固定当前题
ctx.answerBattle(0, true);
ok('答对造成伤害', G('battle').eh < ehBefore, 'eh '+G('battle').eh+' vs '+ehBefore);
ok('答对连击+1', G('battle').combo === 1, G('battle').combo);
ok('答对我方不掉血', G('battle').mh === mhBefore, G('battle').mh);
// 答错：断连击 + 敌人反击
ctx.nextBattleQ();
const mhB2 = G('battle').mh;
const comboB2 = G('battle').combo;
const wrongIdx = G('battle').q.opts.findIndex(o=>o!==G('battle').q.correct);
ctx.answerBattle(wrongIdx, false);
ok('答错断连击', G('battle').combo === 0, G('battle').combo);
ok('答错敌人反击', G('battle').mh < mhB2, G('battle').mh+' vs '+mhB2);
ok('答错词进错词本', G('S').study.wrong.indexOf(G('battle').q.key) >= 0 || G('battle').wrong > 0, JSON.stringify(G('S').study.wrong));
// 无脑全对能打完（战斗可终结）
ctx.resetBattle();
ctx.fightAuto();
ok('战斗能结束', G('battle').over, JSON.stringify(G('battle')));
ok('通关记录更新', G('S').stage >= 1, G('S').stage);
ok('初战告捷成就', G('S').ach.clear === true, G('S').ach.clear);
ok('连击有累积', G('battle').maxCombo >= 1, G('battle').maxCombo);

// 连击成就：手动连对 5 次（不依赖关卡血量/秒杀）
vm.runInContext('stageIdx=4', ctx);   // 高血量关，5 连不会秒杀
ctx.resetBattle();
G('S').ach.combo5 = false;
for (let i=0;i<5;i++){ ctx.nextBattleQ(); ctx.answerBattle(0,true); }
ok('5连击成就', G('S').ach.combo5 === true, G('battle').combo);

// 重打已过关卡：奖励大幅缩水（防刷金币）——先清成就，避免成就金币干扰计量
vm.runInContext('stageIdx=0', ctx);
['flawless','combo5','combo10'].forEach(a=>{ G('S').ach[a]=true; });
const beforeReplay = G('S').coins;
ctx.resetBattle();
ctx.fightAuto();
const replayGain = G('S').coins - beforeReplay;
ok('重打奖励远低于首通(<40)', replayGain > 0 && replayGain < 40, replayGain);

// ---------- 关卡解锁 ----------
G('S').stage = 2; vm.runInContext('stageIdx=0', ctx);
ctx.switchStage(7);
ok('未解锁关卡不能进入', G('stageIdx') === 0, G('stageIdx'));
ctx.switchStage(2);
ok('已解锁关卡可进入', G('stageIdx') === 2, G('stageIdx'));

// ---------- 周目倍率 ----------
G('S').stage = 10; G('S').cycle = 2;
ctx.resetBattle();
ok('周目血量倍率>1', G('battle').eh > 120, G('battle').eh);

// ---------- 存档往返（v4） ----------
ctx.save();
const raw = store['wordpack_save_v4'];
ok('v4存档写入', !!raw && raw.length > 10);
const parsed = JSON.parse(raw);
ok('存档含图鉴', Object.keys(parsed.col).length > 0);
ok('存档含碎片仓库', 'fragBank' in parsed, parsed.fragBank);
ok('存档含背诵统计', parsed.study && 'wrong' in parsed.study, JSON.stringify(parsed.study));

// ---------- 旧档迁移（从 v3，无掌握度） ----------
store['wordpack_save_v3'] = JSON.stringify({ coins:999, tickets:3, col:{hello:{star:1,frag:0,pack:'cet'}}, draws:7 });
delete store['wordpack_save_v4'];
const S2 = ctx.load();
ok('v3存档迁移金币', S2.coins === 999, S2.coins);
ok('旧卡迁移为熟卡不惩罚', S2.col.hello.m === 2, S2.col.hello.m);
ok('迁移补全新字段', S2.fragBank === 0 && S2.cycle === 1 && S2.study.wrong.length === 0, JSON.stringify({f:S2.fragBank,c:S2.cycle}));

// ---------- 进度码导出 / 导入（跨设备同步）----------
ctx.save();
const codeCoins = G('S').coins;
ctx.exportProgress();
const syncCode = els['syncText'].value || '';
ok('导出进度码前缀 STUDY1.', syncCode.indexOf('STUDY1.') === 0, syncCode.slice(0, 12));
ok('导出后文本框只读且弹窗打开', els['syncText'].readOnly === true);
const decoded = JSON.parse(decodeURIComponent(escape(Buffer.from(syncCode.slice(7), 'base64').toString('binary'))));
ok('进度码含金币且与存档一致', decoded.coins === codeCoins, decoded.coins + ' vs ' + codeCoins);
ok('进度码含中文单词图鉴', !!decoded.col && Object.keys(decoded.col).length > 0, Object.keys(decoded.col || {}).length);
ok('进度码排除临时字段', decoded.offlineGain === 0 && decoded.fadedNotice === 0, JSON.stringify([decoded.offlineGain, decoded.fadedNotice]));
ok('最近抽取截断到20条', decoded.recent.length <= 20, decoded.recent.length);
ok('进度码不含非白名单脏字段', !('hack' in decoded));
ctx.copyProgress();
ok('复制走 execCommand 回退不报错', /复制/.test(toastTxt()), toastTxt());
// 篡改金币后导入，验证覆盖生效
decoded.coins = 12345; decoded.hack = 'dirty';
els['syncText'].value = 'STUDY1.' + Buffer.from(unescape(encodeURIComponent(JSON.stringify(decoded))), 'binary').toString('base64');
ctx.importProgress();
ok('导入覆盖金币', G('S').coins === 12345, G('S').coins);
ok('导入按白名单过滤脏字段', !('hack' in G('S')));
// 非法码要给出明确 toast，而不是静默吞错
els['syncText'].value = 'BADCODE';
ctx.importProgress();
ok('非法前缀被拒并提示', /格式不对/.test(toastTxt()), toastTxt());
els['syncText'].value = 'STUDY1.not-base64-!!';
ctx.importProgress();
ok('损坏进度码被拒并提示', /导入失败|不合法/.test(toastTxt()), toastTxt());

console.log('\n=== ' + pass + ' passed, ' + fail + ' failed ===');
process.exit(fail ? 1 : 0);
