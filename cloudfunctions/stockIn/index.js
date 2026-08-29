// 云函数 stockIn：原料入库（写批次 + 流水 + 金额记账）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const {
    skuId, quantity, unitPrice = 0, batchNo = '',
    inDate, expiryDate = '', operator = '', store = '默认门店',
    source = '手动', image = ''
  } = event

  // 盘点：将某原料库存整体替换为盘点值（删除旧批次后写入新批次）
  if (event.action === 'inventory') {
    const q = Number(quantity)
    if (!skuId) return { code: -1, message: '请选择原料' }
    if (!(q >= 0)) return { code: -1, message: '盘点数量无效' }
    try {
      const skuRes = await db.collection('cs_sku').doc(skuId).get()
      const sku = skuRes.data
      if (!sku) return { code: -1, message: '原料不存在' }
      const old = await db.collection('cs_batch').where({ skuId }).limit(1000).get()
      let beforeQty = 0
      old.data.forEach(b => { beforeQty += (b.quantity || 0) })
      for (const b of old.data) {
        await db.collection('cs_batch').doc(b._id).remove()
      }
      if (q > 0) {
        await db.collection('cs_batch').add({
          data: {
            skuId, skuName: sku.name, category: sku.category, unit: sku.unit,
            batchNo: 'PD' + Date.now(), quantity: q,
            unitPrice: Number(sku.price || 0),
            inDate: '', expiryDate: '', store,
            createdAt: db.serverDate()
          }
        })
      }
      await db.collection('cs_stock_log').add({
        data: {
          type: 'in', skuId, skuName: sku.name, batchNo: 'PD' + Date.now(),
          quantity: q, unitPrice: 0, amount: 0,
          operator: operator || '店员', store,
          time: db.serverDate(), source: '盘点', status: 'normal',
          beforeQty,
          relatedRecipe: '', image: ''
        }
      })
      try { await cloud.callFunction({ name: 'checkAlert' }) } catch (e) {}
      return { code: 0, message: `盘点完成，库存已更新为 ${q}${sku.unit}` }
    } catch (e) { return { code: -1, message: e.message || '盘点失败' } }
  }

  if (!skuId) return { code: -1, message: '请选择原料' }
  const q = Number(quantity)
  const price = Number(unitPrice)
  if (!(q > 0)) return { code: -1, message: '入库数量必须大于 0' }

  try {
    const skuRes = await db.collection('cs_sku').doc(skuId).get()
    const sku = skuRes.data
    if (!sku) return { code: -1, message: '原料不存在' }

    const amount = Math.round(q * price * 100) / 100
    const no = batchNo || ('BN' + Date.now())

    // 1) 写批次（按 SKU + 批次号去重累加）
    const ex = await db.collection('cs_batch').where({ skuId, batchNo: no }).limit(1).get()
    if (ex.data.length) {
      await db.collection('cs_batch').doc(ex.data[0]._id).update({
        data: {
          quantity: _.inc(q),
          unitPrice: price,
          expiryDate: expiryDate || ex.data[0].expiryDate,
          inDate: inDate || ex.data[0].inDate
        }
      })
    } else {
      await db.collection('cs_batch').add({
        data: {
          skuId,
          skuName: sku.name,
          category: sku.category,
          unit: sku.unit,
          batchNo: no,
          quantity: q,
          unitPrice: price,
          inDate: inDate || '',
          expiryDate,
          store,
          createdAt: db.serverDate()
        }
      })
    }

    // 2) 写流水
    await db.collection('cs_stock_log').add({
      data: {
        type: 'in',
        skuId,
        skuName: sku.name,
        batchNo: no,
        quantity: q,
        unitPrice: price,
        amount,
        operator,
        store,
        time: db.serverDate(),
        source,
        status: 'normal',
        relatedRecipe: '',
        image
      }
    })

    // 3) 触发预警重算
    try { await cloud.callFunction({ name: 'checkAlert' }) } catch (e) {}

    return { code: 0, message: `入库成功，库存 +${q}${sku.unit}` }
  } catch (e) {
    return { code: -1, message: e.message || '入库失败' }
  }
}
