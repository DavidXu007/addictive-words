var app = getApp();

Page({
  data: {},

  onLoad: function (query) {
    if (query && query.invite) app.globalData.invite = true;
  },

  onShow: function () {
    var self = this;
    this.timer = setTimeout(function () { self.goHome(); }, 1200);
  },

  onHide: function () { if (this.timer) { clearTimeout(this.timer); this.timer = null; } },
  onUnload: function () { if (this.timer) { clearTimeout(this.timer); this.timer = null; } },

  goHome: function () {
    wx.reLaunch({ url: '/pages/today/today' });
  },

  onShareAppMessage: function () {
    return {
      title: '抽到≠拥有，背熟了才算你的｜上头单词',
      path: '/pages/index/index?invite=1',
      imageUrl: '/assets/cover.png'
    };
  }
});
