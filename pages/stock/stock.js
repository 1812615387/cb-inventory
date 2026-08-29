// pages/stock/stock.js 出入库：分类筛选 + 多选批量 + 盘点 + 新建入库 + 撤销
const app = getApp()
const { call, refreshAlerts, resolveImages, firstChar, chooseImage, uploadImage, deleteImages } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')
const { formatDate } = require('../../utils/util')

const SHELF_UNITS = ['月', '天']

// 根视图背景按「主题 × 模式」由 setData 内联驱动，规避 tabBar 页根节点 class 背景重绘不刷新导致旧主题色残留
const PAGE_BG = {
  neutral: { in: '#ECEFEC', out: '#F1ECEA', count: '#F4F0E9', history: '#ECEEF0' },
  minimal: { in: '#E3F0FF', out: '#F0F4F8', count: '#F5F7FA', history: '#ECEFF1' },
  tech: { in: '#0F0F1E', out: '#12122A', count: '#151530', history: '#0F0F1E' }
}

const OPERATOR_OPTIONS = ['店员','店长','老板','合伙人','其他']
const EMOJI_MAP = { '咖啡豆': '☕', '牛奶': '🥛', '糖浆': '🍯', '包材': '📦' }
const UNIT_OPTIONS = ['g','kg','ml','L','个','包','瓶','盒','袋','份','件']
// 基准单位（配方/消耗计量）：用户手动选择
const BASE_UNITS = ['g', 'ml', '个', '份', 'L', 'kg']
const MAX_QTY = 100000

function fmtTime(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return `${d.getMonth() + 1}月${d.getDate()}日 ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

Page({
  data: {
    mode: 'in',
    operator: '店员',
    operatorIndex: 0,
    operatorOptions: OPERATOR_OPTIONS,
    keyword: '',
    categoryFilter: '全部',
    categories: ['全部'],
    skuList: [],
    displayedList: [],
    hasDisplayed: false,
    selected: {},
    savedIds: {},
    countSaved: {},
    selectedCount: 0,
    selectedQty: 0,
    submitText: '确认入库 (0件商品)',
    historyList: [],
    hasHistory: false,
    today: '',
    submitting: false,
    historyLoading: false,
    // 盘点
    countList: [],
    // 新建入库
    newSkuSheet: false,
    newSkuName: '',
    newSkuCatIdx: 0,
    newSkuUnitIdx: 0,
    newSkuQty: '',
    newSkuPrice: '',
    newSkuSafety: '',
    newSkuProdDate: '',
    newSkuShelfValue: '',
    newSkuShelfUnit: '月',
    newSkuExpiry: '',
    newSkuSaving: false,
    unitOptions: UNIT_OPTIONS,
    shelfUnits: SHELF_UNITS,
    baseUnits: BASE_UNITS,
    newSkuBaseUnit: 'g',
    newSkuBaseAmount: '',
    // 卡片批量效期
    prodDateMap: {},
    shelfValueMap: {},
    shelfUnitMap: {},
    expiryMap: {},
    // 供货商
    suppliers: [],
    settingsId: '',
    newSkuSupplierIdx: 0,
    newSkuSupplier: '',
    supplierSheet: false,
    newSupplierName: '',
    supplierForEdit: false,
    supplierSaving: false,
    canAddSupplier: false,
    // 历史清除
    clearSheet: false,
    clearStart: '',
    clearEnd: '',
    // SKU 编辑
    editSheet: false,
    editSkuId: '',
    editName: '',
    editCatIdx: 0,
    editUnitIdx: 0,
    editSafety: '',
    editSupplierIdx: 0,
    editPrice: '',
    editShelfValue: '',
    editShelfUnit: '月',
    editRemark: '',
    editBaseUnit: 'g',
    editBaseAmount: '',
    // 编辑弹层图片
    editImageFileID: '',
    editImagePath: '',
    // 新建入厍弹层图片
    newSkuImagePath: '',
    newSkuImageFileID: ''
  },

  selectedSummary(selected) {
    const entries = Object.entries(selected)
    const count = entries.length
    const qty = entries.reduce((s, [, q]) => s + q, 0)
    const modeText = this.data.mode === 'in' ? '入库' : '出库'
    return {
      selectedCount: count,
      selectedQty: qty,
      submitText: count > 0 ? `确认${modeText} (${count}件商品)` : `确认${modeText}`
    }
  },

  // 把保质期（月/天）统一换算成天数，用于兼容旧字段 shelfLife
  toShelfDays(value, unit) {
    const v = Number(value) || 0
    if (!(v > 0)) return 0
    if (unit === '月') {
      const d = new Date()
      const y = d.getFullYear(), m = d.getMonth() + v, day = d.getDate()
      const nd = new Date(y, m, day)
      if (nd.getDate() !== day) nd.setDate(0)
      return Math.round((nd.getTime() - d.getTime()) / 86400000)
    }
    return v
  },

  // 根据生产日期 + 保质期（月/天）计算到期日
  calcExpiry(prodDate, value, unit) {
    if (!prodDate || !value) return ''
    const v = Number(value)
    if (!(v > 0)) return ''
    const d = new Date(prodDate)
    if (isNaN(d.getTime())) return ''
    if (unit === '月') {
      const y = d.getFullYear(), m = d.getMonth() + v, day = d.getDate()
      const nd = new Date(y, m, day)
      // 处理月末：如 1月31日 + 1个月 -> 2月最后一日
      if (nd.getDate() !== day) nd.setDate(0)
      return formatDate(nd)
    }
    d.setDate(d.getDate() + v)
    return formatDate(d)
  },

  onLoad() { applyTheme(this) },
  onUnload() {},

  // 自定义 tabBar 不受 wx.hideTabBar/showTabBar 影响，改用组件自身 hidden 控制
  syncTabBar() {
    try {
      const bar = typeof this.getTabBar === 'function' ? this.getTabBar() : null
      if (bar) bar.setData({ hidden: this.data.mode !== 'history' })
    } catch (e) {}
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    this.applyPageBg()
    if (typeof this.getTabBar === 'function' && this.getTabBar()) this.getTabBar().setData({ selected: 1 })
    this.syncTabBar()
    this.setData({ today: formatDate(new Date()) })
    this.loadCategories()
    this.loadSuppliers()
    const p = this.loadSkus()
    if (this.data.mode === 'history') this.loadHistory()
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.loadSkus()
      if (this.data.mode === 'history') this.loadHistory()
    }
    if (app.globalData.suppliersDirty) {
      app.globalData.suppliersDirty = false
      this.loadSuppliers()
    }
    // 一键补货预填：自动选中目标原料 1 件
    Promise.resolve(p).then(() => {
      const rid = app.globalData.restockSku
      if (rid) {
        app.globalData.restockSku = ''
        const selected = { ...this.data.selected }
        if (!selected[rid]) selected[rid] = 1
        this.setData({ mode: 'in', selected, ...this.selectedSummary(selected) })
      }
      // 首页看板卡片导向：直接切换入库/出库模式
      if (app.globalData.stockMode) {
        const m = app.globalData.stockMode
        app.globalData.stockMode = ''
        const modeText = m === 'in' ? '入库' : '出库'
        this.setData({ mode: m, submitText: `确认${modeText} (${this.data.selectedCount || 0}件商品)` })
      }
      // 首页「盘点」入口：直接进入盘点模式（替换库存）
      if (app.globalData.openCount) {
        app.globalData.openCount = false
        this.setData({ mode: 'count', submitText: '' })
        this.buildCountList()
      }
      this.syncTabBar()
      this.applyPageBg()
    }).catch(err => console.warn('[stock] onShow:', (err && err.message) || err))
  },

  loadSuppliers() {
    call('settings', { action: 'get' })
      .then(res => {
        const list = (res.data && res.data.supplierList) || []
        this.setData({
          settingsId: res.id || '',
          suppliers: list,
          newSkuSupplierIdx: 0,
          newSkuSupplier: list[0] || ''
        })
      })
      .catch(() => {})
  },

  loadCategories() {
    call('settings', { action: 'get' })
      .then(res => {
        const cats = (res.data && res.data.skuCategories) || ['咖啡豆','牛奶','糖浆','包材','其他']
        this.setData({ categories: ['全部'].concat(cats) })
      })
      .catch(() => this.setData({ categories: ['全部','咖啡豆','牛奶','糖浆','包材','其他'] }))
  },

  loadSkus() {
    return call('sku', { action: 'list' })
      .then(res => {
        const raw = (res.list || []).map(s => {
          const q = Number(s.quantity) || 0
          const safe = Number(s.safetyStock) || 0
          let status = 'success', statusText = '充足'
          if (q <= safe && safe > 0) { status = 'warning'; statusText = '预警' }
          if (q <= safe / 2 && safe > 0) { status = 'danger'; statusText = '紧急' }
          return { ...s, quantity: q, status, statusText, emoji: EMOJI_MAP[s.category] || '☕', initial: firstChar(s.name) }
        })
        this.setData({ skuList: raw })
        // 批量换取图片临时链接后写回
        const ids = raw.map(s => s.image).filter(Boolean)
        resolveImages(ids).then(urlMap => {
          const list = raw.map(s => ({ ...s, imageUrl: s.image ? (urlMap[s.image] || '') : '' }))
          this.setData({ skuList: list })
          this.applyFilter()
        }).catch(() => this.applyFilter())
      })
      .catch(() => wx.showToast({ title: '加载原料失败', icon: 'none' }))
  },

  applyFilter() {
    const { skuList, keyword, categoryFilter, selected, savedIds } = this.data
    let list = skuList
    if (categoryFilter && categoryFilter !== '全部') {
      list = list.filter(s => s.category === categoryFilter)
    }
    if (keyword.trim()) {
      const k = keyword.trim().toLowerCase()
      list = list.filter(s => (s.name || '').toLowerCase().includes(k))
    }
    const displayed = list.map(s => ({ ...s, changed: (selected[s._id] || 0) > 0 && !savedIds[s._id] }))
    this.setData({ displayedList: displayed, hasDisplayed: displayed.length > 0 })
  },

  refreshChanged() {
    const { displayedList, selected, savedIds } = this.data
    const list = displayedList.map(s => ({ ...s, changed: (selected[s._id] || 0) > 0 && !savedIds[s._id] }))
    this.setData({ displayedList: list })
  },

  applyPageBg() {
    const key = this.data.themeKey || 'neutral'
    const map = PAGE_BG[key] || PAGE_BG.neutral
    this.setData({ pageBg: map[this.data.mode] || map.in })
  },

  switchMode(e) {
    const mode = e.currentTarget.dataset.mode
    const modeText = mode === 'in' ? '入库' : (mode === 'out' ? '出库' : '')
    const submitText = modeText ? `确认${modeText} (${this.data.selectedCount || 0}件商品)` : ''
    this.setData({ mode, submitText })
    this.syncTabBar()
    this.applyPageBg()
    if (mode === 'history') this.loadHistory()
    if (mode === 'count') this.buildCountList()
  },

  onOperator(e) {
    const idx = Number(e.detail.value)
    this.setData({ operatorIndex: idx, operator: this.data.operatorOptions[idx] })
  },

  cancelSelection() {
    this.setData({
      selected: {}, selectedCount: 0, selectedQty: 0,
      submitText: this.data.mode === 'in' ? '确认入库 (0件商品)' : '确认出库 (0件商品)'
    })
  },
  exitCount() {
    this.setData({ mode: 'in', submitText: '确认入库 (0件商品)' })
    this.applyPageBg()
    this.loadSkus()
  },

  onSearchInput(e) { this.setData({ keyword: e.detail.value }) },
  onSearch() { this.applyFilter() },
  filterCategory(e) { this.setData({ categoryFilter: e.currentTarget.dataset.cat }); this.applyFilter() },
  goCategory() { wx.navigateTo({ url: '/pages/category/category' }) },

  toggleSelect(e) {
    const id = e.currentTarget.dataset.id
    const selected = { ...this.data.selected }
    if (selected[id]) delete selected[id]
    else selected[id] = 1
    const savedIds = { ...this.data.savedIds }; delete savedIds[id]
    // 清理/初始化该卡片的效期字段
    const prodDateMap = { ...this.data.prodDateMap }
    const shelfValueMap = { ...this.data.shelfValueMap }
    const shelfUnitMap = { ...this.data.shelfUnitMap }
    const expiryMap = { ...this.data.expiryMap }
    if (!selected[id]) {
      delete prodDateMap[id]
      delete shelfValueMap[id]
      delete shelfUnitMap[id]
      delete expiryMap[id]
    } else {
      if (!prodDateMap[id]) prodDateMap[id] = this.data.today
      if (!shelfUnitMap[id]) shelfUnitMap[id] = '月'
    }
    this.setData({ selected, savedIds, prodDateMap, shelfValueMap, shelfUnitMap, expiryMap, ...this.selectedSummary(selected) }, () => this.refreshChanged())
  },

  stepQty(e) {
    const { id, delta } = e.currentTarget.dataset
    const d = Number(delta)
    if (d < 0 && !this.data.selected[id]) return
    const selected = { ...this.data.selected }
    const cur = selected[id] || 0
    let next = cur + d
    if (next < 1) { delete selected[id]; next = 0 }
    else next = Math.min(next, MAX_QTY)
    if (next >= 1) selected[id] = next
    const savedIds = { ...this.data.savedIds }; delete savedIds[id]
    this.setData({ selected, savedIds, ...this.selectedSummary(selected) }, () => this.refreshChanged())
  },

  onQtyInput(e) {
    const id = e.currentTarget.dataset.id
    let v = Number(e.detail.value)
    if (isNaN(v) || v < 0) v = 0
    v = Math.min(v, MAX_QTY)
    const selected = { ...this.data.selected }
    if (v > 0) selected[id] = v
    else delete selected[id]
    const savedIds = { ...this.data.savedIds }; delete savedIds[id]
    this.setData({ selected, savedIds, ...this.selectedSummary(selected) }, () => this.refreshChanged())
  },

  submitBatch() {
    const { mode, selected, savedIds, skuList, operator, today, prodDateMap, expiryMap } = this.data
    const items = Object.entries(selected).filter(([id]) => !savedIds[id])
    if (!items.length) return wx.showToast({ title: '没有待提交的修改', icon: 'none' })

    this.setData({ submitting: true })
    const skuMap = {}
    skuList.forEach(s => skuMap[s._id] = s)
    const fn = mode === 'in' ? 'stockIn' : 'stockOut'

    const run = async () => {
      let ok = 0
      for (const [skuId, qty] of items) {
        const sku = skuMap[skuId]
        if (!sku) continue
        const payload = {
          skuId, quantity: qty,
          operator: operator || '店员',
          store: app.globalData.storeName || '默认门店'
        }
        if (mode === 'in') {
          payload.unitPrice = Number(sku.price || 0)
          payload.batchNo = 'BN' + Date.now() + '_' + Math.floor(Math.random() * 1000)
          payload.inDate = prodDateMap[skuId] || today
          payload.expiryDate = expiryMap[skuId] || ''
        }
        try { await call(fn, payload); ok++ } catch (e) { console.error(fn, e) }
      }
      refreshAlerts()
      wx.showToast({ title: `${mode==='in'?'入库':'出库'} ${ok}/${items.length} 件`, icon: 'success' })
      this.setData({ selected: {}, savedIds: {}, selectedCount: 0, selectedQty: 0, prodDateMap: {}, shelfValueMap: {}, shelfUnitMap: {}, expiryMap: {}, submitting: false })
      this.loadSkus()
    }
    run()
  },

  // 单卡「确认修改」：立即保存该 SKU（同步标记防连点重复）；保存后输入框归零、库存即时更新
  confirmCard(e) {
    const id = e.currentTarget.dataset.id
    const qty = this.data.selected[id]
    if (!qty || qty <= 0) return
    if (this.data.savedIds[id]) return
    const { skuList, operator, today, mode, prodDateMap, expiryMap } = this.data
    const sku = skuList.find(s => s._id === id)
    if (!sku) return
    const fn = mode === 'in' ? 'stockIn' : 'stockOut'
    const payload = {
      skuId: id, quantity: qty,
      operator: operator || '店员',
      store: app.globalData.storeName || '默认门店'
    }
    if (mode === 'in') {
      payload.unitPrice = Number(sku.price || 0)
      payload.batchNo = 'BN' + Date.now() + '_' + Math.floor(Math.random() * 1000)
      payload.inDate = prodDateMap[id] || today
      payload.expiryDate = expiryMap[id] || ''
    }
    const oldQty = Number(sku.quantity) || 0
    const newQty = Math.max(0, mode === 'in' ? oldQty + qty : oldQty - qty)
    // 同步标记，避免连点导致重复入库/出库
    const savedIds = { ...this.data.savedIds, [id]: true }
    this.setData({ savedIds, submitting: true })
    call(fn, payload)
      .then(() => {
        const selected = { ...this.data.selected }; delete selected[id]
        const roll = { ...this.data.savedIds }; delete roll[id]
        const displayedList = this.data.displayedList.map(s => s._id === id ? { ...s, quantity: newQty, changed: false } : s)
        wx.showToast({ title: `${sku.name} 已${mode === 'in' ? '入库' : '出库'}`, icon: 'success' })
        this.setData({ selected, savedIds: roll, displayedList, submitting: false, ...this.selectedSummary(selected) })
        refreshAlerts()
        this.loadSkus()
      })
      .catch(err => {
        const roll = { ...this.data.savedIds }; delete roll[id]
        this.setData({ savedIds: roll, submitting: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },

  // ===== 盘点 =====
  buildCountList() {
    const list = this.data.skuList.map(s => ({
      _id: s._id, name: s.name, unit: s.unit || '件',
      quantity: s.quantity || 0, countValue: String(s.quantity || 0),
      changed: false
    }))
    this.setData({ countList: list, countSaved: {} })
  },

  onCountBlur() {},

  onCountInput(e) {
    const MAX = 100000   // 盘点单次安全上限，防止过大数值引发性能/计算异常
    const idx = Number(e.currentTarget.dataset.idx)
    let v = Number(e.detail.value)
    if (isNaN(v) || v < 0) v = 0
    if (v > MAX) {
      v = MAX
      wx.showToast({ title: '盘点数量上限 10 万', icon: 'none' })
    }
    const countList = this.data.countList.slice()
    countList[idx].countValue = String(v)
    countList[idx].changed = Number(v) !== Number(countList[idx].quantity || 0)
    const countSaved = { ...this.data.countSaved }
    if (countList[idx].changed) delete countSaved[countList[idx]._id]
    this.setData({ countList, countSaved })
  },

  // 单卡「确认修改」：立即保存该 SKU 的盘点值（同步标记防连点重复记录）
  confirmCountCard(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const list = this.data.countList.slice()
    const c = list[idx]
    if (!c) return
    const v = Number(c.countValue)
    if (isNaN(v) || v === (c.quantity || 0)) return
    if (this.data.countSaved[c._id]) return
    const countSaved = { ...this.data.countSaved, [c._id]: true }
    this.setData({ countSaved, submitting: true })
    call('stockIn', {
      action: 'inventory', skuId: c._id, quantity: v,
      operator: this.data.operator, store: app.globalData.storeName || '默认门店'
    })
      .then(() => {
        list[idx] = { ...c, quantity: v, changed: false }
        const skuList = this.data.skuList.map(s => s._id === c._id ? { ...s, quantity: v } : s)
        wx.showToast({ title: `${c.name} 已盘点`, icon: 'success' })
        this.setData({ countList: list, skuList, submitting: false })
        refreshAlerts()
      })
      .catch(err => {
        const roll = { ...this.data.countSaved }; delete roll[c._id]
        this.setData({ countSaved: roll, submitting: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },

  submitCount() {
    const { countList, countSaved } = this.data
    const list = countList.filter(c => Number(c.countValue) !== (c.quantity || 0) && !countSaved[c._id])
    if (!list.length) return wx.showToast({ title: '没有可更新的盘点项', icon: 'none' })
    this.setData({ submitting: true })
    const run = async () => {
      let ok = 0
      for (const c of list) {
        try {
          await call('stockIn', {
            action: 'inventory', skuId: c._id, quantity: Number(c.countValue),
            operator: this.data.operator, store: app.globalData.storeName || '默认门店'
          })
          ok++
        } catch (e) { console.error(e) }
      }
      refreshAlerts()
      wx.showToast({ title: `盘点 ${ok}/${list.length} 项已更新`, icon: 'success' })
      this.setData({ submitting: false, mode: 'in', countSaved: {} })
      this.applyPageBg()
      this.loadSkus()
    }
    run()
  },

  // ===== 新建入库 =====
  showNewSku() {
    this.setData({
      newSkuSheet: true, newSkuName: '', newSkuCatIdx: 0,
      newSkuUnitIdx: 0, newSkuQty: '', newSkuPrice: '', newSkuSafety: '',
      newSkuProdDate: this.data.today,
      newSkuShelfValue: '',
      newSkuShelfUnit: '月',
      newSkuExpiry: '',
      newSkuBaseUnit: 'g',
      newSkuBaseAmount: '',
      newSkuImagePath: '', newSkuImageFileID: ''
    })
  },
  hideNewSku() { this.setData({ newSkuSheet: false }) },
  noop() {},
  onNewName(e) { this.setData({ newSkuName: e.detail.value }) },
  onNewCat(e) {
    const idx = Number(e.detail.value)
    this.setData({ newSkuCatIdx: idx, newSkuCategory: this.data.categories[idx] })
  },
  onNewUnit(e) {
    const idx = Number(e.detail.value)
    this.setData({ newSkuUnitIdx: idx, newSkuUnit: this.data.unitOptions[idx] })
  },
  onNewQty(e) {
    let v = Number(e.detail.value)
    if (isNaN(v) || v < 0) v = 0
    this.setData({ newSkuQty: String(Math.min(v, MAX_QTY)) })
  },
  onNewPrice(e) { this.setData({ newSkuPrice: e.detail.value }) },
  onNewBaseUnit(e) { this.setData({ newSkuBaseUnit: this.data.baseUnits[Number(e.detail.value)] }) },
  onNewBaseAmount(e) { this.setData({ newSkuBaseAmount: e.detail.value }) },
  onNewSafety(e) { this.setData({ newSkuSafety: e.detail.value }) },
  onNewProdDate(e) { this.setData({ newSkuProdDate: e.detail.value }, () => this.calcNewExpiry()) },
  onNewShelfValue(e) { this.setData({ newSkuShelfValue: e.detail.value }, () => this.calcNewExpiry()) },
  onNewShelfUnit(e) { this.setData({ newSkuShelfUnit: Number(e.detail.value) === 1 ? '天' : '月' }, () => this.calcNewExpiry()) },
  calcNewExpiry() {
    const { newSkuProdDate, newSkuShelfValue, newSkuShelfUnit } = this.data
    this.setData({ newSkuExpiry: this.calcExpiry(newSkuProdDate, newSkuShelfValue, newSkuShelfUnit) })
  },
  onCardProdDate(e) {
    const id = e.currentTarget.dataset.id
    const val = e.detail.value
    const prodDateMap = { ...this.data.prodDateMap, [id]: val }
    const expiryMap = { ...this.data.expiryMap }
    expiryMap[id] = this.calcExpiry(val, this.data.shelfValueMap[id], this.data.shelfUnitMap[id])
    this.setData({ prodDateMap, expiryMap })
  },
  onCardShelfValue(e) {
    const id = e.currentTarget.dataset.id
    const val = e.detail.value
    const shelfValueMap = { ...this.data.shelfValueMap, [id]: val }
    const expiryMap = { ...this.data.expiryMap }
    expiryMap[id] = this.calcExpiry(this.data.prodDateMap[id] || this.data.today, val, this.data.shelfUnitMap[id])
    this.setData({ shelfValueMap, expiryMap })
  },
  onCardShelfUnit(e) {
    const id = e.currentTarget.dataset.id
    const unit = Number(e.detail.value) === 1 ? '天' : '月'
    const shelfUnitMap = { ...this.data.shelfUnitMap, [id]: unit }
    const expiryMap = { ...this.data.expiryMap }
    expiryMap[id] = this.calcExpiry(this.data.prodDateMap[id] || this.data.today, this.data.shelfValueMap[id], unit)
    this.setData({ shelfUnitMap, expiryMap })
  },

  saveNewSkuIn() {
    const name = this.data.newSkuName.trim()
    if (!name) return wx.showToast({ title: '请输入名称', icon: 'none' })
    const qty = Number(this.data.newSkuQty)
    if (!(qty > 0)) return wx.showToast({ title: '请输入入库数量', icon: 'none' })
    let cat = this.data.categories[this.data.newSkuCatIdx]
    if (cat === '全部') cat = '其他'
    const unit = this.data.unitOptions[this.data.newSkuUnitIdx]
    const price = Number(this.data.newSkuPrice) || 0
    const supplier = this.data.newSkuSupplier || ''
    const shelfLifeValue = Number(this.data.newSkuShelfValue) || 0
    const shelfLifeUnit = this.data.newSkuShelfUnit || '月'
    const shelfLife = this.toShelfDays(shelfLifeValue, shelfLifeUnit)
    const safetyStock = Number(this.data.newSkuSafety) || 0
    const baseUnit = this.data.newSkuBaseUnit || 'g'
    const baseAmount = Number(this.data.newSkuBaseAmount) || 0
    this.setData({ newSkuSaving: true })
    const uploadNew = () => this.data.newSkuImagePath
      ? uploadImage(this.data.newSkuImagePath, 'skus', '')
      : Promise.resolve('')
    call('sku', { action: 'save', data: { name, category: cat, unit, safetyStock, defaultSupplier: supplier, price, shelfLifeValue, shelfLifeUnit, shelfLife, baseUnit, baseAmount } })
      .then(res => uploadNew().then(image => image
        ? call('sku', { action: 'save', id: res.id, data: { image } })
        : null).then(() => res))
      .then(res => call('stockIn', {
        skuId: res.id, quantity: qty, unitPrice: price,
        operator: this.data.operator, store: app.globalData.storeName || '默认门店',
        source: '手动新建',
        inDate: this.data.newSkuProdDate || this.data.today,
        expiryDate: this.data.newSkuExpiry || ''
      }))
      .then(() => {
        wx.showToast({ title: '入库成功', icon: 'success' })
        this.setData({ newSkuSheet: false, newSkuSaving: false })
        this.loadSkus()
        refreshAlerts()
      })
      .catch(err => {
        this.setData({ newSkuSaving: false })
        wx.showToast({ title: err.message || '入库失败', icon: 'none' })
      })
  },

  // ===== 供货商 =====
  onNewSupplier(e) {
    const idx = Number(e.detail.value)
    this.setData({ newSkuSupplierIdx: idx, newSkuSupplier: this.data.suppliers[idx] })
  },
  showSupplierSheet() { this.setData({ supplierSheet: true, supplierForEdit: false, newSupplierName: '', canAddSupplier: false }) },
  // 编辑弹层入口：打开供货商选择并标记来源，保存后回填到编辑上下文
  showEditSupplier() { this.setData({ supplierSheet: true, supplierForEdit: true, newSupplierName: '', canAddSupplier: false }) },
  hideSupplierSheet() { this.setData({ supplierSheet: false, newSupplierName: '', canAddSupplier: false }) },
  onNewSupplierName(e) { this.setData({ newSupplierName: e.detail.value, canAddSupplier: e.detail.value.trim().length > 0 }) },
  saveSupplier() {
    const name = this.data.newSupplierName.trim()
    if (!name) return wx.showToast({ title: '请输入供货商', icon: 'none' })
    if (this.data.supplierSaving) return
    const suppliers = this.data.suppliers.slice()
    if (suppliers.includes(name)) {
      const idx = suppliers.indexOf(name)
      const patch = { suppliers, supplierSheet: false, newSupplierName: '', canAddSupplier: false }
      if (this.data.supplierForEdit) patch.editSupplierIdx = idx
      else { patch.newSkuSupplierIdx = idx; patch.newSkuSupplier = name }
      this.setData(patch)
      return
    }
    suppliers.push(name)
    this.setData({ supplierSaving: true })
    call('settings', { action: 'save', id: this.data.settingsId, data: { supplierList: suppliers } })
      .then(() => {
        const idx = suppliers.length - 1
        const patch = {
          supplierSaving: false, suppliers, supplierSheet: false, newSupplierName: '', canAddSupplier: false,
          newSkuSupplierIdx: idx, newSkuSupplier: name
        }
        if (this.data.supplierForEdit) patch.editSupplierIdx = idx
        this.setData(patch)
        wx.showToast({ title: '已添加', icon: 'success' })
      })
      .catch(() => {
        this.setData({ supplierSaving: false })
        wx.showToast({ title: '保存失败', icon: 'none' })
      })
  },

  // ===== SKU 编辑 =====
  editSku(e) {
    const id = e.currentTarget.dataset.id
    const sku = this.data.skuList.find(s => s._id === id)
    if (!sku) return
    const cats = this.data.categories.filter(c => c !== '全部')
    let catIdx = cats.findIndex(c => c === sku.category)
    if (catIdx < 0) catIdx = 0
    const unitIdx = UNIT_OPTIONS.findIndex(u => u === sku.unit)
    const supplierIdx = this.data.suppliers.findIndex(s => s === sku.defaultSupplier)
    const shelfUnit = sku.shelfLifeUnit || '天'
    const shelfValue = sku.shelfLifeValue != null ? String(sku.shelfLifeValue) : (sku.shelfLife ? String(sku.shelfLife) : '')
    this.setData({
      editSheet: true, editSkuId: id,
      editName: sku.name || '', editCatIdx: catIdx,
      editImageFileID: sku.image || '', editImagePath: '',
      editUnitIdx: unitIdx < 0 ? 0 : unitIdx,
      editSafety: String(sku.safetyStock || 0),
      editSupplierIdx: supplierIdx < 0 ? 0 : supplierIdx,
      editPrice: String(sku.price || ''),
      editShelfValue: shelfValue,
      editShelfUnit: shelfUnit,
      editRemark: sku.remark || '',
      editBaseUnit: sku.baseUnit || 'g',
      editBaseAmount: sku.baseAmount != null ? String(sku.baseAmount) : '',
      editCategories: cats
    })
  },
  hideEditSheet() { this.setData({ editSheet: false }) },

  // ===== SKU 图片（编辑/新建弹层通用）=====
  async onChooseImage(e) {
    const target = e.currentTarget.dataset.target // 'edit' | 'new'
    try {
      const filePath = await chooseImage()
      let compressed = filePath
      try {
        const c = await wx.compressImage({ src: filePath, quality: 80 })
        if (c && c.tempFilePath) compressed = c.tempFilePath
      } catch (err) {}
      if (target === 'new') this.setData({ newSkuImagePath: compressed })
      else this.setData({ editImagePath: compressed })
    } catch (err) { /* 用户取消 */ }
  },
  removeImage(e) {
    const target = e.currentTarget.dataset.target
    if (target === 'new') {
      this.setData({ newSkuImagePath: '', newSkuImageFileID: '' })
    } else {
      const old = this.data.editImageFileID
      this.setData({ editImagePath: '', editImageFileID: '' })
      if (old) deleteImages([old]).catch(() => {})
    }
  },
  onEditName(e) { this.setData({ editName: e.detail.value }) },
  onEditCat(e) {
    const idx = Number(e.detail.value)
    this.setData({ editCatIdx: idx })
  },
  onEditUnit(e) {
    const idx = Number(e.detail.value)
    this.setData({ editUnitIdx: idx })
  },
  onEditSafety(e) { this.setData({ editSafety: e.detail.value }) },
  onEditSupplier(e) {
    const idx = Number(e.detail.value)
    this.setData({ editSupplierIdx: idx })
  },
  onEditPrice(e) { this.setData({ editPrice: e.detail.value }) },
  onEditShelfValue(e) { this.setData({ editShelfValue: e.detail.value }) },
  onEditShelfUnit(e) { this.setData({ editShelfUnit: Number(e.detail.value) === 1 ? '天' : '月' }) },
  onEditRemark(e) { this.setData({ editRemark: e.detail.value }) },
  onEditBaseUnit(e) { this.setData({ editBaseUnit: this.data.baseUnits[Number(e.detail.value)] }) },
  onEditBaseAmount(e) { this.setData({ editBaseAmount: e.detail.value }) },
  saveEdit() {
    const name = this.data.editName.trim()
    if (!name) return wx.showToast({ title: '请输入名称', icon: 'none' })
    const category = this.data.editCategories[this.data.editCatIdx] || '其他'
    const unit = UNIT_OPTIONS[this.data.editUnitIdx] || '件'
    const safetyStock = Number(this.data.editSafety) || 0
    const defaultSupplier = this.data.suppliers[this.data.editSupplierIdx] || ''
    const price = Number(this.data.editPrice) || 0
    const shelfLifeValue = Number(this.data.editShelfValue) || 0
    const shelfLifeUnit = this.data.editShelfUnit || '天'
    const shelfLife = this.toShelfDays(shelfLifeValue, shelfLifeUnit)
    const remark = (this.data.editRemark || '').trim()
    const baseUnit = this.data.editBaseUnit || 'g'
    const baseAmount = Number(this.data.editBaseAmount) || 0
    this.setData({ submitting: true })
    const imageTask = this.data.editImagePath
      ? uploadImage(this.data.editImagePath, 'skus', this.data.editSkuId).then(fileID => fileID)
      : Promise.resolve(this.data.editImageFileID)
    imageTask
      .then(image => call('sku', {
        action: 'save', id: this.data.editSkuId,
        data: { name, category, unit, safetyStock, defaultSupplier, price, shelfLifeValue, shelfLifeUnit, shelfLife, remark, baseUnit, baseAmount, image }
      }))
      .then(() => {
        wx.showToast({ title: '保存成功', icon: 'success' })
        this.setData({ editSheet: false, submitting: false })
        app.globalData.skuDirty = true
        this.loadSkus()
        refreshAlerts()
      })
      .catch(err => {
        this.setData({ submitting: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },
  removeEdit() {
    const id = this.data.editSkuId
    if (!id) return
    wx.showModal({
      title: '删除原料',
      content: `确定删除「${this.data.editName}」吗？该操作不可恢复。`,
      confirmColor: '#B23B2E',
      success: r => {
        if (!r.confirm) return
        wx.showLoading({ title: '删除中…' })
        call('sku', { action: 'remove', id })
          .then(() => {
            wx.hideLoading()
            wx.showToast({ title: '已删除', icon: 'success' })
            this.setData({ editSheet: false })
            app.globalData.skuDirty = true
            this.loadSkus()
            refreshAlerts()
          })
          .catch(err => {
            wx.hideLoading()
            wx.showToast({ title: err.message || '删除失败', icon: 'none' })
          })
      }
    })
  },

  // ===== 历史清除 =====
  showClearSheet() { this.setData({ clearSheet: true, clearStart: '', clearEnd: '' }) },
  hideClearSheet() { this.setData({ clearSheet: false }) },
  onClearStart(e) { this.setData({ clearStart: e.detail.value }) },
  onClearEnd(e) { this.setData({ clearEnd: e.detail.value }) },
  clearAll() {
    wx.showModal({
      title: '清除全部记录',
      content: '将删除所有出入库历史记录，库存不受影响，确定吗？',
      success: r => { if (r.confirm) this.doClear({}) }
    })
  },
  clearRange() {
    const { clearStart, clearEnd } = this.data
    if (!clearStart || !clearEnd) return wx.showToast({ title: '请选择起止日期', icon: 'none' })
    wx.showModal({
      title: '清除时间段记录',
      content: `${clearStart} 至 ${clearEnd} 的记录将被删除，确定吗？`,
      success: r => { if (r.confirm) this.doClear({ start: clearStart, end: clearEnd }) }
    })
  },
  doClear(payload) {
    this.setData({ clearSheet: false })
    call('stockLogs', { action: 'clear', ...payload })
      .then(res => {
        wx.showToast({ title: `已清除 ${res.removed || 0} 条`, icon: 'success' })
        this.loadHistory()
      })
      .catch(err => wx.showToast({ title: err.message || '清除失败', icon: 'none' }))
  },

  // ===== 历史 / 撤销 =====
  loadHistory() {
    this.setData({ historyLoading: true })
    call('stockLogs', { action: 'list', page: 1, pageSize: 50 })
      .then(res => {
        const list = (res.list || []).map(l => ({ ...l, timeStr: fmtTime(l.time) }))
        this.setData({ historyList: list, hasHistory: list.length > 0, historyLoading: false })
      })
      .catch(() => { this.setData({ historyLoading: false }); wx.showToast({ title: '加载记录失败', icon: 'none' }) })
  },

  undo(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '撤销该记录',
      content: '撤销后库存将回退到操作前的状态',
      success: r => {
        if (!r.confirm) return
        call('stockLogs', { action: 'undo', id })
          .then(() => { wx.showToast({ title: '已撤销', icon: 'success' }); this.loadHistory(); this.loadSkus() })
          .catch(err => wx.showToast({ title: err.message || '撤销失败', icon: 'none' }))
      }
    })
  }
})
