// 云函数 stockOut：出库（FEFO 先到期先出，跨批次扣减 + 流水）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const { skuId, quantity, operator, store, relatedRecipe, source } = event
  if (!skuId) return { code: -1, message: '请选择原料' }
  const q = Number(quantity)
  if (!(q > 0)) return { code: -1, message: '出库数量必须大于 0' }

  try {
    const skuRes = await db.collection('cs_sku').doc(skuId).get()
    const sku = skuRes.data
    if (!sku) return { code: -1, message: '原料不存在' }

    // 取该 SKU 可用批次，按到期日升序（FEFO）
    const batches = (await db.collection('cs_batch')
      .where({ skuId, quantity: _.gt(0) })
      .orderBy('expiryDate', 'asc')
      .limit(1000)
      .get()).data

    const totalAvail = batches.reduce((s, b) => s + (b.quantity || 0), 0)
    if (totalAvail < q) {
      return { code: -1, message: `当前可用 ${totalAvail}${sku.unit}，不足 ${q}${sku.unit}` }
    }

    // 跨批次扣减
    let remain = q
    let deductedAmount = 0
    let firstBatchNo = ''
    for (const b of batches) {
      if (remain <= 0) break
      const take = Math.min(b.quantity, remain)
      await db.collection('cs_batch').doc(b._id).update({
        data: { quantity: _.inc(-take) }
      })
      remain -= take
      deductedAmount += take * (b.unitPrice || 0)
      if (!firstBatchNo) firstBatchNo = b.batchNo
    }
    deductedAmount = Math.round(deductedAmount * 100) / 100

    await db.collection('cs_stock_log').add({
      data: {
        type: 'out',
        skuId,
        skuName: sku.name,
        batchNo: firstBatchNo,
        quantity: q,
        unitPrice: 0,
        amount: deductedAmount,
        operator: operator || '',
        store: store || '默认门店',
        time: db.serverDate(),
        source: source || '手动',
        status: 'normal',
        relatedRecipe: relatedRecipe || '',
        image: ''
      }
    })

    return { code: 0, message: `出库成功，库存 -${q}${sku.unit}` }
  } catch (e) {
    return { code: -1, message: e.message || '出库失败' }
  }
}
