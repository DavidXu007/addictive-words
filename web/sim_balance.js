/* 数值模拟 v3：按"每日玩家"真实循环跑，含全部收入源（签到/免费券/闯关/升级/成就）
   验证 v4 掌握度系统后：不通胀、背得动、关卡可挑战
   关键变化：战力只算"已掌握"(m>=2)的卡，生卡战力 0 —— 抽到≠拥有 */
'use strict';
const fs=require('fs');
const src=fs.readFileSync('./game.js','utf8');
const grab=re=>{const m=src.match(re);return m?+m[1]:0;};
const MASTER_MUL=[0,0.6,1,1.5];               // 掌握度战力系数，与 game.js 一致
const STUDY_PER_DAY=parseInt(process.env.STUDY||'8',10);  // 每天背的题数（可调，验证学习压力）
const BASE=[10,26,68,180];                    // 与 game.js 一致
const FRAG_NEED=JSON.parse(src.match(/const FRAG_NEED=(\[[^\]]+\])/)[1]);
const ECON={draw:100,ten:900,coinNew:2,coinDup:2,coinFirst:50,fragDraw:2,fragTen:25};
const STAGES=[
  {name:'词林小怪',hp:120,atk:6,rw:70},
  {name:'漏词幽灵',hp:260,atk:10,rw:100},
  {name:'拼写狐狸',hp:480,atk:16,rw:150},
  {name:'遗忘之狼',hp:820,atk:24,rw:210},
  {name:'词库守卫',hp:1350,atk:36,rw:290},
  {name:'长难句龙',hp:2200,atk:50,rw:390},
  {name:'语法狮王',hp:3600,atk:68,rw:520},
  {name:'记忆黑洞',hp:5000,atk:82,rw:700},
  {name:'词汇帝王',hp:7200,atk:105,rw:950},
  {name:'无尽词海',hp:10000,atk:135,rw:1400},
];
// v3.1 参数：HP = 底血 + 等级×30 + 卡组星数×60（能扛住后段 8-10 回合）
const HP_BASE=200, HP_LV=30, HP_STAR=60;
const needExp=l=>100+l*60;
const PACK_SIZE=4600;

/* 概率模型（与 rarityRoll 一致） */
function roll(pity){
  const p3=pity>=60?1:(pity>=50?0.05+(pity-49)*0.085:0.012);
  const p2=0.11+(pity>=40?0.05:0);
  const x=Math.random();
  return x<p3?3:(x<p3+p2?2:(x<p3+p2+0.26?1:0));
}

/* 玩家状态 */
function fresh(){
  return {coins:600,frag:0,exp:0,level:1,pity:0,col:{},stage:0,draws:0,ach:{},firstDraw:false};
}
function addExp(P,n){
  P.exp+=n;
  while(P.exp>=needExp(P.level)){P.exp-=needExp(P.level);P.level++;P.coins+=100;}
}
function drawCards(P,num,fromTicket){
  if(!fromTicket) P.coins-=(num===10?ECON.ten:ECON.draw);
  P.frag+=(num===10?ECON.fragTen:ECON.fragDraw);
  let topNew=false;
  for(let i=0;i<num*5;i++){
    let force;
    if(num===10&&i===num*5-1) force=2;
    const r=roll(P.pity); const rr=force!==undefined&&r<force?force:r;
    const keys=Object.keys(P.col);
    const dupRate=keys.length/PACK_SIZE;
    const key=Math.random()<dupRate&&keys.length ? keys[Math.floor(Math.random()*keys.length)] : 'w'+P.draws+'_'+i;
    if(P.col[key]){P.col[key].frag++;P.coins+=ECON.coinDup;}
    else{
      P.col[key]={r:rr,star:1,frag:0,m:0};P.coins+=ECON.coinNew;   // 新卡是生卡
      if(!P.firstDraw){P.coins+=ECON.coinFirst;P.firstDraw=true;}
      if(rr===3) topNew=true;
    }
    P.pity=rr===3?0:P.pity+1;
  }
  P.draws+=num;
  addExp(P,num===10?40:12);
  if(!P.ach.first){P.ach.first=true;P.coins+=50;}
  if(num===10&&!P.ach.ten){P.ach.ten=true;P.coins+=50;}
  if(topNew&&!P.ach.legend){P.ach.legend=true;P.coins+=50;}
  return topNew;
}
/* 集中资源升最高稀有度的卡（真实玩家：碎片优先喂给最强的几张） */
function tryUpgrade(P){
  const sorted=Object.entries(P.col).sort((a,b)=>b[1].r-a[1].r || b[1].frag-a[1].frag);
  for(const [k,c] of sorted){
    while(c.star<5){
      const need=FRAG_NEED[c.star-1];
      const own=Math.min(c.frag,need), fromBank=need-own;
      if(P.frag<fromBank) break;
      c.frag-=own;P.frag-=fromBank;c.star++;
      if(c.star>=3&&!P.ach.star3){P.ach.star3=true;P.coins+=50;}
    }
    if(P.frag<FRAG_NEED[0]*2) break;  // 碎片不足以再养一张，停
  }
}
/* 背诵：每天答 STUDY_PER_DAY 题，生卡优先；答对 m+1（封顶3）。
   掌握度是战力来源，所以这是变强的必经之路。 */
function study(P,n){
  for(let i=0;i<n;i++){
    // 真实玩家策略：集中把少数卡背熟（m=1→2 优先），而非平均铺开
    // 排序：m=1 最优先（临门一脚成熟卡），其次 m=2（冲精通），最后 m=0 生卡
    const keys=Object.keys(P.col).filter(k=>P.col[k].m<3);
    const rank=m=>m===1?0:(m===2?1:2);
    keys.sort((a,b)=>rank(P.col[a].m)-rank(P.col[b].m));
    if(!keys.length) break;
    const k=keys[0];
    P.col[k].m=Math.min(3,(P.col[k].m||0)+1);
    P.coins+=2;   // 与game.js一致：答对给少量金币
  }
}
/* 一天：签到 + 免费券（每3天一次十连）+ N 次金币单抽 + 背诵 + 推关 */
function playDay(P,N,day){
  // 签到：金币 60 起每天 +10（7天封顶120）；每3天额外一张十连券
  P.coins+=Math.min(100,50+(day-1)*8);
  if(day%3===0) drawCards(P,10,true);   // 免费十连：第3/6/9...天
  // N 次金币单抽
  for(let i=0;i<N;i++) drawCards(P,1,false);
  study(P,STUDY_PER_DAY);
  tryUpgrade(P);
  // 推关：能打过就打，拿首通奖励
  const s=stats(P);
  // 只算首次通关奖励（重复刷关的真实收益另计，见下）
  for(let i=P.stage;i<STAGES.length;i++){
    if(!canClear(s,i)) break;
    P.stage=Math.min(10,P.stage+1);
    P.coins+=STAGES[i].rw;
    if(i===0&&!P.ach.clear){P.ach.clear=true;P.coins+=50;}
  }
  // 日常重复刷最高已过关卡 2 次（真实玩家行为，30% 收益）
  if(P.stage>0){ P.coins+=Math.round(STAGES[Math.min(9,P.stage-1)].rw*0.15*2); }
  return P;
}
function stats(P){
  const vals=Object.values(P.col);
  // 只有熟卡(m>=2)能出战，战力 = 基础 × 星级 × 掌握系数
  const mastered=vals.filter(c=>(c.m||0)>=2);
  const top=mastered.map(c=>BASE[c.r]*(1+0.5*(c.star-1))*MASTER_MUL[c.m]).sort((a,b)=>b-a).slice(0,5);
  const atk=top.reduce((a,b)=>a+b,0);
  const stars=mastered.map(c=>c.star).sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0);
  const avgR=mastered.map(c=>c.r).sort((a,b)=>b-a).slice(0,5).reduce((a,b)=>a+b,0)/5;
  return {atk,hp:HP_BASE+(P.level-1)*HP_LV+stars*HP_STAR,crit:0.10+avgR*0.04,mastered:mastered.length};
}
function canClear(s,idx){
  const st=STAGES[idx];
  let ehp=st.hp, my=s.hp, rounds=0;
  while(ehp>0&&my>0&&rounds<200){
    const dmg=Math.random()<s.crit?s.atk*1.6:s.atk;
    ehp-=dmg;rounds++;
    if(ehp<=0)break;
    my-=st.atk*(0.85+Math.random()*0.3);
  }
  return ehp<=0;
}

/* ---- 跑模拟：每天 3 次金币单抽（+免费十连），共 30 天 ---- */
console.log('=== 每日玩家成长曲线（每天：签到 + 每3天免费十连 + 3 抽 + '+STUDY_PER_DAY+' 题背诵）===');
console.log('天数\t累计抽数\t金币\t万能碎片\t等级\t收集\t掌握\t最强5卡战力\t我方HP\t暴击率\t最高关卡');
const snaps={};
let P=fresh();
for(let day=1;day<=30;day++){
  playDay(P,3,day);
  if([1,3,7,14,21,30].includes(day)){
    const s=stats(P);
    snaps[day]={...s,coins:P.coins,frag:P.frag,drawn:P.draws,stage:P.stage,owned:Object.keys(P.col).length};
    console.log(day+'\t'+P.draws+'\t\t'+P.coins+'\t'+P.frag+'\t\t'+P.level+'\t'+Object.keys(P.col).length+'\t'+s.mastered+'\t'+s.atk+'\t\t'+s.hp+'\t'+(s.crit*100).toFixed(0)+'%\t'+P.stage);
  }
}

console.log('\n=== 各阶段卡组对 10 关的通关率（模拟 300 次）===');
for(const day of [3,7,14,30]){
  const s=snaps[day];
  let line='第'+day+'天(战力'+s.atk+'): ';
  for(let i=0;i<STAGES.length;i++){
    let win=0;
    for(let t=0;t<300;t++) if(canClear(s,i)) win++;
    line+=(i+1)+'关'+(win/300*100).toFixed(0)+'% ';
  }
  console.log(line);
}

console.log('\n=== 合理性检查 ===');
function chk(n,c,d){console.log((c?'PASS':'FAIL')+' '+n+'  '+d);}
const d3=snaps[3],d7=snaps[7],d30=snaps[30];
chk('金币不破产', d3.coins>=0&&d7.coins>=0&&d30.coins>=0, 'D3='+d3.coins+' D7='+d7.coins+' D30='+d30.coins);
chk('金币不通胀(<15000)', d30.coins<15000, 'D30='+d30.coins);
chk('战力单调递增', d3.atk<d7.atk&&d7.atk<d30.atk, d3.atk+'<'+d7.atk+'<'+d30.atk);
chk('HP随成长提升', d3.hp<d30.hp, d3.hp+'->'+d30.hp);
chk('30天内可通关10关', d30.stage>=10, '最高关='+d30.stage);
console.log('\n（若某项 FAIL，说明该环节数值仍需微调）');
