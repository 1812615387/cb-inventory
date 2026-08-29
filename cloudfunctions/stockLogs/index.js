// 云函数 stockLogs：出入库流水查询 + 实时库存快照（供 Web 后台使用）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const {
    action, type, status, skuKeyword, operator,
    start, end, page = 1, pageSize = 20
  } = event
  try {
    if (action === 'list') {
      const w = { deleted: _.neq(true) }
      if (type) w.type = type
      if (status) w.status = status
      if (skuKeyword) w.skuName = db.RegExp({ regexp: skuKeyword, options: 'i' })
      if (operator) w.operator = db.RegExp({ regexp: operator, options: 'i' })
      const timeConds = []
      if (start) timeConds.push(_.gte(new Date(start)))
      if (end) timeConds.push(_.lte(new Date(end + ' 23:59:59')))
      if (timeConds.length) w.time = _.and(timeConds)

      const countRes = await db.collection('cs_stock_log').where(w).count()
      const res = await db.collection('cs_stock_log').where(w)
        .orderBy('time', 'desc')
        .skip((Number(page) - 1) * Number(pageSize))
        .limit(Number(pageSize))
        .get()
      return { code: 0, list: res.data, total: countRes.total }
    }

    if (action === 'snapshot') {
      const skus = (await db.collection('cs_sku').where({}).limit(1000).get()).data
      const batches = (await db.collection('cs_batch').where({}).limit(1000).get()).data
      const meta = {}
      skus.forEach(s => {
        meta[s._id] = {
          name: s.name, unit: s.unit,
          safetyStock: s.safetyStock || 0, category: s.category
        }
      })
      const snap = {}
      batches.forEach(b => {
        if (!snap[b.skuId]) {
          const m = meta[b.skuId] || {}
          snap[b.skuId] = {
            skuId: b.skuId,
            name: m.name || b.skuName,
            unit: b.unit,
            category: m.category || '',
            safetyStock: m.safetyStock || 0,
            qty: 0, value: 0
          }
        }
        snap[b.skuId].qty += b.quantity || 0
        snap[b.skuId].value += (b.quantity || 0) * (b.unitPrice || 0)
      })
      const list = Object.values(snap).map(s => ({
        ...s, value: Math.round(s.value * 100) / 100
      }))
      return { code: 0, list }
    }

    if (action === 'undo') {
      const id = event.id
      if (!id) return { code: -1, message: '缺少记录ID' }
      const logRes = await db.collection('cs_stock_log').doc(id).get()
      const l = logRes.data
      if (!l) return { code: -1, message: '记录不存在' }
      if (l.status === 'undone') return { code: -1, message: '该记录已撤销' }
      const q = Number(l.quantity)
      const skuId = l.skuId
      if (l.type === 'in') {
        if (l.source === '盘点') {
          // 撤销盘点 = 将库存整体恢复为盘点前快照（beforeQty），避免被置零或错误扣减
          const beforeQty = Number(l.beforeQty) || 0
          const old = await db.collection('cs_batch').where({ skuId }).limit(1000).get()
          for (const b of old.data) {
            await db.collection('cs_batch').doc(b._id).remove()
          }
          if (beforeQty > 0) {
            const skuRes = await db.collection('cs_sku').doc(skuId).get()
            const sku = skuRes.data || {}
            await db.collection('cs_batch').add({
              data: {
                skuId, skuName: sku.name || l.skuName, category: sku.category || '',
                unit: l.unit || sku.unit || '件', batchNo: 'RB' + Date.now(), quantity: beforeQty,
                unitPrice: Number(sku.price || 0), inDate: '', expiryDate: '', store: l.store || '默认门店',
                createdAt: db.serverDate()
              }
            })
          }
        } else {
          // 撤销普通入库 = 从库存扣回该数量（FEFO）
          const batches = (await db.collection('cs_batch')
            .where({ skuId, quantity: _.gt(0) })
            .orderBy('expiryDate', 'asc').limit(1000).get()).data
          const total = batches.reduce((s, b) => s + (b.quantity || 0), 0)
          if (total < q) return { code: -1, message: `当前库存仅 ${total}，不足以撤销该入库` }
          let remain = q
          for (const b of batches) {
            if (remain <= 0) break
            const take = Math.min(b.quantity, remain)
            await db.collection('cs_batch').doc(b._id).update({ data: { quantity: _.inc(-take) } })
            remain -= take
          }
        }
      } else {
        // 撤销出库 = 把数量加回库存
        const skuRes = await db.collection('cs_sku').doc(skuId).get()
        const sku = skuRes.data || {}
        await db.collection('cs_batch').add({
          data: {
            skuId, skuName: l.skuName, category: sku.category || '',
            unit: l.unit || '件', batchNo: 'UN' + Date.now(), quantity: q,
            unitPrice: 0, inDate: '', expiryDate: '', store: l.store || '默认门店',
            createdAt: db.serverDate()
          }
        })
      }
      await db.collection('cs_stock_log').doc(id).update({ data: { status: 'undone' } })
      try { await cloud.callFunction({ name: 'checkAlert' }) } catch (e) {}
      return { code: 0, message: '已撤销' }
    }

    if (action === 'clear') {
      const conds = []
      if (event.start) conds.push(_.gte(new Date(event.start)))
      if (event.end) conds.push(_.lte(new Date(event.end + ' 23:59:59')))
      const w = conds.length ? { time: _.and(conds) } : {}
      let removed = 0
      while (true) {
        const res = await db.collection('cs_stock_log').where(w).limit(100).get()
        if (!res.data.length) break
        for (const d of res.data) {
          await db.collection('cs_stock_log').doc(d._id).remove()
          removed++
        }
        if (res.data.length < 100) break
      }
      return { code: 0, removed }
    }

    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
