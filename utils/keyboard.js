// utils/keyboard.js 底部弹层键盘处理（已废弃 translateY/margin-bottom 上抬方案）
// 当前策略：底部 sheet 固定在屏底，不再随输入法整体上移；输入框聚焦时由微信自动滚入视口。
// 保留 bindKb/unbindKb/resetKb 空实现，避免调用方大量改造。
function bindKb(page) {}
function unbindKb(page) {}
function resetKb(page) {}
module.exports = { bindKb, unbindKb, resetKb }
