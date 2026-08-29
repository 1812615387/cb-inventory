// 登录鉴权守卫：小程序(带 OPENID)直接放行并解析用户空间；Web 需携带有效 token
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()

exports.guard = async (event) => {
  const ctx = cloud.getWXContext()
  if (ctx && ctx.OPENID) {
    // 小程序调用：解析用户身份与所属空间，供业务云函数做数据隔离
    try {
      const r = await db.collection('cs_user').where({ openid: ctx.OPENID }).limit(1).get()
      const user = r.data.length ? r.data[0] : null
      return { ok: true, mini: true, openid: ctx.OPENID, user, spaceId: user ? user.spaceId : '' }
    } catch (e) {
      return { ok: true, mini: true, openid: ctx.OPENID, user: null, spaceId: '' }
    }
  }
  const token = (event && event.token) || (event && event.data && event.data.token)
  if (!token) return { ok: false, code: 401, message: '未登录，请先登录' }
  try {
    const doc = await db.collection('cs_session').doc(token).get()
    if (!doc.data) return { ok: false, code: 401, message: '登录已失效，请重新登录' }
    if (doc.data.expireAt && doc.data.expireAt < Date.now()) {
      return { ok: false, code: 401, message: '登录已过期，请重新登录' }
    }
    const user = doc.data.user || {}
    return { ok: true, user, spaceId: user.spaceId || '', openid: user.openid || '' }
  } catch (e) {
    return { ok: false, code: 401, message: '登录已失效，请重新登录' }
  }
}
