// pages/mine/mine.js 我的（全云函数）
const app = getApp()
const { call } = require('../../utils/cloud')
const { requireLogin } = require('../../utils/auth')
const { formatDate } = require('../../utils/util')
const { applyTheme, getThemeInfo, THEMES } = require('../../utils/theme')
const { confirm, install } = require('../../utils/modal')
const { getVersion } = require('../../utils/version')

const LIMITS = {
  nearExpiryDays: { min: 1, max: 60, default: 7 },
  leadDays: { min: 1, max: 30, default: 7 },
  forecastDays: { min: 7, max: 90, default: 30 }
}

function firstDayOfMonth() {
  const d = new Date()
  return new Date(d.getFullYear(), d.getMonth(), 1)
}

Page({
  data: {
    storeName: '默认门店',
    nearExpiryDays: 7,
    leadDays: 7,
    forecastDays: 30,
    settingsId: '',
    saving: false,
    initing: false,
    monthOps: 0,
    workDays: 1,
    accuracy: 99,
    notifyOn: true,
    themeClass: '',
    themeName: '莫兰迪',
    themeList: THEMES,
    switchColor: '#2F5D50',
    version: ''
  },

  onLoad() { applyTheme(this); this.setData({ switchColor: getThemeInfo().tabSelected || '#2F5D50', version: getVersion() }); install(this) },

  onShow() {
    if (!requireLogin()) return
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 4 })
    applyTheme(this)
    const u = app.globalData.userInfo || {}
    this.setData({ avatarUrl: u.avatar || '', nickname: u.nickname || '', themeName: getThemeInfo().name, switchColor: getThemeInfo().tabSelected || '#2F5D50' })
    this.loadSettings()
    this.loadStats()
  },

  loadSettings() {
    call('settings', { action: 'get' })
      .then(res => {
        const s = res.data || {}
        this.setData({
          settingsId: res.id || '',
          storeName: s.storeName || '默认门店',
          nearExpiryDays: s.nearExpiryDays || 7,
          leadDays: Number(s.leadDays) > 0 ? Number(s.leadDays) : 7,
          forecastDays: Number(s.forecastDays) > 0 ? Number(s.forecastDays) : 30
        })
        app.globalData.storeName = s.storeName || '默认门店'
      })
      .catch(() => {})
  },

  loadStats() {
    const start = firstDayOfMonth()
    call('stockLogs', { action: 'list', start: formatDate(start), page: 1, pageSize: 1000 })
      .then(res => {
        const list = res.list || []
        this.setData({ monthOps: list.length, accuracy: list.length > 0 ? 99 : 100 })
      })
      .catch(() => {})
  },

  onNumInput(e) {
    const field = e.currentTarget.dataset.field
    const val = String(e.detail.value).replace(/\D/g, '')
    this.setData({ [field]: val })
  },
  onNumBlur(e) {
    const field = e.currentTarget.dataset.field
    const cfg = LIMITS[field]
    let val = parseInt(e.detail.value, 10)
    if (isNaN(val)) val = cfg.default
    val = Math.max(cfg.min, Math.min(cfg.max, val))
    this.setData({ [field]: val })
  },

  saveSettings() {
    const clamp = (v, cfg) => {
      let n = parseInt(v, 10)
      if (isNaN(n)) n = cfg.default
      return Math.max(cfg.min, Math.min(cfg.max, n))
    }
    const days = clamp(this.data.nearExpiryDays, LIMITS.nearExpiryDays)
    const leadDays = clamp(this.data.leadDays, LIMITS.leadDays)
    const forecastDays = clamp(this.data.forecastDays, LIMITS.forecastDays)
    this.setData({ nearExpiryDays: days, leadDays, forecastDays, saving: true })
    const data = {
      nearExpiryDays: days,
      leadDays,
      forecastDays,
      storeName: this.data.storeName
    }
    call('settings', { action: 'save', id: this.data.settingsId, data })
      .then(res => {
        this.setData({ settingsId: res.id || this.data.settingsId })
        app.globalData.storeName = this.data.storeName
        app.globalData.purchaseDirty = true // 通知采购建议页按新参数刷新
        wx.showToast({ title: '已保存', icon: 'success' })
        wx.cloud.callFunction({ name: 'checkAlert', timeout: 30000 }).catch(() => {})
      })
      .catch(err => wx.showToast({ title: err.message || '保存失败', icon: 'none' }))
      .then(() => this.setData({ saving: false }))
  },

  initData() {
    wx.showModal({
      title: '初始化示例数据',
      content: '将写入示例原料、配方与门店设置，已存在的数据不会重复写入。是否继续？',
      success: (r) => {
        if (!r.confirm) return
        this.setData({ initing: true })
        wx.cloud.callFunction({ name: 'initData', timeout: 30000 })
          .then(res => wx.showToast({ title: (res.result && res.result.message) || '完成', icon: 'none' }))
          .catch(() => wx.showToast({ title: '初始化失败', icon: 'none' }))
          .then(() => this.setData({ initing: false }))
      }
    })
  },

  toggleNotify(e) { this.setData({ notifyOn: e.detail.value }) },

  goSku() { wx.navigateTo({ url: '/pages/sku/sku' }) },
  goAlert() { wx.switchTab({ url: '/pages/alert/alert' }) },
  goAbout() { wx.navigateTo({ url: '/pages/about/about' }) },
  goAccount() { wx.navigateTo({ url: '/pages/account/account' }) },
  goDataExport() {
    wx.showActionSheet({
      itemList: ['导出采购单 (Excel)'],
      success: (r) => { if (r.tapIndex === 0) this.exportPurchase() }
    })
  },

  async exportPurchase() {
    wx.showLoading({ title: '生成中…' })
    try {
      const res = await call('purchase', { action: 'export' })
      if (!res.fileID) throw new Error('生成失败')
      const d = await wx.cloud.downloadFile({ fileID: res.fileID })
      wx.hideLoading()
      await wx.openDocument({ filePath: d.tempFilePath, showMenu: true })
    } catch (err) {
      wx.hideLoading()
      wx.showToast({ title: err.message || '导出失败', icon: 'none' })
    }
  },
  goPurchase() { wx.navigateTo({ url: '/pages/purchase/purchase' }) },
  goTheme() { wx.navigateTo({ url: '/pages/theme/theme' }) },
  goHelp() { wx.navigateTo({ url: '/pages/help/help' }) },
  goCategory() { wx.navigateTo({ url: '/pages/category/category' }) },
  goSupplier() { wx.navigateTo({ url: '/pages/supplier/supplier' }) },
  logout() {
    confirm({
      title: '退出登录',
      content: '将清除本地登录状态与身份凭据，退出后需重新授权登录。',
      danger: true,
      confirmText: '退出'
    }).then((ok) => {
      if (!ok) return
      // 彻底清除本地会话状态与身份验证凭据（Storage + 全局态）
      wx.removeStorageSync('loggedIn')
      wx.removeStorageSync('userInfo')
      wx.removeStorageSync('cs_token')
      app.globalData.loggedIn = false
      app.globalData.userInfo = null
      wx.showToast({ title: '已退出', icon: 'success' })
      // 重定向至登录页，重新触发完整授权流程
      setTimeout(() => wx.reLaunch({
        url: '/pages/login/login',
        fail: (e) => console.warn('[mine] reLaunch fail:', e && e.errMsg)
      }), 500)
    })
  }
})
