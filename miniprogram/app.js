var core = require('./core/game.js');

var NOTICE_SEEN_KEY = 'wordpack_notice_seen_v1';
var NOTICE_SEEN_MAX = 100;
var NOTICE_EXIT_MS = 180;

App({
  globalData: {
    appName: '上头单词',
    pendingAction: null,
    invite: false,
    returnInfo: null,
    needOnboard: false,
    currentNotice: null,
    tabUrls: {
      today: '/pages/today/today',
      cards: '/pages/cards/cards',
      study: '/pages/study/study',
      battle: '/pages/battle/battle'
    }
  },

  /* 页面订阅：切 tab / 手动关闭 / 自动收起都要刷新当前页（Page.onHide 绝不清计时器） */
  noticeListeners: [],

  onLaunch: function () {
    core.loadSession();
    var onboarded = false;
    try { onboarded = !!wx.getStorageSync(core.ONBOARD_KEY); } catch (e) {}
    this.globalData.needOnboard = !onboarded;
  },

  onShow: function () {
    var info = core.settleReturn();
    this.globalData.returnInfo = info;
    this._collectNotice(info);
  },

  onHide: function () {
    core.save();
    core.saveSession();
    // 计时器只在 App：进后台清 timer + 清 currentNotice，不恢复不重放
    if (this._noticeTimer) { clearTimeout(this._noticeTimer); this._noticeTimer = null; }
    this.globalData.currentNotice = null;
    this._broadcastNotice();
  },

  /* ---------- 通知已读账本：storage 读失败降级为内存 Set ---------- */
  _seen: null,
  _seenList: [],
  _loadSeen: function () {
    if (this._seen) return;
    var list = [];
    try {
      var raw = wx.getStorageSync(NOTICE_SEEN_KEY);
      if (raw) {
        var parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
        if (Object.prototype.toString.call(parsed) === '[object Array]') list = parsed;
      }
    } catch (e) { list = []; }
    this._seen = {};
    this._seenList = [];
    for (var i = 0; i < list.length; i++) {
      var id = String(list[i]);
      if (!this._seen[id]) { this._seen[id] = true; this._seenList.push(id); }
    }
    this._seenList = this._seenList.slice(-NOTICE_SEEN_MAX);
  },
  _markSeen: function (ids) {
    this._loadSeen();
    for (var i = 0; i < ids.length; i++) {
      var id = String(ids[i]);
      if (this._seen[id]) continue;
      this._seen[id] = true;
      this._seenList.push(id);
    }
    while (this._seenList.length > NOTICE_SEEN_MAX) {
      var old = this._seenList.shift();
      delete this._seen[old];
    }
    try { wx.setStorageSync(NOTICE_SEEN_KEY, this._seenList); } catch (e) {}
  },

  /* ---------- 通知订阅 / 快照 ---------- */
  addNoticeListener: function (fn) {
    if (!this.noticeListeners) this.noticeListeners = [];
    if (typeof fn === 'function' && this.noticeListeners.indexOf(fn) < 0) this.noticeListeners.push(fn);
  },
  removeNoticeListener: function (fn) {
    if (!this.noticeListeners) return;
    var i = this.noticeListeners.indexOf(fn);
    if (i >= 0) this.noticeListeners.splice(i, 1);
  },
  getNotice: function () {
    var n = this.globalData.currentNotice;
    if (!n) return null;
    return {
      level: n.level, ico: n.ico, text: n.text, sub: n.sub,
      actionText: n.actionText, phase: n.phase, show: !!n.show
    };
  },
  _broadcastNotice: function () {
    var list = (this.noticeListeners || []).slice();
    for (var i = 0; i < list.length; i++) {
      try { list[i](); } catch (e) {}
    }
  },

  /* ---------- 收集未读事件：L2 ticket > L3 offline > L4 faded，其余并入 sub ---------- */
  _collectNotice: function (info) {
    if (!info) return;
    this._loadSeen();
    var S = core.S();
    var evts = [];
    if (info.ticket === true) {
      evts.push({ rank: 2, id: 'ticket@' + (S.lastFreeAt || 0), level: 'ticket', ico: '🎁',
                  text: '免费十连券已到账！', actionText: '去使用', ms: 0 });
    }
    if ((info.offlineGain || 0) >= 5) {
      evts.push({ rank: 3, id: 'offline@' + Date.now(), level: 'offline', ico: '💰',
                  text: '离线收益 金币 +' + info.offlineGain, actionText: '', ms: 6000 });
    }
    if ((info.faded || 0) >= 1) {
      evts.push({ rank: 4, id: 'faded@' + core.todayStr(), level: 'faded', ico: '📉',
                  text: '有 ' + info.faded + ' 张卡退了一级', actionText: '', ms: 8000 });
    }
    var unread = [];
    for (var i = 0; i < evts.length; i++) {
      if (!this._seen[evts[i].id]) unread.push(evts[i]);
    }
    if (!unread.length) return; // 无新事件：不动现有横幅
    unread.sort(function (a, b) { return a.rank - b.rank; });
    var main = unread[0];
    var parts = [];
    for (var j = 1; j < unread.length; j++) {
      var e = unread[j];
      if (e.level === 'offline') parts.push('离线金币 +' + info.offlineGain);
      else if (e.level === 'faded') parts.push(info.faded + ' 张卡退了一级');
      else if (e.level === 'ticket') parts.push('免费十连券到账');
    }
    var notice = {
      level: main.level, ico: main.ico, text: main.text,
      sub: parts.length ? ('另有 ' + parts.join(' · ')) : '',
      actionText: main.actionText || '',
      phase: 'visible', show: false, ms: main.ms, ids: []
    };
    for (var k = 0; k < unread.length; k++) notice.ids.push(unread[k].id);

    if (this._noticeTimer) { clearTimeout(this._noticeTimer); this._noticeTimer = null; }
    this.globalData.currentNotice = notice;
    this._broadcastNotice(); // 先渲染折叠节点

    var self = this;
    // 下一帧挂 .show：已读账本在这一刻写；L3/L4 计时开始
    setTimeout(function () {
      var cur = self.globalData.currentNotice;
      if (!cur || cur !== notice || cur.phase !== 'visible') return;
      self._markSeen(notice.ids);
      cur.show = true;
      self._broadcastNotice();
      if (notice.ms > 0) {
        self._noticeTimer = setTimeout(function () { self.closeNotice('timeout'); }, notice.ms);
      }
    }, 0);
  },

  /* 幂等：退场中重复调用直接忽略（防二次提交）；X / 去使用 / 超时 / 切后台统一走这里 */
  closeNotice: function (reason) {
    var n = this.globalData.currentNotice;
    if (!n || n.phase === 'exit') return;
    if (this._noticeTimer) { clearTimeout(this._noticeTimer); this._noticeTimer = null; }
    n.phase = 'exit';
    n.show = false;
    this._broadcastNotice();
    var self = this;
    this._noticeTimer = setTimeout(function () {
      if (self.globalData.currentNotice === n) self.globalData.currentNotice = null;
      self._noticeTimer = null;
      self._broadcastNotice();
    }, NOTICE_EXIT_MS);
  },

  useNotice: function () {
    this.closeNotice('use');
    this.navigateWithAction('cards', 'useTicket');
  },

  finishOnboard: function () {
    try { wx.setStorageSync(core.ONBOARD_KEY, '1'); } catch (e) {}
    this.globalData.needOnboard = false;
  },

  navigateWithAction: function (tab, action, packId) {
    this.globalData.pendingAction = { action: action, packId: packId || null };
    wx.reLaunch({ url: this.globalData.tabUrls[tab] || this.globalData.tabUrls.today });
  },

  consumeAction: function () {
    var a = this.globalData.pendingAction;
    this.globalData.pendingAction = null;
    return a;
  }
});
