// 云函数 webLogin：Web 后台登录 / 退出 / 修改密码（账号存于 cs_admin，会话存于 cs_session）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const crypto = require('crypto')
const auth = require('./auth')

function hashPwd(pw) { return crypto.createHash('sha256').update('cs_' + pw).digest('hex') }

exports.main = async (event) => {
  const { action, username, password, token, oldPwd, newPwd } = event

  // 修改密码（需已登录）
  if (action === 'changePassword') {
    const g = await auth.guard(event)
    if (!g.ok) return { code: g.code, message: g.message }
    if (!oldPwd || !newPwd) return { code: -1, message: '请输入原密码和新密码' }
    if (String(newPwd).length < 6) return { code: -1, message: '新密码至少 6 位' }
    try {
      const list = await db.collection('cs_admin').where({ username: g.user }).limit(1).get()
      const admin = list.data[0]
      if (!admin || admin.passwordHash !== hashPwd(oldPwd)) {
        return { code: -1, message: '原密码错误' }
      }
      await db.collection('cs_admin').doc(admin._id).update({ data: { passwordHash: hashPwd(newPwd) } })
      // 改密后使该用户所有会话失效（含当前），需重新登录
      try {
        const sessions = await db.collection('cs_session').where({ user: g.user }).get()
        await Promise.all(sessions.data.map(s => db.collection('cs_session').doc(s._id).remove()))
      } catch (e) {}
      return { code: 0, message: '密码已修改，请重新登录' }
    } catch (e) { return { code: -1, message: e.message || '修改失败' } }
  }

  // 退出登录
  if (action === 'logout') {
    if (token) { try { await db.collection('cs_session').doc(token).remove() } catch (e) {} }
    return { code: 0, message: '已退出登录' }
  }

  // 登录
  if (!username || !password) return { code: -1, message: '请输入账号和密码' }
  try {
    const res = await db.collection('cs_admin').where({ username }).limit(1).get()
    const admin = res.data[0]
    if (!admin || admin.passwordHash !== hashPwd(password)) {
      return { code: -1, message: '账号或密码错误' }
    }
    const tk = crypto.randomBytes(18).toString('hex')
    await db.collection('cs_session').add({
      data: {
        _id: tk,
        user: username,
        expireAt: Date.now() + 7 * 24 * 3600 * 1000, // 7 天
        createdAt: db.serverDate()
      }
    })
    return { code: 0, token: tk, username, message: '登录成功' }
  } catch (e) {
    return { code: -1, message: e.message || '登录失败' }
  }
}
