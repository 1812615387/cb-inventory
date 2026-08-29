// utils/modal.js · 全局自绘确认弹窗（替代 wx.showModal）
// 优势：可跟随主题配色、可防止底层页面滚动穿透（catchtouchmove）
// 用法：const { confirm } = require('../../utils/modal')
//       confirm({ title, content, confirmText, cancelText }).then(ok => { if (ok) ... })

let _page = null

function getCurPage() {
  const pages = getCurrentPages()
  return pages[pages.length - 1]
}

// 在页面 onLoad 调用一次，注入稳定方法供 wxml 绑定
function install(page) {
  page.onModalConfirm = () => {
    if (page._modalResolve) { page._modalResolve(true); page._modalResolve = null }
    page.setData({ '_modal.show': false })
  }
  page.onModalCancel = () => {
    if (page._modalResolve) { page._modalResolve(false); page._modalResolve = null }
    page.setData({ '_modal.show': false })
  }
  page.onModalNoop = () => {}
}

// 在当前页面弹出自绘确认框，返回 Promise<boolean>
function confirm(opts) {
  return new Promise((resolve) => {
    const page = getCurPage()
    if (!page) return resolve(false)
    _page = page
    if (typeof page.onModalConfirm !== 'function') install(page)

    const o = opts || {}
    const themeClass = (page.data.themeClass) || 'theme-neutral'
    page._modalResolve = resolve
    page.setData({
      _modal: {
        show: true,
        themeClass,
        title: o.title || '提示',
        content: o.content || '',
        confirmText: o.confirmText || '确定',
        cancelText: o.cancelText || '取消',
        showCancel: o.showCancel !== false,
        danger: !!o.danger
      }
    })
  })
}

module.exports = { confirm, install }
