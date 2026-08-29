// getSubStatus：返回当前用户的剩余可发额度与是否需要重新授权（订阅管理-状态查询）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async () => {
  const ctx = cloud.getWXContext()
  const openid = ctx.OPENID
  if (!openid) return { code: -1, message: 'NOT_LOGGED_IN' }
  const u = await db.collection('cs_user').where({ openid }).limit(1).get()
  const pool = (u.data[0] && u.data[0].subs && u.data[0].subs.pool) || []
  return { code: 0, remaining: pool.length, needsReauth: pool.length === 0 }
}
