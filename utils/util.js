// utils/util.js 通用工具函数

function formatDate(d) {
  const date = d instanceof Date ? d : new Date(d)
  const y = date.getFullYear()
  const m = ('0' + (date.getMonth() + 1)).slice(-2)
  const day = ('0' + date.getDate()).slice(-2)
  return `${y}-${m}-${day}`
}

function formatDateTime(d) {
  const date = d instanceof Date ? d : new Date(d)
  const h = ('0' + date.getHours()).slice(-2)
  const min = ('0' + date.getMinutes()).slice(-2)
  return `${formatDate(date)} ${h}:${min}`
}

// 计算两个日期相差天数（b - a），按天取整
function daysBetween(a, b) {
  const x = new Date(a)
  const y = new Date(b)
  x.setHours(0, 0, 0, 0)
  y.setHours(0, 0, 0, 0)
  return Math.round((y - x) / 86400000)
}

// 金额格式化，保留两位小数
function money(n) {
  const v = Number(n) || 0
  return (Math.round(v * 100) / 100).toFixed(2)
}

module.exports = {
  formatDate,
  formatDateTime,
  daysBetween,
  money
}
