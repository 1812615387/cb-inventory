// app.js
App({
  globalData: {
    env: 'cloud1-d9g9jcep811717c02', // 微信云开发环境 ID
    storeName: '默认门店',
    openid: '',
    loggedIn: false,
    userInfo: null,
    skuDirty: false,
    categoriesDirty: false,
    suppliersDirty: false,
    stockMode: '',
    openCount: false
  },

  onLaunch() {
    if (!wx.cloud) {
      console.error('当前基础库版本过低，请使用 2.2.3 或以上的基础库以使用云能力')
      return
    }
    wx.cloud.init({
      env: this.globalData.env,
      traceUser: true
    })
    // 恢复登录态（持久化在本地，避免每次冷启动都弹登录页）
    this.globalData.loggedIn = !!wx.getStorageSync('loggedIn')
    this.globalData.userInfo = wx.getStorageSync('userInfo') || null
    // 同步用户角色权限（用于控制删除等敏感操作按钮显隐）
    this.syncUserRole()
    // 全局兜底：未捕获的 Promise 拒绝统一序列化输出，避免控制台出现 [object Object]
    if (wx.onUnhandledRejection) {
      wx.onUnhandledRejection(({ reason }) => {
        const msg = (reason && (reason.errMsg || reason.message)) ||
          (typeof reason === 'string' ? reason : JSON.stringify(reason))
        console.warn('[app] unhandledRejection:', msg)
      })
    }
  },

  syncUserRole() {
    if (!this.globalData.loggedIn) return
    const { call } = require('./utils/cloud')
    call('user', { action: 'get' })
      .then(res => {
        const role = (res.data && res.data.role) || 'admin'
        const info = { ...(this.globalData.userInfo || {}), role }
        this.globalData.userInfo = info
        wx.setStorageSync('userInfo', info)
      })
      .catch(() => {})
  }
})
