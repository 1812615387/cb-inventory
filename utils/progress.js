// utils/progress.js 轻量批量进度提示
let loadingCount = 0
let timer = null

function showProgress(title) {
  if (timer) {
    clearTimeout(timer)
    timer = null
  }
  loadingCount++
  wx.showLoading({ title, mask: true })
}

function updateProgress(title) {
  // 只更新 loading 文案，不增加计数
  if (loadingCount > 0) {
    wx.showLoading({ title, mask: true })
  }
}

function hideProgress() {
  if (loadingCount > 0) loadingCount--
  if (loadingCount > 0) return
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => {
    wx.hideLoading()
    timer = null
  }, 100)
}

module.exports = { showProgress, hideProgress, updateProgress }
