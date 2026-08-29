// 云函数 getDashboard：计算首页看板数据
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  try {
    // 库存总额 = Σ(批次数量 × 单价)
    const batches = (await db.collection('cs_batch').where({}).limit(1000).get()).data
    let totalValue = 0
    batches.forEach(b => { totalValue += (b.quantity || 0) * (b.unitPrice || 0) })
    totalValue = Math.round(totalValue * 100) / 100

    const skuCount = (await db.collection('cs_sku').count()).total

    // 今日出入库
    const start = new Date()
    start.setHours(0, 0, 0, 0)
    const logs = (await db.collection('cs_stock_log').where({ time: _.gte(start) }).limit(1000).get()).data
    const todayIn = { count: 0, amount: 0 }
    const todayOut = { count: 0, amount: 0 }
    logs.forEach(l => {
      if (l.type === 'in') { todayIn.count++; todayIn.amount += l.amount || 0 }
      else { todayOut.count++; todayOut.amount += l.amount || 0 }
    })
    todayIn.amount = Math.round(todayIn.amount * 100) / 100
    todayOut.amount = Math.round(todayOut.amount * 100) / 100

    // 预警统计
    const active = _.in(['unread', 'viewed'])
    const pendingAlerts = (await db.collection('cs_alert').where({ status: active }).count()).total
    const lowStock = (await db.collection('cs_alert').where({ type: 'low_stock', status: active }).count()).total
    const nearExpiry = (await db.collection('cs_alert').where({ type: 'near_expiry', status: active }).count()).total

    // 门店名
    const settings = (await db.collection('cs_settings').limit(1).get()).data
    const storeName = (settings[0] && settings[0].storeName) || '默认门店'

    return {
      code: 0,
      totalValue,
      skuCount,
      todayIn,
      todayOut,
      pendingAlerts,
      lowStock,
      nearExpiry,
      storeName
    }
  } catch (e) {
    return { code: -1, message: e.message || '计算失败' }
  }
}
