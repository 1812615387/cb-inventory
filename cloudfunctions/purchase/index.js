// 云函数 purchase：采购建议（安全库存 + 预测消耗）与采购单管理
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const $ = db.command.aggregate
const _ = db.command
const auth = require('./auth')

const DEFAULT_LEAD_DAYS = 7      // 补货周期（天）：下单到到货的提前量
const DEFAULT_FORECAST_DAYS = 30 // 预测消耗统计窗口（天）

// 当前有效库存：按 skuId 汇总批次数量（cs_batch 仅存有效批次，过期只作临期逻辑判断不删除）
async function getCurrentStock() {
  const res = await db.collection('cs_batch').aggregate()
    .group({ _id: '$skuId', qty: $.sum('$quantity') })
    .end()
  const map = {}
  ;(res.list || []).forEach(x => { map[x._id] = Number(x.qty) || 0 })
  return map
}

// 预测消耗：按 skuId 汇总最近 forecastDays 天的出库总量
async function getOutSum(forecastDays) {
  const since = new Date()
  since.setHours(0, 0, 0, 0)
  since.setDate(since.getDate() - forecastDays)
  const res = await db.collection('cs_stock_log')
    .where({ type: 'out' })
    .limit(2000)
    .get()
  const map = {}
  ;(res.data || []).forEach(x => {
    const t = x.time ? new Date(x.time.$date || x.time) : null
    if (t && t >= since) map[x.skuId] = (map[x.skuId] || 0) + (Number(x.quantity) || 0)
  })
  return map
}

// 读取补货周期 / 预测窗口（来自 settings，缺省取默认）
async function getPlanConf() {
  try {
    const res = await db.collection('cs_settings').limit(1).get()
    if (res.data.length) {
      const d = res.data[0]
      return {
        leadDays: Number(d.leadDays) > 0 ? Number(d.leadDays) : DEFAULT_LEAD_DAYS,
        forecastDays: Number(d.forecastDays) > 0 ? Number(d.forecastDays) : DEFAULT_FORECAST_DAYS
      }
    }
  } catch (e) {}
  return { leadDays: DEFAULT_LEAD_DAYS, forecastDays: DEFAULT_FORECAST_DAYS }
}

// 计算采购建议列表
async function buildSuggestions() {
  const { leadDays, forecastDays } = await getPlanConf()
  const [skuRes, stockMap, outMap] = await Promise.all([
    db.collection('cs_sku').limit(1000).get(),
    getCurrentStock(),
    getOutSum(forecastDays)
  ])
  const list = (skuRes.data || []).map(sku => {
    const currentQty = stockMap[sku._id] || 0
    const outSum = outMap[sku._id] || 0
    const avgDaily = Math.round((outSum / forecastDays) * 100) / 100
    const safetyStock = Number(sku.safetyStock) || 0
    const leadConsume = Math.round(avgDaily * leadDays * 100) / 100 // 补货周期内的预测消耗
    const suggestQty = Math.max(0, Math.ceil(safetyStock + leadConsume - currentQty))
    const estPrice = Number(sku.price) || 0
    return {
      skuId: sku._id,
      skuName: sku.name || '未命名原料',
      unit: sku.unit || '件',
      category: sku.category || '',
      currentQty,
      safetyStock,
      avgDaily,
      forecastDays,
      leadDays,
      leadConsume,
      suggestQty,
      supplier: sku.defaultSupplier || '',
      estPrice,
      estAmount: Math.round(suggestQty * estPrice * 100) / 100
    }
  })
  // 仅返回需要采购的（建议量 > 0），按建议量降序
  const need = list.filter(x => x.suggestQty > 0).sort((a, b) => b.suggestQty - a.suggestQty)
  return { list: need, conf: { leadDays, forecastDays } }
}

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const { action, id, data } = event
  try {
    if (action === 'suggest') {
      const { list, conf } = await buildSuggestions()
      const totalQty = list.reduce((s, x) => s + x.suggestQty, 0)
      const totalAmount = Math.round(list.reduce((s, x) => s + x.estAmount, 0) * 100) / 100
      return { code: 0, list, conf, totalQty, totalAmount }
    }

    if (action === 'summary') {
      const { list } = await buildSuggestions()
      const count = list.length
      const totalQty = list.reduce((s, x) => s + x.suggestQty, 0)
      const totalAmount = Math.round(list.reduce((s, x) => s + x.estAmount, 0) * 100) / 100
      return { code: 0, count, totalQty, totalAmount }
    }

    if (action === 'save') {
      // data.items: [{skuId, skuName, unit, currentQty, safetyStock, avgDaily, forecastDays, leadDays, suggestQty, supplier, estPrice}]
      const items = (data && data.items) || []
      if (!items.length) return { code: -1, message: '采购单为空' }
      const clean = items.map(it => ({
        skuId: it.skuId,
        skuName: it.skuName || '',
        unit: it.unit || '件',
        currentQty: Number(it.currentQty) || 0,
        safetyStock: Number(it.safetyStock) || 0,
        avgDaily: Number(it.avgDaily) || 0,
        forecastDays: Number(it.forecastDays) || 0,
        leadDays: Number(it.leadDays) || 0,
        suggestQty: Number(it.suggestQty) || 0,
        supplier: it.supplier || '',
        estPrice: Number(it.estPrice) || 0,
        estAmount: Math.round((Number(it.suggestQty) || 0) * (Number(it.estPrice) || 0) * 100) / 100
      }))
      const totalQty = clean.reduce((s, x) => s + x.suggestQty, 0)
      const totalAmount = Math.round(clean.reduce((s, x) => s + x.estAmount, 0) * 100) / 100
      try { await db.createCollection('cs_purchase') } catch (e) {}
      const r = await db.collection('cs_purchase').add({
        data: {
          items: clean,
          totalQty,
          totalAmount,
          status: 'draft',
          note: (data && data.note) || '',
          createdAt: db.serverDate()
        }
      })
      return { code: 0, id: r._id, totalQty, totalAmount }
    }

    if (action === 'list') {
      const res = await db.collection('cs_purchase')
        .orderBy('createdAt', 'desc')
        .limit(100)
        .get()
      return { code: 0, list: res.data || [] }
    }

    if (action === 'updateStatus') {
      if (!id) return { code: -1, message: '缺少采购单 id' }
      const status = (data && data.status) || 'done'
      const updateData = { status }
      if (data && data.expectedInDate) updateData.expectedInDate = data.expectedInDate
      await db.collection('cs_purchase').doc(id).update({ data: updateData })
      return { code: 0, id, status }
    }

    if (action === 'remove') {
      if (!id) return { code: -1, message: '缺少采购单 id' }
      await db.collection('cs_purchase').doc(id).remove()
      return { code: 0, id }
    }

    if (action === 'export') {
      let rowsData = []
      if (data && Array.isArray(data.items) && data.items.length) {
        // 导出用户勾选的项
        rowsData = data.items.map(it => ({
          skuName: it.skuName || '',
          unit: it.unit || '件',
          currentQty: Number(it.currentQty) || 0,
          safetyStock: Number(it.safetyStock) || 0,
          avgDaily: Number(it.avgDaily) || 0,
          suggestQty: Number(it.suggestQty) || 0,
          supplier: it.supplier || '',
          estPrice: Number(it.estPrice) || 0
        }))
      } else {
        const s = await buildSuggestions()
        rowsData = s.list
      }
      const xlsx = require('node-xlsx')
      const header = ['原料名称', '单位', '当前库存', '安全库存', '日均消耗', '建议采购量', '建议供应商', '预估单价(元)', '预估金额(元)']
      const rows = [header]
      rowsData.forEach(x => {
        const estAmount = Math.round((Number(x.suggestQty) || 0) * (Number(x.estPrice) || 0) * 100) / 100
        rows.push([x.skuName, x.unit, x.currentQty, x.safetyStock, x.avgDaily, x.suggestQty, x.supplier, x.estPrice, estAmount])
      })
      const buffer = xlsx.build([{ name: '采购建议', data: rows }])
      const cloudPath = `export/purchase_${Date.now()}.xlsx`
      const up = await cloud.uploadFile({ cloudPath, fileContent: buffer })
      return { code: 0, fileID: up.fileID }
    }

    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
