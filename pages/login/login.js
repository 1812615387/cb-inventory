// pages/login/login.js 微信授权登录
const app = getApp()
const { call } = require('../../utils/cloud')
const { applyTheme } = require('../../utils/theme')

Page({
  data: {
    avatarUrl: '',
    nickname: '',
    canSubmit: false,
    submitting: false,
    policySheet: false,
    policyType: '',
    policyAgreement: '',
    policyPrivacy: ''
  },

  onLoad() {
    applyTheme(this)
    // 已登录用户直接进入，避免每次冷启动都弹登录页
    const info = wx.getStorageSync('userInfo')
    const logged = wx.getStorageSync('loggedIn')
    if (logged && info) {
      app.globalData.loggedIn = true
      app.globalData.userInfo = info
      wx.switchTab({
        url: '/pages/index/index',
        fail: (e) => console.warn('[login] switchTab fail:', e && e.errMsg)
      })
      return
    }
  },

  onUnload() {},

  onShow() { applyTheme(this) },

  onChooseAvatar(e) {
    const url = e.detail.avatarUrl
    if (!url) return
    this.setData({ avatarUrl: url, canSubmit: !!(this.data.nickname && url) })
  },

  onNicknameInput(e) {
    const nickname = e.detail.value
    this.setData({ nickname, canSubmit: !!(nickname && this.data.avatarUrl) })
  },

  async submit() {
    if (this.data.submitting) return
    const nickname = (this.data.nickname || '').trim()
    if (!nickname) return wx.showToast({ title: '请输入昵称', icon: 'none' })
    if (!this.data.avatarUrl) return wx.showToast({ title: '请选择微信头像', icon: 'none' })
    this.setData({ submitting: true })
    try {
      let avatar = this.data.avatarUrl
      // 微信头像返回的是临时文件，上传到云存储后以 fileID 持久化
      if (!/^cloud:\/\//.test(avatar)) {
        const up = await wx.cloud.uploadFile({
          cloudPath: `avatars/${Date.now()}_${Math.floor(Math.random() * 1e6)}.png`,
          filePath: avatar
        })
        avatar = up.fileID
      }
      const saveRes = await call('user', { action: 'save', avatar, nickname })
      const role = saveRes.role || 'admin'
      const info = { avatar, nickname, role }
      app.globalData.loggedIn = true
      app.globalData.userInfo = info
      wx.setStorageSync('userInfo', info)
      wx.setStorageSync('loggedIn', true)
      wx.showToast({ title: '授权成功', icon: 'success' })
      setTimeout(() => wx.switchTab({
        url: '/pages/index/index',
        fail: (e) => console.warn('[login] switchTab fail:', e && e.errMsg)
      }), 500)
    } catch (e) {
      wx.showToast({ title: (e && e.message) || '授权失败', icon: 'none' })
    } finally {
      this.setData({ submitting: false })
    }
  },

  // ===== 用户协议 =====
  openPolicy(e) {
    const type = e.currentTarget.dataset.type
    const agreement = `<h3 style="font-size:16px;margin-bottom:10px">熊谷缘库存管理 用户协议</h3>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F">欢迎使用熊谷缘库存管理小程序（以下简称"本应用"）。本协议是您与本应用之间关于使用本应用服务的协议。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>1. 服务内容</b><br/>本应用提供咖啡门店原料库存管理功能，包括出入库登记、库存盘点、配方成本计算、预警推送等。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>2. 用户行为</b><br/>您承诺合理使用本服务，不得利用本应用从事违法违规活动。您对使用本应用录入的数据的真实性、准确性负责。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>3. 服务变更与终止</b><br/>我们保留随时修改或终止服务的权利，修改后的协议一经公布即生效。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>4. 免责声明</b><br/>本应用按"现状"提供服务，不担保服务不会中断或没有错误。因不可抗力或第三方原因导致的损失，我们不承担责任。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F;margin-top:8px">如有疑问，请联系我们：xiongguyuan@example.com</p>`
    const privacy = `<h3 style="font-size:16px;margin-bottom:10px">熊谷缘库存管理 隐私政策</h3>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F">我们重视您的隐私。本隐私政策说明我们如何收集、使用和存储您的个人信息。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>1. 收集的信息</b><br/>• 微信头像、昵称：用于用户识别<br/>• 库存操作数据：用于提供核心服务<br/>• 设备信息：用于保障服务安全</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>2. 信息使用</b><br/>收集的信息仅用于提供、维护和改进本应用服务，不用于其他用途。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>3. 信息存储</b><br/>您的数据存储在腾讯云开发平台，我们采取合理的安全措施保护您的数据。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F"><b>4. 您的权利</b><br/>您可以随时停止使用本服务，已产生的数据将按照我们的数据保留策略处理。</p>` +
      `<p style="font-size:14px;line-height:1.6;color:#1F1F1F;margin-top:8px">如您对本隐私政策有任何疑问，请联系：xiongguyuan@example.com</p>`
    this.setData({ policyType: type, policyAgreement: agreement, policyPrivacy: privacy, policySheet: true })
  },

  closePolicy() {
    this.setData({ policySheet: false })
  },
  noop() {}
})
