var core = require('../../core/game.js');
var app = getApp();
var PAGE_SIZE = 20;

Page({
  data: {
    subTab: 'packs',
    examPacks: [],
    themePacks: [],
    packTabs: [],
    packNames: core.PACKS.map(function (p) { return p.name; }),
    codexPackIndex: 0,
    codexPack: '',
    codexPackName: '',
    codexStat: '',
    codexPct: 0,
    codexItems: [],
    codexPage: 0,
    codexPages: 1,
    codexPageLabel: '',
    hasPrev: false,
    hasNext: false,
    pityLeft: 60,
    pityPct: 0,
    foldRules: false,
    showResult: false,
    result: {},
    adDraw: false,
    adResult: false,
    confetti: [],
    notice: null,
    hlTen: false,
    hlPackId: ''
  },

  onShow: function () {
    var tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setSelected(1);
    var self = this;
    this.setData({ adDraw: core.adGate('draw'), adResult: core.adGate('result'), notice: app.getNotice() });
    this._noticeCb = this._noticeCb || function () { self.setData({ notice: app.getNotice() }); };
    app.addNoticeListener(this._noticeCb);
    this.refresh();
    core.flushToasts();
    this.consumeAction();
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

  consumeAction: function () {
    var a = app.consumeAction();
    if (!a) return;
    if (a.action === 'useTicket') {
      // 只定位到开包 tab 并一次性高亮当前包十连，不自动抽、保留确认弹窗
      var id = core.codexPackId();
      this.setData({ subTab: 'packs', hlTen: true, hlPackId: id });
      var self = this;
      if (this._hlTimer) clearTimeout(this._hlTimer);
      this._hlTimer = setTimeout(function () { self.setData({ hlTen: false, hlPackId: '' }); }, 2000);
      return;
    }
    if (a.action !== 'pack') return;
    var S = core.S();
    if (S.tickets > 0) this.draw({ currentTarget: { dataset: { id: core.codexPackId(), count: 10 } } });
    else this.draw({ currentTarget: { dataset: { id: core.codexPackId(), count: 1 } } });
  },

  refresh: function () {
    var S = core.S();
    var self = this;
    function packVM(p) {
      var owned = p.words.filter(function (w) { return !!S.col[w[0].toLowerCase()]; }).length;
      var d = core.diffOf(p.id);
      return {
        id: p.id, name: p.name, icon: p.icon, color: p.color, kind: p.kind,
        total: p.words.length, owned: owned,
        pct: Math.round(owned / p.words.length * 100),
        diffLabel: d.label, diffMul: d.m.toFixed(2)
      };
    }
    var exam = [], theme = [];
    core.PACKS.forEach(function (p) {
      if (p.kind === 'theme') theme.push(packVM(p)); else exam.push(packVM(p));
    });
    var tabs = core.PACKS.map(function (p) {
      return { id: p.id, name: p.name, active: p.id === core.codexPackId() };
    });
    this.setData({
      examPacks: exam,
      themePacks: theme,
      packTabs: tabs,
      pityLeft: Math.max(0, 60 - (S.pity || 0)),
      pityPct: Math.min(100, (S.pity || 0) / 60 * 100)
    });
    this.refreshCodex();
  },

  refreshCodex: function () {
    var S = core.S();
    var id = core.codexPackId();
    var pack = null, packIdx = 0;
    for (var i = 0; i < core.PACKS.length; i++) {
      if (core.PACKS[i].id === id) { pack = core.PACKS[i]; packIdx = i; }
    }
    if (!pack) { pack = core.PACKS[0]; packIdx = 0; }
    var tabs = core.PACKS.map(function (p) { return { id: p.id, name: p.name, active: p.id === pack.id }; });
    var owned = 0, mastered = 0, self = this;
    var all = pack.words.map(function (w) {
      var key = w[0].toLowerCase();
      var c = S.col[key];
      var m = c ? (c.m === undefined ? core.MASTER_FULL : c.m) : -1;
      if (c) owned++;
      if (m >= core.MASTER_FULL) mastered++;
      var cls = !c ? 'locked' : (m < core.MASTER_FULL ? 'unmastered' : 'owned');
      var mean = !c ? '???' : (m < core.MASTER_FULL ? '未掌握' : (w[2] || ''));
      var sub = !c ? '60 碎片兑换' : (core.MASTER_NAME[m] + ' ' + (c.star > 1 ? '★'.repeat(c.star) : ''));
      return {
        word: w[0], mean: mean, sub: sub, cls: cls, rc: 'r' + w[3], mc: 'm' + Math.max(0, m),
        star: c ? c.star : 0
      };
    });
    var pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    var page = Math.min(this.data.codexPage, pages - 1);
    this.allItems = all;
    this.setData({
      packTabs: tabs,
      packNames: core.PACKS.map(function (p) { return p.name; }),
      codexPackIndex: packIdx,
      codexPack: pack.id,
      codexPackName: pack.name,
      codexStat: '掌握 ' + mastered + ' / 拥有 ' + owned + ' / 共 ' + pack.words.length,
      codexPct: Math.round(mastered / pack.words.length * 100),
      codexItems: all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
      codexPage: page,
      codexPages: pages,
      codexPageLabel: (page + 1) + '/' + pages,
      hasPrev: page > 0,
      hasNext: page < pages - 1
    });
  },

  switchSub: function (e) { this.setData({ subTab: e.currentTarget.dataset.sub }); },

  onPackChange: function (e) {
    var idx = Number(e.detail.value);
    var p = core.PACKS[idx];
    if (!p) return;
    core.setCodexPack(p.id);
    this.setData({ codexPackIndex: idx, codexPackName: p.name, codexPage: 0 });
    this.refreshCodex();
  },

  prevPage: function () {
    if (!this.data.hasPrev) return;
    this.setData({ codexPage: this.data.codexPage - 1 });
    this.refreshCodex();
  },

  nextPage: function () {
    if (!this.data.hasNext) return;
    this.setData({ codexPage: this.data.codexPage + 1 });
    this.refreshCodex();
  },

  toggleFold: function (e) {
    var d = {}; d[e.currentTarget.dataset.key] = !this.data[e.currentTarget.dataset.key];
    this.setData(d);
  },

  noop: function () {},

  drawAgain: function () {
    var r = this.data.result;
    this.setData({ showResult: false });
    this.draw({ currentTarget: { dataset: { id: r.packId, count: r.count } } });
  },

  draw: function (e) {
    var self = this;
    if (this._flipTimers) {
      this._flipTimers.forEach(function (t) { clearTimeout(t); });
      this._flipTimers = [];
    }
    var id = e.currentTarget.dataset.id || core.codexPackId();
    var count = Number(e.currentTarget.dataset.count) === 10 ? 10 : 1;
    function go() {
      var r = core.openPack(id, count);
      if (!r.ok) { core.flushToasts(); return; }
      var res = r.result;
      var cards = res.shown.map(function (c) {
        return {
          word: c.word, ph: c.ph, mean: c.mean, rarity: core.RAR[c.rarity], rc: 'r' + c.rarity,
          gem: core.GEM[c.rarity], star: '★'.repeat(c.star), mastery: core.MASTER_NAME[c.m],
          mc: 'm' + c.m, isNew: c.isNew, flipped: false, legend: c.rarity === 3
        };
      });
      self.setData({
        showResult: true,
        result: {
          title: res.packName + (count === 10 ? ' · 十连' : '') + ' · 不烧心',
          tip: '这些都是生卡，背熟了再来说话',
          rarityTip: res.best === 3 ? '★ 夯爆了！传说到手' : (res.best === 2 ? '✦ 史诗到手，这张有点东西' : ''),
          cards: cards, hidden: res.hidden, count: count, packId: id, flipped: false,
          againText: count === 10 ? '再十连' : '再开一包'
        }
      });
      core.flushToasts();
      self.refresh();
      if (res.best === 3) self.celebrate();
    }
    if (count === 10) {
      wx.showModal({
        title: '确认十连？',
        content: '十连消耗 900 金币；有券时优先消耗 1 张免费券。',
        confirmText: '开十连',
        success: function (r) { if (r.confirm) go(); }
      });
    } else go();
  },

  flipCard: function (e) {
    var i = Number(e.currentTarget.dataset.index);
    var cur = this.data.result.cards[i];
    if (cur && cur.flipped) return;
    var d = {};
    d['result.cards[' + i + '].flipped'] = true;
    this.setData(d);
    try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
  },

  flipAll: function () {
    var self = this;
    core.flipResult();
    var cards = this.data.result.cards || [];
    if (this._flipTimers) {
      this._flipTimers.forEach(function (t) { clearTimeout(t); });
    }
    this._flipTimers = [];
    cards.forEach(function (_, i) {
      var t = setTimeout(function () {
        var d = {};
        d['result.cards[' + i + '].flipped'] = true;
        self.setData(d);
      }, i * 80);
      self._flipTimers.push(t);
    });
    self.setData({ 'result.allFlipped': true });
    try { wx.vibrateShort({ type: 'light' }); } catch (err) {}
  },

  again: function () {
    this.setData({ showResult: false });
    this.draw({ currentTarget: { dataset: { id: this.data.result.packId, count: this.data.result.count } } });
  },

  closeResult: function () { this.setData({ showResult: false }); },

  onCardTap: function (e) {
    var word = e.currentTarget.dataset.word;
    var cls = e.currentTarget.dataset.cls;
    var self = this;
    if (cls === 'locked') {
      wx.showModal({
        title: '兑换这张卡？',
        content: '消耗 60 万能碎片兑换 ' + word + '，兑换后是生卡，去背诵掌握它。',
        success: function (r) {
          if (!r.confirm) return;
          var res = core.redeem(word, core.codexPackId());
          core.flushToasts();
          if (res.ok) self.refreshCodex();
        }
      });
      return;
    }
    app.navigateWithAction('study', 'quiz', word);
  },

  goStudy: function () {
    this.setData({ showResult: false });
    app.navigateWithAction('study', 'mix', core.codexPackId());
  },

  goHome: function () {
    this.setData({ showResult: false });
    wx.reLaunch({ url: '/pages/today/today' });
  },

  celebrate: function () {
    var self = this;
    var colors = ['#E8442F','#FFD23F','#4FA6EE','#5CC24A','#B15AD8'];
    var arr = [];
    for (var i = 0; i < 20; i++) {
      arr.push('left:' + (3 + i * 4.8) + '%;background:' + colors[i % colors.length] + ';animation-delay:' + (i * 0.06).toFixed(2) + 's');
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
