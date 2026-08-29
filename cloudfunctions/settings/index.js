// 云函数 settings：门店设置 + 分类列表（单文档读写）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const auth = require('./auth')

const DEFAULT_SKU_CATS = ['咖啡豆', '牛奶', '糖浆', '包材', '其他']
const DEFAULT_RECIPE_CATS = ['咖啡', '茶饮', '甜点', '其他']
const DEFAULT_SUPPLIERS = ['淘宝丨红琪', '线下丨志达']
const DELETABLE_ROLES = ['owner', 'admin']

// 企业微信群机器人 webhook：在企微群「添加群机器人」后复制 Webhook 地址填入此处。
// 留空则只写库、不推送（不影响反馈提交）。
const FEEDBACK_WEBHOOK = ''

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const { action, id, data } = event
  try {
    if (action === 'get') {
      const res = await db.collection('cs_settings').limit(1).get()
      if (res.data.length) {
        const d = res.data[0]
        if (!d.skuCategories) d.skuCategories = DEFAULT_SKU_CATS
        if (!d.recipeCategories) d.recipeCategories = DEFAULT_RECIPE_CATS
        if (!d.supplierList) d.supplierList = DEFAULT_SUPPLIERS
        return { code: 0, id: d._id, data: d }
      }
      return {
        code: 0,
        id: '',
        data: {
          nearExpiryDays: 7,
          storeName: '默认门店',
          skuCategories: DEFAULT_SKU_CATS,
          recipeCategories: DEFAULT_RECIPE_CATS,
          supplierList: DEFAULT_SUPPLIERS
        }
      }
    }
    if (action === 'listSuppliers') {
      const res = await db.collection('cs_settings').limit(1).get()
      const suppliers = (res.data.length && res.data[0].supplierList) ? res.data[0].supplierList : DEFAULT_SUPPLIERS
      return { code: 0, id: res.data.length ? res.data[0]._id : '', suppliers }
    }
    if (action === 'removeSuppliers') {
      const { ids, confirm } = event
      if (!Array.isArray(ids) || !ids.length) return { code: -1, message: '未选择供货商' }
      // 权限校验：仅 owner/admin 可删除
      const ctx = cloud.getWXContext()
      const openid = ctx.OPENID
      const userRes = await db.collection('cs_user').where({ openid }).limit(1).get()
      const role = (userRes.data.length && userRes.data[0].role) || 'admin'
      if (!DELETABLE_ROLES.includes(role)) return { code: 403, message: '无删除权限' }
      const res = await db.collection('cs_settings').limit(1).get()
      if (!res.data.length) return { code: 0, removed: 0 }
      const doc = res.data[0]
      const list = doc.supplierList || DEFAULT_SUPPLIERS
      const targets = list.filter((_, idx) => ids.includes(String(idx)))
      if (!targets.length) return { code: 0, removed: 0 }
      // 审查关联原料
      const linked = (await db.collection('cs_sku').where({
        defaultSupplier: _.in(targets)
      }).limit(500).get()).data
      if (linked.length && !confirm) {
        return {
          code: 1,
          message: `有 ${linked.length} 个原料关联了该供货商，需解除关联后才能删除`,
          linkedCount: linked.length,
          linkedNames: linked.map(s => s.name || '未命名').slice(0, 20)
        }
      }
      // 确认后解除关联
      if (linked.length) {
        const batch = linked.map(s => ({
          method: 'update',
          collection: 'cs_sku',
          docid: s._id,
          data: { defaultSupplier: '', updatedAt: db.serverDate() }
        }))
        // 云开发限制：一次批量最多 100 条；500 以内可直接分批次
        for (let i = 0; i < batch.length; i += 50) {
          await Promise.all(batch.slice(i, i + 50).map(item =>
            db.collection(item.collection).doc(item.docid).update({ data: item.data })
          ))
        }
      }
      const remain = list.filter((_, idx) => !ids.includes(String(idx)))
      await db.collection('cs_settings').doc(doc._id).update({
        data: { supplierList: remain, updatedAt: db.serverDate() }
      })
      return { code: 0, removed: list.length - remain.length, suppliers: remain }
    }
    if (action === 'save') {
      if (id) {
        await db.collection('cs_settings').doc(id).update({ data })
        return { code: 0, id }
      }
      // id 为空：先查已有设置文档，存在则更新，避免多页并发建出多份设置导致数据不一致
      const exist = await db.collection('cs_settings').limit(1).get()
      if (exist.data.length) {
        id = exist.data[0]._id
        await db.collection('cs_settings').doc(id).update({ data })
      } else {
        const r = await db.collection('cs_settings').add({ data: { ...data, updatedAt: db.serverDate() } })
        id = r._id
      }
      return { code: 0, id }
    }
    if (action === 'feedback') {
      const { content } = data || {}
      if (!content || !content.trim()) return { code: -1, message: '反馈内容不能为空' }
      let rec
      try {
        rec = await db.collection('cs_feedback').add({
          data: {
            content: content.trim(),
            openid: g.openid,
            createdAt: db.serverDate()
          }
        })
      } catch (dbErr) {
        // 集合不存在（-502005 / COLLECTION_NOT_EXIST）时给出友好提示
        const msg = (dbErr && dbErr.message) || ''
        const errCode = (dbErr && dbErr.errCode) || ''
        if (msg.includes('cs_feedback') || msg.includes('COLLECTION_NOT_EXIST') || errCode === -502005) {
          console.error('[feedback] cs_feedback 集合不存在，请前往云开发控制台创建')
          return { code: -1, message: '反馈提交失败：后台数据表未初始化，请联系管理员创建 cs_feedback 集合' }
        }
        throw dbErr
      }
      // 推送到企业微信群机器人（可选，webhook 为空则跳过）
      if (FEEDBACK_WEBHOOK) {
        try {
          await fetch(FEEDBACK_WEBHOOK, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              msgtype: 'markdown',
              markdown: {
                content: `**新的用户反馈**\n> 用户：${g.openid}\n> 内容：${content.trim()}`
              }
            })
          })
        } catch (pushErr) {
          console.error('反馈推送失败（不影响提交）：', pushErr.message)
        }
      }
      return { code: 0, id: rec._id }
    }
    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
