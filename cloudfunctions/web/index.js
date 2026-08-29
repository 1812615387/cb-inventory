// 云函数 web：通过 HTTP 网关提供静态资源（与 /gw 同域，彻底消灭跨域）
// 文件位于本函数部署目录下的 web/ 子目录里
const fs = require('fs')
const path = require('path')

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css':  'text/css; charset=utf-8',
  '.js':   'application/javascript; charset=utf-8',
  '.csv':  'text/csv; charset=utf-8'
}

// 网关路由 -> 文件名。event.path 在网关转发时是去掉 /release 前缀的路径
const FILES = {
  '/':              'index.html',
  '/style.css':     'style.css',
  '/app.js':        'app.js',
  '/template.csv': '采购单模板.csv'
}

exports.main = async (event) => {
  let p = (event && event.path) || '/'
  if (typeof p === 'string') p = p.split('?')[0]

  if (event && event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type'
      },
      body: ''
    }
  }

  const file = FILES[p]
  if (!file) {
    return { statusCode: 404, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Not Found' }
  }
  try {
    const body = fs.readFileSync(path.join(__dirname, 'web', file), 'utf8')
    const ext = path.extname(file).toLowerCase()
    return {
      statusCode: 200,
      headers: {
        'Content-Type': MIME[ext] || 'application/octet-stream; charset=utf-8',
        'Access-Control-Allow-Origin': '*',
        'Cache-Control': 'no-cache'
      },
      body
    }
  } catch (e) {
    return { statusCode: 500, headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: 'Read error: ' + e.message }
  }
}
