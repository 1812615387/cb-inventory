// 云函数 checkAlert：重算全部预警（低库存 + 临期），幂等可重复执行
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 注意：checkAlert 仅由 stockIn/stockOut/initData 在云函数内部调用（server-to-server），
// 不带 OPENID 也不带 token，因此不加重登录守卫，避免内部调用被拦截。
exports.main = async (event) => {
  try {
    const settings = (await db.collection('cs_settings').limit(1).get()).data
    const nearExpiryDays = (settings[0] && settings[0].nearExpiryDays) || 7

    const skus = (await db.collection('cs_sku').where({}).limit(1000).get()).data
    const batches = (await db.collection('cs_batch').where({}).limit(1000).get()).data
    const active = _.in(['unread', 'viewed'])

    // 预取全部活跃预警（1 次查询），避免逐 SKU / 逐批次查询，显著降低重算延迟与读配额消耗
    const activeAlerts = (await db.collection('cs_alert').where({ status: active }).limit(1000).get()).data
    const lowMap = {}
    const nearMap = {}
    for (const a of activeAlerts) {
      if (a.type === 'low_stock') (lowMap[a.refId] = lowMap[a.refId] || []).push(a)
      else if (a.type === 'near_expiry') (nearMap[a.refId] = nearMap[a.refId] || []).push(a)
    }

    // 1) 低库存预警（按 SKU）
    for (const sku of skus) {
      const total = batches
        .filter(b => b.skuId === sku._id)
        .reduce((s, b) => s + (b.quantity || 0), 0)
      const existing = lowMap[sku._id] || []

      if (total <= (sku.safetyStock || 0)) {
        if (existing.length === 0) {
          await db.collection('cs_alert').add({
            data: {
              type: 'low_stock',
              refId: sku._id,
              skuId: sku._id,
              skuName: sku.name,
              unit: sku.unit || '',
              currentQty: total,
              safetyStock: sku.safetyStock || 0,
              gap: (sku.safetyStock || 0) - total,
              status: 'unread',
              note: '',
              createdAt: db.serverDate()
            }
          })
        } else {
          await db.collection('cs_alert').doc(existing[0]._id).update({
            data: { currentQty: total, gap: (sku.safetyStock || 0) - total, unit: sku.unit || '', status: 'unread' }
          })
        }
      } else {
        for (const a of existing) {
          await db.collection('cs_alert').doc(a._id).update({ data: { status: 'resolved' } })
        }
      }
    }

    // 2) 临期预警（按批次）
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    for (const b of batches) {
      const existing = nearMap[b._id] || []

      let daysLeft = -1
      if (b.expiryDate) {
        const exp = new Date(b.expiryDate)
        exp.setHours(0, 0, 0, 0)
        daysLeft = Math.round((exp - today) / 86400000)
      }

      if (b.expiryDate && daysLeft <= nearExpiryDays) {
        if (existing.length === 0) {
          await db.collection('cs_alert').add({
            data: {
              type: 'near_expiry',
              refId: b._id,
              batchId: b._id,
              skuId: b.skuId,
              skuName: b.skuName,
              batchNo: b.batchNo,
              daysLeft,
              expiryDate: b.expiryDate,
              quantity: b.quantity,
              unit: b.unit,
              status: 'unread',
              note: '',
              createdAt: db.serverDate()
            }
          })
        } else {
          await db.collection('cs_alert').doc(existing[0]._id).update({
            data: { daysLeft, quantity: b.quantity, status: 'unread' }
          })
        }
      } else {
        for (const a of existing) {
          await db.collection('cs_alert').doc(a._id).update({ data: { status: 'resolved' } })
        }
      }
    }

    // 3) 孤儿预警兜底：原料/批次已删除但预警仍活跃 => 标记已解决
    try {
      const aliveSkuIds = new Set(skus.map(s => s._id))
      const aliveBatchIds = new Set(batches.map(b => b._id))
      const orphanAlerts = (await db.collection('cs_alert').where({ status: active }).limit(1000).get()).data
      for (const a of orphanAlerts) {
        if (a.type === 'low_stock' && !aliveSkuIds.has(a.refId)) {
          await db.collection('cs_alert').doc(a._id).update({ data: { status: 'resolved', resolvedAt: db.serverDate() } })
        }
        if (a.type === 'near_expiry' && !aliveBatchIds.has(a.refId)) {
          await db.collection('cs_alert').doc(a._id).update({ data: { status: 'resolved', resolvedAt: db.serverDate() } })
        }
      }
    } catch (e) {}

    return { code: 0, message: '预警已更新' }
  } catch (e) {
    return { code: -1, message: e.message || '预警计算失败' }
  }
}
