// pages/alert/alert.js 预警中心（全云函数）
const app = getApp()
const { call } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')

const EMOJI_MAP = { '咖啡豆': '☕', '牛奶': '🥛', '糖浆': '🍯', '包材': '📦' }

function decorateLow(item) {
  const q = Number(item.currentQty || item.quantity || 0)
  const t = Number(item.safetyStock || item.threshold || 1)
  const pct = Math.max(5, Math.min(100, Math.round((q / t) * 100)))
  const level = pct <= 30 ? 'danger' : 'warning'
  const levelText = pct <= 30 ? '紧急' : '预警'
  const maxScale = Math.max(t, Math.ceil(q / 10) * 10)
  return {
    ...item,
    currentQty: q,
    safetyStock: t,
    pct,
    level,
    levelText,
    maxScale,
    emoji: EMOJI_MAP[item.category] || '☕',
    subText: `${item.sub || ''} · 剩余 ${q}${item.unit || '件'} / 安全线 ${t}${item.unit || '件'}`.replace(/^ · /, '')
  }
}

function decorateNear(item) {
  const d = Number(item.daysLeft)
  const expired = !isNaN(d) && d < 0
  // 进度条：未过期 → 剩余天数越短越满（警示）；已过期 → 满格并标红
  const pct = isNaN(d) ? 100 : Math.max(5, Math.min(100, expired ? 100 : 100 - d * 5))
  return {
    ...item,
    daysToExpiry: d,
    expired,
    expiredText: expired ? `已过期 ${Math.abs(d)} 天` : `剩 ${d} 天`,
    pct,
    level: expired ? 'danger' : 'warning',
    levelText: expired ? '已过期' : '临期',
    emoji: EMOJI_MAP[item.category] || '☕'
  }
}

Page({
  data: {
    activeTab: 'low',
    lowList: [],
    nearList: [],
    resolvedList: [],
    counts: { total: 0, critical: 0, warning: 0, normal: 0 },
    list: [],
    hasList: false,
    loading: true
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 3 })
    this.load()
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.load()
    }
  },
  onPullDownRefresh() { this.load(() => wx.stopPullDownRefresh()) },

  load(cb) {
    Promise.all([
      call('alerts', { action: 'list', type: 'low' }),
      call('alerts', { action: 'list', type: 'near' }),
      call('alerts', { action: 'list', type: 'resolved' }),
      call('sku', { action: 'list' })
    ]).then(([low, near, resolved, skuRes]) => {
      const lowList = (low.list || []).map(decorateLow)
      const nearList = (near.list || []).map(decorateNear)
      const resolvedList = (resolved.list || []).map(decorateResolved)
      const totalSku = (skuRes.list || []).length
      const critical = lowList.filter(i => i.level === 'danger').length
      const warning = lowList.filter(i => i.level === 'warning').length + nearList.length
      const normal = Math.max(0, totalSku - lowList.length)
      const list = this.data.activeTab === 'low' ? lowList : (this.data.activeTab === 'near' ? nearList : resolvedList)
      this.setData({
        lowList,
        nearList,
        resolvedList,
        counts: { total: lowList.length + nearList.length, critical, warning, normal },
        list,
        hasList: list.length > 0,
        loading: false
      })
    }).catch(() => {
      this.setData({ loading: false })
      wx.showToast({ title: '加载失败', icon: 'none' })
    }).then(() => cb && cb())
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    const map = { low: this.data.lowList, near: this.data.nearList, resolved: this.data.resolvedList }
    const list = map[tab] || []
    this.setData({ activeTab: tab, list, hasList: list.length > 0 })
  },

  goStock(e) {
    const skuId = e.currentTarget.dataset.id
    if (skuId) app.globalData.restockSku = skuId
    wx.switchTab({ url: '/pages/stock/stock' })
  },

  resolve(e) {
    const id = e.currentTarget.dataset.id
    if (!id) return
    // 乐观更新：先从当前列表移除，立即给出反馈，避免「点了没反应」
    const removeFrom = (arr) => arr.filter(i => i._id !== id)
    const lowList = removeFrom(this.data.lowList)
    const nearList = removeFrom(this.data.nearList)
    const list = this.data.activeTab === 'low' ? lowList : nearList
    wx.showToast({ title: '已标记为处理', icon: 'success' })
    this.setData({ lowList, nearList, list, hasList: list.length > 0 })
    call('alerts', { action: 'resolve', id })
      .then(() => { this.load() })
      .catch(() => { wx.showToast({ title: '操作失败，请重试', icon: 'none' }); this.load() })
  }
})

function fmtResolvedAt(t) {
  if (!t) return ''
  const d = new Date(t)
  if (isNaN(d.getTime())) return ''
  const p = n => String(n).padStart(2, '0')
  return `${d.getMonth() + 1}/${d.getDate()} ${p(d.getHours())}:${p(d.getMinutes())}`
}

function decorateResolved(item) {
  const near = item.type === 'near_expiry'
  return {
    ...item,
    near,
    title: item.skuName || '未命名原料',
    sub: near ? '临期/过期预警' : '低库存预警',
    resolvedText: `已由 ${item.resolvedBy || '店员'} 处理 · ${fmtResolvedAt(item.resolvedAt)}`
  }
}
