const { applyTheme } = require('../../utils/theme.js')
const { call } = require('../../utils/cloud.js')

const FAQ = [
  { q: '如何新增 SKU 和分类？', a: '在“我的”页进入 SKU 管理或分类管理，点击底部“+”号即可新增。删除分类后相关页面会自动重置为“全部”。' },
  { q: '预警阈值怎么设置？', a: '在“我的”页进入“库存预警规则”，设置安全库存后，低库存商品会在看板标红提醒。' },
  { q: '采购建议如何生成？', a: '在“我的”页进入“采购建议”，系统根据安全库存与近 30 天消耗自动计算建议采购量。' },
  { q: '数据可以导出吗？', a: '支持。采购建议页提供导出 Excel 功能，文件会下载到本地；也可在“我的-数据导出”查看。' }
]

Page({
  data: {
    themeClass: '',
    faq: FAQ,
    openIndex: -1,
    content: '',
    submitting: false,
    adminWx: 'xiongguyuan'
  },
  onLoad() {
    applyTheme(this)
  },
  onShow() {
    applyTheme(this)
  },
  toggleFaq(e) {
    const idx = Number(e.currentTarget.dataset.idx)
    this.setData({ openIndex: this.data.openIndex === idx ? -1 : idx })
  },
  onContentInput(e) {
    this.setData({ content: e.detail.value })
  },
  async submitFeedback() {
    const content = this.data.content.trim()
    if (!content) {
      wx.showToast({ title: '请输入反馈内容', icon: 'none' })
      return
    }
    this.setData({ submitting: true })
    try {
      await call('settings', { action: 'feedback', data: { content } })
      wx.showToast({ title: '提交成功', icon: 'success' })
      this.setData({ content: '' })
    } catch (err) {
      wx.showToast({ title: err.message || '提交失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },
  copyWx() {
    wx.setClipboardData({
      data: this.data.adminWx,
      success: () => wx.showToast({ title: '微信号已复制', icon: 'success' })
    })
  }
})
