const { applyTheme } = require('../../utils/theme.js')
const { getVersion } = require('../../utils/version.js')

const AGREEMENT = `<div style="font-size:28rpx;line-height:1.8;color:#1F1F1F;">
<p><strong>用户协议</strong></p>
<p>欢迎使用熊谷缘库存管理小程序。本小程序由熊谷缘咖啡馆运营，提供咖啡店原料库存、出入库、配方成本、采购建议等管理功能。</p>
<p>1. 您授权微信头像与昵称仅用于本小程序内部展示，不会用于其他用途。</p>
<p>2. 请妥善保管账号及库存数据，勿向他人泄露操作权限。</p>
<p>3. 禁止使用本小程序从事违法违规活动。</p>
</div>`

const PRIVACY = `<div style="font-size:28rpx;line-height:1.8;color:#1F1F1F;">
<p><strong>隐私政策</strong></p>
<p>我们重视您的隐私，仅收集微信公开的头像、昵称及您主动填写的库存业务数据。</p>
<p>1. 数据存储于腾讯云开发平台，采取合理安全措施。</p>
<p>2. 我们不会向第三方出售或共享您的个人信息。</p>
<p>3. 您可以随时清除本地缓存或联系管理员处理云端数据。</p>
</div>`

Page({
  data: {
    themeClass: '',
    version: '',
    policySheet: false,
    policyType: '',
    policyHtml: ''
  },
  onLoad() {
    applyTheme(this)
    this.setData({ version: getVersion() })
  },
  onShow() {
    applyTheme(this)
  },
  openPolicy(e) {
    const type = e.currentTarget.dataset.type
    this.setData({
      policySheet: true,
      policyType: type,
      policyHtml: type === 'agreement' ? AGREEMENT : PRIVACY
    })
  },
  closePolicy() {
    this.setData({ policySheet: false })
  },
  onModalNoop() {}
})
