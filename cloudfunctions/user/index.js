// 云函数 user：小程序用户资料（头像/昵称）存取，按 OPENID 关联
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const auth = require('./auth')

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  const ctx = cloud.getWXContext()
  const openid = ctx.OPENID
  const { action, avatar, nickname } = event
  try {
    if (action === 'save') {
      const exist = await db.collection('cs_user').where({ openid }).limit(1).get()
      const base = {
        openid,
        avatar: avatar || '',
        nickname: nickname || '',
        updatedAt: db.serverDate()
      }
      if (exist.data.length) {
        // 保留已有角色；历史用户若无角色则默认 admin，避免已有权限回退
        const role = exist.data[0].role || 'admin'
        await db.collection('cs_user').doc(exist.data[0]._id).update({ data: { ...base, role } })
        return { code: 0, role }
      }
      await db.collection('cs_user').add({ data: { ...base, role: 'admin' } })
      return { code: 0, role: 'admin' }
    }
    if (action === 'get') {
      const r = await db.collection('cs_user').where({ openid }).limit(1).get()
      const user = r.data.length ? r.data[0] : null
      if (user && !user.role) user.role = 'admin'
      return { code: 0, data: user }
    }
    return { code: -1, message: '未知操作' }
  } catch (e) {
    return { code: -1, message: e.message || '操作失败' }
  }
}
