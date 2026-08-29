// pages/theme/theme.js · 主题选择页
const { THEMES, getTheme, setTheme, applyTheme } = require('../../utils/theme')
Page({
  data: { themes: THEMES, current: 'neutral', themeClass: 'theme-neutral' },
  onLoad() { applyTheme(this) },
  onShow() {
    applyTheme(this)
    this.setData({ current: getTheme() })
  },
  pick(e) {
    const key = e.currentTarget.dataset.key
    setTheme(key)
    applyTheme(this)
    this.setData({ current: key })
    wx.showToast({ title: '已切换主题', icon: 'none' })
  },
  back() { wx.navigateBack() }
})
