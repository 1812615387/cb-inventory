// 云函数 alerts：预警列表 / 标记处理
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const { action, type, id, note } = event
  const ctx = cloud.getWXContext()
  const operator = (event.userInfo && event.userInfo.nickName) || (ctx && ctx.OPENID) || '店员'
  try {
    if (action === 'list') {
      const w = {}
      if (type === 'resolved') {
        w.status = 'resolved'
      } else {
        w.status = _.in(['unread', 'viewed'])
        if (type === 'low') w.type = 'low_stock'
        else if (type === 'near') w.type = 'near_expiry'
      }
      const res = await db.collection('cs_alert').where(w).limit(500).get()

      // 防御性校验：过滤掉关联原料/批次已不存在的失效预警，并标记为已解决
      let list = res.data
      if (type === 'low') {
        const skuIds = [...new Set(list.map(a => a.refId).filter(Boolean))]
        const alive = {}
        if (skuIds.length) {
          const skuRes = await db.collection('cs_sku').where({ _id: _.in(skuIds) }).limit(1000).get()
          skuRes.data.forEach(s => { alive[s._id] = true })
        }
        const stale = []
        list = list.filter(a => {
          if (alive[a.refId]) return true
          stale.push(a._id)
          return false
        })
        for (const sid of stale) {
          await db.collection('cs_alert').doc(sid).update({ data: { status: 'resolved', resolvedAt: db.serverDate() } })
        }
      } else if (type === 'near') {
        const batchIds = [...new Set(list.map(a => a.refId).filter(Boolean))]
        const alive = {}
        if (batchIds.length) {
          const batchRes = await db.collection('cs_batch').where({ _id: _.in(batchIds) }).limit(1000).get()
          batchRes.data.forEach(b => { alive[b._id] = true })
        }
        const stale = []
        list = list.filter(a => {
          if (alive[a.refId]) return true
          stale.push(a._id)
          return false
        })
        for (const sid of stale) {
          await db.collection('cs_alert').doc(sid).update({ data: { status: 'resolved', resolvedAt: db.serverDate() } })
        }
      }

      // 低库存按缺口、临期按剩余天数排序；历史按处理时间倒序
      list = list.sort((a, b) => type === 'near'
        ? (a.daysLeft - b.daysLeft)
        : (b.gap - a.gap))
      if (type === 'resolved') list = list.sort((a, b) => (b.resolvedAt || 0) - (a.resolvedAt || 0))
      return { code: 0, list }
    }
    if (action === 'resolve') {
      if (!id) return { code: -1, message: '缺少预警ID' }
      const doc = await db.collection('cs_alert').doc(id).get().catch(() => null)
      if (!doc || !doc.data) return { code: -1, message: '预警不存在' }
      if (doc.data.status === 'resolved') return { code: 0, message: '已处理' }
      await db.collection('cs_alert').doc(id).update({
        data: { status: 'resolved', note: note || '', resolvedBy: operator, resolvedAt: db.serverDate() }
      })
      return { code: 0 }
    }
    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
