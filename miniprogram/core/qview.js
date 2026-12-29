/* 题目视图模型：把 core 的题目数据转成 WXML 可直接绑定的字段（WXML 内不做计算） */
'use strict';
var core = require('./game.js');

/* dt: en2cn 看英选汉 / cn2en 看汉选英 / listen 看音标选义（无音标时退回看英选汉） */
function build(q, state) {
  state = state || {};
  var dt = core.displayType(q);
  var stem = '', sub = '', promptKind = 'en';
  if (dt === 'en2cn') {
    promptKind = 'en';
    stem = q.w[0];
    sub = q.ph || '选出对应的中文释义';
  } else if (dt === 'cn2en') {
    promptKind = 'cn';
    stem = q.w[2] || '';
    sub = '选出对应的英文单词';
  } else {
    promptKind = 'ph';
    stem = q.ph || q.w[0];
    sub = '看音标，选出正确释义';
  }
  var answered = !!state.answered;
  var options = q.opts.map(function (o, i) {
    var cls = '';
    if (answered) {
      if (o === q.correct) cls = 'right';
      else if (i === state.wrongIdx) cls = 'wrong';
      else cls = 'disabled';
    }
    return { text: o, right: o === q.correct, cls: cls };
  });
  return {
    typeName: core.typeName(q),
    promptKind: promptKind,
    stem: stem,
    sub: sub,
    options: options,
    answered: answered,
    feedback: state.feedback || '',
    feedbackOk: !!state.feedbackOk,
    showNext: answered,
    index: state.index || 1,
    total: state.total || 1,
    extra: state.extra || '',
    combo: state.combo || 0
  };
}

module.exports = { build: build };
