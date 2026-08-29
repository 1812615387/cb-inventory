// 云函数 sku：原料 CRUD（全走 admin SDK，客户端不再直连数据库）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const { action, id, data, keyword } = event
  try {
    if (action === 'list') {
      let w = {}
      if (keyword) {
        const re = db.RegExp({ regexp: keyword, options: 'i' })
        w = _.or([{ name: re }, { category: re }, { defaultSupplier: re }])
      }
      const res = await db.collection('cs_sku').where(w).orderBy('category', 'asc').limit(500).get()
      // 实时库存以 cs_batch 累加为准（与 getDashboard / checkAlert / stockOut 同源），
      // cs_sku 本身不存库存字段，故在此聚合后挂到每条记录上，供前端展示。
      const batches = (await db.collection('cs_batch').where({}).limit(1000).get()).data
      const qtyMap = {}
      const expiryMap = {}
      batches.forEach(b => {
        qtyMap[b.skuId] = (qtyMap[b.skuId] || 0) + (Number(b.quantity) || 0)
        if (b.expiryDate) {
          if (!expiryMap[b.skuId] || b.expiryDate < expiryMap[b.skuId]) expiryMap[b.skuId] = b.expiryDate
        }
      })
      const list = res.data.map(s => ({ ...s, quantity: qtyMap[s._id] || 0, earliestExpiry: expiryMap[s._id] || '' }))
      return { code: 0, list }
    }
    if (action === 'get') {
      const r = await db.collection('cs_sku').doc(id).get()
      return { code: 0, data: r.data }
    }
    if (action === 'save') {
      if (id) {
        await db.collection('cs_sku').doc(id).update({ data })
        return { code: 0, id }
      } else {
        const r = await db.collection('cs_sku').add({ data: { ...data, createdAt: db.serverDate() } })
        return { code: 0, id: r._id }
      }
    }
    if (action === 'removeImage') {
      // 删除原料图片：清理云存储旧文件 + 清空 image 字段
      if (!id) return { code: -1, message: '缺少原料ID' }
      const skuRes = await db.collection('cs_sku').doc(id).get()
      const sku = skuRes.data || {}
      const old = sku.image
      const upd = { image: '' }
      await db.collection('cs_sku').doc(id).update({ data: upd })
      if (old) {
        try { await cloud.deleteFile({ fileList: [old] }) } catch (e) {}
      }
      return { code: 0, id }
    }
    if (action === 'remove') {
      if (!id) return { code: -1, message: '缺少原料ID' }
      const skuRes = await db.collection('cs_sku').doc(id).get()
      const sku = skuRes.data || {}

      // 1) 清理库存批次
      const batchRes = await db.collection('cs_batch').where({ skuId: id }).limit(1000).get()
      for (const b of batchRes.data) {
        await db.collection('cs_batch').doc(b._id).remove()
      }

      // 2) 清理预警（低库存、临期等一切以该原料为引用的预警）
      const alertRes = await db.collection('cs_alert').where({ skuId: id }).limit(1000).get()
      for (const a of alertRes.data) {
        await db.collection('cs_alert').doc(a._id).remove()
      }

      // 3) 软删除出入库流水（保留审计轨迹但不再默认展示）
      const logRes = await db.collection('cs_stock_log').where({ skuId: id }).limit(1000).get()
      for (const l of logRes.data) {
        await db.collection('cs_stock_log').doc(l._id).update({
          data: { deleted: true, deletedAt: db.serverDate() }
        })
      }

      // 4) 清理配方中的引用
      const recipeRes = await db.collection('cs_recipe').where({}).limit(500).get()
      let recipesTouched = 0
      for (const r of recipeRes.data) {
        const items = r.items || []
        const hasRef = items.some(it => it.skuId === id)
        if (!hasRef) continue
        recipesTouched++
        const newItems = items.filter(it => it.skuId !== id)
        if (newItems.length === 0) {
          await db.collection('cs_recipe').doc(r._id).remove()
        } else {
          await db.collection('cs_recipe').doc(r._id).update({
            data: { items: newItems, updatedAt: db.serverDate() }
          })
        }
      }

      // 5) 清理采购建议草稿中该原料
      const purchaseRes = await db.collection('cs_purchase').where({
        status: 'draft',
        'items.skuId': id
      }).limit(100).get()
      let purchasesTouched = 0
      for (const p of purchaseRes.data) {
        purchasesTouched++
        const newItems = (p.items || []).filter(it => it.skuId !== id)
        if (newItems.length === 0) {
          await db.collection('cs_purchase').doc(p._id).remove()
        } else {
          const totalQty = newItems.reduce((s, it) => s + (Number(it.suggestQty) || 0), 0)
          const totalAmount = Math.round(newItems.reduce((s, it) => s + (Number(it.estAmount) || 0), 0) * 100) / 100
          await db.collection('cs_purchase').doc(p._id).update({
            data: {
              items: newItems,
              totalQty,
              totalAmount,
              updatedAt: db.serverDate()
            }
          })
        }
      }

      // 6) 删除原料本身
      await db.collection('cs_sku').doc(id).remove()

      // 7) 触发预警重算兜底
      try { await cloud.callFunction({ name: 'checkAlert' }) } catch (e) {}

      return {
        code: 0,
        removed: {
          skuName: sku.name || '',
          batches: batchRes.data.length,
          alerts: alertRes.data.length,
          logs: logRes.data.length,
          recipes: recipesTouched,
          purchases: purchasesTouched
        }
      }
    }
    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
