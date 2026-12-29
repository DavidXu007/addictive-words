/* 通知横幅：纯展示 + 抛事件，不自带计时器；计时/退场卸载全在 app.js */
Component({
  properties: {
    notice: { type: Object, value: null }
  },
  methods: {
    onClose: function () {
      var n = this.data.notice;
      if (!n || n.phase !== 'visible' || !n.show) return; // 退场期间禁二次提交
      this.triggerEvent('close');
    },
    onUse: function () {
      var n = this.data.notice;
      if (!n || n.phase !== 'visible' || !n.show) return;
      this.triggerEvent('use');
    }
  }
});
