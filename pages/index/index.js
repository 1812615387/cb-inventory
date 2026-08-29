// pages/index/index.js 首页看板
const app = getApp()
const { money, formatDate } = require('../../utils/util')
const { call } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')

const WEEKDAYS = ['周日','周一','周二','周三','周四','周五','周六']
const CHART_DATA = [
  { label: '8:00', in: 35, out: 20 },
  { label: '10:00', in: 55, out: 45 },
  { label: '12:00', in: 30, out: 60 },
  { label: '14:00', in: 50, out: 55 },
  { label: '16:00', in: 20, out: 40 },
  { label: '18:00', in: 10, out: 30 }
]

// 可自定义的快捷操作项（首页三张卡片）
const QUICK_ALL = [
  { key: 'in', label: '入库', icon: '📥', nav: 'stock', mode: 'in', qa: 'green' },
  { key: 'out', label: '出库', icon: '📤', nav: 'stock', mode: 'out', qa: 'terracotta' },
  { key: 'count', label: '盘点', icon: '🧾', nav: 'stock', mode: 'count', qa: 'sand' },
  { key: 'sku', label: 'SKU管理', icon: '📦', nav: 'sku', qa: 'sage' },
  { key: 'category', label: '分类管理', icon: '🏷️', nav: 'category', qa: 'green' },
  { key: 'supplier', label: '供货商管理', icon: '🚚', nav: 'supplier', qa: 'terracotta' },
  { key: 'export', label: '数据导出', icon: '📊', action: 'export', qa: 'stone' }
]
const DEFAULT_QUICK = ['in', 'out', 'count']
const MAX_QUICK = 3

function navigateByKey(key) {
  const item = QUICK_ALL.find(i => i.key === key)
  if (!item) return
  if (item.nav === 'stock') {
    if (item.mode === 'count') app.globalData.openCount = true
    else app.globalData.stockMode = item.mode
    wx.switchTab({ url: '/pages/stock/stock' })
    return
  }
  const map = { sku: '/pages/sku/sku', category: '/pages/category/category', supplier: '/pages/supplier/supplier' }
  if (map[item.nav]) wx.navigateTo({ url: map[item.nav] })
}

function decorateAlert(a) {
  const q = Number(a.currentQty || a.quantity || 0)
  const t = Number(a.safetyStock || a.threshold || 1)
  const pct = Math.max(5, Math.min(100, Math.round((q / t) * 100)))
  const level = pct <= 30 ? 'danger' : 'warning'
  const levelText = pct <= 30 ? '紧急' : '预警'
  const emojiMap = { '咖啡豆': '☕', '牛奶': '🥛', '糖浆': '🍯', '包材': '📦' }
  return {
    ...a, quantity: q, threshold: t, pct, level, levelText,
    emoji: emojiMap[a.category] || '☕', barClass: level,
    subText: `剩余 ${q}${a.unit || '件'} / 安全线 ${t}${a.unit || '件'}`
  }
}

Page({
  data: {
    loading: true,
    storeName: '默认门店',
    today: '',
    weekday: '',
    skuCount: 0,
    todayIn: { count: 0, amount: 0 },
    todayOut: { count: 0, amount: 0 },
    lowStock: 0,
    chartData: CHART_DATA,
    topAlerts: [],
    // 快捷操作
    quickActions: [],
    quickAll: QUICK_ALL,
    quickEdit: false,
    quickSel: {},
    quickSelectedCount: 0
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 0 })
    const u = app.globalData.userInfo || {}
    this.setData({ avatarUrl: u.avatar || '', nickname: u.nickname || '' })
    const d = new Date()
    this.setData({ today: formatDate(d), weekday: WEEKDAYS[d.getDay()] })
    this.loadQuick()
    this.load()
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.load()
    }
  },

  loadQuick() {
    const saved = wx.getStorageSync('quickActions')
    const keys = (Array.isArray(saved) && saved.length) ? saved : DEFAULT_QUICK
    const actions = keys.map(k => QUICK_ALL.find(i => i.key === k)).filter(Boolean)
    this.setData({ quickActions: actions })
  },

  onPullDownRefresh() { this.load(() => wx.stopPullDownRefresh()) },

  load(cb) {
    Promise.all([
      wx.cloud.callFunction({ name: 'getDashboard', timeout: 30000 }),
      call('alerts', { action: 'list', type: 'low' })
    ]).then(([dashRes, alertRes]) => {
      const d = dashRes.result
      if (d.code === 0) {
        if (d.storeName) app.globalData.storeName = d.storeName
        this.setData({
          loading: false,
          storeName: d.storeName || '默认门店',
          skuCount: d.skuCount,
          todayIn: d.todayIn,
          todayOut: d.todayOut,
          lowStock: d.lowStock,
          topAlerts: (alertRes.list || []).slice(0, 3).map(decorateAlert),
          hasTopAlerts: (alertRes.list || []).length > 0
        })
      } else {
        this.setData({ loading: false })
        wx.showToast({ title: d.message || '加载失败', icon: 'none' })
      }
    }).catch(err => {
      this.setData({ loading: false })
      console.error('[index] load failed', err)
      wx.showToast({ title: '网络异常', icon: 'none' })
    }).then(() => cb && cb())
  },

  goStockIn() { app.globalData.stockMode = 'in'; wx.switchTab({ url: '/pages/stock/stock' }) },
  goStockOut() { app.globalData.stockMode = 'out'; wx.switchTab({ url: '/pages/stock/stock' }) },
  goCount() {
    app.globalData.openCount = true
    wx.switchTab({ url: '/pages/stock/stock' })
  },
  goSku() { wx.navigateTo({ url: '/pages/sku/sku' }) },
  goPurchase() { wx.navigateTo({ url: '/pages/purchase/purchase' }) },
  goQuick(e) {
    const key = e.currentTarget.dataset.key
    const item = QUICK_ALL.find(i => i.key === key)
    if (!item) return
    if (item.action === 'export') return this.exportPurchase()
    navigateByKey(key)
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
  // 快捷操作自定义
  openQuickEdit() {
    const sel = {}
    this.data.quickActions.forEach(a => { sel[a.key] = true })
    this.setData({ quickEdit: true, quickSel: sel, quickSelectedCount: Object.keys(sel).length })
  },
  stopQuickEdit() { this.setData({ quickEdit: false }) },
  toggleQuick(e) {
    const key = e.currentTarget.dataset.key
    const sel = { ...this.data.quickSel }
    if (sel[key]) {
      delete sel[key]
    } else {
      if (Object.keys(sel).length >= MAX_QUICK) {
        wx.showToast({ title: `最多选择 ${MAX_QUICK} 个`, icon: 'none' })
        return
      }
      sel[key] = true
    }
    this.setData({ quickSel: sel, quickSelectedCount: Object.keys(sel).length })
  },
  saveQuickEdit() {
    const keys = QUICK_ALL.filter(i => this.data.quickSel[i.key]).map(i => i.key)
    if (!keys.length) return wx.showToast({ title: '至少选择 1 个', icon: 'none' })
    wx.setStorageSync('quickActions', keys)
    this.setData({ quickEdit: false })
    this.loadQuick()
    wx.showToast({ title: '已保存', icon: 'success' })
  },
  goAlert() { wx.switchTab({ url: '/pages/alert/alert' }) },
  goRecipe() { wx.switchTab({ url: '/pages/recipe/recipe' }) },
  noop() {},
})
