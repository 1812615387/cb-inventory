// utils/cloud.js 云函数调用封装
// 所有页面数据读写统一走云函数（admin SDK 绕过数据库安全规则）
function call(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({ name, data, timeout: 30000 })
      .then(res => {
        const r = res.result
        if (r && r.code === 0) resolve(r)
        else reject(new Error((r && r.message) || '操作失败'))
      })
      .catch(err => {
        console.error('[cloud] error:', name, (err && err.errMsg) || (err && err.message) || JSON.stringify(err))
        // 统一转成 Error，保证上层 err.message 始终是可读字符串
        reject(err instanceof Error ? err : new Error((err && err.errMsg) || '网络异常'))
      })
  })
}

// 出入库后统一重算预警
function refreshAlerts() {
  wx.cloud.callFunction({ name: 'checkAlert', timeout: 30000 }).catch(() => {})
}

// ===== 图片上传/换取/删除 公共能力（复用云存储，路径按 openid 隔离）=====
// 选择并压缩图片，返回临时文件路径（tempFilePath）
function chooseImage() {
  return new Promise((resolve, reject) => {
    wx.chooseMedia({
      count: 1, mediaType: ['image'], sourceType: ['album', 'camera'],
      success: (res) => resolve(res.tempFiles[0].tempFilePath),
      fail: (e) => reject(e)
    })
  })
}

// 上传到云存储，返回 fileID。prefix 形如 'skus' / 'recipes'
async function uploadImage(filePath, prefix, ownerId) {
  if (!filePath) return ''
  const ext = (filePath.match(/\.(\w+)$/) || [])[1] || 'png'
  const tag = ownerId || app_global_openid() || 'common'
  const cloudPath = `${prefix}/${tag}/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`
  const r = await wx.cloud.uploadFile({ cloudPath, filePath })
  return r.fileID
}

// 批量把 fileID 换成临时访问 URL（fileID 自带云存储签名，等价于临时链接）
function resolveImages(fileIDs) {
  const ids = (fileIDs || []).filter(Boolean)
  if (!ids.length) return Promise.resolve({})
  return wx.cloud.getTempFileURL({ fileList: ids })
    .then(res => {
      const map = {}
      ;(res.fileList || []).forEach(f => { if (f.fileID && f.tempFileURL) map[f.fileID] = f.tempFileURL })
      return map
    })
    .catch(() => ({}))
}

// 删除云存储文件（替换或删除记录时清理旧图，避免垃圾堆积）
function deleteImages(fileIDs) {
  const ids = (fileIDs || []).filter(Boolean)
  if (!ids.length) return Promise.resolve()
  return wx.cloud.deleteFile({ fileList: ids }).catch(() => {})
}

// 优先从全局 userinfo 拿 openid，避免重复查询
function app_global_openid() {
  try {
    const app = getApp()
    return (app && app.globalData && (app.globalData.openid || (app.globalData.userInfo && app.globalData.userInfo.openid))) || ''
  } catch (e) { return '' }
}

// 取名称首字（中文取首字，英文取首字母大写），用于无图占位
function firstChar(name) {
  const n = (name || '').trim()
  if (!n) return '?'
  const ch = n[0]
  if (/[a-zA-Z]/.test(ch)) return ch.toUpperCase()
  return ch
}

module.exports = { call, refreshAlerts, chooseImage, uploadImage, resolveImages, deleteImages, firstChar }
