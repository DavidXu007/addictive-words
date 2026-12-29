var core = require('../../core/game.js');
var app = getApp();

var STEPS = [
  { n:'1', t:'抽一包', d:'开包先遇见，新词都是生卡' },
  { n:'2', t:'背熟它', d:'答对涨掌握度，生卡变熟卡' },
  { n:'3', t:'去闯关', d:'答对才打人，金币回流再开包' }
];

Page({
  data: {
    needOnboard: false,
    steps: STEPS,
    starHop: false,
    quip: '',
    quipFade: true,
    nextStep: {},
    signed: false,
    signText: '',
    dailyDots: [],
    pityLeft: 60,
    pityPct: 0,
    stats: {},
    recent: [],
    recentCount: 0,
    ach: [],
    achCount: '0/16',
    foldStats: false,
    foldAch: false,
    foldSync: false,
    foldRules: false,
    showSync: false,
    syncMode: 'export',
    syncTitle: '',
    syncHint: '',
    syncText: '',
    syncReadOnly: true,
    canUndo: false,
    confetti: [],
    adSign: false,
    adDraw: false,
    notice: null
  },

  onLoad: function (query) {
    if (query && query.invite) app.globalData.invite = true;
  },

  onShow: function () {
    var tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setSelected(0);
    var self = this;
    this.setData({ needOnboard: !!app.globalData.needOnboard, adSign: core.adGate('sign'), adDraw: core.adGate('draw'), notice: app.getNotice() });
    this._noticeCb = this._noticeCb || function () { self.setData({ notice: app.getNotice() }); };
    app.addNoticeListener(this._noticeCb);
    this.refresh();
    core.flushToasts();
    if (app.globalData.invite) {
      app.globalData.invite = false;
      core.toast('好友喊你一起来上头');
      core.flushToasts();
    }
  },

  onHide: function () {
    core.save(); core.saveSession();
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

  refresh: function () {
    var S = core.S();
    var dots = [];
    for (var i = 1; i <= 7; i++) {
      dots.push({ n: i, done: i <= (S.signDays || 0), today: i === (S.signDays || 0) + 1 });
    }
    var signed = S.lastSign === core.todayStr();
    var recent = (S.recent || []).slice(0, 5).map(function (x) {
      var st = S.col[x.w.toLowerCase()];
      return { word: x.w, rarity: core.RAR[x.r], rc: 'r' + x.r, stars: st ? '★'.repeat(st.star) : '' };
    });
    var ach = core.ACHIEVEMENTS.map(function (a) {
      return { name: a.name, desc: a.desc, got: !!S.ach[a.id] };
    });
    var gotN = ach.filter(function (a) { return a.got; }).length;
    var legendN = 0;
    Object.keys(S.col).forEach(function (k) {
      var w = core.findWord(k);
      if (w && w.w[3] === 3) legendN++;
    });
    this.setData({
      nextStep: core.nextStepInfo(),
      signed: signed,
      signText: signed ? '今日已签' : '领 ' + core.signRewardPreview() + ' 币',
      dailyDots: dots,
      pityLeft: Math.max(0, 60 - (S.pity || 0)),
      pityPct: Math.min(100, (S.pity || 0) / 60 * 100),
      stats: {
        draws: S.draws || 0,
        mastered: core.masteredCount(),
        owned: core.ownedCount(),
        legend: legendN,
        stage: S.stage || 0,
        level: S.level,
        coins: S.coins,
        tickets: S.tickets
      },
      recent: recent,
      recentCount: recent.length,
      ach: ach,
      achCount: gotN + '/' + ach.length
    });
  },

  startOnboard: function () {
    app.finishOnboard();
    this.setData({ needOnboard: false });
  },

  poke: function () {
    var self = this;
    var r = core.pokeStar();
    if (this._hopTimer) clearTimeout(this._hopTimer);
    if (this._quipTimer) clearTimeout(this._quipTimer);
    this.setData({ starHop: true, quip: r.text, quipFade: false });
    try { wx.vibrateShort({ type: 'light' }); } catch (e) {}
    this._hopTimer = setTimeout(function () { self.setData({ starHop: false }); }, 1800);
    // 气泡停留久一点，但用透明度淡出，绝不再把页面撑高抖动
    this._quipTimer = setTimeout(function () { self.setData({ quipFade: true }); }, 5200);
  },

  goStudy: function () { app.navigateWithAction('study', 'mix'); },
  goCards: function () { app.navigateWithAction('cards', 'pack'); },
  goBattle: function () { app.navigateWithAction('battle', 'battle'); },

  onRecentTap: function (e) {
    var word = e.currentTarget.dataset.word;
    if (word) app.navigateWithAction('study', 'quiz', word);
  },

  onAction: function () {
    var n = core.nextStepInfo();
    if (n.act === 'pack') app.navigateWithAction('cards', 'pack');
    else if (n.act === 'battle') app.navigateWithAction('battle', 'battle');
    else app.navigateWithAction('study', n.act);
  },

  sign: function () {
    core.signDaily();
    this.refresh();
    core.flushToasts();
  },

  toggleFold: function (e) {
    var key = e.currentTarget.dataset.key;
    var d = {};
    d[key] = !this.data[key];
    this.setData(d);
  },

  openExport: function () {
    var code = core.exportCode();
    this.setData({ showSync: true, syncMode: 'export', syncTitle: '导出进度码', syncHint: '复制这段码，在另一台设备导入即可续上进度。不联网、不注册。', syncText: code, syncReadOnly: true, canUndo: false });
  },

  openImport: function () {
    this.setData({ showSync: true, syncMode: 'import', syncTitle: '导入进度码', syncHint: '粘贴 STUDY1. 开头的进度码，导入会覆盖当前进度（可撤销一次）。', syncText: '', syncReadOnly: false, canUndo: false });
  },

  onSyncInput: function (e) { this.setData({ syncText: e.detail.value }); },

  pasteCode: function () {
    var self = this;
    wx.getClipboardData({
      success: function (res) { self.setData({ syncText: res.data || '' }); },
      fail: function () { wx.showToast({ title: '剪贴板读取失败，请长按输入框粘贴', icon: 'none' }); }
    });
  },

  copyCode: function () {
    var code = this.data.syncText;
    if (!code) { wx.showToast({ title: '进度码是空的', icon: 'none' }); return; }
    wx.setClipboardData({ data: code, success: function () { wx.showToast({ title: '已复制进度码', icon: 'none' }); } });
  },

  doImport: function () {
    var self = this;
    wx.showModal({
      title: '确认覆盖进度？',
      content: '导入会覆盖当前存档，覆盖后可用「撤销覆盖」恢复一次。',
      confirmText: '确认导入',
      success: function (r) {
        if (!r.confirm) return;
        var res = core.importCode(self.data.syncText);
        if (!res.ok) { wx.showModal({ title: '导入失败', content: res.reason, showCancel: false }); return; }
        self.backup = res.backup;
        self.setData({ canUndo: true, showSync: false });
        self.refresh();
        wx.showToast({ title: '导入成功！进度已同步', icon: 'none' });
      }
    });
  },

  undoImport: function () {
    if (!this.backup) return;
    core.undoImport(this.backup);
    this.backup = null;
    this.setData({ canUndo: false });
    this.refresh();
    wx.showToast({ title: '已撤销覆盖，原进度回来了', icon: 'none' });
  },

  closeSync: function () { this.setData({ showSync: false }); },

  noop: function () {},

  celebrate: function () {
    var self = this;
    var colors = ['#E8442F','#FFD23F','#4FA6EE','#5CC24A','#B15AD8'];
    var arr = [];
    for (var i = 0; i < 20; i++) {
      arr.push('left:' + (4 + i * 4.7) + '%;background:' + colors[i % colors.length] + ';animation-delay:' + (i * 0.06).toFixed(2) + 's');
    }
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
