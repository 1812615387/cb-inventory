// pages/purchase/purchase.js 采购建议 + 采购单
const app = getApp()
const { call } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')
const { money } = require('../../utils/util')

Page({
  data: {
    activeTab: 'suggest',
    // 建议
    suggestList: [],
    selected: {},
    selectedCount: 0,
    suggestTotalQty: 0,
    suggestTotalAmount: '0.00',
    conf: { leadDays: 7, forecastDays: 30 },
    loading: true,
    generating: false,
    // 采购单
    orderList: [],
    ordersLoading: false
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    this.loadSuggest()
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.loadSuggest()
      if (this.data.activeTab === 'orders') this.loadOrders()
    }
  },

  switchTab(e) {
    const tab = e.currentTarget.dataset.tab
    this.setData({ activeTab: tab })
    if (tab === 'orders') this.loadOrders()
  },

  // ---- 采购建议 ----
  loadSuggest() {
    this.setData({ loading: true })
    call('purchase', { action: 'suggest' })
      .then(res => {
        const list = (res.list || []).map(x => ({
          ...x,
          avgDailyText: x.avgDaily > 0 ? x.avgDaily : '—',
          estAmountText: money(x.estAmount)
        }))
        const sel = {}
        list.forEach(x => { sel[x.skuId] = true }) // 默认全选
        this.setData({
          suggestList: list,
          selected: sel,
          selectedCount: list.length,
          conf: res.conf || this.data.conf,
          suggestTotalQty: res.totalQty || 0,
          suggestTotalAmount: money(res.totalAmount || 0),
          loading: false
        })
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '建议生成失败', icon: 'none' })
      })
  },

  toggleSelect(e) {
    const id = e.currentTarget.dataset.id
    const selected = { ...this.data.selected }
    selected[id] = !selected[id]
    this.recalcSuggest(selected)
  },

  selectAll() {
    const selected = {}
    this.data.suggestList.forEach(x => { selected[x.skuId] = true })
    this.recalcSuggest(selected)
  },

  selectNone() {
    const selected = {}
    this.data.suggestList.forEach(x => { selected[x.skuId] = false })
    this.recalcSuggest(selected)
  },

  recalcSuggest(selected) {
    const list = this.data.suggestList
    let qty = 0, amount = 0, count = 0
    list.forEach(x => {
      if (selected[x.skuId]) {
        qty += x.suggestQty
        amount += x.estAmount
        count++
      }
    })
    this.setData({
      selected,
      selectedCount: count,
      suggestTotalQty: qty,
      suggestTotalAmount: money(amount)
    })
  },

  generateOrder() {
    const chosen = this.data.suggestList.filter(x => this.data.selected[x.skuId])
    if (!chosen.length) return wx.showToast({ title: '请选择要采购的原料', icon: 'none' })
    wx.showModal({
      title: '生成采购单',
      content: `共 ${chosen.length} 种原料，预计 ${this.data.suggestTotalQty} ${chosen[0].unit}，金额约 ¥${this.data.suggestTotalAmount}。确认生成？`,
      success: (r) => {
        if (!r.confirm) return
        this.setData({ generating: true })
        const items = chosen.map(x => ({
          skuId: x.skuId, skuName: x.skuName, unit: x.unit,
          currentQty: x.currentQty, safetyStock: x.safetyStock,
          avgDaily: x.avgDaily, forecastDays: x.forecastDays, leadDays: x.leadDays,
          suggestQty: x.suggestQty, supplier: x.supplier, estPrice: x.estPrice
        }))
        call('purchase', { action: 'save', data: { items } })
          .then(() => {
            wx.showToast({ title: '采购单已生成', icon: 'success' })
            this.setData({ generating: false })
            this.switchTab({ currentTarget: { dataset: { tab: 'orders' } } })
            this.loadOrders()
          })
          .catch(err => {
            this.setData({ generating: false })
            wx.showToast({ title: err.message || '生成失败', icon: 'none' })
          })
      }
    })
  },

  // ---- 采购单记录 ----
  loadOrders() {
    this.setData({ ordersLoading: true })
    call('purchase', { action: 'list' })
      .then(res => {
        const list = (res.list || []).map(o => ({
          ...o,
          totalAmountText: money(o.totalAmount || 0),
          statusText: o.status === 'done' ? '已采购' : (o.status === 'ordered' ? '已下单' : '草稿'),
          createdText: o.createdAt ? (o.createdAt.$date ? new Date(o.createdAt.$date).toLocaleString() : '') : ''
        }))
        this.setData({ orderList: list, ordersLoading: false })
      })
      .catch(() => {
        this.setData({ ordersLoading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  markOrdered(e) {
    const id = e.currentTarget.dataset.id
    call('purchase', { action: 'updateStatus', id, data: { status: 'ordered' } })
      .then(() => { wx.showToast({ title: '已标记下单', icon: 'success' }); this.loadOrders() })
      .catch(() => wx.showToast({ title: '操作失败', icon: 'none' }))
  },

  markDone(e) {
    const id = e.currentTarget.dataset.id
    call('purchase', { action: 'updateStatus', id, data: { status: 'done' } })
      .then(() => { wx.showToast({ title: '已标记完成', icon: 'success' }); this.loadOrders() })
      .catch(() => wx.showToast({ title: '操作失败', icon: 'none' }))
  },

  removeOrder(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除采购单',
      content: '确认删除该采购单？',
      success: (r) => {
        if (!r.confirm) return
        call('purchase', { action: 'remove', id })
          .then(() => { wx.showToast({ title: '已删除', icon: 'success' }); this.loadOrders() })
          .catch(() => wx.showToast({ title: '删除失败', icon: 'none' }))
      }
    })
  },
  noop() {},
})
