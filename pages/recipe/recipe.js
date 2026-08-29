// pages/recipe/recipe.js 配方列表（全云函数）
const app = getApp()
const { call, resolveImages, firstChar } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')
const { install, confirm } = require('../../utils/modal')

const DEFAULT_RECIPE_CATS = ['全部','咖啡','茶饮','甜点','其他']
const PALETTE = ['#F5EDE4','#FDF0E6','#EDF5ED','#FDEBEA','#EAF0F8']
const DOTS = ['#6B4A3A','#E8985E','#7BAE7F','#D4736C','#7A9CC6','#C9B29C']
const EMOJI_MAP = { '咖啡': '☕', '茶饮': '🍵', '甜点': '🍰', '其他': '🧁' }

Page({
  data: {
    list: [],
    hasList: false,
    loading: true,
    keyword: '',
    categories: DEFAULT_RECIPE_CATS,
    categoryFilter: '全部',
    // —— 批量管理初始化字段 ——
    selecting: false,
    selected: {},
    selectedCount: 0,
    allSelected: false,
    batchCatSheet: false,
    batchCatIdx: 0,
    recipeCategories: ['咖啡','茶饮','甜点','其他'],
    batchSaving: false
  },

  onLoad() {
    install(this)
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 2 })
    this.loadCategories()
    this.load()
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.load()
    }
  },

  onSearchInput(e) { this.setData({ keyword: e.detail.value }) },
  onSearch() { this.load() },

  loadCategories() {
    call('settings', { action: 'get' })
      .then(res => {
        const cats = (res.data && res.data.recipeCategories) || ['咖啡','茶饮','甜点','其他']
        // 类别筛选用 categories（带「全部」），批量改分类用 recipeCategories（纯分类）
        this.setData({ categories: ['全部'].concat(cats), recipeCategories: cats })
      })
      .catch(() => this.setData({ categories: DEFAULT_RECIPE_CATS, recipeCategories: ['咖啡','茶饮','甜点','其他'] }))
  },

  filterCategory(e) {
    this.setData({ categoryFilter: e.currentTarget.dataset.cat })
    this.load()
  },

  load() {
    const { keyword, categoryFilter } = this.data
    Promise.all([
      call('recipe', { action: 'list', keyword }),
      call('sku', { action: 'list' })
    ])
      .then(([res, skuRes]) => {
        let raw = res.list || []
        if (categoryFilter && categoryFilter !== '全部') {
          raw = raw.filter(r => r.category === categoryFilter)
        }
        const priceMap = {}
        ;(skuRes.list || []).forEach(s => { priceMap[s._id] = Number(s.price) || 0 })
        const list = raw.map((r, idx) => {
          // 多规格兼容：旧数据用单规格包装
          const specs = (r.specs && r.specs.length)
            ? r.specs
            : [{ name: '默认', salePrice: r.salePrice, items: r.items || [] }]
          const enrichItem = (it, i) => {
            const amount = Number(it.amount) || 0
            const baseAmount = Number(it.baseAmount) || 0
            const stockAmount = baseAmount > 0 ? Math.round((amount / baseAmount) * 1000) / 1000 : amount
            const displayUnit = baseAmount > 0 ? (it.baseUnit || it.unit || 'g') : (it.unit || it.baseUnit || 'g')
            const displayAmount = amount + displayUnit
            return {
              ...it,
              color: DOTS[i % DOTS.length],
              amount,
              displayAmount,
              stockAmount,
              lineCost: (baseAmount > 0 ? amount / baseAmount : amount) * (priceMap[it.skuId] || 0)
            }
          }
          const specRows = specs.map((s, sIdx) => {
            const items = (s.items || []).map(enrichItem)
            const cost = items.reduce((sum, it) => sum + it.lineCost, 0)
            const base = Math.round(cost * 100) / 100
            const salePrice = Number(s.salePrice) || 0
            const profit = Math.round((salePrice - base) * 100) / 100
            const profitRate = salePrice > 0 ? Math.round((profit / salePrice) * 100) + '%' : null
            return {
              name: s.name || '默认',
              salePrice,
              cost: base.toFixed(2),
              profit: profit.toFixed(2),
              profitRate,
              topItems: items.slice(0, 2),
              itemCount: items.length
            }
          })
          const active = specRows[0]
          const name = r.productName || '未命名配方'
          return {
            ...r,
            specs,
            hasMultiSpec: specs.length > 1,
            specRows,
            itemCount: active.itemCount,
            topItems: active.topItems,
            bg: PALETTE[idx % PALETTE.length],
            emoji: EMOJI_MAP[r.category] || '☕',
            cost: active.cost,
            profit: active.profit,
            profitRate: active.profitRate,
            salePrice: active.salePrice,
            imageFileID: r.image || '',
            initial: firstChar(name)
          }
        })
        // 批量换取图片临时链接
        const ids = list.map(r => r.imageFileID).filter(Boolean)
        resolveImages(ids).then(urlMap => {
          const updated = list.map(r => ({
            ...r,
            imageUrl: r.imageFileID ? (urlMap[r.imageFileID] || '') : ''
          }))
          this.setData({ list: updated, hasList: updated.length > 0, loading: false })
        }).catch(() => {
          this.setData({ list, hasList: list.length > 0, loading: false })
        })
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  stepServings(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const delta = Number(e.currentTarget.dataset.delta)
    const list = this.data.list.slice()
    const it = list[idx]
    if (!it) return
    let s = (it.servings || 1) + delta
    if (s < 1) s = 1
    if (s > 99) s = 99
    const base = Number(it.cost) || 0
    it.servings = s
    it.totalCost = (Math.round(base * s * 100) / 100).toFixed(2)
    this.setData({ list })
  },

  goEdit(e) {
    wx.navigateTo({ url: '/pages/recipe/edit?id=' + (e.currentTarget.dataset.id || '') })
  },
  goAdd() { wx.navigateTo({ url: '/pages/recipe/edit' }) },

  goCategory() { wx.navigateTo({ url: '/pages/category/category?tab=recipe' }) },

  // ===== 批量管理 =====
  enterSelect() {
    if (this.data.selecting) {
      this.setData({ selecting: false, selected: {}, selectedCount: 0, allSelected: false, batchCatSheet: false })
    } else {
      this.setData({ selecting: true, selected: {}, selectedCount: 0, allSelected: false })
    }
  },

  toggleSelect(e) {
    const id = e.currentTarget ? e.currentTarget.dataset.id : undefined
    if (!id) return
    const selected = { ...this.data.selected }
    if (selected[id]) delete selected[id]
    else selected[id] = true
    const ids = Object.keys(selected)
    const allSelected = ids.length > 0 && ids.length === this.data.list.length
    this.setData({ selected, selectedCount: ids.length, allSelected })
  },

  selectAll() {
    const allSelected = this.data.allSelected
    const selected = {}
    if (!allSelected) {
      this.data.list.forEach(r => { if (r._id) selected[r._id] = true })
    }
    this.setData({ selected, selectedCount: Object.keys(selected).length, allSelected: !allSelected })
  },

  batchDelete() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length) return wx.showToast({ title: '请先选择配方', icon: 'none' })
    confirm({
      title: '确认删除',
      content: `确定删除选中的 ${ids.length} 个配方吗？删除后不可恢复。`,
      danger: true,
      page: this
    }).then(ok => {
      if (!ok) return
      this.setData({ batchSaving: true })
      // 云函数 recipe 暂无 batchRemove，降级为逐条 remove（Promise.all）
      Promise.all(ids.map(id => call('recipe', { action: 'remove', id })))
        .then(() => {
          this.setData({ batchSaving: false })
          wx.showToast({ title: `已删除 ${ids.length} 项`, icon: 'success' })
          this.setData({ selecting: false, selected: {}, selectedCount: 0, allSelected: false })
          this.load()
        })
        .catch(err => {
          this.setData({ batchSaving: false })
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        })
    })
  },

  batchEdit() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length) return wx.showToast({ title: '请先选择配方', icon: 'none' })
    this.setData({ batchCatSheet: true, batchCatIdx: 0 })
  },

  onBatchCat(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    this.setData({ batchCatIdx: idx })
  },

  applyBatchCat() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length || this.data.batchSaving) return
    const cat = this.data.recipeCategories[this.data.batchCatIdx]
    if (!cat) return
    this.setData({ batchSaving: true })
    // 云函数 recipe 暂无 batchUpdateCategory，降级为逐条 save（update category）
    Promise.all(ids.map(id => call('recipe', { action: 'save', id, data: { category: cat } })))
      .then(() => {
        this.setData({ batchSaving: false, batchCatSheet: false })
        wx.showToast({ title: `已更新 ${ids.length} 项`, icon: 'success' })
        this.setData({ selecting: false, selected: {}, selectedCount: 0, allSelected: false })
        this.load()
      })
      .catch(err => {
        this.setData({ batchSaving: false })
        wx.showToast({ title: err.message || '更新失败', icon: 'none' })
      })
  },

  hideBatchCat() {
    this.setData({ batchCatSheet: false })
  },

  noop() {},

  onModalNoop() {}
})
