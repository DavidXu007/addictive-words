var core = require('../../core/game.js');
var qview = require('../../core/qview.js');
var app = getApp();

Page({
  data: {
    packTabs: [],
    packNames: core.PACKS.map(function (p) { return p.name; }),
    studyPackIndex: 0,
    codexPackName: '',
    mast: 0,
    own: 0,
    question: null,
    status: 'idle',
    result: {},
    stats: {},
    wrongCount: 0,
    foldStats: false,
    notice: null
  },

  onShow: function () {
    var tab = this.getTabBar && this.getTabBar();
    if (tab) tab.setSelected(2);
    var self = this;
    this.setData({ notice: app.getNotice() });
    this._noticeCb = this._noticeCb || function () { self.setData({ notice: app.getNotice() }); };
    app.addNoticeListener(this._noticeCb);
    this.refreshMeta();
    core.flushToasts();
    this.consumeAction();
    if (!this.data.question && this.data.status !== 'done') this.restoreSession();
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

  refreshMeta: function () {
    var S = core.S();
    var tabs = core.PACKS.map(function (p) {
      var own = p.words.filter(function (w) { return !!S.col[w[0].toLowerCase()]; }).length;
      var mast = p.words.filter(function (w) {
        var c = S.col[w[0].toLowerCase()];
        return c && (c.m === undefined ? core.MASTER_FULL : c.m) >= core.MASTER_FULL;
      }).length;
      return { id: p.id, name: p.name, mast: mast, own: own, active: p.id === core.codexPackId() };
    });
    var st = S.study || {};
    var idx = 0;
    for (var i = 0; i < tabs.length; i++) if (tabs[i].id === core.codexPackId()) idx = i;
    this.setData({
      packTabs: tabs,
      studyPackIndex: idx,
      codexPackName: tabs[idx] ? tabs[idx].name : '',
      mast: tabs[idx] ? tabs[idx].mast : 0,
      own: tabs[idx] ? tabs[idx].own : 0,
      wrongCount: (st.wrong || []).length,
      stats: {
        done: st.done || 0,
        acc: st.done ? Math.round((st.correct || 0) / st.done * 100) : 0,
        combo: st.combo || 0
      }
    });
  },

  consumeAction: function () {
    var a = app.consumeAction();
    if (!a) return;
    if (a.action === 'quiz') {
      var r = core.openQuiz(a.packId);
      if (r && r.q) this.renderQuestion(); else core.flushToasts();
    } else if (a.action === 'wrong') {
      this.start('wrong', a.packId);
    } else if (a.action === 'mix') {
      this.start('mix', a.packId);
    }
  },

  restoreSession: function () {
    var ss = core.getStudySession();
    if (ss.q && ss.queue.length) this.renderQuestion();
  },

  start: function (mode, packId) {
    var id = packId || core.codexPackId();
    var r = core.startStudy(id, mode);
    if (r.ok) { this.setData({ result: {} }); this.renderQuestion(); }
    else { core.flushToasts(); this.refreshMeta(); }
  },

  startMix: function () { this.start('mix'); },
  startWrong: function () { this.start('wrong'); },

  renderQuestion: function () {
    var ss = core.getStudySession();
    if (!ss.q) { this.showDone(); return; }
    var S = core.S();
    var rec = S.col[ss.q.key];
    var vm = qview.build(ss.q, {
      answered: ss.answered,
      wrongIdx: -1,
      feedback: ss.feedback || '选出来，答对就能让这张卡变强',
      feedbackOk: false,
      index: ss.pos + 1,
      total: ss.queue.length,
      extra: rec ? core.MASTER_NAME[rec.m === undefined ? core.MASTER_FULL : rec.m] : ''
    });
    this.setData({ question: vm, status: 'question', result: {} });
  },

  answer: function (e) {
    var q = this.data.question;
    if (!q || q.answered) return;
    var idx = Number(e.currentTarget.dataset.index);
    var right = !!e.currentTarget.dataset.right;
    var res = core.answerStudy(idx, right);
    if (!res.ok) return;
    var ss = core.getStudySession();
    var vm = qview.build(ss.q, {
      answered: true,
      wrongIdx: right ? -1 : idx,
      feedback: res.msg,
      feedbackOk: right,
      index: ss.pos + 1,
      total: ss.queue.length,
      extra: core.MASTER_NAME[res.newM]
    });
    this.setData({ question: vm });
    this.refreshMeta();
    core.flushToasts();
  },

  next: function () {
    var r = core.nextStudyQ();
    if (r.done) this.showDone();
    else this.renderQuestion();
  },

  showDone: function () {
    var ss = core.getStudySession();
    if (!ss.queue.length) {
      this.setData({ status: 'idle', question: null });
      return;
    }
    var r = core.finishStudy();
    this.setData({
      status: 'done',
      question: null,
      result: { right: r.right, total: r.total, wrong: r.wrong, pack: r.pack || core.codexPackId() }
    });
    this.refreshMeta();
  },

  backIdle: function () {
    this.setData({ status: 'idle', question: null, result: {} });
  },

  againWrong: function () { this.start('wrong'); },
  goCards: function () { wx.reLaunch({ url: '/pages/cards/cards' }); },

  /* 取消切包时强制 picker 绑定值回退（原生 picker 选中态不会自行回退） */
  _rollbackPack: function (oldIdx) {
    var self = this;
    var n = this.data.packNames.length;
    var tmp = oldIdx === 0 ? (n > 1 ? 1 : 0) : 0;
    this.setData({ studyPackIndex: tmp }, function () { self.setData({ studyPackIndex: oldIdx }); });
  },

  onPackChange: function (e) {
    var idx = Number(e.detail.value);
    var p = core.PACKS[idx];
    if (!p || p.id === core.codexPackId()) return;
    var self = this;
    function apply() {
      core.setCodexPack(p.id);
      core.resetStudySession(); // 立即生效，清旧会话防止 onShow 恢复"诈尸"旧题
      self.setData({ status: 'idle', question: null, result: {}, studyPackIndex: idx, codexPackName: p.name });
      self.refreshMeta();
    }
    if (this.data.status === 'question' || this.data.status === 'done') {
      wx.showModal({
        title: '切换卡包？',
        content: '切换会结束当前这一轮背诵，本轮进度不计入，确定吗？',
        confirmText: '切换',
        success: function (r) {
          if (r.confirm) apply();
          else self._rollbackPack(self.data.studyPackIndex);
        }
      });
    } else apply();
  },

  toggleFold: function (e) {
    var d = {}; d[e.currentTarget.dataset.key] = !this.data[e.currentTarget.dataset.key];
    this.setData(d);
  },

  onShareAppMessage: function () {
    return {
      title: '抽到≠拥有，背熟了才算你的｜上头单词',
      path: '/pages/index/index?invite=1',
      imageUrl: '/assets/cover.png'
    };
  }
});
