// bindSubscribe：把用户在小程序里授权的订阅模板并入可用池（订阅管理模块）
// 前端在用户点击时调用 wx.requestSubscribeMessage({ tmplIds:[T1..TN] })，
// 再把用户接受的模板 id 列表传给本函数，存进 cs_user.subs.pool。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.main = async (event) => {
  const ctx = cloud.getWXContext()
  const openid = ctx.OPENID
  if (!openid) return { code: -1, message: 'NOT_LOGGED_IN' }

  // 确保用户文档存在
  let u = await db.collection('cs_user').where({ openid }).limit(1).get()
  let uid
  if (u.data.length) {
    uid = u.data[0]._id
  } else {
    const r = await db.collection('cs_user').add({
      data: { openid, nickname: '', avatar: '', status: 'active', subs: { pool: [] } }
    })
    uid = r._id
  }

  const ids = (event.tmplIds || []).filter(Boolean)
  if (!ids.length) {
    const pool = (u.data[0] && u.data[0].subs && u.data[0].subs.pool) || []
    return { code: 0, remaining: pool.length }
  }

  const user = (await db.collection('cs_user').doc(uid).get()).data
  const cur = (user.subs && user.subs.pool) || []
  const merged = Array.from(new Set([...cur, ...ids]))
  await db.collection('cs_user').doc(uid).update({
    data: { 'subs.pool': merged, 'subs.grantedAt': Date.now() }
  })
  return { code: 0, remaining: merged.length }
}
