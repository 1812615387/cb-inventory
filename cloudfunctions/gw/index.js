// 统一网关：开启 HTTP 触发后，前端用 fetch 直连，绕开 Web 安全域名白名单 / 匿名登录。
// 支持两种操作：
//   op:'call'   转发到指定云函数  { fn:'stockLogs', data:{...} }
//   op:'upload' 上传文件到云存储  { fileName, content(base64) } -> { fileID }
//
// 浏览器 GET 访问 /release/gw 时返回管理后台页面（内联 CSS/JS，同域零 CORS）。
// 业务鉴权由各云函数自身的 auth.guard(token) 负责，安全模型不变。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const fs = require('fs')
const path = require('path')

function parseReq(event) {
  if (!event) return {}
  if (typeof event === 'string') { try { return JSON.parse(event) } catch (e) { return {} } }
  if (typeof event.body !== 'undefined') {
    const b = event.body
    if (typeof b === 'string') { try { return JSON.parse(b) } catch (e) { return {} } }
    if (typeof b === 'object') return b
  }
  return event
}

exports.main = async (event, context) => {
  // 浏览器 GET 访问 /release/gw → 返回管理后台页面
  if (event && event.httpMethod === 'GET') {
    try {
      const html = fs.readFileSync(path.join(__dirname, 'web', 'index.html'), 'utf8')
      return {
        statusCode: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-cache'
        },
        body: html
      }
    } catch (e) {
      return {
        statusCode: 500,
        headers: { 'Content-Type': 'text/plain; charset=utf-8' },
        body: '读取页面失败：' + e.message
      }
    }
  }

  // 以下为 API 调用
  const req = parseReq(event)
  const op = req.op || 'call'
  try {
    if (op === 'upload') {
      const { fileName, content } = req
      if (!content) return { code: -1, message: '缺少文件内容' }
      const ext = (fileName || 'file').split('.').pop()
      const cloudPath = `web/batch/${Date.now()}_${Math.floor(Math.random() * 1e6)}.${ext}`
      const up = await cloud.uploadFile({ cloudPath, fileContent: Buffer.from(content, 'base64') })
      return { code: 0, fileID: up.fileID }
    }
    // op === 'call'
    const { fn, data } = req
    if (!fn) return { code: -1, message: '缺少 fn' }
    const res = await cloud.callFunction({ name: fn, data: data || {} })
    return res.result
  } catch (e) {
    return { code: -1, message: e.message || '网关调用失败' }
  }
}
