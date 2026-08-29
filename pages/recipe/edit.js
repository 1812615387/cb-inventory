// pages/recipe/edit.js 配方新增/编辑（全云函数）
const app = getApp()
const { call, chooseImage, uploadImage, deleteImages } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { money } = require('../../utils/util')
const { requireLogin } = require('../../utils/auth')

const DEFAULT_RECIPE_CATS = ['咖啡', '茶饮', '甜点', '其他']

Page({
  data: {
    id: '',
    isEdit: false,
    productName: '',
    categories: DEFAULT_RECIPE_CATS,
    categoryIndex: 0,
    // 多规格：每个规格独立原料清单；默认单规格
    specs: [{ name: '默认', salePrice: '', items: [] }],
    activeSpec: 0,
    items: [],
    itemCount: 0,
    skuList: [],
    skuMap: {},
    cost: '0.00',
    salePrice: '',
    profit: '0.00',
    profitRate: '--',
    specSummary: [],   // 所有规格毛利汇总
    saving: false,
    // 新建分类 sheet
    catSheet: false,
    newCatName: '',
    settingsId: '',
    // 选择原料 sheet
    pickSheet: false,
    pickKeyword: '',
    pickFiltered: [],
    // 配方图片（可选上传）
    imageFileID: '',
    imagePath: '',
    savingImage: false
  },

  onLoad(q) {
    applyTheme(this)
    if (q && q.id) { this.setData({ id: q.id, isEdit: true }) }
    this.loadSkus()
    // 先加载分类，再加载配方，避免分类竞态导致 categoryIndex 错位
    this.loadCategories().then(() => {
      if (this.data.isEdit) this.loadRecipe()
    })
  },

  onUnload() {},

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    if (app.globalData.skuDirty) {
      app.globalData.skuDirty = false
      this.loadSkus()
      if (this.data.isEdit) this.loadRecipe()
    }
  },

  loadSkus() {
    call('sku', { action: 'list' })
      .then(res => {
        const map = {}
        const list = res.list || []
        list.forEach(s => { map[s._id] = { price: s.price || 0, unit: s.unit, baseUnit: s.baseUnit || s.unit || 'g', baseAmount: Number(s.baseAmount) || 0 } })
        this.setData({ skuList: list, skuMap: map })
        if (this.data.pickSheet) this.filterPick(this.data.pickKeyword)
        if (this.data.specs.length) this.computeSummary()
      })
      .catch(() => wx.showToast({ title: '原料加载失败', icon: 'none' }))
  },

  loadCategories() {
    return call('settings', { action: 'get' })
      .then(res => {
        const cats = (res.data && res.data.recipeCategories) || DEFAULT_RECIPE_CATS
        this.setData({ categories: cats, settingsId: res.id || '' })
      })
      .catch(() => {})
  },

  loadRecipe() {
    call('recipe', { action: 'get', id: this.data.id })
      .then(res => {
        const r = res.data
        let cats = this.data.categories
        let idx = cats.indexOf(r.category)
        if (idx < 0 && r.category) {
          // 分类已不在当前列表（旧自定义项），保留原值避免保存时被篡改
          cats = cats.concat([r.category])
          idx = cats.length - 1
          this.setData({ categories: cats })
        }
        // 多规格兼容：旧数据无 specs 时，用单规格结构包装
        const specs = (r.specs && r.specs.length)
          ? r.specs.map(s => ({
              name: s.name || '默认',
              salePrice: s.salePrice != null ? String(s.salePrice) : '',
              items: (s.items || []).map(i => ({
                skuId: i.skuId, skuName: i.skuName, unit: i.unit,
                baseUnit: Number(i.baseAmount) > 0 ? (i.baseUnit || i.unit || 'g') : (i.unit || i.baseUnit || 'g'),
                baseAmount: Number(i.baseAmount) || 0,
                amount: String(i.amount)
              }))
            }))
          : [{
              name: '默认',
              salePrice: r.salePrice != null ? String(r.salePrice) : '',
              items: (r.items || []).map(i => ({
                skuId: i.skuId, skuName: i.skuName, unit: i.unit,
                baseUnit: Number(i.baseAmount) > 0 ? (i.baseUnit || i.unit || 'g') : (i.unit || i.baseUnit || 'g'),
                baseAmount: Number(i.baseAmount) || 0,
                amount: String(i.amount)
              }))
            }]
        this.setData({
          productName: r.productName,
          categoryIndex: Math.max(0, idx),
          specs,
          activeSpec: 0,
          imageFileID: r.image || '',
          imagePath: ''
        })
        this.switchSpec(0)
      })
      .catch(() => wx.showToast({ title: '配方加载失败', icon: 'none' }))
  },

  onProduct(e) { this.setData({ productName: e.detail.value }) },
  onCategory(e) { this.setData({ categoryIndex: Number(e.detail.value) }) },

  // ===== 多规格管理 =====
  getActiveItems() {
    const s = this.data.specs[this.data.activeSpec] || { items: [] }
    return s.items || []
  },
  switchSpec(e) {
    let idx
    if (typeof e === 'number') idx = e
    else idx = Number(e.currentTarget.dataset.idx)
    if (idx < 0 || idx >= this.data.specs.length) return
    const spec = this.data.specs[idx]
    this.setData({
      activeSpec: idx,
      items: spec.items,
      itemCount: spec.items.length,
      salePrice: spec.salePrice || ''
    })
    this.computeCost()
  },
  onSpecName(e) {
    const idx = e.currentTarget.dataset.idx
    const key = `specs[${idx}].name`
    this.setData({ [key]: e.detail.value })
  },
  onSpecPrice(e) {
    const idx = e.currentTarget.dataset.idx
    const val = e.detail.value
    const patch = { [`specs[${idx}].salePrice`]: val }
    if (idx === this.data.activeSpec) patch.salePrice = val
    this.setData(patch)
    if (idx === this.data.activeSpec) this.computeCost()
    this.computeSummary()
  },
  addSpec() {
    const specs = this.data.specs.concat([{ name: '规格' + (this.data.specs.length + 1), salePrice: '', items: [] }])
    this.setData({ specs })
    this.switchSpec(specs.length - 1)
    this.computeSummary()
  },
  removeSpec(e) {
    const idx = e.currentTarget.dataset.idx
    const specs = this.data.specs.slice()
    if (specs.length <= 1) return wx.showToast({ title: '至少保留一个规格', icon: 'none' })
    specs.splice(idx, 1)
    let activeSpec = this.data.activeSpec
    if (activeSpec >= specs.length) activeSpec = specs.length - 1
    this.setData({ specs, activeSpec })
    this.switchSpec(activeSpec)
    this.computeSummary()
  },

  // ---- 新建分类 ----
  addCategory() { this.setData({ catSheet: true, newCatName: '' }) },
  hideCatSheet() { this.setData({ catSheet: false }) },
  noop() {},
  onNewCatName(e) { this.setData({ newCatName: e.detail.value }) },
  saveNewCat() {
    const name = this.data.newCatName.trim()
    if (!name) return wx.showToast({ title: '请输入分类名', icon: 'none' })
    if (this.data.categories.includes(name)) {
      // 已存在，直接选中并关闭
      const idx = this.data.categories.indexOf(name)
      this.setData({ categoryIndex: idx, catSheet: false })
      wx.showToast({ title: '已选择该分类', icon: 'none' })
      return
    }
    // 先在前端加入并选中（立即可用），异步保存到 settings
    const cats = this.data.categories.concat([name])
    this.setData({ categories: cats, categoryIndex: cats.length - 1, catSheet: false })
    call('settings', { action: 'save', id: this.data.settingsId, data: { recipeCategories: cats } })
      .then(() => wx.showToast({ title: '已添加分类', icon: 'success' }))
      .catch(() => wx.showToast({ title: '分类已临时使用，未保存到云端', icon: 'none' }))
  },

  addItem() {
    if (!this.data.skuList.length) {
      // 无原料时直接引导新建
      wx.navigateTo({ url: '/pages/sku/sku' })
      return
    }
    this.setData({ pickSheet: true, pickKeyword: '', pickFiltered: this.data.skuList })
  },
  hidePick() { this.setData({ pickSheet: false, pickKeyword: '' }) },
  onPickKeyword(e) { this.filterPick(e.detail.value) },
  filterPick(keyword) {
    const kw = (keyword || '').trim().toLowerCase()
    const list = kw ? this.data.skuList.filter(s => (s.name || '').toLowerCase().includes(kw)) : this.data.skuList.slice()
    this.setData({ pickKeyword: keyword || '', pickFiltered: list })
  },
  pickSku(e) {
    const sku = this.data.skuList.find(s => s._id === e.currentTarget.dataset.id)
    if (!sku) return
    const specs = this.data.specs.slice()
    const idx = this.data.activeSpec
    const cur = specs[idx]
    const items = (cur.items || []).concat([{
      skuId: sku._id, skuName: sku.name, unit: sku.unit,
      baseUnit: Number(sku.baseAmount) > 0 ? (sku.baseUnit || sku.unit || 'g') : (sku.unit || sku.baseUnit || 'g'),
      baseAmount: Number(sku.baseAmount) || 0, amount: ''
    }])
    specs[idx] = { ...cur, items }
    this.setData({ pickSheet: false, pickKeyword: '', specs, items, itemCount: items.length })
    this.computeCost()
  },
  goCreateSku() {
    this.setData({ pickSheet: false, pickKeyword: '' })
    wx.navigateTo({ url: '/pages/sku/sku' })
  },

  onAmount(e) {
    const i = e.currentTarget.dataset.idx
    const items = this.data.items.slice()
    items[i] = { ...items[i], amount: e.detail.value }
    const specs = this.data.specs.slice()
    specs[this.data.activeSpec] = { ...specs[this.data.activeSpec], items }
    this.setData({ items, specs })
    this.computeCost()
  },

  removeItem(e) {
    const i = e.currentTarget.dataset.idx
    const items = this.data.items.slice()
    items.splice(i, 1)
    const specs = this.data.specs.slice()
    specs[this.data.activeSpec] = { ...specs[this.data.activeSpec], items }
    this.setData({ items, specs, itemCount: items.length })
    this.computeCost()
  },

  computeCost() {
    const activeIdx = this.data.activeSpec
    const specs = this.data.specs.slice()
    const cur = specs[activeIdx]
    let total = 0
    const items = (cur.items || []).map(i => {
      const price = (this.data.skuMap[i.skuId] && this.data.skuMap[i.skuId].price) || 0
      const baseAmount = Number(i.baseAmount) || 0
      const amountNum = Number(i.amount) || 0
      const stock = baseAmount > 0 ? amountNum / baseAmount : amountNum
      total += stock * price
      // 用于界面展示换算关系（保留3位）
      const stockAmount = baseAmount > 0 ? Math.round((amountNum / baseAmount) * 1000) / 1000 : amountNum
      return { ...i, stockAmount }
    })
    specs[activeIdx] = { ...cur, items }
    const salePrice = Number(this.data.salePrice) || 0
    const profit = salePrice - total
    const profitRate = salePrice > 0 ? Math.round((profit / salePrice) * 100) + '%' : '--'
    this.setData({ specs, items, cost: money(total), profit: money(profit), profitRate })
    this.computeSummary()
  },

  // 汇总所有规格毛利
  computeSummary() {
    const rows = this.data.specs.map(s => {
      const price = Number(s.salePrice) || 0
      let total = 0
      ;(s.items || []).forEach(i => {
        const p = (this.data.skuMap[i.skuId] && this.data.skuMap[i.skuId].price) || 0
        const baseAmount = Number(i.baseAmount) || 0
        const stock = baseAmount > 0 ? (Number(i.amount) || 0) / baseAmount : (Number(i.amount) || 0)
        total += stock * p
      })
      const profit = price - total
      const rate = price > 0 ? Math.round((profit / price) * 100) + '%' : '--'
      return { name: s.name, salePrice: money(price), cost: money(total), profit: money(profit), rate }
    })
    this.setData({ specSummary: rows })
  },

  save() {
    const d = this.data
    if (!d.productName.trim()) return wx.showToast({ title: '请填写产品名称', icon: 'none' })
    // 校验每个规格
    for (const s of d.specs) {
      const items = (s.items || []).map(i => {
        const amount = Number(i.amount) || 0
        const baseAmount = Number(i.baseAmount) || 0
        const stockAmount = baseAmount > 0 ? Math.round((amount / baseAmount) * 100000) / 100000 : amount
        return { skuId: i.skuId, skuName: i.skuName, unit: i.unit, baseUnit: baseAmount > 0 ? (i.baseUnit || i.unit || 'g') : (i.unit || i.baseUnit || 'g'), baseAmount, amount, stockAmount }
      })
      if (items.some(i => !(i.amount > 0))) return wx.showToast({ title: `${s.name} 用量需大于 0`, icon: 'none' })
    }
    this.setData({ saving: true })
    const data = {
      productName: d.productName.trim(),
      category: d.categories[d.categoryIndex],
      specs: d.specs.map(s => ({
        name: s.name,
        salePrice: Number(s.salePrice) || 0,
        items: (s.items || []).map(i => {
          const amount = Number(i.amount) || 0
          const baseAmount = Number(i.baseAmount) || 0
          const stockAmount = baseAmount > 0 ? Math.round((amount / baseAmount) * 100000) / 100000 : amount
          return { skuId: i.skuId, skuName: i.skuName, unit: i.unit, baseUnit: baseAmount > 0 ? (i.baseUnit || i.unit || 'g') : (i.unit || i.baseUnit || 'g'), baseAmount, amount, stockAmount }
        })
      })),
      cost: Number(d.cost),
      salePrice: Number(d.specs[d.activeSpec].salePrice) || 0
    }
    // 图片：本地预览路径则上传，否则沿用已有 imageFileID（可能被清空表示删除）
    const uploadTask = d.imagePath
      ? uploadImage(d.imagePath, 'recipes', d.id).then(fileID => { data.image = fileID })
      : Promise.resolve().then(() => { data.image = d.imageFileID })
    this.setData({ saving: true })
    uploadTask
      .then(() => call('recipe', { action: 'save', id: d.id, data }))
      .then(() => {
        wx.showToast({ title: '已保存', icon: 'success' })
        setTimeout(() => wx.navigateBack(), 600)
      })
      .catch(err => wx.showToast({ title: err.message || '保存失败', icon: 'none' }))
      .then(() => this.setData({ saving: false }))
  },

  // ===== 配方图片 上传 / 删除 =====
  async onChooseImage() {
    try {
      const filePath = await chooseImage()
      let compressed = filePath
      try {
        const c = await wx.compressImage({ src: filePath, quality: 80 })
        if (c && c.tempFilePath) compressed = c.tempFilePath
      } catch (e) {}
      this.setData({ imagePath: compressed })
    } catch (e) { /* 用户取消 */ }
  },
  removeImage() {
    const old = this.data.imageFileID
    this.setData({ imageFileID: '', imagePath: '' })
    if (old) deleteImages([old]).catch(() => {})
  }
})
