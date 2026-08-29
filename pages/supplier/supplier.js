const app = getApp()
const { call } = require('../../utils/cloud')
const { install, confirm } = require('../../utils/modal')
const { applyTheme, getTheme } = require('../../utils/theme')

const DELETABLE_ROLES = ['owner', 'admin']
const PAGE_BG = { neutral: '#F4F3F0', minimal: '#F5F7FA', tech: '#0F0F1E' }

Page({
  data: {
    themeClass: '',
    loading: true,
    saving: false,
    list: [],
    settingsId: '',
    newName: '',
    selecting: false,
    selected: {},
    canDelete: false,
    pageBg: PAGE_BG.neutral
  },

  onLoad() {
    install(this)
    this.setCanDelete()
    applyTheme(this)
  },

  onShow() {
    applyTheme(this)
    this.applyPageBg()
    this.setCanDelete()
    this.load()
  },

  applyPageBg() {
    const key = getTheme()
    this.setData({ pageBg: PAGE_BG[key] || PAGE_BG.neutral })
  },

  applyTheme() {
    const { applyTheme } = require('../../utils/theme')
    applyTheme(this)
  },

  applyTheme() {
    const { applyTheme } = require('../../utils/theme')
    applyTheme(this)
  },

  setCanDelete() {
    const role = (app.globalData.userInfo && app.globalData.userInfo.role) || 'admin'
    this.setData({ canDelete: DELETABLE_ROLES.includes(role) })
  },

  load() {
    this.setData({ loading: true })
    call('settings', { action: 'listSuppliers' })
      .then(res => {
        this.setData({
          list: res.suppliers || [],
          settingsId: res.id || '',
          loading: false
        })
      })
      .catch(err => {
        wx.showToast({ title: err.message || '加载失败', icon: 'none' })
        this.setData({ loading: false })
      })
  },

  onNewName(e) { this.setData({ newName: e.detail.value }) },

  addSupplier() {
    const name = (this.data.newName || '').trim()
    if (!name) return wx.showToast({ title: '请输入供货商名称', icon: 'none' })
    if (this.data.saving) return
    const list = this.data.list.slice()
    if (list.includes(name)) {
      wx.showToast({ title: '该供货商已存在', icon: 'none' })
      return
    }
    list.push(name)
    this.setData({ saving: true })
    call('settings', { action: 'save', id: this.data.settingsId, data: { supplierList: list } })
      .then(res => {
        app.globalData.suppliersDirty = true
        this.setData({ list, newName: '', saving: false, settingsId: res.id || this.data.settingsId })
        wx.showToast({ title: '已添加', icon: 'success' })
      })
      .catch(err => {
        wx.showToast({ title: err.message || '保存失败', icon: 'none' })
        this.setData({ saving: false })
      })
  },

  toggleSelect(e) {
    if (!this.data.canDelete) return
    const idx = e && e.currentTarget ? e.currentTarget.dataset.idx : undefined
    if (this.data.selecting && idx !== undefined) {
      const selected = { ...this.data.selected }
      selected[idx] = !selected[idx]
      this.setData({ selected })
    } else {
      this.setData({ selecting: !this.data.selecting, selected: {} })
    }
  },

  selectAll() {
    if (!this.data.selecting) return
    const allSelected = this.data.allSelected
    const selected = {}
    if (!allSelected) {
      this.data.list.forEach((_, i) => { selected[i] = true })
    }
    this.setData({ selected, allSelected: !allSelected })
  },

  removeOne(e) {
    if (!this.data.canDelete) return
    const idx = e.currentTarget.dataset.idx
    const name = this.data.list[idx]
    confirm({
      title: '确认删除',
      content: `确定删除供货商「${name}」吗？删除后不影响已引用该供货商的历史记录。`,
      danger: true,
      page: this
    }).then(ok => {
      if (!ok) return
      this.doRemove([String(idx)])
    })
  },

  removeBatch() {
    if (!this.data.canDelete) return
    const ids = Object.keys(this.data.selected)
    if (!ids.length) return
    confirm({
      title: '确认批量删除',
      content: `确定删除选中的 ${ids.length} 个供货商吗？删除后不影响已引用该供货商的历史记录。`,
      danger: true,
      page: this
    }).then(ok => {
      if (!ok) return
      this.doRemove(ids)
    })
  },

  doRemove(ids, confirmed) {
    this.setData({ saving: true })
    call('settings', { action: 'removeSuppliers', ids, confirm: confirmed })
      .then(res => {
        if (res.code === 1) {
          this.setData({ saving: false })
          const names = (res.linkedNames || []).join('、')
          const extra = res.linkedCount > 20 ? `等共 ${res.linkedCount} 个原料` : ''
          return confirm({
            title: '存在关联原料',
            content: `「${this.data.list[ids[0]]}」等供货商当前被 ${res.linkedCount} 个原料使用（${names}${extra}）。解除关联后这些原料的供货商将置为空，并同步删除供货商，是否继续？`,
            danger: true,
            page: this
          }).then(ok => { if (ok) this.doRemove(ids, true) })
        }
        app.globalData.suppliersDirty = true
        app.globalData.skuDirty = true
        wx.showToast({ title: `已删除 ${res.removed} 项`, icon: 'success' })
        this.setData({
          list: res.suppliers || [],
          selected: {},
          selecting: false,
          allSelected: false,
          saving: false
        })
      })
      .catch(err => {
        wx.showToast({ title: err.message || '删除失败', icon: 'none' })
        this.setData({ saving: false })
      })
  },

  noop() {}
})
