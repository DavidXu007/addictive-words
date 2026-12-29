Component({
  properties: {
    selected: { type: Number, value: 0 }
  },
  data: {
    items: [
      { key: 'today', label: '今日', ico: '今', url: '/pages/today/today' },
      { key: 'cards', label: '卡牌', ico: '卡', url: '/pages/cards/cards' },
      { key: 'study', label: '背诵', ico: '背', url: '/pages/study/study' },
      { key: 'battle', label: '闯关', ico: '战', url: '/pages/battle/battle' }
    ]
  },
  methods: {
    onTap: function (e) {
      var i = Number(e.currentTarget.dataset.index);
      if (i === this.properties.selected) return;
      var url = this.data.items[i] && this.data.items[i].url;
      if (!url) return;
      wx.reLaunch({ url: url });
    }
  }
});
