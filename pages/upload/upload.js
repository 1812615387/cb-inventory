// pages/upload/upload.js 采购单据：单笔录入 + Excel 批量导入（全云函数）
const app = getApp()
const { call, refreshAlerts } = require('../../utils/cloud')
const { formatDate } = require('../../utils/util')
const { requireLogin } = require('../../utils/auth')
const { applyTheme } = require('../../utils/theme')

const UNIT_OPTIONS = ['g','kg','ml','L','个','包','瓶','盒','袋','份']
const DEFAULT_SKU_CATS = ['咖啡豆', '牛奶', '糖浆', '包材', '其他']

Page({
  data: {
    mode: 'single',
    today: '',
    // 单笔录入
    skuList: [], hasSkuList: false, skuIndex: 0, currentUnit: '',
    quantity: '', unitPrice: '', imagePath: '', imageFileID: '', submitting: false,
    // 批量导入
    fileName: '', rows: [], rowsCount: 0, parsed: false, parsing: false, importing: false,
    validCount: 0, importMsg: '', ocrNote: '',
    unitOptions: UNIT_OPTIONS,
    skuCategories: DEFAULT_SKU_CATS,
    // 新建原料弹层
    newSkuSheet: false, newSkuIdx: -1, newSkuName: '',
    newSkuUnit: UNIT_OPTIONS[0], newSkuUnitIndex: 0, newSkuPrice: '', newSkuSafety: '', newSkuCategory: '', newSkuCategoryIndex: 0, newSkuSaving: false
  },

  onLoad() { applyTheme(this) },
  onUnload() {},
  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    this.setData({ today: formatDate(new Date()) })
    this.loadSkus()
    this.loadCategories()
  },

  loadCategories() {
    call('settings', { action: 'get' })
      .then(res => {
        const cats = (res.data && res.data.skuCategories) || DEFAULT_SKU_CATS
        this.setData({ skuCategories: cats })
      })
      .catch(() => {})
  },

  loadSkus() {
    call('sku', { action: 'list' })
      .then(res => {
        const list = res.list || []
        this.setData({ skuList: list, hasSkuList: list.length > 0, skuIndex: list.length ? 0 : -1, currentUnit: list.length ? list[0].unit : '' })
      })
      .catch(() => wx.showToast({ title: '加载原料失败', icon: 'none' }))
  },

  switchMode(e) { this.setData({ mode: e.currentTarget.dataset.mode }) },
  onSkuChange(e) { const idx = Number(e.detail.value); this.setData({ skuIndex: idx, currentUnit: this.data.skuList[idx].unit }) },
  onQty(e) { this.setData({ quantity: e.detail.value }) },
  onPrice(e) { this.setData({ unitPrice: e.detail.value }) },

  // ---- 单笔录入 ----
  chooseImage() {
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], success: (res) => this.setData({ imagePath: res.tempFiles[0].tempFilePath }) })
  },
  async uploadImage() {
    if (!this.data.imagePath) return ''
    const m = this.data.imagePath.match(/\.(\w+)$/)
    const ext = m ? m[1] : 'png'
    const r = await wx.cloud.uploadFile({ cloudPath: `receipts/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`, filePath: this.data.imagePath })
    return r.fileID
  },
  async submitSingle() {
    const d = this.data
    if (d.skuIndex < 0) return wx.showToast({ title: '请先添加原料', icon: 'none' })
    const quantity = Number(d.quantity)
    if (!(quantity > 0)) return wx.showToast({ title: '请输入入库数量', icon: 'none' })
    this.setData({ submitting: true })
    try {
      const imageFileID = await this.uploadImage()
      const res = await call('stockIn', {
        skuId: d.skuList[d.skuIndex]._id,
        quantity,
        unitPrice: Number(d.unitPrice || 0),
        inDate: d.today,
        operator: '单据上传',
        store: app.globalData.storeName || '默认门店',
        source: '上传单据',
        image: imageFileID
      })
      refreshAlerts()
      wx.showToast({ title: res.message || '已入库', icon: 'success' })
      this.setData({ quantity: '', unitPrice: '', imagePath: '', imageFileID: '' })
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '上传失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },

  // ---- 批量导入 ----
  chooseFile() {
    wx.chooseMessageFile({
      count: 1, type: 'file', extension: ['xlsx', 'xls', 'csv', 'png', 'jpg', 'jpeg'],
      success: (res) => {
        const f = res.tempFiles[0]
        const m = f.name.match(/\.(\w+)$/)
        const ext = m ? m[1].toLowerCase() : ''
        this.setData({ fileName: f.name, ocrNote: '' })
        this.parseFile(f.path, ext)
      },
      fail: () => wx.showToast({ title: '请选择 Excel/CSV 或图片', icon: 'none' })
    })
  },
  removeFile() {
    this.setData({
      fileName: '', rows: [], parsed: false, importMsg: '', ocrNote: '',
      validCount: 0
    })
  },
  async parseFile(path, ext) {
    this.setData({ parsing: true })
    try {
      const up = await wx.cloud.uploadFile({ cloudPath: `batch/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`, filePath: path })
      const res = await call('batchParse', { fileID: up.fileID, ext })
      if (res.needOcr) {
        wx.showModal({ title: '图片无法自动解析', content: res.message, showCancel: false })
        this.setData({ parsed: false, rows: [] })
        return
      }
      const rows = res.rows || []
      this.setData({
        rows, rowsCount: rows.length, parsed: true,
        validCount: rows.filter(r => r.valid).length,
        ocrNote: res.ocrMode ? res.message : '',
        importMsg: ''
      })
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '解析失败', icon: 'none' })
    } finally {
      this.setData({ parsing: false })
    }
  },

  // ---- 新建原料弹层（针对未匹配的行）----
  openCreateSku(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    const row = this.data.rows[idx]
    this.setData({
      newSkuSheet: true,
      newSkuIdx: idx,
      newSkuName: row.skuName || '',
      newSkuUnit: UNIT_OPTIONS[0],
      newSkuUnitIndex: 0,
      newSkuPrice: String(row.unitPrice || ''),
      newSkuSafety: '',
      newSkuCategory: '',
      newSkuCategoryIndex: 0,
      newSkuSaving: false
    })
  },
  hideNewSku() { this.setData({ newSkuSheet: false, newSkuIdx: -1 }) },
  noop() {},
  onNewSkuUnit(e) {
    const idx = Number(e.detail.value)
    this.setData({ newSkuUnitIndex: idx, newSkuUnit: this.data.unitOptions[idx] })
  },
  onNewSkuPrice(e) { this.setData({ newSkuPrice: e.detail.value }) },
  onNewSkuSafety(e) { this.setData({ newSkuSafety: e.detail.value }) },
  onNewSkuCategory(e) { this.setData({ newSkuCategoryIndex: Number(e.detail.value) }) },
  async confirmCreateSku() {
    const d = this.data
    const name = (d.newSkuName || '').trim()
    if (!name) return wx.showToast({ title: '原料名缺失', icon: 'none' })
    const row = d.rows[d.newSkuIdx]
    const skuData = {
      name,
      unit: this.data.unitOptions[d.newSkuUnitIndex],
      price: Number(d.newSkuPrice) || 0,
      safetyStock: Number(d.newSkuSafety) || 0,
      category: this.data.skuCategories[d.newSkuCategoryIndex] || '其他'
    }
    this.setData({ newSkuSaving: true })
    try {
      const saved = await call('sku', { action: 'save', data: skuData })
      const newId = saved && saved.id
      // 用新 SKU 入库
      const res = await call('stockIn', {
        skuId: newId,
        quantity: Number(row.quantity) || 0,
        unitPrice: Number(d.newSkuPrice) || 0,
        batchNo: row.batchNo || '',
        inDate: row.inDate || d.today,
        expiryDate: row.expiryDate || '',
        source: '批量导入·新建原料',
        operator: '批量导入',
        store: app.globalData.storeName || '默认门店'
      })
      // 标记该行为已导入（不可变更新，避免原地改 this.data.rows）
      const rows = this.data.rows.map((r, i) =>
        i === d.newSkuIdx ? { ...r, valid: true, skuId: newId, unit: skuData.unit, reason: '已新建并入库', imported: true } : r
      )
      this.setData({
        rows,
        validCount: rows.filter(r => r.valid).length,
        newSkuSheet: false,
        newSkuIdx: -1
      })
      refreshAlerts()
      wx.showToast({ title: res.message || '已创建并入库', icon: 'success' })
    } catch (e) {
      wx.showToast({ title: e.message || '创建失败', icon: 'none' })
    } finally {
      this.setData({ newSkuSaving: false })
    }
  },

  async importBatch() {
    const rows = this.data.rows.filter(r => r.valid && !r.imported)
    if (!rows.length) return wx.showToast({ title: '没有可导入的有效行', icon: 'none' })
    this.setData({ importing: true })
    let ok = 0
    for (const r of rows) {
      try {
        await call('stockIn', {
          skuId: r.skuId, quantity: r.quantity, unitPrice: r.unitPrice,
          batchNo: r.batchNo, inDate: r.inDate, expiryDate: r.expiryDate,
          operator: '批量导入', store: app.globalData.storeName || '默认门店', source: '批量导入'
        })
        ok++
      } catch (e) { /* 单行失败继续 */ }
    }
    refreshAlerts()
    this.setData({ importing: false, importMsg: `成功导入 ${ok}/${rows.length} 行`, rows: [], parsed: false, fileName: '' })
    wx.showToast({ title: `导入 ${ok} 行`, icon: 'success' })
  }
})
