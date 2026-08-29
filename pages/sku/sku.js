// pages/sku/sku.js 原料 SKU 管理（全云函数）
const app = getApp()
const { call, refreshAlerts, chooseImage, uploadImage, deleteImages } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')
const { requireLogin } = require('../../utils/auth')
const { install, confirm } = require('../../utils/modal')

const DEFAULT_SKU_CATS = ['咖啡豆', '牛奶', '糖浆', '包材', '其他']
const UNIT_OPTIONS = ['g','kg','ml','L','个','包','瓶','盒','袋','份']
const SHELF_UNITS = ['月', '天']
// 基准单位（配方/消耗计量）：用户手动选择
const BASE_UNITS = ['g', 'ml', '个', '份', 'L', 'kg']

// 把保质期（月/天）换算成天数，兼容旧字段 shelfLife
function toShelfDays(value, unit) {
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
}

Page({
  data: {
    list: [],
    displayedList: [],
    hasList: false,
    categoryFilter: '全部',
    categories: DEFAULT_SKU_CATS,
    loading: true,
    editing: false,
    editId: '',
    unitOptions: UNIT_OPTIONS,
    shelfUnits: SHELF_UNITS,
    baseUnits: BASE_UNITS,
    form: { name: '', categoryIndex: 0, unit: '', unitIndex: 0, safetyStock: '', defaultSupplier: '', price: '', shelfValue: '', shelfUnit: '天', specNote: '', remark: '', baseUnit: 'g', baseAmount: '' },
    imageFileID: '', // 已保存的原料图片 fileID
    imagePath: '',   // 本地预览路径（未上传前）
    savingImage: false,
    // —— 批量管理字段（wxml 已绑定）——
    selecting: false,
    selected: {},
    selectedCount: 0,
    allSelected: false,
    batchCatSheet: false,
    batchCatIdx: 0,
    batchAddSheet: false,
    batchText: '',
    batchSaving: false,
    batchAdding: false,
    // —— 供货商选择 ——
    suppliers: [],
    settingsId: '',
    supplierPicker: false,
    supplierKeyword: '',
    addingSupplier: false,
    newSupplierName: '',
    supplierSaving: false,
    canAddSupplier: false
  },

  onLoad() { applyTheme(this); install(this) },
  onUnload() {},
  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    this.load()
    this.loadCategories()
    this.loadSuppliers()
    if (app.globalData.suppliersDirty) {
      app.globalData.suppliersDirty = false
      this.loadSuppliers()
    }
  },

  loadSuppliers() {
    call('settings', { action: 'listSuppliers' })
      .then(res => {
        this.setData({ settingsId: res.id || '', suppliers: res.suppliers || [] })
      })
      .catch(() => {})
  },

  // ===== 供货商选择弹层 =====
  openSupplierPicker() { this.setData({ supplierPicker: true, supplierKeyword: '', addingSupplier: false, newSupplierName: '', canAddSupplier: false }) },
  closeSupplierPicker() { this.setData({ supplierPicker: false, addingSupplier: false, newSupplierName: '', canAddSupplier: false }) },
  onSupplierSearch(e) { this.setData({ supplierKeyword: e.detail.value }) },
  selectSupplier(e) {
    const name = e.currentTarget.dataset.name
    this.setData({ 'form.defaultSupplier': name, supplierPicker: false })
  },
  showAddSupplier() { this.setData({ addingSupplier: true, newSupplierName: '', canAddSupplier: false }) },
  closeAddSupplier() { this.setData({ addingSupplier: false, newSupplierName: '', canAddSupplier: false }) },
  onNewSupplierName(e) { this.setData({ newSupplierName: e.detail.value, canAddSupplier: e.detail.value.trim().length > 0 }) },
  confirmAddSupplier() {
    const name = this.data.newSupplierName.trim()
    if (!name) return wx.showToast({ title: '请输入供货商名称', icon: 'none' })
    if (this.data.supplierSaving) return
    const suppliers = this.data.suppliers.slice()
    if (suppliers.includes(name)) {
      this.setData({ 'form.defaultSupplier': name, supplierPicker: false, addingSupplier: false, newSupplierName: '', canAddSupplier: false })
      return
    }
    const next = suppliers.concat([name])
    this.setData({ supplierSaving: true })
    call('settings', { action: 'save', id: this.data.settingsId, data: { supplierList: next } })
      .then(res => {
        app.globalData.suppliersDirty = true // 与供货商管理页实时同步
        this.setData({ supplierSaving: false, suppliers: next, settingsId: res.id || this.data.settingsId, 'form.defaultSupplier': name, supplierPicker: false, addingSupplier: false, newSupplierName: '', canAddSupplier: false })
        wx.showToast({ title: '已添加并选中', icon: 'success' })
      })
      .catch(err => {
        this.setData({ supplierSaving: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },

  load() {
    this.setData({ loading: true })
    call('sku', { action: 'list' })
      .then(res => {
        const list = (res.list || []).map(s => ({
          ...s,
          theoreticalExpiry: this.calcTheoreticalExpiry(s.shelfLifeValue, s.shelfLifeUnit)
        }))
        this.setData({ list, loading: false }, () => this.applyFilter())
      })
      .catch(() => {
        this.setData({ loading: false })
        wx.showToast({ title: '加载失败', icon: 'none' })
      })
  },

  // 按分类筛选原料列表（分类标签点击生效）
  applyFilter() {
    const { list, categoryFilter } = this.data
    const displayedList = categoryFilter === '全部'
      ? list
      : list.filter(s => s.category === categoryFilter)
    this.setData({ displayedList, hasList: displayedList.length > 0 })
  },

  filterCategory(e) {
    const cat = e.currentTarget.dataset.cat
    if (cat === this.data.categoryFilter) return
    this.setData({ categoryFilter: cat }, () => this.applyFilter())
  },

  // 当库存批次没有 earliestExpiry 时，根据保质期规则算一个理论到期日兜底显示
  calcTheoreticalExpiry(value, unit) {
    const v = Number(value) || 0
    if (!(v > 0)) return ''
    const d = new Date()
    if (unit === '月') {
      const y = d.getFullYear(), m = d.getMonth() + v, day = d.getDate()
      const nd = new Date(y, m, day)
      if (nd.getDate() !== day) nd.setDate(0)
      return this.fmtDate(nd)
    }
    d.setDate(d.getDate() + v)
    return this.fmtDate(d)
  },

  fmtDate(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  },

  loadCategories() {
    call('settings', { action: 'get' })
      .then(res => {
        const cats = (res.data && res.data.skuCategories) || DEFAULT_SKU_CATS
        this.setData({ categories: cats })
      })
      .catch(() => {})
  },

  goCategory() { wx.navigateTo({ url: '/pages/category/category' }) },

  resetForm() {
    this.setData({ form: { name: '', categoryIndex: 0, unit: UNIT_OPTIONS[0], unitIndex: 0, safetyStock: '', defaultSupplier: '', price: '', shelfValue: '', shelfUnit: '天', remark: '', baseUnit: 'g', baseAmount: '' }, imageFileID: '', imagePath: '' })
  },

  showAdd() { this.resetForm(); this.setData({ editing: true, editId: '' }) },

  showEdit(e) {
    const id = e.currentTarget.dataset.id
    call('sku', { action: 'get', id })
      .then(res => {
        const s = res.data
        let cats = this.data.categories
        let idx = cats.indexOf(s.category)
        if (idx < 0 && s.category) {
          // 分类已不在当前列表（如旧自定义项），保留原值避免被篡改
          cats = cats.concat([s.category])
          idx = cats.length - 1
        }
        let units = this.data.unitOptions
        let unitIdx = units.indexOf(s.unit)
        if (unitIdx < 0 && s.unit) {
          // 单位不在预设列表（旧自定义项），保留原值避免被篡改
          units = units.concat([s.unit])
          unitIdx = units.length - 1
        }
        const shelfUnit = s.shelfLifeUnit || '天'
        const shelfValue = s.shelfLifeValue != null ? String(s.shelfLifeValue) : (s.shelfLife ? String(s.shelfLife) : '')
        this.setData({
          editing: true,
          editId: id,
          categories: cats,
          unitOptions: units,
          form: {
            name: s.name,
            categoryIndex: Math.max(0, idx),
            unit: s.unit,
            unitIndex: Math.max(0, unitIdx),
            safetyStock: String(s.safetyStock || ''),
            defaultSupplier: s.defaultSupplier || '',
            price: String(s.price || ''),
            shelfValue,
            shelfUnit,
            remark: s.remark || '',
            baseUnit: s.baseUnit || 'g',
            baseAmount: s.baseAmount != null ? String(s.baseAmount) : ''
          },
          imageFileID: s.image || '',
          imagePath: ''
        })
      })
      .catch(() => wx.showToast({ title: '加载失败', icon: 'none' }))
  },

  noop() {},
  hideForm() { this.setData({ editing: false }) },

  // ===== 原料图片 上传 / 删除 =====
  async onChooseImage() {
    try {
      const filePath = await chooseImage()
      // 上传前压缩，控制体积（最长边 1000px，质量 80%）
      let compressed = filePath
      try {
        const c = await wx.compressImage({ src: filePath, quality: 80 })
        if (c && c.tempFilePath) compressed = c.tempFilePath
      } catch (e) {}
      this.setData({ imagePath: compressed })
    } catch (e) { /* 用户取消 */ }
  },
  removeImage() {
    const { imageFileID, imagePath } = this.data
    const old = imageFileID
    this.setData({ imageFileID: '', imagePath: '' })
    if (old) deleteImages([old]).catch(() => {})
  },

  onField(e) { this.setData({ ['form.' + e.currentTarget.dataset.field]: e.detail.value }) },
  onCategory(e) { this.setData({ 'form.categoryIndex': Number(e.detail.value) }) },
  onUnit(e) {
    const idx = Number(e.detail.value)
    this.setData({ 'form.unitIndex': idx, 'form.unit': this.data.unitOptions[idx] })
  },
  onShelfValue(e) { this.setData({ 'form.shelfValue': e.detail.value }) },
  onShelfUnit(e) { this.setData({ 'form.shelfUnit': Number(e.detail.value) === 1 ? '天' : '月' }) },
  onBaseUnit(e) { this.setData({ 'form.baseUnit': this.data.baseUnits[Number(e.detail.value)] }) },

  save() {
    const f = this.data.form
    if (!f.name.trim()) return wx.showToast({ title: '请输入名称', icon: 'none' })
    if (!f.unit.trim()) return wx.showToast({ title: '请输入单位', icon: 'none' })
    const shelfLifeValue = Number(f.shelfValue) || 0
    const shelfLifeUnit = f.shelfUnit || '天'
    const data = {
      name: f.name.trim(),
      category: this.data.categories[f.categoryIndex],
      unit: f.unit.trim(),
      safetyStock: Number(f.safetyStock) || 0,
      defaultSupplier: f.defaultSupplier.trim(),
      price: Number(f.price) || 0,
      shelfLifeValue,
      shelfLifeUnit,
      shelfLife: toShelfDays(shelfLifeValue, shelfLifeUnit),
      remark: (f.remark || '').trim(),
      baseUnit: f.baseUnit || 'g',
      baseAmount: Number(f.baseAmount) || 0
    }
    this.setData({ savingImage: true })
    // 图片：本地预览路径则上传，否则沿用已有 imageFileID（可能被清空表示删除）
    const uploadTask = this.data.imagePath
      ? uploadImage(this.data.imagePath, 'skus', this.data.editId).then(fileID => { data.image = fileID })
      : Promise.resolve().then(() => { data.image = this.data.imageFileID })
    uploadTask
      .then(() => call('sku', { action: 'save', id: this.data.editId, data }))
      .then(() => {
        wx.showToast({ title: '已保存', icon: 'success' })
        this.setData({ editing: false, savingImage: false })
        this.load()
        refreshAlerts()
      })
      .catch(err => {
        this.setData({ savingImage: false })
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
      })
  },

  remove(e) {
    const id = e.currentTarget.dataset.id
    wx.showModal({
      title: '删除原料',
      content: '删除后将同步清除该原料的库存批次、预警、出入库记录、配方引用及采购草稿，是否继续？',
      success: (r) => {
        if (!r.confirm) return
        // 先清理云存储图片，再删除原料
        const old = this.data.editId === id ? this.data.imageFileID : ''
        const clean = old ? deleteImages([old]).catch(() => {}) : Promise.resolve()
        clean.then(() => call('sku', { action: 'remove', id }))
          .then(() => {
            wx.showToast({ title: '已删除并同步清理', icon: 'success' })
            app.globalData.skuDirty = true
            this.load()
            refreshAlerts()
          })
          .catch(err => wx.showToast({ title: err.message || '删除失败', icon: 'none' }))
      }
    })
  },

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
      this.data.list.forEach(s => { if (s._id) selected[s._id] = true })
    }
    this.setData({ selected, selectedCount: Object.keys(selected).length, allSelected: !allSelected })
  },

  syncSelectedCount() {
    const ids = Object.keys(this.data.selected)
    const allSelected = ids.length > 0 && ids.length === this.data.list.length
    this.setData({ selectedCount: ids.length, allSelected })
  },

  batchDelete() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length) return wx.showToast({ title: '请先选择原料', icon: 'none' })
    confirm({
      title: '确认删除',
      content: `确定删除选中的 ${ids.length} 个原料吗？将同步清理其库存批次、预警、流水、配方引用与采购草稿。`,
      danger: true,
      page: this
    }).then(ok => {
      if (!ok) return
      this.setData({ batchSaving: true })
      // 云函数 sku 暂无 batchRemove，降级为逐条 remove（Promise.all）
      Promise.all(ids.map(id => call('sku', { action: 'remove', id })))
        .then(() => {
          this.setData({ batchSaving: false })
          wx.showToast({ title: `已删除 ${ids.length} 项`, icon: 'success' })
          app.globalData.skuDirty = true
          this.setData({ selecting: false, selected: {}, selectedCount: 0, allSelected: false })
          this.load()
          refreshAlerts()
        })
        .catch(err => {
          this.setData({ batchSaving: false })
          wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        })
    })
  },

  batchEdit() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length) return wx.showToast({ title: '请先选择原料', icon: 'none' })
    this.setData({ batchCatSheet: true, batchCatIdx: 0 })
  },

  onBatchCat(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    this.setData({ batchCatIdx: idx })
  },

  applyBatchCat() {
    const ids = Object.keys(this.data.selected)
    if (!ids.length || this.data.batchSaving) return
    const cat = this.data.categories[this.data.batchCatIdx]
    if (!cat) return
    this.setData({ batchSaving: true })
    // 云函数 sku 暂无 batchUpdateCategory，降级为逐条 save（update category）
    Promise.all(ids.map(id => call('sku', { action: 'save', id, data: { category: cat } })))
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

  hideBatchCat() { this.setData({ batchCatSheet: false }) },

  // 批量文本添加：每行 名称,分类,单位,安全库存,单价,供应商,保质期值,保质期单位,辅助说明（后几项可选）
  showBatchAdd() { this.setData({ batchAddSheet: true, batchText: '' }) },
  hideBatchAdd() { this.setData({ batchAddSheet: false }) },
  onBatchText(e) { this.setData({ batchText: e.detail.value }) },

  applyBatchAdd() {
    const text = (this.data.batchText || '').trim()
    if (!text) return wx.showToast({ title: '请粘贴或输入内容', icon: 'none' })
    const items = text.split('\n').map(l => l.trim()).filter(Boolean).map(line => {
      const parts = line.split(',').map(p => p.trim())
      const shelfLifeValue = Number(parts[6]) || 0
      const shelfLifeUnit = (parts[7] === '月' || parts[7] === '天') ? parts[7] : '天'
      return {
        name: parts[0] || '',
        category: parts[1] || '其他',
        unit: parts[2] || '个',
        safetyStock: Number(parts[3]) || 0,
        price: Number(parts[4]) || 0,
        defaultSupplier: parts[5] || '',
        shelfLifeValue,
        shelfLifeUnit,
        shelfLife: toShelfDays(shelfLifeValue, shelfLifeUnit),
        specNote: parts[8] || ''
      }
    }).filter(it => it.name)
    if (!items.length) return wx.showToast({ title: '未解析到有效条目', icon: 'none' })
    this.setData({ batchAdding: true })
    Promise.all(items.map(it => call('sku', { action: 'save', id: '', data: it })))
      .then(() => {
        this.setData({ batchAdding: false, batchAddSheet: false })
        wx.showToast({ title: `已添加 ${items.length} 项`, icon: 'success' })
        app.globalData.skuDirty = true
        this.load()
      })
      .catch(err => {
        this.setData({ batchAdding: false })
        wx.showToast({ title: err.message || '添加失败', icon: 'none' })
      })
  },

  // modal 注入方法（install 自动调用，此处兜底声明）
  onModalConfirm() {},
  onModalCancel() {},
  onModalNoop() {}
})
