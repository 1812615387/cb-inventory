// alertScan：定时库存扫描（调度机制）
// 直接复用现有 checkAlert 云函数重算低库存/临期预警，写入 cs_alert。
// 由定时器触发，无需人工干预。
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

exports.main = async () => {
  const r = await cloud.callFunction({ name: 'checkAlert', data: {} })
  return r.result
}
