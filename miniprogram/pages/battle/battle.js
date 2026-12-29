var core = require('../../core/game.js');
var qview = require('../../core/qview.js');
var app = getApp();

Page({
  data: {
    stages: [],
    stageIdx: 0,
    stageName: '',
    traitDesc: '',
    enemyHpText: '0 / 0',
    enemyHpPct: 100,
    myHpText: '0 / 0',
    myHpPct: 100,
    comboChip: '',
    enemyIcon: '👾',
    dmgText: '',
    dmgCls: '',
    qIndex: '0 / 28',
    fightBtnText: '开战答题',
    hitAnim: '',
    question: null,
    status: 'idle',
    result: {},
    deck: [],
    bondText: '',
    deckSummary: '',
    log: [],
    foldDeck: false,
    foldLog: false,
    adBattle: false,
    confetti: [],
    notice: null
  },

  onShow: function () {
    var tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setSelected(3);
    var self = this;
    core.ensureBattle();
    this.setData({ adBattle: core.adGate('battle'), notice: app.getNotice() });
    this._noticeCb = this._noticeCb || function () { self.setData({ notice: app.getNotice() }); };
    app.addNoticeListener(this._noticeCb);
    this.refreshMeta();
    core.flushToasts();
    this.consumeAction();
    this.restoreQuestion();
  },

  onHide: function () {
    core.save(); core.saveSession(); this.clearTimer();
    if (this._noticeCb) app.removeNoticeListener(this._noticeCb);
  },
  onUnload: function () {
    this.clearTimer();
    if (this._noticeCb) app.removeNoticeListener(this._noticeCb);
  },

  onNoticeClose: function () {
    if (app.closeNotice) app.closeNotice('manual');
    this.setData({ notice: app.getNotice() });
  },
  onNoticeUse: function () {
    if (app.useNotice) app.useNotice();
    this.setData({ notice: app.getNotice() });
  },

  clearTimer: function () {
    if (this.advTimer) { clearTimeout(this.advTimer); this.advTimer = null; }
  },

  consumeAction: function () {
    var a = app.consumeAction();
    if (a && a.action === 'battle') {
      var self = this;
      setTimeout(function () { self.startFight(); }, 120);
    }
  },

  refreshMeta: function () {
    var S = core.S();
    var idx = core.stageIndex();
    var st = core.STAGES[idx];
    var sc = core.stageScale();
    var b = core.ensureBattle();
    var stages = core.STAGES.map(function (s, i) {
      var done = i < (S.stage || 0);
      var unlocked = i <= (S.stage || 0);
      return {
        i: i, name: s.name,
        cls: i === idx ? 'active' : (done ? 'done' : (unlocked ? '' : 'locked')),
        mark: done ? '✓' : (unlocked ? String(i + 1) : '×')
      };
    });
    var tr = core.traitOf(st);
    var deck = core.bestDeck();
    var bond = core.bondBonus(deck);
    var comboMul = b.combo >= 2
      ? (1 + Math.min(b.combo - 1, 10) * ((tr.k === 'combo2' || tr.k === 'boss') ? 0.30 : 0.16)).toFixed(2)
      : '';
    this.setData({
      stages: stages,
      stageIdx: idx,
      enemyIcon: st.icon || '👾',
      stageName: '第 ' + (idx + 1) + ' 关 · ' + st.name + (S.cycle > 1 ? '（周目 ' + S.cycle + '）' : ''),
      traitDesc: '⚡ ' + tr.d + ' · 答错反击 ' + Math.round(st.atk * sc) + ' · 胜利 ' + Math.round(st.reward[0] * sc) + ' 金币' + (st.reward[1] ? ' + ' + st.reward[1] + ' 券' : ''),
      enemyHpText: Math.max(0, b.eh) + ' / ' + Math.round(st.hp * sc),
      enemyHpPct: Math.max(0, b.eh / (st.hp * sc) * 100),
      myHpText: Math.max(0, b.mh) + ' / ' + b.mhMax,
      myHpPct: Math.max(0, b.mh / b.mhMax * 100),
      comboChip: b.combo >= 2 ? (b.combo + ' 连击 · 伤害 ×' + comboMul) : '',
      qIndex: b.answers + ' / ' + core.MAX_BATTLE_Q,
      fightBtnText: b.over ? '再战本关' : (b.answers ? '战斗进行中' : '开战答题'),
      deck: deck.map(function (c) {
        return { word: c.w[0], rarity: core.RAR[c.w[3]], rc: 'r' + c.w[3], star: '★'.repeat(c.star), dmg: Math.round(c.power * core.HIT_SCALE), mastery: core.MASTER_NAME[c.m] };
      }),
      bondText: bond ? '羁绊 +' + Math.round(bond * 100) + '%' : '',
      deckSummary: bond ? ('羁绊 +' + Math.round(bond * 100) + '%') : (deck.length + ' 张熟卡'),
      log: (b.log || '').split('\n').filter(function (x) { return !!x; })
    });
  },

  startFight: function () {
    this.clearTimer();
    var b = core.ensureBattle();
    if (b.over) core.resetBattle();
    var r = core.fight();
    this.refreshMeta();
    if (r.ok && (r.q || core.getBattleSession().q)) this.renderQuestion();
    else core.flushToasts();
  },

  renderQuestion: function () {
    var b = core.getBattleSession();
    if (!b || b.over || !b.q) return;
    var vm = qview.build(b.q, {
      answered: !!b.answered,
      wrongIdx: -1,
      feedback: b.feedback || '答对才造成伤害 · 连对伤害越来越高',
      feedbackOk: false,
      index: b.answers,
      total: core.MAX_BATTLE_Q,
      extra: '每题 ' + Math.round(core.cardPower(b.q.w) * core.HIT_SCALE) + ' 伤',
      combo: b.combo
    });
    vm.canAdvance = vm.answered && !b.over;
    this.setData({ status: 'question', question: vm, result: {} });
  },

  restoreQuestion: function () {
    var b = core.getBattleSession();
    if (b && !b.over && b.q) this.renderQuestion();
  },

  answer: function (e) {
    var q = this.data.question;
    if (!q || q.answered) return;
    this.clearTimer();
    var b = core.getBattleSession();
    var qObj = b && b.q;
    if (!qObj) return;
    var idx = Number(e.currentTarget.dataset.index);
    var right = !!e.currentTarget.dataset.right;
    var res = core.answerBattle(idx, right);
    if (!res.ok) return;
    var cur = core.getBattleSession();
    var vm = qview.build(qObj, {
      answered: true,
      wrongIdx: right ? -1 : idx,
      feedback: res.line || cur.feedback || '',
      feedbackOk: right,
      index: cur.answers,
      total: core.MAX_BATTLE_Q,
      extra: '每题 ' + Math.round(core.cardPower(qObj.w) * core.HIT_SCALE) + ' 伤',
      combo: cur.combo
    });
    vm.canAdvance = !res.over;
    var self = this;
    var dmgText = right
      ? '-' + res.dmg + (res.crit ? ' 暴击!' : '')
      : '反击 -' + (res.back || 0);
    this.setData({
      question: vm,
      hitAnim: right ? 'hit' : 'hurt',
      dmgText: dmgText,
      dmgCls: right ? 'good' : 'bad'
    });
    this.refreshMeta();
    core.flushToasts();
    setTimeout(function () { self.setData({ hitAnim: '' }); }, 380);
    setTimeout(function () { self.setData({ dmgText: '' }); }, 950);
    // P0：答完显式推进。~600ms 后自动出下一题；「下一题」按钮可立即跳过。
    // 伤害、连击、计数都在 answerBattle 里结算完毕，推进路径不改数值。
    this.advTimer = setTimeout(function () {
      self.advTimer = null;
      if (res.over) self.showResult(res);
      else self.advance();
    }, 600);
  },

  advance: function () {
    this.clearTimer();
    var b = core.getBattleSession();
    if (!b || b.over) return;
    var r = core.nextBattleQ();
    if (r.ok) this.renderQuestion();
    else core.flushToasts();
  },

  nextNow: function () {
    var q = this.data.question;
    if (!q || !q.canAdvance) return;
    this.advance();
  },

  showResult: function (res) {
    var win = !!res.win;
    var reason = res.reason || '';
    var title = win ? '大结果！闯关成功' : (reason === '题数耗尽' ? '战力不足' : '挑战失败');
    var tip = reason === '题数耗尽'
      ? '答满 28 题仍未击败——战力不足。去背诵页把卡背成精通、再升星，卡越强每刀越疼。'
      : '熊大回眸——你倒下了。答错的词已进错词本，去背诵页练熟再来。';
    this.setData({
      status: 'result',
      question: null,
      result: {
        win: win, title: title, tip: tip,
        right: res.right, wrong: res.wrong, maxCombo: res.maxCombo, coins: res.coins,
        canNext: win && core.stageIndex() < core.STAGES.length - 1
      }
    });
    this.refreshMeta();
    if (win) this.celebrate();
  },

  retry: function () {
    this.clearTimer();
    core.resetBattle();
    this.setData({ status: 'idle', question: null, result: {} });
    this.startFight();
  },

  nextStage: function () {
    this.clearTimer();
    var next = core.stageIndex() + 1;
    core.switchStage(next);
    this.setData({ status: 'idle', question: null, result: {} });
    this.refreshMeta();
    this.startFight();
  },

  againWrong: function () { app.navigateWithAction('study', 'wrong'); },
  goCards: function () { wx.reLaunch({ url: '/pages/cards/cards' }); },

  switchStage: function (e) {
    this.clearTimer();
    var r = core.switchStage(Number(e.currentTarget.dataset.i));
    if (r.ok) {
      this.setData({ status: 'idle', question: null, result: {} });
      this.refreshMeta();
    }
    core.flushToasts();
  },

  nextCycle: function () {
    core.nextCycle();
    this.refreshMeta();
    core.flushToasts();
  },

  toggleFold: function (e) {
    var d = {}; d[e.currentTarget.dataset.key] = !this.data[e.currentTarget.dataset.key];
    this.setData(d);
  },

  celebrate: function () {
    var self = this;
    var colors = ['#E8442F','#FFD23F','#4FA6EE','#5CC24A','#B15AD8'];
    var arr = [];
    for (var i = 0; i < 20; i++) {
      arr.push('left:' + (4 + i * 4.7) + '%;background:' + colors[i % colors.length] + ';animation-delay:' + (i * 0.06).toFixed(2) + 's');
    }
    if (!this.data.confetti) this.setData({ confetti: [] });
    this.setData({ confetti: arr });
    setTimeout(function () { self.setData({ confetti: [] }); }, 2800);
  },

  onShareAppMessage: function () {
    return {
      title: '抽到≠拥有，背熟了才算你的｜上头单词',
      path: '/pages/index/index?invite=1',
      imageUrl: '/assets/cover.png'
    };
  }
});
