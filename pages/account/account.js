const { applyTheme } = require('../../utils/theme.js')
const { call } = require('../../utils/cloud.js')

Page({
  data: {
    themeClass: '',
    avatarUrl: '',
    nickName: '',
    saving: false
  },
  onLoad() {
    applyTheme(this)
    this.loadUser()
  },
  onShow() {
    applyTheme(this)
  },
  loadUser() {
    const u = wx.getStorageSync('userInfo') || {}
    this.setData({
      avatarUrl: u.avatarUrl || '',
      nickName: u.nickName || ''
    })
  },
  onChooseAvatar(e) {
    this.setData({ avatarUrl: e.detail.avatarUrl })
  },
  onNickNameInput(e) {
    this.setData({ nickName: e.detail.value.trim() })
  },
  async save() {
    if (!this.data.nickName) {
      wx.showToast({ title: '请输入昵称', icon: 'none' })
      return
    }
    this.setData({ saving: true })
    try {
      await call('user', {
        action: 'save',
        avatar: this.data.avatarUrl,
        nickname: this.data.nickName
      })
      const u = wx.getStorageSync('userInfo') || {}
      wx.setStorageSync('userInfo', {
        ...u,
        avatarUrl: this.data.avatarUrl,
        nickName: this.data.nickName
      })
      wx.showToast({ title: '保存成功', icon: 'success' })
      setTimeout(() => wx.navigateBack(), 800)
    } catch (err) {
      wx.showToast({ title: err.message || '保存失败', icon: 'none' })
    } finally {
      this.setData({ saving: false })
    }
  },
  clearCache() {
    wx.showModal({
      title: '清除缓存',
      content: '将清除本地数据并退出登录，是否继续？',
      confirmColor: '#2F5D50',
      success: (res) => {
        if (res.confirm) {
          wx.clearStorageSync()
          wx.showToast({ title: '已清除', icon: 'success' })
          setTimeout(() => wx.reLaunch({ url: '/pages/login/login' }), 600)
        }
      }
    })
  }
})
