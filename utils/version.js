// utils/version.js · 统一版本号管理
// 每次上传新版本时，请修改此常量，并确保与微信开发者工具上传时填写的版本号一致
const APP_VERSION = '2.1.0'

function getVersion() {
  let runtimeVersion = ''
  try {
    const info = wx.getAccountInfoSync()
    runtimeVersion = info.miniProgram && info.miniProgram.version ? info.miniProgram.version : ''
  } catch (e) {}
  return runtimeVersion || APP_VERSION
}

module.exports = { APP_VERSION, getVersion }
