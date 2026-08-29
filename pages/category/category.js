// pages/category/category.js 分类管理（原料分类 / 配方分类）
const app = getApp()
const { call, refreshAlerts } = require('../../utils/cloud')
const { requireLogin } = require('../../utils/auth')
const { showProgress, hideProgress } = require('../../utils/progress')
const { applyTheme, getTheme } = require('../../utils/theme')
const { confirm, install } = require('../../utils/modal')

const DEFAULT_SKU_CATS = ['咖啡豆', '牛奶', '糖浆', '包材', '其他']
const DEFAULT_RECIPE_CATS = ['咖啡', '茶饮', '甜点', '其他']
const PAGE_BG = { neutral: '#F4F3F0', minimal: '#F5F7FA', tech: '#0F0F1E' }

Page({
  data: {
    settingsId: '',
    skuCats: [],
    recipeCats: [],
    tab: 'sku',
    newName: '',
    saving: false,
    pageBg: PAGE_BG.neutral
  },

  onLoad(options) {
    applyTheme(this)
    install(this)
    if (options && options.tab === 'recipe') this.setData({ tab: 'recipe' })
  },

  onShow() {
    if (!requireLogin()) return
    applyTheme(this)
    this.applyPageBg()
    this.load()
  },

  applyPageBg() {
    const key = getTheme()
    this.setData({ pageBg: PAGE_BG[key] || PAGE_BG.neutral })
  },

  load() {
    call('settings', { action: 'get' })
      .then(res => {
        const d = res.data || {}
        this.setData({
          settingsId: res.id || '',
          skuCats: d.skuCategories || DEFAULT_SKU_CATS,
          recipeCats: d.recipeCategories || DEFAULT_RECIPE_CATS
        })
      })
      .catch(() => {
        this.setData({ skuCats: DEFAULT_SKU_CATS, recipeCats: DEFAULT_RECIPE_CATS })
      })
  },

  switchTab(e) { this.setData({ tab: e.currentTarget.dataset.tab }) },

  onNewName(e) { this.setData({ newName: e.detail.value }) },

  async addCat() {
    const name = this.data.newName.trim()
    if (!name) return wx.showToast({ title: '请输入分类名', icon: 'none' })
    const key = this.data.tab === 'sku' ? 'skuCats' : 'recipeCats'
    const list = this.data[key]
    if (list.includes(name)) {
      this.setData({ newName: '' })
      return wx.showToast({ title: '分类已存在', icon: 'none' })
    }
    const cats = list.concat([name])
    this.setData({ [key]: cats, newName: '' })
    await this.persist(key, cats, null, false)
  },

  async removeCat(e) {
    const name = e.currentTarget.dataset.name
    const key = this.data.tab === 'sku' ? 'skuCats' : 'recipeCats'
    const list = this.data[key]
    if (list.length <= 1) return wx.showToast({ title: '至少保留一个分类', icon: 'none' })
    confirm({
      title: '删除分类',
      content: `删除「${name}」后，原属于该分类的${this.data.tab === 'sku' ? '原料' : '配方'}将归入其余分类中的第一个。`,
      danger: true,
      confirmText: '删除'
    }).then(async (ok) => {
      if (!ok) return
      const remain = list.filter(c => c !== name)
      this.setData({ [key]: remain })
      await this.persist(key, remain, { reassign: name, to: remain[0] }, true)
    })
  },

  // 持久化分类数组；reassign 时把受影响记录改到 to 分类
  async persist(key, cats, reassign, showMigrate = false) {
    this.setData({ saving: true })
    const dbKey = key === 'skuCats' ? 'skuCategories' : 'recipeCategories'
    const payload = { [dbKey]: cats }
    try {
      if (reassign) {
        const coll = key === 'skuCats' ? 'sku' : 'recipe'
        if (showMigrate) showProgress('迁移中…')
        const res = await call(coll, { action: 'list' })
        const items = (res.list || []).filter(it => it.category === reassign.name)
        await Promise.all(items.map(it => call(coll, { action: 'save', id: it._id, data: { category: reassign.to } })))
        if (showMigrate) hideProgress()
        if (key === 'skuCats') refreshAlerts()
      }
      await call('settings', { action: 'save', id: this.data.settingsId, data: payload })
      wx.showToast({ title: '已保存', icon: 'success' })
      app.globalData.categoriesDirty = true // 通知其他带分类页面刷新
      // 不重新 load：本地已 setData，避免列表闪白
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' })
    } finally {
      this.setData({ saving: false })
    }
  }
})
