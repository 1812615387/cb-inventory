// dispatchAlerts：定时把低库存预警通过订阅消息下发给已订阅用户（下发逻辑 + 触发规则）
//
// 合规要点（绕开“一次授权仅限单次发送”）：
//   1. 用户此前在「开启预警」按钮（用户手势）里一次性授权了 N 个同名模板 -> 池里有 N 条可发额度；
//   2. 本函数每触发一次，从某用户的池中原子消耗 1 个模板并发送 1 条；
//   3. 池空 -> 不下发，前端据此提示用户再次点击授权（仍由用户手势触发，不违规）；
//   4. 频控：每个 (预警,用户) 维度有冷却时间；每个用户每天有发送上限，避免骚扰。
//
// 触发规则来自 cs_settings（缺失则用默认值）：
//   alertPushEnabled 是否开启推送（默认开）
//   alertCooldownHours 同一预警对同一用户的冷却小时数（默认 24）
//   alertMaxPerDay 每用户每天最多发送条数（默认 5）
//   miniprogramState 下发环境 'formal' | 'trial'（开发版用 trial）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const _ = db.command

// 依据后台订阅模板字段构造下发内容（键名须与你在 MP 后台“我的模板”详情一致）
function buildSubData(a) {
  const name = (a.skuName || '商品').slice(0, 12)
  const now = new Date()
  const t = `${now.getMonth() + 1}月${now.getDate()}日 ${now.getHours()}:${String(now.getMinutes()).padStart(2, '0')}`
  return {
    subscribe: {
      thing1: { value: name },
      number2: { value: String(a.currentQty || 0) },
      thing3: { value: `${(a.safetyStock || 0)}${a.unit || ''}` },
      time4: { value: t },
      phrase5: { value: '低于安全库存' }
    },
    text: `【库存预警】${a.skuName} 当前库存 ${a.currentQty || 0}${a.unit || ''}，低于安全线 ${a.safetyStock || 0}${a.unit || ''}，请尽快补货。`
  }
}

async function loadRule() {
  const r = await db.collection('cs_settings').limit(1).get()
  const s = r.data[0] || {}
  return {
    enabled: s.alertPushEnabled !== false,
    cooldownHours: s.alertCooldownHours || 24,
    maxPerDay: s.alertMaxPerDay || 5,
    env: s.miniprogramState || 'formal'
  }
}

// 原子消耗用户池中的 1 个模板：返回 {ok,tpl} 或 {ok:false,reason}
async function consumeOne(uid, maxPerDay) {
  const tx = await db.startTransaction()
  try {
    const u = (await tx.collection('cs_user').doc(uid).get()).data
    const pool = (u.subs && u.subs.pool) || []
    const today = new Date().toDateString()
    const sentCount = (u.subs && u.subs.sentDate === today) ? (u.subs.sentCount || 0) : 0
    if (!pool.length) { await tx.commit(); return { ok: false, reason: 'EMPTY' } }
    if (sentCount >= maxPerDay) { await tx.commit(); return { ok: false, reason: 'DAILY' } }
    const [t, ...rest] = pool
    await tx.collection('cs_user').doc(uid).update({
      data: { 'subs.pool': rest, 'subs.sentCount': sentCount + 1, 'subs.sentDate': today }
    })
    await tx.commit()
    return { ok: true, tpl: t }
  } catch (e) { await tx.rollback(); throw e }
}

async function recordMsg(o) {
  const r = await db.collection('msg_log').add({
    data: {
      userId: o.userId, target: o.target, scheme: 'subscribe',
      templateId: o.templateId, title: o.title, content: o.content,
      status: 'pending', errMsg: '', retry: 0, createAt: Date.now(), sendAt: null
    }
  })
  return r._id
}
async function updateMsgStatus(id, status, errMsg = '') {
  return db.collection('msg_log').doc(id).update({
    data: { status, errMsg, sendAt: status === 'sent' ? Date.now() : null }
  })
}

exports.main = async () => {
  const rule = await loadRule()
  if (!rule.enabled) return { skipped: true }

  const cooldownMs = (rule.cooldownHours || 24) * 3600 * 1000
  const now = Date.now()

  const alerts = (await db.collection('cs_alert')
    .where({ type: 'low_stock', status: _.neq('resolved') }).limit(200).get()).data
  const users = (await db.collection('cs_user').limit(200).get()).data
  const subs = users.filter(u => (u.subs && u.subs.pool && u.subs.pool.length))

  let sent = 0, throttled = 0, noTpl = 0, fail = 0
  for (const a of alerts) {
    for (const u of subs) {
      const key = `${a._id}_${u._id}`
      const nl = await db.collection('cs_notify_log').doc(key).get().catch(() => ({ data: null }))
      const last = nl.data ? nl.data.lastSentAt : 0
      if (last && now - last < cooldownMs) { throttled++; continue }

      const c = await consumeOne(u._id, rule.maxPerDay)
      if (!c.ok) { if (c.reason === 'EMPTY') noTpl++; continue }

      const msg = buildSubData(a)
      const logId = await recordMsg({
        userId: u._id, target: u.openid, templateId: c.tpl,
        title: '库存预警', content: msg.text
      })
      try {
        await cloud.openapi.subscribeMessage.send({
          touser: u.openid,
          templateId: c.tpl,
          page: 'pages/alert/alert',
          miniprogramState: rule.env,
          data: msg.subscribe
        })
        await updateMsgStatus(logId, 'sent')
        await db.collection('cs_notify_log').doc(key).set({
          data: { alertId: a._id, userId: u._id, lastSentAt: now }
        })
        sent++
      } catch (e) {
        await updateMsgStatus(logId, 'failed', e.message)
        fail++
      }
    }
  }
  return { alerts: alerts.length, subscribers: subs.length, sent, throttled, noTpl, fail }
}
