Component({
  data: {
    selected: 0,
    list: [
      { path: '/pages/today/today', text: '今日', icon: '/assets/tab_today.png', on: '/assets/tab_today_on.png', active: true },
      { path: '/pages/cards/cards', text: '卡牌', icon: '/assets/tab_cards.png', on: '/assets/tab_cards_on.png', active: false },
      { path: '/pages/study/study', text: '背诵', icon: '/assets/tab_study.png', on: '/assets/tab_study_on.png', active: false },
      { path: '/pages/battle/battle', text: '闯关', icon: '/assets/tab_battle.png', on: '/assets/tab_battle_on.png', active: false }
    ]
  },
  methods: {
    setSelected: function (idx) {
      var list = this.data.list.map(function (it, i) {
        return { path: it.path, text: it.text, icon: it.icon, on: it.on, active: i === idx };
      });
      this.setData({ selected: idx, list: list });
    },
    onTap: function (e) {
      var idx = e.currentTarget.dataset.index;
      var path = e.currentTarget.dataset.path;
      if (idx === this.data.selected) return;
      this.setSelected(idx);
      wx.switchTab({ url: path });
    }
  }
});
