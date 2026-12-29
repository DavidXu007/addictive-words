/* 上头单词 — 游戏核心逻辑（卡通风 + 抽卡/背诵/答题闯关） */
'use strict';

const PACKS = window.WORD_PACKS || [];
const RAR = ['普通', '稀有', '史诗', '传说'];
const GEM = ['●', '◆', '✦', '★'];   // 稀有度宝石符号：普通/稀有/史诗/传说
const RCOL = ['var(--r0)', 'var(--r1)', 'var(--r2)', 'var(--r3)'];
const BASE = [10, 26, 68, 180];
const SAVE_KEY = 'wordpack_save_v4';   // v4：新增掌握度（生卡→熟卡→精通），抽到≠拥有，必须背会才能出战
const OLD_KEY = 'wordpack_save_v3';

/* ===== 掌握度系统（温和养成档）=====
   每张卡 4 级：0 生卡 / 1 见习 / 2 熟卡 / 3 精通
   答对 2 次成熟卡、第 3 次精通；熟卡/精通 7 天不复习退一级（只退一级，不会掉回生卡）
   战力系数：生卡 0（不可出战）/ 见习 0.6 / 熟卡 1.0 / 精通 1.5
   设计目的：把"背单词"变成变强的唯一路径，抽卡只是"遇见"。 */
const MASTER_MUL = [0, 0.6, 1, 1.5];
const MASTER_NAME = ['生卡', '见习', '熟卡', '精通'];
const MASTER_FULL = 2;                       // 达到此级算"掌握"（可出战/计入图鉴/可升星）
const MASTER_REVIEW_MS = 7 * 86400000;       // 7 天不复习触发遗忘

/* 数值设计（v3 重平衡）：
   收入端：抽卡净成本 ≈ 金币 80/抽，杜绝通胀
   成长端：万能碎片每抽必掉，升星 30 抽内可感
   挑战端：我方 HP 随等级+卡组星数成长，关卡均可挑战 */
/* 数值经 sim_balance.js 模拟验证：30 天不破产不通胀、战力单调递增、14 天可通 10 关 */
const ECON = {
  drawCost:100, tenCost:900,
  coinNew:2, coinDup:2, coinFirst:50,   // 抽卡产出压低，金币靠闯关/签到（抽卡是消耗）
  fragDraw:2, fragTen:25,               // 万能碎片：每抽必掉，成长保底
  redeemCost:60,                        // 兑换指定卡
  signBase:50, signStep:8, signCap:100, // 签到金币
};
/* C方案：难度＝回报（价格与战力完全不动，保证公平与存档兼容）。
   考试包越靠后，背会一个词给的经验/金币越高；主题包是轻松档。 */
const DIFF = {
  zk:   { m:1.00, label:'入门 · 不烧心' },
  gk:   { m:1.15, label:'进阶 · 稳得住' },
  cet:  { m:1.30, label:'四六级 · 有点东西' },
  ky:   { m:1.50, label:'考研 · 严肃背单词' },
  ielts:{ m:1.65, label:'雅思托福 · 不吃压力' },
  gre:  { m:1.80, label:'GRE · 夯爆了' },
  theme:{ m:1.10, label:'主题包 · 图一乐' },
};
function diffOf(packId) {
  if (DIFF[packId]) return DIFF[packId];
  const p=PACKS.find(x=>x.id===packId);
  return (p && p.kind==='theme') ? DIFF.theme : DIFF.zk;
}
/* 关卡：tr = 敌人特性（数据驱动，每关打法不同）。
   hitScale：单题伤害系数（一张卡的战力 × hitScale × 连击）。
   ———— 战斗已从"比数值"改为"答对才出手"：战斗 = 考场，背诵 = 练习场 ———— */
const HIT_SCALE = 1.6;
const MAX_BATTLE_Q = 28;   // 单场最多答 28 题，答满仍未击败＝战力不足，回去背熟卡/升星，杜绝题海死局
const STAGES = [
  { emoji:'👾', name:'词林小怪', hp:120,  atk:6,   reward:[70,0],  tr:{k:'none',  d:'普通小怪，答对就打'} },
  { emoji:'👻', name:'漏词幽灵', hp:260,  atk:10,  reward:[100,0], tr:{k:'rage',  d:'答错反击 ×1.6，别失手'} },
  { emoji:'🦊', name:'拼写狐狸', hp:480,  atk:16,  reward:[150,1], tr:{k:'lock:cn2en', d:'只考「看汉选英」'} },
  { emoji:'🐺', name:'遗忘之狼', hp:820,  atk:24,  reward:[210,1], tr:{k:'vamp',  d:'你答错它就偷血回血'} },
  { emoji:'🦉', name:'词库守卫', hp:1350, atk:36,  reward:[290,1], tr:{k:'armor:35', d:'每次伤害减免 35'} },
  { emoji:'🐲', name:'长难句龙', hp:2200, atk:50,  reward:[390,2], tr:{k:'crit2', d:'暴击率翻倍，拼连击'} },
  { emoji:'🦁', name:'语法狮王', hp:3600, atk:68,  reward:[520,2], tr:{k:'lock:listen', d:'只考「听音选义」'} },
  { emoji:'🧠', name:'记忆黑洞', hp:5000, atk:82,  reward:[700,3], tr:{k:'chaos', d:'三种题型完全随机'} },
  { emoji:'👑', name:'词汇帝王', hp:7200, atk:105, reward:[950,3], tr:{k:'combo2', d:'连击伤害加成翻倍'} },
  { emoji:'🌌', name:'无尽词海', hp:10000,atk:135, reward:[1400,5],tr:{k:'boss',  d:'连击加成翻倍且暴击更高'} },
];
const ACHIEVEMENTS = [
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
  { id:'scholar_gre',   name:'GRE 夯爆了',   desc:'掌握 100 个 GRE 词' },
];

const $ = id => document.getElementById(id);
let S = load();
let modalPack = null;
let modalCount = 1;
let codexPack = PACKS.length ? PACKS[0].id : null;
let stageIdx = 0;
let battle = null;
let quizWord = null;

/* ---------- 存档 ---------- */
function freshSave() {
  return {
    coins:600, tickets:2, exp:0, level:1,
    col:{}, draws:0, pity:0, stage:0, cycle:1, recent:[],
    signDays:0, lastSign:'', freeDate:'',
    ach:{}, quizCorrect:0, quizTotal:0, fragBank:0,
    firstDraw:false, quizDate:'', quizToday:0, lastFreeAt:0,
    study:{ done:0, correct:0, combo:0, wrong:[] },  // 背诵统计 + 错词本
    starPokes:0,                  // 星星彩蛋：累计戳了多少次
    lastSeen:Date.now()
  };
}
function load() {
  let d = null;
  try {
    let raw = localStorage.getItem(SAVE_KEY);
    if (!raw) raw = localStorage.getItem(OLD_KEY); // 迁移旧档
    if (!raw) raw = localStorage.getItem('wordpack_save_v2');
    if (!raw) raw = localStorage.getItem('wordpack_save_v1');
    if (raw) d = JSON.parse(raw);
  } catch (e) {}
  const f = freshSave();
  if (!d) return f;
  const merged = Object.assign(f, d);
  // v3→v4 迁移：旧存档里的卡没有掌握度，一律算"熟卡"——不惩罚已经玩过的玩家
  for (const k in merged.col) {
    if (merged.col[k].m === undefined) {
      merged.col[k].m = MASTER_FULL;
      merged.col[k].rev = Date.now();
    }
  }
  // 遗忘结算：熟卡/精通卡 7 天未复习 → 退一级（只退一级）
  let faded = 0;
  const now = Date.now();
  for (const k in merged.col) {
    const c = merged.col[k];
    if ((c.m||0) >= MASTER_FULL && (now-(c.rev||now)) >= MASTER_REVIEW_MS) {
      c.m = c.m - 1; c.rev = now; faded++;
    }
  }
  if (faded) merged.fadedNotice = faded;
  // 离线收益：每分钟 1 金币，最多 4 小时（挂机不再胜过游玩）
  const mins = Math.max(0, Math.floor((Date.now()-(d.lastSeen||Date.now()))/60000));
  const cap = Math.min(mins, 240);
  if (cap >= 5) { merged.coins += cap; merged.offlineGain = cap; }
  return merged;
}
function save() {
  try { S.lastSeen = Date.now(); localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) {}
}

/* ---------- 通用 ---------- */
function objVals(o) { var a=[], k; for (k in o) { if (Object.prototype.hasOwnProperty.call(o,k)) a.push(o[k]); } return a; }
function esc(s) { return String(s).replace(/[&<>"]/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c])); }
function todayStr() { const d=new Date(); return d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate(); }
function toast(msg) {
  const t = $('toast');
  t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t);
  toast._t = setTimeout(()=>t.classList.remove('show'), 2100);
}
function needExp(level) { return 100 + level * 60; }
function addExp(n) {
  S.exp += n;
  while (S.exp >= needExp(S.level)) {
    S.exp -= needExp(S.level); S.level++;
    S.coins += 100; toast('升级啦！Lv.'+S.level+' · 血量上限 +30，金币 +100'); sfx('up');
  }
}
function unlockAch(id) {
  if (S.ach[id]) return;
  const a = ACHIEVEMENTS.find(x=>x.id===id);
  if (!a) return;
  S.ach[id] = true; S.coins += 50;
  toast('🏆 大结果！成就解锁「'+a.name+'」金币 +50'); sfx('up');
}

/* ---------- 音效（马里奥式方波） ---------- */
let AC = null;
function sfx(type) {
  try {
    AC = AC || new (window.AudioContext||window.webkitAudioContext)();
    const seq = {
      open:   [[520,0],[780,.07]],
      epic:   [[523,0],[659,.08],[880,.16]],
      legend: [[523,0],[659,.1],[784,.2],[1047,.32],[1319,.44],[1568,.56]],
      coin:   [[988,0],[1319,.08]],
      up:     [[440,0],[554,.08],[659,.16],[880,.24]],
      right:  [[659,0],[880,.1]],
      wrong:  [[300,0],[220,.14]],
      win:    [[523,0],[659,.1],[784,.2],[1047,.3],[1319,.42]],
      lose:   [[330,0],[262,.14],[196,.28]],
      poke:   [[880,0],[1175,.06],[1568,.12]],
      sign:   [[659,0],[784,.08],[988,.16],[1319,.24]],
    }[type] || [[520,0]];
    seq.forEach(([f,d])=>{
      const o=AC.createOscillator(), g=AC.createGain();
      o.type = (type==='lose'||type==='wrong')?'sawtooth':'square';
      o.frequency.value=f;
      g.gain.setValueAtTime(0.0001, AC.currentTime+d);
      g.gain.exponentialRampToValueAtTime(0.08, AC.currentTime+d+0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime+d+0.22);
      o.connect(g); g.connect(AC.destination);
      o.start(AC.currentTime+d); o.stop(AC.currentTime+d+0.24);
    });
  } catch (e) {}
}

/* ---------- 抽卡 ---------- */
function rarityRoll(forceMin) {
  const pity = S.pity;
  const p3 = pity>=60 ? 1 : (pity>=50 ? 0.05+(pity-49)*0.085 : 0.012);
  const p2 = 0.11 + (pity>=40 ? 0.05 : 0);
  const x = Math.random();
  let r = x<p3 ? 3 : (x<p3+p2 ? 2 : (x<p3+p2+0.26 ? 1 : 0));
  if (forceMin!==undefined && r<forceMin) r=forceMin;
  return r;
}
function drawOne(pack, forceMin) {
  const r = rarityRoll(forceMin);
  const pool = pack.words.filter(w=>w[3]===r);
  const src = pool.length?pool:pack.words;
  const w = src[Math.floor(Math.random()*src.length)];
  const key = w[0].toLowerCase();
  const isNew = !S.col[key];
  if (isNew) {
    // 抽到只是"遇见"：新卡是生卡，战力 0、不能出战，必须去背诵掌握
    S.col[key]={star:1,frag:0,pack:pack.id,m:0,rev:Date.now(),t:Date.now()};
    S.coins += ECON.coinNew;
    if (!S.firstDraw) { S.coins += ECON.coinFirst; S.firstDraw=true; }
  } else {
    const c=S.col[key]; c.frag=(c.frag||0)+1; S.coins+=ECON.coinDup;
  }
  S.draws++;
  if (r===3) { S.pity=0; unlockAch('legend'); } else S.pity++;
  S.recent.unshift({w:w[0],r:r,p:pack.id,t:Date.now()});
  S.recent=S.recent.slice(0,8);
  return {w:w,isNew:isNew,r:r};
}
function openPack(packId, count) {
  const pack = PACKS.find(p=>p.id===packId);
  if (!pack) return;
  const cost = count===10?ECON.tenCost:ECON.drawCost;
  if (count===10 && S.tickets>0) S.tickets--;
  else if (S.coins<cost) { toast('金币不够，去闯关赚点吧'); return; }
  else S.coins-=cost;

  const cards=[];
  for (let i=0;i<count*5;i++) {
    let force;
    if (count===10 && i===count*5-1) force=2;
    else if (count===10 && i===24 && Math.random()<0.5) force=2;
    cards.push(drawOne(pack,force));
  }
  // 万能碎片：每抽必掉，与抽到什么词无关——成长保底
  S.fragBank = (S.fragBank||0) + (count===10?ECON.fragTen:ECON.fragDraw);
  addExp(count===10?40:12);
  unlockAch('first');
  if (count===10) unlockAch('ten');
  save();
  showCards(pack,cards,count);
  renderAll();
}
function showCards(pack, cards, count) {
  modalPack=pack.id; modalCount=count;
  $('modalTitle').textContent = pack.name+(count===10?' · 十连':'')+' · 不烧心';
  $('modalHint').textContent = '先别急着炫耀，这些都是生卡。背熟了再来说话（明码标价，不烧心）';
  const best = Math.max.apply(null,cards.map(c=>c.r));
  $('modalRarity').textContent = best===3?'★ 夯爆了！传说到手——恭喜喜提一张“得背”的卡':(best===2?'✦ 史诗到手，这张有点东西':'');
  const box=$('modalCards');
  const show=cards.length>10?cards.slice(0,10):cards;
  box.innerHTML=show.map((c,i)=>{
    const w=c.w, st=S.col[w[0].toLowerCase()], star=st?st.star:1;
    const m=st?(st.m===undefined?MASTER_FULL:st.m):0;
    const R=c.r;
    return '<div class="card r'+R+(m<MASTER_FULL?' raw':'')+'" data-r="'+R+'" style="--rc:'+RCOL[R]+';animation-delay:'+(i*0.06)+'s" onclick="flipCard(this)">'+
      '<div class="card-inner">'+
        '<div class="card-back"><div class="cb-emblem"></div><div class="cb-brand">WORD · PACK</div></div>'+
        '<div class="card-face">'+
          '<div class="cf-rays"></div><div class="cf-sheen"></div>'+
          '<div class="cf-banner"><span class="cf-gem">'+GEM[R]+'</span><span class="cf-rar">'+RAR[R]+'</span>'+(R===3?'<span class="cf-crown">♛</span>':'')+'</div>'+
          '<div class="cf-body"><div class="cf-spot"></div><div class="cf-word">'+esc(w[0])+'</div><div class="cf-ph">'+esc(w[1]||'')+'</div>'+(star>1?'<div class="cf-stars">'+'★'.repeat(star)+'</div>':'')+'</div>'+
          '<div class="cf-mean"><span class="cf-tip">释</span>'+esc(w[2]||'')+'</div>'+
          (c.isNew?'<span class="cf-new">NEW</span>':'')+
          '<span class="cf-mst m'+m+'">'+MASTER_NAME[m]+'</span>'+
        '</div>'+
      '</div></div>';
  }).join('');
  if (cards.length>10) box.insertAdjacentHTML('beforeend','<div style="grid-column:1/-1;font-size:12px;font-weight:700;color:var(--text2);padding-top:10px">还有 '+(cards.length-10)+' 张已自动收入图鉴</div>');
  $('againBtn').textContent=count===10?'再十连':'再开一包';
  $('packModal').classList.add('show');
  sfx(best===3?'legend':(best===2?'epic':'open'));
  if (best===3) confetti();
}
function flipCard(el) { el.classList.toggle('flipped'); sfx('coin'); }
function flipAll() {
  document.querySelectorAll('#modalCards .card').forEach((c,i)=>setTimeout(()=>c.classList.add('flipped'), i*80));
}
function closeModal() { $('packModal').classList.remove('show'); }
/* 星星彩蛋：戳一下蹦一句小骚话（有趣不低俗），累计次数进存档。
   提示只在首次出现，点过就消失——轻引导，不强按头。 */
const STAR_QUIPS = [
  '★ 再戳我，我就亮了',
  '★ 星星不生产单词，只搬运欧气',
  '★ 你今天很欧，传说在路上了',
  '★ 生卡不背，等于白抽哦',
  '★ 熟卡才能上场，别急',
  '★ 错词本在偷偷记仇',
  '★ 这波不烧心',
  '★ 夯爆了！',
  '★ 大结果预定',
  '★ 爱你老己，今天也很棒',
  '★ 严肃背单词，从戳星星开始',
  '★ 不吃压力，继续开包',
  '★ 你的胆子真是肥嘟嘟的',
  '★ 人类惧怕时间，时间惧怕野生狗奶',
  '★ 别让单词变成薛定谔的煎饼',
  '★ 老叟戏顽童：这题对你太简单',
  '★ 熊大回眸：答错了？我懂',
  '★ 别薅我，薅卡包去',
  '★ 我这一身金光，全靠你背词',
  '★ 轻轻一碰，欧气 +1',
  '★ 你戳我一下，词库抖三抖',
  '★ 我闪的不是星，是给你加油',
  '★ 今天也是被自己帅醒的星星',
  '★ 背词像吃面，吃了不烧心才对',
  '★ 开包一时爽，背词不能忘',
  '★ 连对五题，你就是考场最靓的仔',
  '★ 传说卡：抽到只是遇见，背会才算拥有',
  '★ 我数过了，你今天已经很努力了',
  '★ 累了就戳我，星星给你充电',
  '★ 单词不会跑，跑的是你的专注力',
  '★ 这一抽，稳得住',
  '★ 有戏！这把有戏！',
  '★ 小星星申请加入你的卡组',
  '★ 别卷了，先抽一包冷静一下',
  '★ 你再不背，熟卡要退休了',
  '★ 前方高能，传说即将降临',
];
let lastQuipIdx = -1;
function pokeStar(el) {
  const svg=el.querySelector('.star-svg')||el;
  // 点击先快速晃几下，结束后清掉内联样式，恢复 CSS 里的持续晃动（infinite）
  svg.style.animation='none'; void svg.offsetWidth;
  svg.style.animation='starHop .26s ease-in-out 6';
  svg.onanimationend=()=>{ svg.style.animation=''; svg.onanimationend=null; };
  sfx('poke');
  S.starPokes=(S.starPokes||0)+1;
  let i; do { i=Math.floor(Math.random()*STAR_QUIPS.length); } while (i===lastQuipIdx && STAR_QUIPS.length>1);
  lastQuipIdx=i;
  let text=STAR_QUIPS[i];
  if ([10,30,50,100,200].includes(S.starPokes)) text='第 '+S.starPokes+' 次戳星星！你俩混熟了 · '+text;
  const old=el.querySelector('.star-quip'); if (old) old.remove();
  const bubble=document.createElement('div');
  bubble.className='star-quip'; bubble.textContent=text;
  el.appendChild(bubble);
  setTimeout(()=>bubble.classList.add('fade'),1900);
  setTimeout(()=>{ if (bubble.parentNode) bubble.remove(); },2350);
  const hint=el.querySelector('.star-hint'); if (hint) hint.remove();
  save();
}
function confetti() {
  const colors=['#e8442f','#ffd23f','#3fa2ec','#5cc24a','#b15ad8','#ff8fb1'];
  for (let i=0;i<70;i++) {
    const p=document.createElement('div');
    p.className='confetti-piece';
    p.style.left=Math.random()*100+'vw';
    p.style.background=colors[i%colors.length];
    p.style.animationDuration=(1.6+Math.random()*1.4)+'s';
    p.style.animationDelay=(Math.random()*.5)+'s';
    p.style.width=(7+Math.random()*7)+'px';
    document.body.appendChild(p);
    setTimeout(()=>p.remove(), 3600);
  }
}

/* ---------- 签到 ---------- */
function signDaily() {
  const t=todayStr();
  if (S.lastSign===t) { toast('今天已经签到过啦'); return; }
  const y=new Date(Date.now()-86400000);
  const yStr=y.getFullYear()+'-'+(y.getMonth()+1)+'-'+y.getDate();
  S.signDays = (S.lastSign===yStr) ? (S.signDays||0)+1 : 1;
  S.lastSign=t;
  const reward = Math.min(ECON.signCap, ECON.signBase + (S.signDays-1)*ECON.signStep);
  S.coins+=reward; addExp(10); save();
  sfx('sign'); toast('签到成功！金币 +'+reward+(S.signDays>=7?' 连续7天！':''));
  renderAll();
}
/* 免费十连券：每 3 个自然日发一次（防止每天白嫖导致金币通胀），真发到背包 */
function claimFree() {
  const t=todayStr();
  if (S.freeDate===t) return false;
  S.freeDate=t;
  const last=new Date(S.lastFreeAt||0);
  const days=Math.floor((Date.now()-last.getTime())/86400000);
  if (!S.lastFreeAt || days>=3) {
    S.tickets=(S.tickets||0)+1;
    S.lastFreeAt=Date.now();
    save();
    return true;    // 本次真发了券
  }
  save();
  return false;     // 今天签到过，但还没到发券间隔
}

/* ---------- 升星 / 兑换 ---------- */
/* 升星吃"万能碎片"为主（每抽必掉，成长可达），同名碎片 1:1 抵扣。
   升到 2/3/4/5 星分别需 15/40/90/180，累计 325。
   配合每抽 +2 / 十连 +25，约 30 抽可把一张卡升到 3 星。 */
const FRAG_NEED=[15,40,90,180];
function upgrade(word) {
  const c=S.col[word.toLowerCase()];
  if (!c) return;
  if ((c.m||0)<MASTER_FULL) { toast('先把「'+word+'」背成熟卡，才能升星'); return; }
  if (c.star>=5) { toast('已经满星啦'); return; }
  const need=FRAG_NEED[c.star-1];
  const own=Math.min(c.frag||0, need);          // 同名碎片优先抵扣
  const fromBank=need-own;                       // 其余用万能碎片补
  if ((S.fragBank||0)<fromBank) {
    toast('万能碎片不够，还差 '+(fromBank-(S.fragBank||0))+'（每抽都会掉）');
    return;
  }
  c.frag-=own; S.fragBank-=fromBank; c.star++;
  if (c.star>=3) unlockAch('star3');
  save(); renderAll();
  toast(word+' 升到 '+c.star+' 星！'+(own?'（同名碎片抵扣 '+own+'）':'')); sfx('up');
}
function redeem(word, packId) {
  const key=word.toLowerCase();
  if (S.col[key]) { toast('已经拥有这张卡了'); return; }
  const cost=ECON.redeemCost;
  if ((S.fragBank||0)<cost) { toast('万能碎片不够，还差 '+(cost-(S.fragBank||0))+'（每抽都会掉）'); return; }
  S.fragBank-=cost;
  S.col[key]={star:1,frag:0,pack:packId,m:0,rev:Date.now(),t:Date.now()};
  save(); renderAll();
  toast('兑换成功！'+word+' 已收入图鉴，去背诵掌握它'); sfx('coin');
}

/* ---------- 背诵系统：把学习变成变强的唯一路径 ---------- */
function findWord(key) {
  for (const p of PACKS) { const w=p.words.find(x=>x[0].toLowerCase()===key); if (w) return {w:w,pack:p}; }
  return null;
}
let studyQueue=[];        // 本轮题目 [{key,type,correct,opts}]
let studyPos=0;           // 当前题号
let studyRight=0;         // 本轮答对
let studyMode='mix';      // mix | wrong（错词本模式）
let studyPack=null;       // 当前卡包 id

function speak(text) {
  try {
    if (!window.speechSynthesis) { toast('此浏览器不支持朗读，可看音标背'); return; }
    window.speechSynthesis.cancel();
    const u=new SpeechSynthesisUtterance(text);
    u.lang='en-US'; u.rate=.82;
    window.speechSynthesis.speak(u);
  } catch(e) { toast('朗读不可用，可看音标背'); }
}

/* 挑题：生卡优先 → 遗忘到期 → 见习 → 熟卡 → 精通；每轮 10 题 */
function pickStudy(packId, mode) {
  const pack=PACKS.find(p=>p.id===packId);
  if (!pack) return [];
  const now=Date.now();
  let cand;
  if (mode==='wrong') {
    // 错词本是全局的：跨所有卡包挑尚未精通的错词，不受当前所选包限制
    cand=(S.study.wrong||[]).map(key=>{
      const rec=S.col[key];
      if (!rec || rec.m===undefined || rec.m>=3) return null;
      const got=findWord(key);
      return got?{w:got.w,key:key,rec:rec}:null;
    }).filter(Boolean);
  } else {
    cand = pack.words.map(w=>({w:w,key:w[0].toLowerCase(),rec:S.col[w[0].toLowerCase()]}))
      .filter(x=>x.rec && x.rec.m!==undefined && x.rec.m<3);   // 已拥有、未精通
  }
  const pri = x => {
    const m=x.rec.m||0;
    const due=(now-(x.rec.rev||now))>=MASTER_REVIEW_MS;
    if (m===0) return 100;          // 生卡最优先
    if (due) return 90;             // 该复习了
    if (m===1) return 70;
    return 40;                      // 熟卡巩固
  };
  cand.sort((a,b)=>pri(b)-pri(a) || Math.random()-.5);
  return cand.slice(0,10).map(x=>x.key);
}
const QTYPES=['en2cn','cn2en','listen'];
/* 统一出题引擎：背诵与战斗共用。type 可指定；lock 则强制某题型（敌人特性）。
   correct 与 opts 在同一次生成里定死，显示与判定用同一份，杜绝重排错配。 */
function makeQuestion(key, forceType) {
  const got=findWord(key);
  if (!got) return null;
  const w=got.w, pack=got.pack;
  const type=forceType || QTYPES[studyPos%3];    // 三种题型轮换；战斗可指定
  const pool=pack.words.filter(x=>x[0].toLowerCase()!==key && x[2] && x[2]!==(w[2]||''));
  const distract=[];
  while (distract.length<3 && pool.length) {
    const x=pool.splice(Math.floor(Math.random()*pool.length),1)[0];
    const val=(type==='en2cn'||type==='listen')?x[2]:x[0];
    if (!distract.includes(val)) distract.push(val);
  }
  const correct=(type==='en2cn'||type==='listen')?(w[2]||'（暂无释义）'):w[0];
  const opts=[correct,...distract].sort(()=>Math.random()-.5);
  return {key:key,type:type,correct:correct,opts:opts,w:w};
}
function startStudy(packId, mode) {
  studyPack=packId; studyMode=mode||'mix';
  studyQueue=pickStudy(packId, studyMode);
  studyPos=0; studyRight=0;
  if (!studyQueue.length) {
    if (studyMode==='wrong') {
      // 错词本剩余待复习数（已精通的错词不再算）
      const pending=(S.study.wrong||[]).filter(k=>S.col[k]&&(S.col[k].m===undefined||S.col[k].m<3)).length;
      toast(pending?'错词全拿下了，可以骄傲三秒':'错词本空空如也，先去背几题攒点“仇人”');
    } else {
      const pack=PACKS.find(p=>p.id===packId);
      const owned=pack?pack.words.filter(w=>S.col[w[0].toLowerCase()]).length:0;
      // 关键区分：一张卡都没有 vs 有卡但全精通了——不能混为一谈
      toast(owned ? '这个包你已经拿捏了，换个包找点罪受' : '这个包还是空的，先去开两包再说');
    }
    return;
  }
  go('study'); nextStudyQ();
}
function nextStudyQ() {
  if (studyPos>=studyQueue.length) { finishStudy(); return; }
  // 题目一旦生成就固定存回队列——显示与判点用同一份，避免干扰项重排导致答案对不上
  const q=makeQuestion(studyQueue[studyPos]);
  if (!q) { studyPos++; nextStudyQ(); return; }
  studyQueue[studyPos]=q;
  const rec=S.col[q.key], m=rec.m||0;
  const typeName={en2cn:'看英选汉',cn2en:'看汉选英',listen:'听音选义'}[q.type];
  let prompt;
  if (q.type==='en2cn') prompt='<div class="study-word">'+esc(q.w[0])+'</div><div class="study-ph">'+esc(q.w[1]||'')+'</div>';
  else if (q.type==='cn2en') prompt='<div class="study-word cn">'+esc(q.w[2]||'')+'</div><div class="study-ph">选出对应的英文单词</div>';
  else prompt='<button class="speak-btn" onclick="speak(\''+esc(q.w[0])+'\')">🔊 点我听发音</button><div class="study-ph">听发音，选出正确释义</div>';
  $('studyBox').innerHTML=
    '<div class="study-meta">第 '+(studyPos+1)+' / '+studyQueue.length+' 题 · '+typeName+' · '+MASTER_NAME[m]+'</div>'+
    prompt+
    '<div class="study-opts">'+q.opts.map((o,i)=>'<button class="qopt" id="qopt'+i+'" onclick="answerStudy('+i+','+(o===q.correct?'true':'false')+')">'+esc(o)+'</button>').join('')+'</div>'+
    '<div class="quiz-feedback" id="studyFb">选出来，答对就能让这张卡变强</div>'+
    '<button class="btn primary" id="studyNext" style="display:none;margin-top:12px" onclick="nextStudyQ()">下一题 →</button>';
}
/* 高级包图鉴里程碑：掌握 100 词解锁专属成就（难词值得一个"大结果"） */
function checkScholarAch() {
  const groups=[['ky','scholar_ky'],['ielts','scholar_ielts'],['gre','scholar_gre']];
  for (const [id,ach] of groups) {
    const pack=PACKS.find(p=>p.id===id);
    if (!pack) continue;
    const n=pack.words.filter(w=>{const c=S.col[w[0].toLowerCase()];return c&&(c.m||0)>=MASTER_FULL;}).length;
    if (n>=100) unlockAch(ach);
  }
}
function answerStudy(idx, isRight) {
  for (let i=0;i<4;i++) { const b=$('qopt'+i); if (b) b.disabled=true; }
  const q=studyQueue[studyPos];   // 用显示时的同一份题目
  const rec=S.col[q.key];
  const oldM=rec.m||0;
  const fb=$('studyFb');
  S.study.done++; S.quizTotal++;
  if (isRight) {
    $('qopt'+idx).classList.add('right');
    rec.m=Math.min(3, oldM+1); rec.rev=Date.now();   // 答对涨掌握度
    S.study.correct++; S.study.combo++; S.quizCorrect++;
    const combo=S.study.combo;
    const base=combo>=5?6:(combo>=3?4:2);           // 连对奖励递增
    const fw=findWord(q.key);
    const packId=S.col[q.key].pack || (fw && fw.pack && fw.pack.id) || 'zk';
    const d=diffOf(packId);
    const gain=Math.round(base*d.m);                // C方案：越难的词，背会回报越高；价格与战力不变
    S.coins+=gain; addExp(Math.max(2,Math.round(2*d.m)));
    let msg='✅ 答对！金币 +'+gain+'（连对 '+combo+(d.m>1?' · '+d.label:'')+'）';
    if (rec.m>oldM) {
      msg+=' · <b>'+esc(q.w[0])+' 进阶为'+MASTER_NAME[rec.m]+'！</b>';
      sfx('up');
      if (rec.m===MASTER_FULL) unlockAch('master1');
      if (rec.m===3) unlockAch('master3');
      const mastered=objVals(S.col).filter(c=>(c.m||0)>=MASTER_FULL).length;
      if (mastered>=10) unlockAch('master10');
      if (mastered>=50) unlockAch('master50');
    } else sfx('right');
    checkScholarAch();
    fb.innerHTML=msg; fb.style.color='var(--green-d)';
    // 从错词本移除
    if (S.study.wrong) S.study.wrong=S.study.wrong.filter(k=>k!==q.key);
  } else {
    $('qopt'+idx).classList.add('wrong');
    for (let i=0;i<4;i++) { const b=$('qopt'+i); if (b && b.textContent===q.correct) b.classList.add('right'); }
    S.study.combo=0;
    if (!S.study.wrong.includes(q.key)) S.study.wrong.push(q.key);  // 进错词本
    fb.innerHTML='❌ 答错了？不吃压力，正确答案已标绿 · 进错词本下次拿捏'; fb.style.color='var(--brick)';
    sfx('wrong');
  }
  studyRight+=(isRight?1:0);
  const nb=$('studyNext'); if (nb) nb.style.display='';
  save(); renderRes();
}
function finishStudy() {
  const wrongN=(S.study.wrong||[]).length;
  $('studyBox').innerHTML=
    '<div class="study-done"><div class="done-star">🏆</div>'+
    '<h2>大结果！背诵完成</h2>'+
    '<p>本轮答对 <b>'+studyRight+'</b> / '+studyQueue.length+' 题 · 爱你老己，又多会了几个词</p>'+
    '<p>错词本现有 <b>'+wrongN+'</b> 个词待攻克</p>'+
    '<div class="btns" style="justify-content:center">'+
      '<button class="btn" onclick="go(\'study\')">返回背诵</button>'+
      (wrongN?'<button class="btn primary" onclick="startStudy(\''+studyPack+'\',\'wrong\')">专攻错词</button>':'')+
      '<button class="btn green" onclick="go(\'packs\')">再抽一包</button>'+
    '</div></div>';
  sfx('win');
}
/* 图鉴里点卡 = 单卡速背（复用同一引擎，只考一张） */
function openQuiz(word) {
  const key=word.toLowerCase();
  if (!S.col[key]) return;
  studyPack=S.col[key].pack; studyMode='single';
  studyQueue=[key]; studyPos=0; studyRight=0;
  nextStudyQ();
}
function closeQuiz() { $('packModal').classList.remove('show'); }

/* ---------- 闯关 ---------- */
function bondBonus(deck) {
  if (deck.length<3) return 0;
  const packs=deck.map(c=>S.col[c.w[0].toLowerCase()].pack);
  const counts={}; packs.forEach(p=>counts[p]=(counts[p]||0)+1);
  const max=Math.max(...objVals(counts));
  return max>=3 ? 0.2 : (max===2 ? 0.1 : 0);
}
/* 卡组只收"已掌握"（熟卡及以上）的卡；生卡/见习战力不足，不能出战。
   ——这是"抽到≠拥有"的核心：想变强必须先把词背会。 */
function bestDeck() {
  return Object.keys(S.col).map(k=>{
    const rec=S.col[k], w=findWord(k);
    if (!w || (rec.m||0)<MASTER_FULL) return null;
    return {w:w.w,star:rec.star,m:rec.m,power:cardPower(w.w)};
  }).filter(Boolean).sort((a,b)=>b.power-a.power).slice(0,5);
}
function cardPower(w) {
  const c=S.col[w[0].toLowerCase()];
  if (!c) return 0;
  const star=c.star||1;
  const m=c.m===undefined?MASTER_FULL:c.m;   // 兼容旧档（无 m 字段按熟卡）
  return Math.round(BASE[w[3]]*(1+0.5*(star-1))*MASTER_MUL[m]);
}
function stageScale() { return 1 + (S.cycle-1)*0.6; }
/* 我方 HP 随等级与卡组成长：底血 200 + 等级×30 + 卡组星数×60。
   初始 200，5 张 3 星 +5 级 ≈ 950，能扛住后段关卡 8-10 回合。
   （经 sim_balance.js 验证：14 天可通 10 关） */
function myMaxHp() {
  return 200 + (S.level-1)*30 + bestDeck().reduce((a,c)=>a+c.star*60,0);
}
function critChance(deck) {
  const avgR=deck.length?deck.reduce((a,c)=>a+c.w[3],0)/deck.length:0;
  return 0.10 + avgR*0.04;   // 卡组越稀有暴击越高：0.10 → 0.22
}
/* ===== 战斗 = 考场：出战卡轮流出题，答对才造成伤害 =====
   背诵页是练习场（安全、可反复），闯关是考场（答错会被反击、有失败成本）。
   一张卡答对 → 该卡战力×连击倍率 造成伤害；答错 → 断连击 + 敌人反击（有的敌人还回血）。
   战力决定"每刀多重"，答题决定"这一刀砍不砍得中"——想赢既要背熟，也要真会。 */
function traitOf(st) { return (st.tr||{k:'none',d:''}); }
function resetBattle() {
  const st=STAGES[stageIdx], sc=stageScale();
  battle={ eh:Math.round(st.hp*sc), mh:myMaxHp(), mhMax:myMaxHp(), over:false,
           combo:0, maxCombo:0, right:0, wrong:0, q:null, deckIdx:0, answers:0 };
  $('battleLog').dataset.hist='';
  const qa=$('quizArea'); if (qa) qa.innerHTML='';
  renderBattle();
  $('battleLog').innerHTML='点击「⚔️ 开战」进入答题战斗：出战卡轮流出题，<b>答对才造成伤害</b>，连对伤害越来越高。';
}
/* 按敌人特性决定本回合题型 */
function battleQuestionType() {
  const tr=traitOf(STAGES[stageIdx]).k;
  if (tr.indexOf('lock:')===0) return tr.slice(5);
  if (tr==='chaos'||tr==='boss') return QTYPES[Math.floor(Math.random()*3)];
  return QTYPES[battle.answers%3];
}
/* 从出战卡组里轮流出一张卡来出题 */
function nextBattleQ() {
  if (!battle||battle.over) return;
  const deck=bestDeck();
  if (!deck.length) { toast('没有熟卡能出战——去「背诵」页把卡背熟'); return; }
  // 轮流出题；若某张卡词库缺条目，最多把整组试一遍，绝不无限递归
  let q=null;
  for (let tries=0; tries<deck.length; tries++) {
    const card=deck[battle.deckIdx%deck.length];
    battle.deckIdx++;
    q=makeQuestion(card.w[0].toLowerCase(), battleQuestionType());
    if (q) break;
  }
  if (!q) return;   // 整组都无法出题（异常存档），保持安静，下次交互再试
  battle.answers++;
  battle.q=q;
  renderBattleQuiz();
}
function battleCardPower(q) {
  return cardPower(q.w);
}
/* 答对一击：卡战力 × 全局系数 × 连击倍率 × 特性修正 */
function battleHit(isRight) {
  if (!battle||battle.over||!battle.q) return;
  const st=STAGES[stageIdx], sc=stageScale(), deck=bestDeck(), tr=traitOf(st);
  const q=battle.q;
  const fb=$('quizFb');
  let line='';

  if (isRight) {
    battle.combo++; battle.maxCombo=Math.max(battle.maxCombo,battle.combo); battle.right++;
    const comboBonus=(tr.k==='combo2'||tr.k==='boss')?0.30:0.16;   // 特性：连击加成翻倍
    const comboMul=1+Math.min(battle.combo-1,10)*comboBonus;
    const critCh=critChance(deck)*(tr.k==='crit2'||tr.k==='boss'?2:1);
    const crit=Math.random()<Math.min(0.9,critCh);
    let dmg=battleCardPower(q)*HIT_SCALE*comboMul*(1+bondBonus(deck))*(crit?1.6:1);
    if (tr.k.indexOf('armor:')===0) dmg=Math.max(1,dmg-parseInt(tr.k.split(':')[1],10));
    dmg=Math.round(dmg);
    battle.eh-=dmg;
    S.quizCorrect++; S.quizTotal++;
    if (battle.combo>=5) unlockAch('combo5');
    if (battle.combo>=10) unlockAch('combo10');
    line='✅ 答对「'+esc(q.w[0])+'」→ '+dmg+' 伤害'+(crit?' 💥暴击':'')+(battle.combo>=2?' · '+battle.combo+' 连击':'')+(comboBonus>0.16?' · 连击加成×2':'');
    if (fb) { fb.innerHTML=line; fb.style.color='var(--green-d)'; }
    sfx(crit?'epic':'right');
  } else {
    battle.combo=0; battle.wrong++;
    S.quizTotal++;
    if (!S.study.wrong.includes(q.key)) S.study.wrong.push(q.key);
    let back=Math.round(st.atk*sc*(0.85+Math.random()*0.3));
    if (tr.k==='rage') back=Math.round(back*1.6);
    battle.mh-=back;
    let heal=0;
    if (tr.k==='vamp') { heal=Math.round(back*0.6); battle.eh=Math.min(Math.round(st.hp*sc),battle.eh+heal); }
    line='❌ 答错「'+esc(q.w[0])+'」→ 敌人反击 '+back+' 点'+(heal?'，并回血 '+heal:'');
    if (fb) { fb.innerHTML=line; fb.style.color='var(--brick)'; }
    sfx('wrong');
  }
  hitFx(isRight);
  const prev=$('battleLog').dataset.hist||'';
  $('battleLog').dataset.hist=(line+'<br>'+prev).split('<br>').slice(0,6).join('<br>');
  $('battleLog').innerHTML=$('battleLog').dataset.hist;

  if (battle.eh<=0) { battleFinish(true); return; }
  if (battle.mh<=0) { battle.mh=0; battleFinish(false,'倒下'); return; }
  if (battle.answers>=MAX_BATTLE_Q) { battleFinish(false,'题数耗尽'); return; }
  renderBattle(); save();
}
function answerBattle(idx, isRight) {
  if (!battle||battle.over||!battle.q) return;
  for (let i=0;i<4;i++) { const b=$('bq'+i); if (b) b.disabled=true; }
  const correctTxt=battle.q.correct;
  for (let i=0;i<4;i++) { const b=$('bq'+i); if (b && b.textContent===correctTxt) b.classList.add('right'); }
  if (!isRight) { const b=$('bq'+idx); if (b) b.classList.add('wrong'); }
  battleHit(isRight);
}
function fight() {
  if (!battle||battle.over) return;
  if (stageIdx>S.stage) { toast('这一关还没解锁，先通关第 '+(S.stage+1)+' 关'); return; }
  const deck=bestDeck();
  if (!deck.length) { toast('没有熟卡能出战——去「背诵」页把卡背熟'); return; }
  if (!battle.q) nextBattleQ();
}
/* 兼容旧测试：无脑全对推进战斗 */
function fightAuto() {
  let guard=0;
  while (battle && !battle.over && guard++<500) {
    if (!battle.q) nextBattleQ();
    if (battle.q) answerBattle(0,true);
  }
}
function battleFinish(win, reason) {
  battle.over=true; battle.q=null; battle.reason=reason||'';
  const st=STAGES[stageIdx], sc=stageScale();
  let coins=0;
  if (win) {
    const firstClear=S.stage<stageIdx+1;
    coins=Math.round(st.reward[0]*sc*(firstClear?1:0.15));
    S.coins+=coins;
    if (firstClear) S.tickets+=st.reward[1];
    addExp(coins);
    if (firstClear) S.stage=stageIdx+1;
    if (stageIdx===0) unlockAch('clear');
    if (battle.maxCombo>=5) unlockAch('combo5');
    if (battle.maxCombo>=10) unlockAch('combo10');
    if (battle.mh>=battle.mhMax) unlockAch('flawless');   // 用开战时的血量快照，避免结算升级干扰
    if (stageIdx===STAGES.length-1 && S.stage>=STAGES.length && S.cycle===1) unlockAch('cycle2');
    sfx('win'); confetti();
    toast('大结果！通关金币 +'+coins+(battle.maxCombo>=5?' · 最高 '+battle.maxCombo+' 连击夯爆了':''));
  } else {
    sfx('lose');
    toast(reason==='题数耗尽'?'题数用尽，战力不足——去背熟卡/升星再来':'被打趴了？不吃压力，回去把词背熟再来');
  }
  save(); renderAll();
  renderBattleResult(win,coins,reason);
}
function hitFx(isRight) {
  const enemy=$('enemyEmoji');
  if (enemy) {
    enemy.classList.remove('hit','hurt'); void enemy.offsetWidth;
    enemy.classList.add(isRight?'hit':'hurt');
    setTimeout(()=>enemy.classList.remove('hit','hurt'),380);
  }
  const layer=$('dmgLayer');
  if (layer) {
    const d=document.createElement('div');
    d.className='dmg-float '+(isRight?'good':'bad');
    d.textContent=isRight?('-'+battle.combo+' HIT!'):'MISS!';
    d.style.left=(40+Math.random()*20)+'%';
    layer.appendChild(d);
    setTimeout(()=>d.remove(),900);
  }
}
function renderBattleQuiz() {
  const q=battle.q, box=$('quizArea');
  if (!box||!q) return;
  const typeName={en2cn:'看英选汉',cn2en:'看汉选英',listen:'听音选义'}[q.type];
  let prompt;
  if (q.type==='en2cn') prompt='<div class="bq-word">'+esc(q.w[0])+'</div><div class="bq-ph">'+esc(q.w[1]||'')+'</div>';
  else if (q.type==='cn2en') prompt='<div class="bq-word cn">'+esc(q.w[2]||'')+'</div><div class="bq-ph">选出对应的英文单词</div>';
  else prompt='<button class="speak-btn" onclick="speak(\''+esc(q.w[0])+'\')">🔊 点我听发音</button><div class="bq-ph">听发音，选出正确释义</div>';
  box.innerHTML=
    '<div class="bq-top"><span class="bq-tag">'+typeName+'</span><span class="bq-combo">'+(battle.combo>=2?'🔥 '+battle.combo+' 连击':'')+'</span></div>'+
    prompt+
    '<div class="study-opts">'+q.opts.map((o,i)=>'<button class="qopt" id="bq'+i+'" onclick="answerBattle('+i+','+(o===q.correct?'true':'false')+')">'+esc(o)+'</button>').join('')+'</div>'+
    '<div class="quiz-feedback" id="quizFb">答对才造成伤害 · 连对伤害越来越高</div>';
}
function renderBattleResult(win,coins,reason) {
  const box=$('quizArea'); if (!box) return;
  const loseTip = reason==='题数耗尽'
    ? '<p class="mini">已答满 '+MAX_BATTLE_Q+' 题仍未击败——<b>战力不足</b>。去背诵页把卡背成精通、再升星，卡越强每刀越疼。</p>'
    : '<p class="mini">熊大回眸——你倒下了。答错的词已进错词本，去背诵页练熟再来。</p>';
  box.innerHTML='<div class="study-done"><div class="done-star">'+(win?'🏆':'💤')+'</div>'+
    '<h2>'+(win?'大结果！闯关成功':(reason==='题数耗尽'?'战力不足':'挑战失败'))+'</h2>'+
    '<p>答对 <b>'+battle.right+'</b> / '+(battle.right+battle.wrong)+' 题 · 最高 <b>'+battle.maxCombo+'</b> 连击</p>'+
    (win?'<p>获得 <b>'+coins+'</b> 金币</p>':loseTip)+
    '<div class="btns" style="justify-content:center">'+
      '<button class="btn primary" onclick="resetBattle()">再战一次</button>'+
      (battle.wrong?'<button class="btn" onclick="startStudy(\''+(codexPack||(PACKS[0]&&PACKS[0].id))+'\',\'wrong\')">专攻错词</button>':'')+
      '<button class="btn green" onclick="go(\'packs\')">再开一包</button>'+
    '</div></div>';
}
function nextCycle() {
  if (S.stage<STAGES.length) { toast('先通关全部 10 关'); return; }
  S.cycle=(S.cycle||1)+1; save();
  unlockAch('cycle2'); renderAll();
  toast('开启第 '+S.cycle+' 周目！敌人变强了'); sfx('legend');
}

/* ---------- 渲染 ---------- */
function renderAll() { renderRes(); renderHome(); renderPacks(); renderCodex(); renderStages(); renderBattle(); renderStudy(); }
function masteredCount() { return objVals(S.col).filter(c=>(c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL).length; }

function renderRes() {
  $('rCoin').textContent=S.coins;
  $('rTicket').textContent=S.tickets;
  $('rLv').textContent=S.level;
  $('rXpBar').style.width=Math.min(100,S.exp/needExp(S.level)*100)+'%';
}
function renderHome() {
  $('sDraws').innerHTML=S.draws+'<small>包</small>';
  $('sCodex').innerHTML=masteredCount()+'<small>已掌握 / '+ownedCount()+' 拥有</small>';
  let legend=0;
  for (const k of Object.keys(S.col)) { const g=findWord(k); if (g&&g.w[3]===3) legend++; }
  $('sLegend').innerHTML=legend+'<small>张</small>';
  if ($('sMastered')) $('sMastered').innerHTML=masteredCount()+'<small>张</small>';
  $('sStage').innerHTML=(S.stage||0)+'<small>关</small>';
  if ($('foldStatsSummary')) $('foldStatsSummary').textContent=masteredCount()+' 熟卡 · '+(S.draws||0)+' 包';
  $('pityLeft').textContent=Math.max(0,60-S.pity);
  $('pityBar').style.width=Math.min(100,S.pity/60*100)+'%';

  // 签到
  const dots=$('dailyDots'); let html='';
  for (let i=1;i<=7;i++) html+='<div class="ddot '+(i<=(S.signDays||0)?'done':'')+(i===(S.signDays||0)+1?' today':'')+'">'+i+'</div>';
  dots.innerHTML=html;
  const signed=S.lastSign===todayStr();
  $('signBtn').textContent=signed?'今日已签':'领 '+(100+(S.signDays||0)*20)+'🪙';
  $('signBtn').disabled=signed;

  // 最近抽到
  const rec=$('recentDeck');
  if (!S.recent.length) { rec.innerHTML='<div class="mini">还没开过包，去卡牌页抽一发吧。</div>'; }
  else rec.innerHTML=S.recent.slice(0,5).map(x=>{
    const st=S.col[x.w.toLowerCase()];
    return '<div class="deck-card" style="--rc:'+RCOL[x.r]+'"><div class="r" style="color:var(--rc)">'+RAR[x.r]+'</div><div class="w">'+esc(x.w)+'</div><div class="p">'+(st?'★'.repeat(st.star):'')+'</div></div>';
  }).join('');

  // 成就
  const got=ACHIEVEMENTS.filter(a=>S.ach[a.id]).length;
  $('achCount').textContent=got+'/'+ACHIEVEMENTS.length;
  $('achRow').innerHTML=ACHIEVEMENTS.map(a=>'<div class="badge '+(S.ach[a.id]?'got':'')+'" title="'+a.desc+'">'+(S.ach[a.id]?'🏆':'🔒')+' '+a.name+'</div>').join('');
  renderNextStep();
}
/* 智能行动条：给玩家一句「现在该干嘛」，把抽→背→打→抽的断点补上。
   优先级：错词 > 快忘的卡 > 首抽引导 > 生卡待背 > 有券开包 > 够钱抽卡 > 可闯关。
   纯读取存档、不动数值；无内联事件以外的依赖，测试桩下也能安全跑。 */
function nextStepInfo() {
  const now=Date.now();
  const col=S.col||{};
  const cards=objVals(col);
  const wrong=(S.study&&S.study.wrong||[]).filter(k=>col[k]&&(col[k].m===undefined||col[k].m<3)).length;
  const due=cards.filter(c=>(c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL && (now-(c.rev||now))>=MASTER_REVIEW_MS*0.8).length;
  const raw=cards.filter(c=>(c.m||0)<MASTER_FULL).length;
  const mastered=cards.filter(c=>(c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL).length;
  if (wrong>=3) return {ico:'🔁',k:'back',t:'错词本攒了 '+wrong+' 个仇人',s:'专攻一遍，别让它们一直有别名',btn:'去纠错',act:'wrong'};
  if (due>=3) return {ico:'⏰',k:'review',t:'有 '+due+' 张卡快忘了',s:'再不复习就要掉级，回来盘一下',btn:'去复习',act:'mix'};
  if (!S.firstDraw||!cards.length) return {ico:'🎴',k:'pack',t:'第一步：先开一包',s:(S.tickets>0?'你有免费十连券，白嫖不亏':'首次开包还送 50 金币'),btn:'去开包',act:'pack'};
  if (raw>=5) return {ico:'🧠',k:'study',t:'手里有 '+raw+' 张生卡还没背',s:'生卡战力 0，背熟才能上场',btn:'去背诵',act:'mix'};
  if (S.tickets>0) return {ico:'🎟️',k:'pack',t:'免费券还在，别放着发霉',s:'十连保底史诗以上，现在就用',btn:'去开包',act:'pack'};
  if (S.coins>=ECON.drawCost) return {ico:'🪙',k:'pack',t:'金币够抽一发了',s:'越难的包，背会词回报越高',btn:'去开包',act:'pack'};
  if (mastered>=5 && S.stage<STAGES.length) return {ico:'⚔️',k:'battle',t:'熟卡够多了，去验验货',s:'第 '+(S.stage+1)+' 关等你，答对才打人',btn:'去闯关',act:'battle'};
  return {ico:'🧠',k:'study',t:'金币不多，背词也能赚',s:'每答对一题都有金币，连对更多',btn:'去背诵',act:'mix'};
}
function renderNextStep() {
  const box=$('nextStep'); if (!box) return;
  const n=nextStepInfo();
  let act;
  if (n.act==='pack') act="go('cards')";
  else if (n.act==='battle') act="go('battle')";
  else act="go('study');startStudy(codexPack,'"+n.act+"')";
  box.className='next-step ns-'+n.k;
  box.innerHTML='<span class="ns-ico">'+n.ico+'</span>'+
    '<span class="ns-copy"><b>'+esc(n.t)+'</b><small>'+esc(n.s)+'</small></span>'+
    '<button class="btn sm" onclick="'+act+'">'+n.btn+'</button>';
}
function ownedCount() { return Object.keys(S.col).length; }
function totalCards() { return PACKS.reduce((a,p)=>a+p.words.length,0); }

function renderPacks() {
  for (const [targetId,kind] of [['examPacks','exam'],['themePacks','theme']]) {
    const el=$(targetId);
    el.innerHTML=PACKS.filter(p=>p.kind===kind).map(p=>{
      const owned=p.words.filter(w=>S.col[w[0].toLowerCase()]).length;
      const pct=Math.round(owned/p.words.length*100);
      const d=diffOf(p.id);
      return '<div class="pack" style="--pc:'+p.color+'">'+
        '<div class="pack-icon">'+p.icon+'</div>'+
        '<h3>'+esc(p.name)+'</h3>'+
        '<div class="sub">'+p.words.length+' 张卡 · 已收集 '+owned+' 张<br>'+d.label+' · 背会回报 ×'+d.m.toFixed(2)+'</div>'+
        '<div class="row"><span class="price">🪙 100/抽</span><span class="cnt">图鉴 '+pct+'%</span></div>'+
        '<div class="bar"><i style="width:'+pct+'%"></i></div>'+
        '<div class="btns">'+
          '<button class="btn sm" onclick="openPack(\''+p.id+'\',1)">单抽</button>'+
          '<button class="btn primary sm" onclick="openPack(\''+p.id+'\',10)">十连'+(S.tickets>0?'（券）':'')+'</button>'+
        '</div></div>';
    }).join('');
  }
}
function renderCodex() {
  $('fragBankLab').textContent=S.fragBank||0;
  const tabs=$('codexTabs');
  tabs.innerHTML=PACKS.map(p=>'<button class="tab '+(p.id===codexPack?'active':'')+'" onclick="switchCodex(\''+p.id+'\')">'+esc(p.name)+'</button>').join('');
  const pack=PACKS.find(p=>p.id===codexPack)||PACKS[0];
  if (!pack) return;
  $('codexPackName').textContent=pack.name;
  const got=pack.words.filter(w=>S.col[w[0].toLowerCase()]).length;
  const mast=pack.words.filter(w=>{const c=S.col[w[0].toLowerCase()];return c&&(c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL;}).length;
  $('codexCount').textContent='掌握 '+mast+' / 拥有 '+got+' / 共 '+pack.words.length;
  const sch={ky:'scholar_ky',ielts:'scholar_ielts',gre:'scholar_gre'}[pack.id];
  if (sch) $('codexCount').textContent += (S.ach[sch]?' · 🏆专属成就达成':' · 掌握100词解锁专属成就');
  $('codexBar').style.width=Math.round(mast/pack.words.length*100)+'%';
  const show=pack.words.slice(0,300);
  $('codexGrid').innerHTML=show.map(w=>{
    const c=S.col[w[0].toLowerCase()];
    const m=c?(c.m===undefined?MASTER_FULL:c.m):-1;
    const mastered=m>=MASTER_FULL;
    let cls, onclick, meaning, sub;
    if (!c) { cls='locked'; onclick='redeem(\''+esc(w[0])+'\',\''+pack.id+'\')'; meaning='???'; sub='🔓 60碎'; }
    else if (!mastered) { cls='unmastered'; onclick='openQuiz(\''+esc(w[0])+'\')'; meaning='未掌握'; sub=MASTER_NAME[m]+' · 去背诵'; }
    else { cls='owned'+(m===3?' mastered':''); onclick='openQuiz(\''+esc(w[0])+'\')'; meaning=esc(w[2]||''); sub=MASTER_NAME[m]+' '+'★'.repeat(c.star); }
    return '<div class="cx '+cls+'" style="--rc:'+RCOL[w[3]]+'" onclick="'+onclick+'" title="点击背诵/查看">'+
      '<div class="w">'+esc(w[0])+'</div><div class="m">'+meaning+'</div><div class="s">'+sub+'</div>'+
    '</div>';
  }).join('');
  if (pack.words.length>300) $('codexGrid').insertAdjacentHTML('beforeend','<div class="mini" style="grid-column:1/-1;padding:12px">仅显示前 300 张，抽到更多会持续收录</div>');
}
function switchCodex(id) { codexPack=id; renderCodex(); }

/* ---------- 背诵页渲染 ---------- */
function renderStudy() {
  const tabs=$('studyTabs');
  if (tabs) tabs.innerHTML=PACKS.map(p=>{
    const own=p.words.filter(w=>S.col[w[0].toLowerCase()]).length;
    const mast=p.words.filter(w=>{const c=S.col[w[0].toLowerCase()];return c&&(c.m===undefined?MASTER_FULL:c.m)>=MASTER_FULL;}).length;
    return '<button class="tab '+(p.id===codexPack?'active':'')+'" onclick="switchStudy(\''+p.id+'\')">'+esc(p.name)+' <span class="tab-n">'+mast+'/'+own+'</span></button>';
  }).join('');
  const st=S.study||{done:0,correct:0,combo:0,wrong:[]};
  if ($('studyTotal')) $('studyTotal').textContent=st.done||0;
  if ($('studyAcc')) $('studyAcc').textContent=(st.done?Math.round(st.correct/st.done*100):0)+'%';
  if ($('studyCombo')) $('studyCombo').textContent=st.combo||0;
  if ($('wrongCount')) $('wrongCount').textContent=(st.wrong||[]).length;
  if ($('studyBox') && studyPos>=studyQueue.length && !$('studyBox').innerHTML) {
    $('studyBox').innerHTML='<div class="study-idle"><div class="idle-star">📖</div><p>选一个卡包，开始把这些'+'<b>抽到的词背成自己的</b>'+'</p><p class="mini">生卡不能出战——每答对一次，卡就变强一点</p></div>';
  }
}
function switchStudy(id) { codexPack=id; renderStudy(); }

function renderStages() {
  $('stageTabs').innerHTML=STAGES.map((s,i)=>{
    const done=i<S.stage;              // 已通关：以存档进度为准，不随选中关乱跳
    const unlocked=i<=S.stage;         // 已解锁：已通关的 + 当前该打的那关
    const active=i===stageIdx;
    const cls=active?'active':(done?'done':(unlocked?'':'locked'));
    const mark=done?'✓':(unlocked?(i+1):'🔒');
    return '<div class="stage-node '+cls+'" onclick="switchStage('+i+')" title="第'+(i+1)+'关 '+s.name+(unlocked?'':'（未解锁，先通关第 '+(S.stage+1)+' 关）')+'">'+mark+'</div>';
  }).join('')+(S.stage>=STAGES.length?'<button class="btn green sm next-cycle" onclick="nextCycle()">🔄 第 '+(S.cycle+1)+' 周目</button>':'');
}
function switchStage(i) {
  if (i>S.stage) { toast('先通关第 '+(S.stage+1)+' 关，才能解锁这一关'); return; }
  stageIdx=i; battle=null; renderStages(); resetBattle();
}

function renderBattle() {
  const st=STAGES[stageIdx], sc=stageScale(), tr=traitOf(st);
  $('enemyEmoji').textContent=st.emoji;
  $('enemyName').textContent='第 '+(stageIdx+1)+' 关 · '+st.name+(S.cycle>1?'（周目 '+S.cycle+'）':'');
  $('enemyDesc').textContent='⚡ '+tr.d+' · 答错反击 '+Math.round(st.atk*sc)+' · 胜利 '+Math.round(st.reward[0]*sc)+' 金币'+(st.reward[1]?' + '+st.reward[1]+' 券':'');
  if (!battle) resetBattleSilent();
  const b=battle;
  $('enemyHpLab').textContent=Math.max(0,b.eh)+' / '+Math.round(st.hp*sc);
  $('enemyHpBar').style.width=Math.max(0,b.eh/(st.hp*sc)*100)+'%';
  const mhMax=myMaxHp();
  const lvBonus=(S.level-1)*30;   // 等级对血量上限的既有加成，明确标出来让玩家看懂
  $('myHpLab').textContent=Math.max(0,b.mh)+' / '+mhMax+(lvBonus>0?'（等级 +'+lvBonus+'）':'');
  $('myHpBar').style.width=Math.max(0,b.mh/mhMax*100)+'%';
  $('fightBtn').disabled=b.over;
  $('fightBtn').textContent=b.over?'再选一关':(b.answers?'战斗进行中…':'⚔️ 开战答题');
  const deck=bestDeck(), bond=bondBonus(deck);
  const owned=Object.keys(S.col).length;
  $('battleDeck').innerHTML=deck.length?deck.map(c=>'<div class="deck-card" style="--rc:'+RCOL[c.w[3]]+'"><div class="r" style="color:var(--rc)">'+RAR[c.w[3]]+' '+'★'.repeat(c.star)+(c.m===3?' ·精通':'')+'</div><div class="w">'+esc(c.w[0])+'</div><div class="p">每题 '+Math.round(c.power*HIT_SCALE)+' 伤</div></div>').join('')+(bond?'<div class="badge got">🔗 羁绊 +'+Math.round(bond*100)+'%</div>':'') : '<div class="mini">'+(owned?'你有 '+owned+' 张卡，但还没背熟——去「背诵」页把它们练成<b>熟卡</b>才能出战！':'还没有卡，先去开包。')+'</div>';
  // 连击 / 战况徽章
  const badge=$('battleBadge');
  if (badge) badge.innerHTML=(b.combo>=2?'<span class="combo-chip">🔥 '+b.combo+' 连击 · 伤害 ×'+(1+Math.min(b.combo-1,10)*((tr.k==='combo2'||tr.k==='boss')?0.30:0.16)).toFixed(2)+'</span>':'')+
    (b.right||b.wrong?'<span class="mini">答对 '+b.right+' / '+(b.right+b.wrong)+'</span>':'');
}
function resetBattleSilent() {
  const st=STAGES[stageIdx], sc=stageScale();
  battle={eh:Math.round(st.hp*sc),mh:myMaxHp(),mhMax:myMaxHp(),over:false,combo:0,maxCombo:0,right:0,wrong:0,deckIdx:0,answers:0,q:null};
}

/* 微信老内核兼容：不用 NodeList.forEach / dataset / 对象参数 scrollTo / classList.toggle 的 force。
   任何一步失败都不能阻断导航，故 scrollTo 单独 try/catch。

   4 tab 结构：首页 / 卡牌 / 背诵 / 闯关。卡包与图鉴合并进「卡牌」页，
   用页内子 tab 切换两个子视图；两套旧 id（packs/codex）都映射到卡牌 tab，
   这样弹窗里的 go('packs')、go('codex') 等旧调用无需改动。 */
var CARD_TAB='cards';           // 当前卡牌子视图：packs | codex
var TAB_VIEW={ home:'home', cards:'packs', study:'study', battle:'battle', packs:'packs', codex:'codex' };
var TAB_NAV ={ home:'home', cards:'cards', study:'study', battle:'battle', packs:'cards', codex:'cards' };
function go(id) {
  var view=TAB_VIEW[id]||id;
  var nav =TAB_NAV[id]||id;
  if (view==='packs'||view==='codex') CARD_TAB=view;
  var views=document.querySelectorAll('.view');
  for (var i=0;i<views.length;i++) views[i].classList.remove('active');
  var target=document.getElementById('v-'+view);
  if (target) target.classList.add('active');
  var btns=document.querySelectorAll('.nav button');
  for (var j=0;j<btns.length;j++) {
    var b=btns[j];
    if (b.getAttribute('data-go')===nav) { b.classList.add('active'); b.setAttribute('aria-current','page'); }
    else { b.classList.remove('active'); b.removeAttribute('aria-current'); }
  }
  syncCardTabs();
  try { window.scrollTo(0,0); } catch(e) {}
}
/* 卡牌子 tab：切 packs / codex，共享「卡牌」底部高亮。 */
function switchCardTab(sub) {
  CARD_TAB=(sub==='codex')?'codex':'packs';
  var p=$('v-packs'), c=$('v-codex');
  if (p) p.classList.remove('active');
  if (c) c.classList.remove('active');
  var t=document.getElementById('v-'+CARD_TAB);
  if (t) t.classList.add('active');
  syncCardTabs();
  try { window.scrollTo(0,0); } catch(e) {}
}
function syncCardTabs() {
  var subs=document.querySelectorAll('.card-tabs button');
  for (var i=0;i<subs.length;i++) {
    var s=subs[i];
    if (s.getAttribute('data-sub')===CARD_TAB) { s.classList.add('active'); s.setAttribute('aria-selected','true'); }
    else { s.classList.remove('active'); s.removeAttribute('aria-selected'); }
  }
}
/* 低频内容：成就墙 / 战绩 / 玩法 等点开才展开。用 class 切换，老内核安全。 */
function toggleFold(el) {
  var box=el.parentNode;
  if (box && box.classList) {
    if (box.classList.contains('open')) box.classList.remove('open');
    else box.classList.add('open');
  }
}

/* ---------- 进度码：跨设备同步（不联网 / 不注册） ----------
   字段白名单严格按 freshSave() 的实际字段；offlineGain/fadedNotice 是 load() 的临时字段，不同步。
   base64 走 unescape(encodeURIComponent(...))，兼容老内核下含中文单词 key 的 UTF-8 存档。 */
var SAVE_FIELDS = [
  'coins','tickets','exp','level','col','draws','pity','stage','cycle','recent',
  'signDays','lastSign','freeDate','ach','quizCorrect','quizTotal','fragBank',
  'firstDraw','quizDate','quizToday','lastFreeAt','study','starPokes','lastSeen'
];
function isObj(v) { return !!v && typeof v==='object' && Object.prototype.toString.call(v)==='[object Object]'; }
function isArr(v) { return Object.prototype.toString.call(v)==='[object Array]'; }
function cleanBackup(src) {
  var out={}, i, k, v, sub, sk;
  for (i=0;i<SAVE_FIELDS.length;i++) {
    k=SAVE_FIELDS[i];
    if (!Object.prototype.hasOwnProperty.call(src,k)) continue;
    v=src[k];
    if (k==='col' || k==='ach') {
      if (!isObj(v)) continue;
      sub={};
      for (sk in v) { if (Object.prototype.hasOwnProperty.call(v,sk)) sub[sk]=v[sk]; }
      out[k]=sub;
    } else if (k==='recent') {
      out[k]=isArr(v) ? v.slice(0,20) : [];
    } else if (k==='study') {
      if (!isObj(v)) continue;
      out[k]={ done:v.done||0, correct:v.correct||0, combo:v.combo||0,
               wrong:isArr(v.wrong) ? v.wrong.slice(0,200) : [] };
    } else {
      out[k]=v;
    }
  }
  return out;
}
function exportProgress() {
  try {
    var backup=cleanBackup(S);
    backup.offlineGain=0; backup.fadedNotice=0;   // 临时字段显式清零；导入时也被白名单挡掉
    var code='STUDY1.'+btoa(unescape(encodeURIComponent(JSON.stringify(backup))));
    var ta=$('syncText');
    ta.value=code; ta.readOnly=true;
    $('syncTitle').textContent='📤 导出进度码';
    $('syncHint').textContent='复制这段码，在另一台设备点「📥 导入进度码」粘贴即可，换设备接着上头。不联网、不注册。';
    $('syncModal').classList.add('show');
    toast('进度码已生成，点「复制」带走');
  } catch (e) { toast('导出失败：'+(e && e.message ? e.message : '浏览器不支持')); }
}
function openImport() {
  var ta=$('syncText'); if (!ta) return;
  ta.readOnly=false; ta.value='';
  $('syncTitle').textContent='📥 导入进度码';
  $('syncHint').textContent='粘贴另一台设备导出的 STUDY1. 进度码，导入会覆盖当前进度，请先确认备份。';
  $('syncModal').classList.add('show');
  try { if (ta.focus) ta.focus(); } catch (e) {}
}
function copyProgress() {
  var ta=$('syncText'); if (!ta) return;
  var code=ta.value||'';
  if (!code) { toast('进度码是空的，先导出或粘贴'); return; }
  function fallback() {
    try {
      ta.readOnly=false;
      ta.select();
      if (ta.setSelectionRange) ta.setSelectionRange(0,code.length);
      var done=document.execCommand && document.execCommand('copy');
      ta.readOnly=true;
      toast(done?'已复制进度码':'复制失败，请长按文本框手动复制');
    } catch (e) { ta.readOnly=true; toast('复制失败，请长按文本框手动复制'); }
  }
  try {
    if (typeof navigator!=='undefined' && navigator && navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code).then(function(){ toast('已复制进度码'); }, fallback);
      return;
    }
  } catch (e) {}
  fallback();
}
function importProgress() {
  var ta=$('syncText'); if (!ta) return;
  var raw=String(ta.value||'').replace(/^\s+|\s+$/g,'');
  if (!raw) { toast('先粘贴进度码'); return; }
  if (raw.indexOf('STUDY1.')!==0) { toast('进度码格式不对：应以 STUDY1. 开头'); return; }
  try {
    var data=JSON.parse(decodeURIComponent(escape(atob(raw.slice(7)))));
    if (!isObj(data) || !isObj(data.col)) { toast('进度码内容不合法：缺少图鉴数据'); return; }
    if (typeof confirm==='function' && !confirm('导入会覆盖当前进度，确定吗？')) return;
    var merged=cleanBackup(data), i, k;
    for (i=0;i<SAVE_FIELDS.length;i++) {
      k=SAVE_FIELDS[i];
      if (Object.prototype.hasOwnProperty.call(merged,k)) S[k]=merged[k];
    }
    if (!isObj(S.col)) S.col={};
    if (!isObj(S.ach)) S.ach={};
    if (!isObj(S.study)) S.study=freshSave().study;
    S.offlineGain=0; S.fadedNotice=0;
    save(); renderAll(); closeSync(); go('home');
    toast('导入成功！进度已同步'); sfx('up');
  } catch (e) { toast('导入失败：'+(e && e.message ? e.message : '进度码损坏或不完整')); }
}
function closeSync() { $('syncModal').classList.remove('show'); }

/* ---------- 微信分享引导（纯前端，不接 JS-SDK、不联网、不动存档） ----------
   卡片由微信客户端按页面 og:title / og:image 自动拼，这里只做操作指引 + 复制链接。
   保持零 fetch / XHR / cookie，与线上零运维方案一致。 */
var SHARE_URL=(typeof location!=='undefined')?location.href.split('#')[0]:'';
function openShare(){ try { $('shareModal').classList.add('show'); } catch(e){} }
function closeShare(){ try { $('shareModal').classList.remove('show'); } catch(e){} }
function copyShareLink(){
  var url=SHARE_URL;
  function done(ok){ toast(ok?'链接已复制，去微信里粘贴给朋友':'复制失败，请长按地址栏手动复制'); }
  function fallback(){
    try {
      var ta=document.createElement('textarea');
      ta.value=url; ta.setAttribute('readonly','readonly');
      ta.style.position='fixed'; ta.style.left='-9999px';
      (document.body||document.documentElement).appendChild(ta);
      ta.select(); if (ta.setSelectionRange) ta.setSelectionRange(0,url.length);
      var ok=document.execCommand && document.execCommand('copy');
      if (ta.parentNode) ta.parentNode.removeChild(ta);
      done(ok);
    } catch(e){ done(false); }
  }
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function(){ done(true); }, fallback);
      return;
    }
  } catch(e){}
  fallback();
}

/* 顶栏高度兜底：只在 load / orientationchange / resize(150ms 防抖) 读 offsetHeight。
   绝不在 scroll / requestAnimationFrame 中读——强制同步布局会重现"滑动不跟手"。 */
function syncTopbarHeight() {
  try {
    var tb=$('topbar') || (document.querySelector && document.querySelector('.topbar'));
    if (!tb || !tb.offsetHeight) return;
    document.documentElement.style.setProperty('--topbar-h', tb.offsetHeight+'px');
  } catch (e) {}
}
if (typeof window.addEventListener==='function') {
  window.addEventListener('load', syncTopbarHeight);
  window.addEventListener('orientationchange', syncTopbarHeight);
  var topbarResizeTimer=null;
  window.addEventListener('resize', function(){
    clearTimeout(topbarResizeTimer);
    topbarResizeTimer=setTimeout(syncTopbarHeight,150);
  });
}

/* 底部导航兜底绑定：某些内置浏览器壳会剥离内联 onclick，这里再用事件委托接一层。
   go() 幂等（只是切 active + scrollTo），即使与内联 onclick 同时触发也无副作用。 */
(function(){
  try {
    var nav=document.querySelector && document.querySelector('.nav');
    if (!nav || !nav.addEventListener) return;
    nav.addEventListener('click', function(e){
      var t=e.target || e.srcElement;
      while (t && t!==nav) {
        if (t.getAttribute && t.getAttribute('data-go')) { go(t.getAttribute('data-go')); return; }
        t=t.parentNode;
      }
    });
  } catch (e) {}
})();

/* ---------- 启动 ---------- */
function boot() {
  $('againBtn').onclick=()=>openPack(modalPack,modalCount);
  renderAll();
  if (S.offlineGain) { setTimeout(()=>{ toast('欢迎回来！离线收益 金币 +'+S.offlineGain); S.offlineGain=0; save(); }, 600); }
  if (claimFree()) { setTimeout(()=>toast('🎁 免费十连券已到账！去卡牌页用券开包'), 1400); }
  if (S.fadedNotice) { setTimeout(()=>{ toast('📉 有 '+S.fadedNotice+' 张卡太久没复习，退了一级——去背诵找回状态'); S.fadedNotice=0; save(); }, 2200); }
}
if (document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot);
else boot();
