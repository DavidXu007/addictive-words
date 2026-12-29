/* 上头单词 · 核心逻辑（原生微信小程序版 / 无 DOM、无浏览器 API、无云服务）
 * 数值、概率、战力公式与 H5 game.js 完全一致；仅替换存储、渲染、音效与交互入口。
 */
'use strict';

var PACKS = require('../data/packs.js');
var codec = require('./codec.js');

var RAR = ['普通', '稀有', '史诗', '传说'];
var GEM = ['●', '◆', '✦', '★'];
var BASE = [10, 26, 68, 180];
var SAVE_KEY = 'wordpack_save_v4';
var OLD_KEY = 'wordpack_save_v3';
var SESSION_KEY = 'wordpack_session_v4';
var ONBOARD_KEY = 'wordpack_onboarded_v1';

var MASTER_MUL = [0, 0.6, 1, 1.5];
var MASTER_NAME = ['生卡', '见习', '熟卡', '精通'];
var MASTER_FULL = 2;
var MASTER_REVIEW_MS = 7 * 86400000;

var ECON = {
  drawCost: 100, tenCost: 900,
  coinNew: 2, coinDup: 2, coinFirst: 50,
  fragDraw: 2, fragTen: 25,
  redeemCost: 60,
  signBase: 50, signStep: 8, signCap: 100
};
var DIFF = {
  zk:   { m:1.00, label:'入门 · 不烧心' },
  gk:   { m:1.15, label:'进阶 · 稳得住' },
  cet:  { m:1.30, label:'四六级 · 有点东西' },
  ky:   { m:1.50, label:'考研 · 严肃背单词' },
  ielts:{ m:1.65, label:'雅思托福 · 不吃压力' },
  gre:  { m:1.80, label:'GRE · 夯爆了' },
  theme:{ m:1.10, label:'主题包 · 图一乐' }
};
var HIT_SCALE = 1.6;
var MAX_BATTLE_Q = 28;
var STAGES = [
  { icon:'👾', name:'词林小怪', hp:120,  atk:6,   reward:[70,0],   tr:{k:'none',       d:'普通小怪，答对就打'} },
  { icon:'👻', name:'漏词幽灵', hp:260,  atk:10,  reward:[100,0],  tr:{k:'rage',       d:'答错反击 ×1.6，别失手'} },
  { icon:'🦊', name:'拼写狐狸', hp:480,  atk:16,  reward:[150,1],  tr:{k:'lock:cn2en', d:'只考「看汉选英」'} },
  { icon:'🐺', name:'遗忘之狼', hp:820,  atk:24,  reward:[210,1],  tr:{k:'vamp',       d:'你答错它就偷血回血'} },
  { icon:'🦉', name:'词库守卫', hp:1350, atk:36,  reward:[290,1],  tr:{k:'armor:35',   d:'每次伤害减免 35'} },
  { icon:'🐲', name:'长难句龙', hp:2200, atk:50,  reward:[390,2],  tr:{k:'crit2',      d:'暴击率翻倍，拼连击'} },
  { icon:'🦁', name:'语法狮王', hp:3600, atk:68,  reward:[520,2],  tr:{k:'lock:listen',d:'只考「看音标选义」'} },
  { icon:'🧠', name:'记忆黑洞', hp:5000, atk:82,  reward:[700,3],  tr:{k:'chaos',      d:'三种题型完全随机'} },
  { icon:'👑', name:'词汇帝王', hp:7200, atk:105, reward:[950,3],  tr:{k:'combo2',     d:'连击伤害加成翻倍'} },
  { icon:'🌌', name:'无尽词海', hp:10000,atk:135, reward:[1400,5], tr:{k:'boss',       d:'连击加成翻倍且暴击更高'} }
];
var ACHIEVEMENTS = [
  { id:'first',  name:'第一包',   desc:'开出第一个卡包' },
  { id:'ten',    name:'十连玩家', desc:'完成一次十连' },
  { id:'legend', name:'传说降临', desc:'抽到第一张传说卡' },
  { id:'star3',  name:'升至三星', desc:'把一张卡升到 3 星' },
  { id:'clear',  name:'初战告捷', desc:'通过第一关' },
  { id:'cycle2', name:'再战一轮', desc:'开启第二周目' },
  { id:'master1',  name:'初识词义', desc:'把一个词背成熟卡' },
  { id:'master3',  name:'过目不忘', desc:'把一个词背到精通' },
  { id:'master10', name:'小有积累', desc:'掌握 10 个词' },
  { id:'master50', name:'词汇达人', desc:'掌握 50 个词' },
  { id:'combo5',   name:'连击新手', desc:'战斗中打出 5 连击' },
  { id:'combo10',  name:'答题机器', desc:'战斗中打出 10 连击' },
  { id:'flawless', name:'完胜',     desc:'无伤通过一关' },
  { id:'scholar_ky',    name:'考研大结果',   desc:'掌握 100 个考研词' },
  { id:'scholar_ielts', name:'雅思不吃压力', desc:'掌握 100 个雅思/托福词' },
  { id:'scholar_gre',   name:'GRE 夯爆了',   desc:'掌握 100 个 GRE 词' }
];
var STAR_QUIPS = [
  '★ 再戳我，我就亮了', '★ 星星不生产单词，只搬运欧气', '★ 你今天很欧，传说在路上了',
  '★ 生卡不背，等于白抽哦', '★ 熟卡才能上场，别急', '★ 错词本在偷偷记仇',
  '★ 这波不烧心', '★ 夯爆了！', '★ 大结果预定', '★ 爱你老己，今天也很棒',
  '★ 严肃背单词，从戳星星开始', '★ 不吃压力，继续开包', '★ 你的胆子真是肥嘟嘟的',
  '★ 人类惧怕时间，时间惧怕野生狗奶', '★ 别让单词变成薛定谔的煎饼', '★ 老叟戏顽童：这题对你太简单',
  '★ 熊大回眸：答错了？我懂', '★ 别薅我，薅卡包去', '★ 我这一身金光，全靠你背词',
  '★ 轻轻一碰，欧气 +1', '★ 你戳我一下，词库抖三抖', '★ 我闪的不是星，是给你加油',
  '★ 今天也是被自己帅醒的星星', '★ 背词像吃面，吃了不烧心才对', '★ 开包一时爽，背词不能忘',
  '★ 连对五题，你就是考场最靓的仔', '★ 传说卡：抽到只是遇见，背会才算拥有',
  '★ 我数过了，你今天已经很努力了', '★ 累了就戳我，星星给你充电', '★ 单词不会跑，跑的是你的专注力',
  '★ 这一抽，稳得住', '★ 有戏！这把有戏！', '★ 小星星申请加入你的卡组',
  '★ 别卷了，先抽一包冷静一下', '★ 你再不背，熟卡要退休了', '★ 前方高能，传说即将降临'
];
var FRAG_NEED = [15, 40, 90, 180];
var QTYPES = ['en2cn', 'cn2en', 'listen'];
var TYPE_NAME = { en2cn:'看英选汉', cn2en:'看汉选英', listen:'看音标选义' };
var SAVE_FIELDS = [
  'coins','tickets','exp','level','col','draws','pity','stage','cycle','recent',
  'signDays','lastSign','freeDate','ach','quizCorrect','quizTotal','fragBank',
  'firstDraw','quizDate','quizToday','lastFreeAt','study','starPokes','lastSeen'
];

/* 广告单点开关：本版默认关闭，关闭时页面 wx:if 整块不渲染 */
var config = { enableAd: false, adRewards: { draw:'金币 +100', result:'再开一包', battle:'复活一次', sign:'金币双倍' } };
function adGate(point) { return !!config.enableAd && !!point; }

/* ---------- 通用 ---------- */
function objVals(o) { var a=[], k; for (k in o) { if (Object.prototype.hasOwnProperty.call(o,k)) a.push(o[k]); } return a; }
function isObj(v) { return !!v && typeof v==='object' && Object.prototype.toString.call(v)==='[object Object]'; }
function isArr(v) { return Object.prototype.toString.call(v)==='[object Array]'; }
function todayStr() { var d=new Date(); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); }
function diffOf(packId) {
  if (DIFF[packId]) return DIFF[packId];
  var p = PACKS.filter(function(x){ return x.id===packId; })[0];
  return (p && p.kind==='theme') ? DIFF.theme : DIFF.zk;
}
function needExp(level) { return 100 + level * 60; }

/* toast 走队列，避免多个成就同时解锁互相覆盖 */
var toastQueue = [];
function toast(msg) { toastQueue.push(String(msg)); }
function flushToasts() {
  if (!toastQueue.length) return;
  var list = toastQueue.slice(0, 6); toastQueue = [];
  if (typeof wx === 'undefined' || !wx.showToast) return;
  list.forEach(function(m, i) {
    setTimeout(function() {
      wx.showToast({ title: m.slice(0, 24), icon:'none', duration: 1800 });
    }, i * 380);
  });
}

/* ---------- 存档 ---------- */
function freshSave() {
  return {
    coins:600, tickets:2, exp:0, level:1,
    col:{}, draws:0, pity:0, stage:0, cycle:1, recent:[],
    signDays:0, lastSign:'', freeDate:'',
    ach:{}, quizCorrect:0, quizTotal:0, fragBank:0,
    firstDraw:false, quizDate:'', quizToday:0, lastFreeAt:0,
    study:{ done:0, correct:0, combo:0, wrong:[] },
    starPokes:0,
    lastSeen:Date.now()
  };
}
function readRaw(key) {
  try { return typeof wx !== 'undefined' && wx.getStorageSync ? wx.getStorageSync(key) : null; } catch (e) { return null; }
}
function load() {
  var raw = readRaw(SAVE_KEY) || readRaw(OLD_KEY) || readRaw('wordpack_save_v3') || readRaw('wordpack_save_v2') || readRaw('wordpack_save_v1');
  var f = freshSave();
  var d = null;
  try { if (raw) d = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch (e) { d = null; }
  if (!d || !isObj(d)) return f;
  var merged = {};
  SAVE_FIELDS.forEach(function(k){ if (Object.prototype.hasOwnProperty.call(f,k)) merged[k] = f[k]; });
  SAVE_FIELDS.forEach(function(k){ if (Object.prototype.hasOwnProperty.call(d,k)) merged[k] = d[k]; });
  if (!isObj(merged.col)) merged.col = {};
  if (!isObj(merged.ach)) merged.ach = {};
  if (!isObj(merged.study)) merged.study = f.study;
  if (!isArr(merged.study.wrong)) merged.study.wrong = [];
  if (!isArr(merged.recent)) merged.recent = [];
  // v3→v4 迁移：旧存档无掌握度一律算熟卡，不惩罚老玩家
  for (var k in merged.col) {
    if (!Object.prototype.hasOwnProperty.call(merged.col,k)) continue;
    if (merged.col[k].m === undefined) { merged.col[k].m = MASTER_FULL; merged.col[k].rev = Date.now(); }
  }
  applyForget(merged);
  return merged;
}
function applyForget(target) {
  var faded = 0, now = Date.now(), k, c;
  for (k in target.col) {
    if (!Object.prototype.hasOwnProperty.call(target.col,k)) continue;
    c = target.col[k];
    if ((c.m||0) >= MASTER_FULL && (now-(c.rev||now)) >= MASTER_REVIEW_MS) {
      c.m = c.m - 1; c.rev = now; faded++;
    }
  }
  if (faded) target.fadedNotice = faded;
}
function save() {
  try {
    S.lastSeen = Date.now();
    if (typeof wx !== 'undefined' && wx.setStorageSync) wx.setStorageSync(SAVE_KEY, JSON.stringify(S));
  } catch (e) {
    toast('存档失败，请在玩法里导出进度码备份');
  }
}
function settleReturn() {
  // App.onShow：离线收益 + 遗忘退化 + 发券；提示文案由 App 按 600/1400/2200ms 错峰弹出
  var mins = Math.max(0, Math.floor((Date.now()-(S.lastSeen||Date.now()))/60000));
  var cap = Math.min(mins, 240);
  var gain = 0;
  if (cap >= 5) { S.coins += cap; gain = cap; }
  applyForget(S);
  var faded = S.fadedNotice || 0;
  var ticket = claimFree();
  S.offlineGain = 0;
  S.fadedNotice = 0;
  save();
  return { offlineGain: gain, faded: faded, ticket: ticket };
}

var S = load();
var codexPack = PACKS.length ? PACKS[0].id : null;
var stageIdx = 0;
var battle = null;
var lastResult = null;
var studyQueue = [], studyPos = 0, studyRight = 0, studyMode = 'mix', studyPack = null;
var studyAnswered = false, studyFeedback = '';
var lastQuipIdx = -1;

/* ---------- 会话暂存：切 tab / 切后台可续 ---------- */
function saveSession() {
  try {
    if (typeof wx === 'undefined' || !wx.setStorageSync) return;
    wx.setStorageSync(SESSION_KEY, JSON.stringify({
      study: { queue:studyQueue, pos:studyPos, right:studyRight, mode:studyMode, pack:studyPack, answered:studyAnswered, feedback:studyFeedback },
      battle: battle, stageIdx: stageIdx, lastResult: lastResult, ts: Date.now()
    }));
  } catch (e) {}
}
function loadSession() {
  var raw = readRaw(SESSION_KEY);
  if (!raw) return false;
  try {
    var d = typeof raw==='string' ? JSON.parse(raw) : raw;
    if (d.study) {
      studyQueue = isArr(d.study.queue) ? d.study.queue : [];
      studyPos = d.study.pos||0; studyRight = d.study.right||0;
      studyMode = d.study.mode||'mix'; studyPack = d.study.pack||null;
      studyAnswered = !!d.study.answered; studyFeedback = d.study.feedback||'';
    }
    if (isObj(d.battle)) battle = d.battle;
    if (typeof d.stageIdx === 'number' && d.stageIdx >=0 && d.stageIdx < STAGES.length) stageIdx = d.stageIdx;
    if (isObj(d.lastResult)) lastResult = d.lastResult;
    return true;
  } catch (e) { return false; }
}
function getStudySession() {
  return { queue:studyQueue, pos:studyPos, right:studyRight, mode:studyMode, pack:studyPack,
           answered:studyAnswered, feedback:studyFeedback, q:studyQueue[studyPos]||null };
}
/* 切包时清空背诵会话暂存（不动 S.study 累计统计），防止 onShow 从旧 session 恢复"诈尸"旧题 */
function resetStudySession() {
  studyQueue = []; studyPos = 0; studyRight = 0;
  studyMode = 'mix'; studyPack = null;
  studyAnswered = false; studyFeedback = '';
  saveSession();
}
function getBattleSession() { return battle; }
function getLastResult() { return lastResult; }
function clearLastResult() { lastResult = null; saveSession(); }

/* ---------- 等级 / 成就 ---------- */
function addExp(n) {
  S.exp += n;
  while (S.exp >= needExp(S.level)) {
    S.exp -= needExp(S.level); S.level++;
    S.coins += 100; toast('升级啦！Lv.'+S.level+' · 血量上限 +30，金币 +100');
  }
}
function unlockAch(id) {
  if (S.ach[id]) return;
  var a = ACHIEVEMENTS.filter(function(x){ return x.id===id; })[0];
  if (!a) return;
  S.ach[id] = true; S.coins += 50;
  toast('🏆 大结果！成就解锁「'+a.name+'」金币 +50');
}

/* ---------- 抽卡 ---------- */
function rarityRoll(forceMin) {
  var pity = S.pity;
  var p3 = pity>=60 ? 1 : (pity>=50 ? 0.05+(pity-49)*0.085 : 0.012);
  var p2 = 0.11 + (pity>=40 ? 0.05 : 0);
  var x = Math.random();
  var r = x<p3 ? 3 : (x<p3+p2 ? 2 : (x<p3+p2+0.26 ? 1 : 0));
  if (forceMin!==undefined && r<forceMin) r=forceMin;
  return r;
}
function drawOne(pack, forceMin) {
  var r = rarityRoll(forceMin);
  var pool = pack.words.filter(function(w){ return w[3]===r; });
  var src = pool.length?pool:pack.words;
  var w = src[Math.floor(Math.random()*src.length)];
  var key = w[0].toLowerCase();
  var isNew = !S.col[key];
  if (isNew) {
    S.col[key]={star:1,frag:0,pack:pack.id,m:0,rev:Date.now(),t:Date.now()};
    S.coins += ECON.coinNew;
    if (!S.firstDraw) { S.coins += ECON.coinFirst; S.firstDraw=true; }
  } else {
    var c=S.col[key]; c.frag=(c.frag||0)+1; S.coins+=ECON.coinDup;
  }
  S.draws++;
  if (r===3) { S.pity=0; unlockAch('legend'); } else S.pity++;
  S.recent.unshift({w:w[0],r:r,p:pack.id,t:Date.now()});
  S.recent=S.recent.slice(0,8);
  return {w:w,isNew:isNew,r:r};
}
function openPack(packId, count) {
  var pack = PACKS.filter(function(p){ return p.id===packId; })[0];
  if (!pack) return { ok:false, reason:'卡包不存在' };
  var cost = count===10?ECON.tenCost:ECON.drawCost;
  var usedTicket = false;
  if (count===10 && S.tickets>0) { S.tickets--; usedTicket = true; }
  else if (S.coins<cost) { toast('金币不够，去闯关赚点吧'); return { ok:false, reason:'coins' }; }
  else S.coins-=cost;
  var cards=[];
  for (var i=0;i<count*5;i++) {
    var force;
    if (count===10 && i===count*5-1) force=2;
    else if (count===10 && i===24 && Math.random()<0.5) force=2;
    cards.push(drawOne(pack,force));
  }
  S.fragBank = (S.fragBank||0) + (count===10?ECON.fragTen:ECON.fragDraw);
  addExp(count===10?40:12);
  unlockAch('first');
  if (count===10) unlockAch('ten');
  var best = 0;
  cards.forEach(function(c){ if (c.r>best) best=c.r; });
  var shown = cards.slice(0,10).map(function(c){
    var st = S.col[c.w[0].toLowerCase()];
    return { word:c.w[0], ph:c.w[1]||'', mean:c.w[2]||'', rarity:c.r,
             isNew:c.isNew, star:st?st.star:1, m:st?(st.m===undefined?MASTER_FULL:st.m):0 };
  });
  lastResult = { packId:packId, packName:pack.name, count:count, usedTicket:usedTicket,
                 best:best, cards:cards, shown:shown, hidden:Math.max(0,cards.length-10), flipped:false };
  save(); saveSession();
  return { ok:true, result:lastResult };
}
function flipResult() { if (lastResult) { lastResult.flipped = true; saveSession(); } }

/* ---------- 签到 / 碎片 / 升星 ---------- */
function signDaily() {
  var t=todayStr();
  if (S.lastSign===t) { toast('今天已经签到过啦'); return { ok:false }; }
  var y=new Date(Date.now()-86400000);
  var yStr=y.getFullYear()+'-'+(y.getMonth()+1)+'-'+y.getDate();
  S.signDays = (S.lastSign===yStr) ? (S.signDays||0)+1 : 1;
  S.lastSign=t;
  var reward = Math.min(ECON.signCap, ECON.signBase + (S.signDays-1)*ECON.signStep);
  S.coins+=reward; addExp(10); save();
  toast('签到成功！金币 +'+reward+(S.signDays>=7?' 连续7天！':''));
  return { ok:true, reward:reward };
}
function claimFree() {
  var t=todayStr();
  if (S.freeDate===t) return false;
  S.freeDate=t;
  var last=new Date(S.lastFreeAt||0);
  var days=Math.floor((Date.now()-last.getTime())/86400000);
  var got = false;
  if (!S.lastFreeAt || days>=3) { S.tickets=(S.tickets||0)+1; S.lastFreeAt=Date.now(); got=true; }
  save();
  return got;
}
function upgrade(word) {
  var c=S.col[word.toLowerCase()];
  if (!c) return { ok:false, reason:'未拥有' };
  if ((c.m||0)<MASTER_FULL) return { ok:false, reason:'先把「'+word+'」背成熟卡，才能升星' };
  if (c.star>=5) return { ok:false, reason:'已经满星啦' };
  var need=FRAG_NEED[c.star-1];
  var own=Math.min(c.frag||0, need);
  var fromBank=need-own;
  if ((S.fragBank||0)<fromBank) return { ok:false, reason:'万能碎片不够，还差 '+(fromBank-(S.fragBank||0))+'（每抽都会掉）' };
  c.frag-=own; S.fragBank-=fromBank; c.star++;
  if (c.star>=3) unlockAch('star3');
  save(); toast(word+' 升到 '+c.star+' 星！'+(own?'（同名碎片抵扣 '+own+'）':''));
  return { ok:true, star:c.star };
}
function redeem(word, packId) {
  var key=word.toLowerCase();
  if (S.col[key]) return { ok:false, reason:'已经拥有这张卡了' };
  if ((S.fragBank||0)<ECON.redeemCost) return { ok:false, reason:'万能碎片不够，还差 '+(ECON.redeemCost-(S.fragBank||0))+'（每抽都会掉）' };
  S.fragBank-=ECON.redeemCost;
  S.col[key]={star:1,frag:0,pack:packId,m:0,rev:Date.now(),t:Date.now()};
  save(); toast('兑换成功！'+word+' 已收入图鉴，去背诵掌握它');
  return { ok:true };
}

/* ---------- 背诵 / 出题引擎 ---------- */
/* 词库索引：首次用到时建一次（24246 词），避免每次出题/出战都全库线性扫。
   保留与 H5 findWord 相同的「跨包重复词取第一个」语义。 */
var wordIndex = null;
function buildWordIndex() {
  if (wordIndex) return wordIndex;
  wordIndex = {};
  for (var i=0;i<PACKS.length;i++) {
    var p=PACKS[i];
    for (var j=0;j<p.words.length;j++) {
      var k=p.words[j][0].toLowerCase();
      if (!wordIndex[k]) wordIndex[k]={w:p.words[j],pack:p};
    }
  }
  return wordIndex;
}
function findWord(key) {
  var idx=buildWordIndex();
  return idx[String(key).toLowerCase()] || null;
}
function pickStudy(packId, mode) {
  var pack = PACKS.filter(function(p){ return p.id===packId; })[0];
  if (!pack) return [];
  var now=Date.now(), cand;
  if (mode==='wrong') {
    cand=(S.study.wrong||[]).map(function(key){
      var rec=S.col[key];
      if (!rec || rec.m===undefined || rec.m>=3) return null;
      var got=findWord(key);
      return got?{w:got.w,key:key,rec:rec}:null;
    }).filter(Boolean);
  } else {
    cand = pack.words.map(function(w){ return {w:w,key:w[0].toLowerCase(),rec:S.col[w[0].toLowerCase()]}; })
      .filter(function(x){ return x.rec && x.rec.m!==undefined && x.rec.m<3; });
  }
  function pri(x) {
    var m=x.rec.m||0;
    var due=(now-(x.rec.rev||now))>=MASTER_REVIEW_MS;
    if (m===0) return 100;
    if (due) return 90;
    if (m===1) return 70;
    return 40;
  }
  cand.sort(function(a,b){ return pri(b)-pri(a) || Math.random()-.5; });
  return cand.slice(0,10).map(function(x){ return x.key; });
}
/* correct 与 opts 在同一次生成里定死；listen 与 en2cn 的 correct 本就相同。
   小程序无 Web Speech API：listen 在展示层改为「看音标选义」。 */
function makeQuestion(key, forceType) {
  var got=findWord(key);
  if (!got) return null;
  var w=got.w, pack=got.pack;
  var type=forceType || QTYPES[studyPos%3];
  var pool=pack.words.filter(function(x){ return x[0].toLowerCase()!==key && x[2] && x[2]!==(w[2]||''); });
  var distract=[];
  while (distract.length<3 && pool.length) {
    var x=pool.splice(Math.floor(Math.random()*pool.length),1)[0];
    var val=(type==='en2cn'||type==='listen')?x[2]:x[0];
    if (distract.indexOf(val)<0) distract.push(val);
  }
  var correct=(type==='en2cn'||type==='listen')?(w[2]||'（暂无释义）'):w[0];
  var opts=[correct].concat(distract).sort(function(){ return Math.random()-.5; });
  return {key:key,type:type,correct:correct,opts:opts,w:w,ph:w[1]||''};
}
function displayType(q) {
  if (q.type==='listen' && !q.ph) return 'en2cn';
  return q.type;
}
function typeName(q) { return TYPE_NAME[displayType(q)]; }
function startStudy(packId, mode) {
  studyPack=packId; studyMode=mode||'mix';
  studyQueue=pickStudy(packId, studyMode);
  studyPos=0; studyRight=0; studyAnswered=false; studyFeedback='';
  if (!studyQueue.length) {
    if (studyMode==='wrong') {
      var pending=(S.study.wrong||[]).filter(function(k){ return S.col[k] && (S.col[k].m===undefined||S.col[k].m<3); }).length;
      toast(pending?'错词全拿下了，可以骄傲三秒':'错词本空空如也，先去背几题攒点“仇人”');
    } else {
      var pack=PACKS.filter(function(p){ return p.id===packId; })[0];
      var owned=pack?pack.words.filter(function(w){ return S.col[w[0].toLowerCase()]; }).length:0;
      toast(owned ? '这个包你已经拿捏了，换个包找点罪受' : '这个包还是空的，先去开两包再说');
    }
    return { ok:false };
  }
  nextStudyQ(); saveSession();
  return { ok:true };
}
function nextStudyQ() {
  if (studyPos>=studyQueue.length) { studyAnswered=false; studyFeedback=''; saveSession(); return { done:true }; }
  var q=makeQuestion(studyQueue[studyPos]);
  if (!q) { studyPos++; return nextStudyQ(); }
  studyQueue[studyPos]=q;
  studyAnswered=false;
  studyFeedback='选出来，答对就能让这张卡变强';
  saveSession();
  return { q:q, index:studyPos+1, total:studyQueue.length,
           m:(S.col[q.key]&&S.col[q.key].m)||0, typeName:typeName(q), displayType:displayType(q) };
}
function checkScholarAch() {
  var groups=[['ky','scholar_ky'],['ielts','scholar_ielts'],['gre','scholar_gre']];
  groups.forEach(function(g){
    var pack=PACKS.filter(function(p){ return p.id===g[0]; })[0];
    if (!pack) return;
    var n=pack.words.filter(function(w){ var c=S.col[w[0].toLowerCase()]; return c&&(c.m||0)>=MASTER_FULL; }).length;
    if (n>=100) unlockAch(g[1]);
  });
}
function answerStudy(idx, isRight) {
  if (studyAnswered || studyPos>=studyQueue.length) return { ok:false };
  studyAnswered=true;
  var q=studyQueue[studyPos];
  var rec=S.col[q.key];
  if (!rec) return { ok:false };
  var oldM=rec.m||0, msg='', gained=0, advanced=false;
  S.study.done++; S.quizTotal++;
  if (isRight) {
    rec.m=Math.min(3, oldM+1); rec.rev=Date.now();
    S.study.correct++; S.study.combo++; S.quizCorrect++;
    var combo=S.study.combo;
    var base=combo>=5?6:(combo>=3?4:2);
    var packId=S.col[q.key].pack || 'zk';
    var d=diffOf(packId);
    gained=Math.round(base*d.m);
    S.coins+=gained; addExp(Math.max(2,Math.round(2*d.m)));
    msg='✅ 答对！金币 +'+gained+'（连对 '+combo+(d.m>1?' · '+d.label:'')+'）';
    if (rec.m>oldM) {
      advanced=true;
      msg+=' · '+q.w[0]+' 进阶为'+MASTER_NAME[rec.m]+'！';
      if (rec.m===MASTER_FULL) unlockAch('master1');
      if (rec.m===3) unlockAch('master3');
      var mastered=objVals(S.col).filter(function(c){ return (c.m||0)>=MASTER_FULL; }).length;
      if (mastered>=10) unlockAch('master10');
      if (mastered>=50) unlockAch('master50');
    }
    checkScholarAch();
    if (S.study.wrong) S.study.wrong=S.study.wrong.filter(function(k){ return k!==q.key; });
  } else {
    S.study.combo=0;
    if (S.study.wrong.indexOf(q.key)<0) S.study.wrong.push(q.key);
    msg='❌ 答错了？不吃压力，正确答案已标出 · 进错词本下次拿捏';
  }
  studyRight+=(isRight?1:0);
  studyFeedback=msg;
  save(); saveSession();
  return { ok:true, right:isRight, msg:msg, gained:gained, advanced:advanced,
           correctText:q.correct, newM:rec.m, combo:S.study.combo };
}
function finishStudy() {
  var wrongN=(S.study.wrong||[]).length;
  return { done:true, right:studyRight, total:studyQueue.length, wrong:wrongN, pack:studyPack };
}
function openQuiz(word) {
  var key=word.toLowerCase();
  if (!S.col[key]) return { ok:false };
  studyPack=S.col[key].pack; studyMode='single';
  studyQueue=[key]; studyPos=0; studyRight=0;
  var r=nextStudyQ(); saveSession();
  return r;
}

/* ---------- 闯关 ---------- */
function cardPower(w) {
  var c=S.col[w[0].toLowerCase()];
  if (!c) return 0;
  var star=c.star||1;
  var m=c.m===undefined?MASTER_FULL:c.m;
  return Math.round(BASE[w[3]]*(1+0.5*(star-1))*MASTER_MUL[m]);
}
function bondBonus(deck) {
  if (deck.length<3) return 0;
  var counts={};
  deck.forEach(function(c){ var p=S.col[c.w[0].toLowerCase()].pack; counts[p]=(counts[p]||0)+1; });
  var max=0; for (var k in counts) if (counts[k]>max) max=counts[k];
  return max>=3 ? 0.2 : (max===2 ? 0.1 : 0);
}
function bestDeck() {
  var out=[];
  for (var key in S.col) {
    if (!Object.prototype.hasOwnProperty.call(S.col,key)) continue;
    var rec=S.col[key], w=findWord(key);
    if (!w || (rec.m||0)<MASTER_FULL) continue;
    out.push({w:w.w,star:rec.star,m:rec.m,power:cardPower(w.w)});
  }
  out.sort(function(a,b){ return b.power-a.power; });
  return out.slice(0,5);
}
function stageScale() { return 1 + (S.cycle-1)*0.6; }
function myMaxHp() {
  return 200 + (S.level-1)*30 + bestDeck().reduce(function(a,c){ return a+c.star*60; },0);
}
function critChance(deck) {
  var avgR=deck.length?deck.reduce(function(a,c){ return a+c.w[3]; },0)/deck.length:0;
  return 0.10 + avgR*0.04;
}
function traitOf(st) { return (st.tr||{k:'none',d:''}); }
function ensureBattle() { if (!battle) resetBattleSilent(); return battle; }
function resetBattle() {
  var st=STAGES[stageIdx], sc=stageScale();
  battle = { eh:Math.round(st.hp*sc), mh:myMaxHp(), mhMax:myMaxHp(), over:false,
             combo:0, maxCombo:0, right:0, wrong:0, q:null, deckIdx:0, answers:0, log:'点击「开战」进入答题战斗：出战卡轮流出题，答对才造成伤害。', answered:false, feedback:'' };
  saveSession();
  return battle;
}
function resetBattleSilent() {
  var st=STAGES[stageIdx], sc=stageScale();
  battle = { eh:Math.round(st.hp*sc), mh:myMaxHp(), mhMax:myMaxHp(), over:false,
             combo:0, maxCombo:0, right:0, wrong:0, q:null, deckIdx:0, answers:0,
             log:'点击「开战」进入答题战斗：出战卡轮流出题，答对才造成伤害。', answered:false, feedback:'' };
  return battle;
}
function battleQuestionType() {
  var tr=traitOf(STAGES[stageIdx]).k;
  if (tr.indexOf('lock:')===0) return tr.slice(5);
  if (tr==='chaos'||tr==='boss') return QTYPES[Math.floor(Math.random()*3)];
  return QTYPES[battle.answers%3];
}
function nextBattleQ() {
  if (!battle||battle.over) return { ok:false };
  var deck=bestDeck();
  if (!deck.length) { toast('没有熟卡能出战——去「背诵」页把卡背熟'); return { ok:false, reason:'deck' }; }
  var q=null;
  for (var tries=0; tries<deck.length; tries++) {
    var card=deck[battle.deckIdx%deck.length];
    battle.deckIdx++;
    q=makeQuestion(card.w[0].toLowerCase(), battleQuestionType());
    if (q) break;
  }
  if (!q) return { ok:false };
  battle.answers++;
  battle.q=q; battle.answered=false;
  battle.feedback='答对才造成伤害 · 连对伤害越来越高';
  saveSession();
  return { ok:true, q:q, index:battle.answers, typeName:typeName(q), displayType:displayType(q),
           combo:battle.combo };
}
function battleHit(isRight) {
  if (!battle||battle.over||!battle.q) return { ok:false };
  var st=STAGES[stageIdx], sc=stageScale(), deck=bestDeck(), tr=traitOf(st);
  var q=battle.q, line='', dmg=0, back=0, heal=0, crit=false;
  if (isRight) {
    battle.combo++; battle.maxCombo=Math.max(battle.maxCombo,battle.combo); battle.right++;
    var comboBonus=(tr.k==='combo2'||tr.k==='boss')?0.30:0.16;
    var comboMul=1+Math.min(battle.combo-1,10)*comboBonus;
    var critCh=critChance(deck)*(tr.k==='crit2'||tr.k==='boss'?2:1);
    crit=Math.random()<Math.min(0.9,critCh);
    dmg=cardPower(q.w)*HIT_SCALE*comboMul*(1+bondBonus(deck))*(crit?1.6:1);
    if (tr.k.indexOf('armor:')===0) dmg=Math.max(1,dmg-parseInt(tr.k.split(':')[1],10));
    dmg=Math.round(dmg);
    battle.eh-=dmg;
    S.quizCorrect++; S.quizTotal++;
    if (battle.combo>=5) unlockAch('combo5');
    if (battle.combo>=10) unlockAch('combo10');
    line='✅ 答对「'+q.w[0]+'」→ '+dmg+' 伤害'+(crit?' 💥暴击':'')+(battle.combo>=2?' · '+battle.combo+' 连击':'')+(comboBonus>0.16?' · 连击加成×2':'');
  } else {
    battle.combo=0; battle.wrong++;
    S.quizTotal++;
    if (S.study.wrong.indexOf(q.key)<0) S.study.wrong.push(q.key);
    back=Math.round(st.atk*sc*(0.85+Math.random()*0.3));
    if (tr.k==='rage') back=Math.round(back*1.6);
    battle.mh-=back;
    if (tr.k==='vamp') { heal=Math.round(back*0.6); battle.eh=Math.min(Math.round(st.hp*sc),battle.eh+heal); }
    line='❌ 答错「'+q.w[0]+'」→ 敌人反击 '+back+' 点'+(heal?'，并回血 '+heal:'');
  }
  battle.feedback=line;
  battle.log=(line+'\n'+battle.log).split('\n').slice(0,6).join('\n');
  if (battle.eh<=0) { var r=battleFinish(true); r.dmg=dmg; r.back=back; r.heal=heal; r.crit=crit; r.line=line; return r; }
  if (battle.mh<=0) { battle.mh=0; var r2=battleFinish(false,'倒下'); r2.dmg=dmg; r2.back=back; r2.heal=heal; r2.crit=crit; r2.line=line; return r2; }
  if (battle.answers>=MAX_BATTLE_Q) { var r3=battleFinish(false,'题数耗尽'); r3.dmg=dmg; r3.back=back; r3.heal=heal; r3.crit=crit; r3.line=line; return r3; }
  save();
  return { ok:true, over:false, dmg:dmg, back:back, heal:heal, crit:crit, line:line };
}
function answerBattle(idx, isRight) {
  if (!battle||battle.over||!battle.q||battle.answered) return { ok:false };
  battle.answered=true;
  var correctText=battle.q.correct;
  var res=battleHit(isRight);
  saveSession();
  res.correctText=correctText; res.wrongIdx=isRight?-1:idx;
  return res;
}
/* P0：答题后显式推进。页面在 ~600ms 后或点「下一题」时调用 nextBattleQ()，
   伤害 / 连击 / 计数全部在 answerBattle 里已结算，推进路径不再改动任何数值。 */
function fight() {
  if (!battle||battle.over) return { ok:false };
  if (stageIdx>S.stage) { toast('这一关还没解锁，先通关第 '+(S.stage+1)+' 关'); return { ok:false, reason:'lock' }; }
  var deck=bestDeck();
  if (!deck.length) { toast('没有熟卡能出战——去「背诵」页把卡背熟'); return { ok:false, reason:'deck' }; }
  if (!battle.q) return nextBattleQ();
  return { ok:true, already:true };
}
function battleFinish(win, reason) {
  battle.over=true; battle.q=null; battle.reason=reason||''; battle.answered=false;
  var st=STAGES[stageIdx], sc=stageScale();
  var coins=0;
  if (win) {
    var firstClear=S.stage<stageIdx+1;
    coins=Math.round(st.reward[0]*sc*(firstClear?1:0.15));
    S.coins+=coins;
    if (firstClear) S.tickets+=st.reward[1];
    addExp(coins);
    if (firstClear) S.stage=stageIdx+1;
    if (stageIdx===0) unlockAch('clear');
    if (battle.maxCombo>=5) unlockAch('combo5');
    if (battle.maxCombo>=10) unlockAch('combo10');
    if (battle.mh>=battle.mhMax) unlockAch('flawless');
    if (stageIdx===STAGES.length-1 && S.stage>=STAGES.length && S.cycle===1) unlockAch('cycle2');
    toast('大结果！通关金币 +'+coins+(battle.maxCombo>=5?' · 最高 '+battle.maxCombo+' 连击夯爆了':''));
  } else {
    toast(reason==='题数耗尽'?'题数用尽，战力不足——去背熟卡/升星再来':'被打趴了？不吃压力，回去把词背熟再来');
  }
  save(); saveSession();
  return { ok:true, over:true, win:win, coins:coins, reason:reason||'',
           right:battle.right, wrong:battle.wrong, maxCombo:battle.maxCombo };
}
function switchStage(i) {
  if (i>S.stage) { toast('先通关第 '+(S.stage+1)+' 关，才能解锁这一关'); return { ok:false }; }
  stageIdx=i; battle=null; resetBattle();
  return { ok:true };
}
function nextCycle() {
  if (S.stage<STAGES.length) { toast('先通关全部 10 关'); return { ok:false }; }
  S.cycle=(S.cycle||1)+1; save();
  unlockAch('cycle2'); toast('开启第 '+S.cycle+' 周目！敌人变强了');
  return { ok:true };
}

/* ---------- 星星吉祥物 ---------- */
function pokeStar() {
  S.starPokes=(S.starPokes||0)+1;
  var i;
  do { i=Math.floor(Math.random()*STAR_QUIPS.length); } while (i===lastQuipIdx && STAR_QUIPS.length>1);
  lastQuipIdx=i;
  var text=STAR_QUIPS[i];
  if ([10,30,50,100,200].indexOf(S.starPokes)>=0) text='第 '+S.starPokes+' 次戳星星！你俩混熟了 · '+text;
  save();
  return { text:text, count:S.starPokes };
}

/* ---------- 智能行动条（审定后的优先级） ---------- */
function nextStepInfo() {
  var now=Date.now(), col=S.col||{}, cards=objVals(col);
  var wrong=(S.study&&S.study.wrong||[]).filter(function(k){ return col[k]&&(col[k].m===undefined||col[k].m<3); }).length;
  var due=cards.filter(function(c){ return (c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL && (now-(c.rev||now))>=MASTER_REVIEW_MS*0.8; }).length;
  var raw=cards.filter(function(c){ return (c.m||0)<MASTER_FULL; }).length;
  var mastered=cards.filter(function(c){ return (c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL; }).length;
  if (wrong>=3) return { ico:'↻', k:'back', t:'错词本攒了 '+wrong+' 个仇人', s:'专攻一遍，别让它们一直有别名', btn:'去纠错', act:'wrong' };
  if (due>=3) return { ico:'◷', k:'review', t:'有 '+due+' 张卡快忘了', s:'再不复习就要掉级，回来盘一下', btn:'去复习', act:'mix' };
  if (!S.firstDraw||!cards.length) return { ico:'▤', k:'pack', t:'第一步：先开一包', s:(S.tickets>0?'你有免费十连券，白嫖不亏':'首次开包还送 50 金币'), btn:'去开包', act:'pack' };
  if (raw>=5) return { ico:'◈', k:'study', t:'手里有 '+raw+' 张生卡还没背', s:'生卡战力 0，背熟才能上场', btn:'去背诵', act:'mix' };
  if (mastered>=3 && S.stage<STAGES.length) return { ico:'⚔', k:'battle', t:'熟卡够多了，去验验货', s:'第 '+(S.stage+1)+' 关等你，答对才打人', btn:'去闯关', act:'battle' };
  if (S.tickets>0) return { ico:'⌁', k:'pack', t:'免费券还在，别放着发霉', s:'十连保底史诗以上，现在就用', btn:'去开包', act:'pack' };
  if (S.coins>=ECON.drawCost) return { ico:'●', k:'pack', t:'金币够抽一发了', s:'越难的包，背会词回报越高', btn:'去开包', act:'pack' };
  return { ico:'◈', k:'study', t:'金币不多，背词也能赚', s:'每答对一题都有金币，连对更多', btn:'去背诵', act:'mix' };
}

/* ---------- 进度码：纯 JS UTF-8 base64，兼容中文 / 音标往返 ---------- */
var SAVE_FIELDS_COPY = SAVE_FIELDS.slice();
function cleanBackup(src) {
  var out={}, i, k, v, sub, sk;
  for (i=0;i<SAVE_FIELDS_COPY.length;i++) {
    k=SAVE_FIELDS_COPY[i];
    if (!Object.prototype.hasOwnProperty.call(src,k)) continue;
    v=src[k];
    if (k==='col'||k==='ach') {
      if (!isObj(v)) continue;
      sub={};
      for (sk in v) { if (Object.prototype.hasOwnProperty.call(v,sk)) sub[sk]=v[sk]; }
      out[k]=sub;
    } else if (k==='recent') {
      out[k]=isArr(v) ? v.slice(0,20) : [];
    } else if (k==='study') {
      if (!isObj(v)) continue;
      out[k]={ done:v.done||0, correct:v.correct||0, combo:v.combo||0,
               wrong:isArr(v.wrong)?v.wrong.slice(0,200):[] };
    } else out[k]=v;
  }
  return out;
}
function exportCode() {
  var backup=cleanBackup(S);
  backup.offlineGain=0; backup.fadedNotice=0;
  return 'STUDY1.'+codec.encode(JSON.stringify(backup));
}
function importCode(raw) {
  raw=String(raw||'').replace(/^\s+|\s+$/g,'');
  if (raw.indexOf('STUDY1.')!==0) return { ok:false, reason:'进度码格式不对：应以 STUDY1. 开头' };
  try {
    var data=JSON.parse(codec.decode(raw.slice(7)));
    if (!isObj(data)||!isObj(data.col)) return { ok:false, reason:'进度码内容不合法：缺少图鉴数据' };
    var merged=cleanBackup(data), i, k;
    var backup={};
    SAVE_FIELDS_COPY.forEach(function(f){ if (Object.prototype.hasOwnProperty.call(S,f)) backup[f]=S[f]; });
    for (i=0;i<SAVE_FIELDS_COPY.length;i++) {
      k=SAVE_FIELDS_COPY[i];
      if (Object.prototype.hasOwnProperty.call(merged,k)) S[k]=merged[k];
    }
    if (!isObj(S.col)) S.col={};
    if (!isObj(S.ach)) S.ach={};
    if (!isObj(S.study)) S.study=freshSave().study;
    S.offlineGain=0; S.fadedNotice=0;
    save();
    return { ok:true, backup:backup };
  } catch (e) { return { ok:false, reason:'导入失败：进度码损坏或不完整' }; }
}
function undoImport(backup) {
  if (!isObj(backup)) return false;
  SAVE_FIELDS_COPY.forEach(function(k){ if (Object.prototype.hasOwnProperty.call(backup,k)) S[k]=backup[k]; });
  save();
  return true;
}

/* ---------- 统计 ---------- */
function masteredCount() { return objVals(S.col).filter(function(c){ return (c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL; }).length; }
function ownedCount() { return Object.keys(S.col).length; }
function totalCards() { return PACKS.reduce(function(a,p){ return a+p.words.length; },0); }
function codexPackId() { return codexPack; }
function setCodexPack(id) { codexPack=id; }
function stageIndex() { return stageIdx; }
function signRewardPreview() { return Math.min(ECON.signCap, ECON.signBase + (S.signDays||0)*ECON.signStep); }

module.exports = {
  PACKS:PACKS, RAR:RAR, GEM:GEM, BASE:BASE, ECON:ECON, DIFF:DIFF, HIT_SCALE:HIT_SCALE,
  MAX_BATTLE_Q:MAX_BATTLE_Q, STAGES:STAGES, ACHIEVEMENTS:ACHIEVEMENTS, STAR_QUIPS:STAR_QUIPS,
  FRAG_NEED:FRAG_NEED, QTYPES:QTYPES, SAVE_FIELDS:SAVE_FIELDS, SAVE_KEY:SAVE_KEY,
  ONBOARD_KEY:ONBOARD_KEY, MASTER_MUL:MASTER_MUL, MASTER_NAME:MASTER_NAME, MASTER_FULL:MASTER_FULL,
  config:config, adGate:adGate,
  S:function(){ return S; },
  freshSave:freshSave, load:load, save:save, settleReturn:settleReturn,
  toast:toast, flushToasts:flushToasts,
  toastQueue:function(){ return toastQueue; },
  needExp:needExp, addExp:addExp, unlockAch:unlockAch, todayStr:todayStr, diffOf:diffOf,
  openPack:openPack, flipResult:flipResult, rarityRoll:rarityRoll,
  signDaily:signDaily, claimFree:claimFree, upgrade:upgrade, redeem:redeem, signRewardPreview:signRewardPreview,
  findWord:findWord, pickStudy:pickStudy, makeQuestion:makeQuestion, displayType:displayType, typeName:typeName,
  startStudy:startStudy, nextStudyQ:nextStudyQ, answerStudy:answerStudy, finishStudy:finishStudy, openQuiz:openQuiz,
  cardPower:cardPower, bondBonus:bondBonus, bestDeck:bestDeck, myMaxHp:myMaxHp, stageScale:stageScale,
  critChance:critChance, traitOf:traitOf, ensureBattle:ensureBattle, resetBattle:resetBattle, fight:fight,
  nextBattleQ:nextBattleQ, answerBattle:answerBattle, battleFinish:battleFinish, switchStage:switchStage, nextCycle:nextCycle,
  pokeStar:pokeStar, nextStepInfo:nextStepInfo,
  exportCode:exportCode, importCode:importCode, undoImport:undoImport, cleanBackup:cleanBackup,
  objVals:objVals, masteredCount:masteredCount, ownedCount:ownedCount, totalCards:totalCards,
  codexPackId:codexPackId, setCodexPack:setCodexPack, stageIndex:stageIndex,
  saveSession:saveSession, loadSession:loadSession, getStudySession:getStudySession,
  resetStudySession:resetStudySession,
  getBattleSession:getBattleSession, getLastResult:getLastResult, clearLastResult:clearLastResult
};
