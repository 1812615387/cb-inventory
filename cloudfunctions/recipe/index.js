// 云函数 recipe：配方 CRUD
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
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
        w = db.command.or([{ productName: re }, { category: re }])
      }
      const res = await db.collection('cs_recipe').where(w).orderBy('category', 'asc').limit(500).get()
      return { code: 0, list: res.data }
    }
    if (action === 'get') {
      const r = await db.collection('cs_recipe').doc(id).get()
      return { code: 0, data: r.data }
    }
    if (action === 'save') {
      if (id) {
        await db.collection('cs_recipe').doc(id).update({ data })
      } else {
        await db.collection('cs_recipe').add({ data: { ...data, createdAt: db.serverDate() } })
      }
      return { code: 0 }
    }
    if (action === 'remove') {
      await db.collection('cs_recipe').doc(id).remove()
      return { code: 0 }
    }
    if (action === 'removeImage') {
      if (!id) return { code: -1, message: '缺少配方ID' }
      const r = await db.collection('cs_recipe').doc(id).get()
      const recipe = r.data || {}
      const old = recipe.image
      await db.collection('cs_recipe').doc(id).update({ data: { image: '' } })
      if (old) {
        try { await cloud.deleteFile({ fileList: [old] }) } catch (e) {}
      }
      return { code: 0, id }
    }
    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
