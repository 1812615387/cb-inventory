// 云函数 initData：首次使用初始化示例数据（设置、SKU、配方）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const auth = require('./auth')
const crypto = require('crypto')

function hashPwd(pw) { return crypto.createHash('sha256').update('cs_' + pw).digest('hex') }

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }
  try {
    // 门店设置
    const setCount = (await db.collection('cs_settings').count()).total
    if (setCount === 0) {
      await db.collection('cs_settings').add({
        data: {
          nearExpiryDays: 7,
          storeName: '熊谷缘咖啡',
          skuCategories: ['咖啡豆', '牛奶', '糖浆', '包材', '其他'],
          recipeCategories: ['咖啡', '茶饮', '甜点', '其他'],
          updatedAt: db.serverDate()
        }
      })
    }

    // 默认管理员（Web 后台登录用；请登录后及时修改密码）
    const adminCount = (await db.collection('cs_admin').count()).total
    if (adminCount === 0) {
      await db.collection('cs_admin').add({
        data: { username: 'admin', passwordHash: hashPwd('Admin@123'), role: 'admin', createdAt: db.serverDate() }
      })
    }

    // 示例 SKU（含单价，用于配方成本估算）
    const sampleSkus = [
      { name: '意式拼配咖啡豆', category: '咖啡豆', unit: 'g', safetyStock: 2000, defaultSupplier: '云南庄园', price: 0.08 },
      { name: '鲜牛奶', category: '牛奶', unit: 'ml', safetyStock: 5000, defaultSupplier: '本地乳业', price: 0.02 },
      { name: '香草糖浆', category: '糖浆', unit: 'ml', safetyStock: 1000, defaultSupplier: 'Monin', price: 0.05 },
      { name: '焦糖酱', category: '其他', unit: 'g', safetyStock: 500, defaultSupplier: '本地', price: 0.05 },
      { name: '纸杯 12oz', category: '包材', unit: '个', safetyStock: 300, defaultSupplier: '包装厂', price: 0.30 }
    ]
    for (const s of sampleSkus) {
      const ex = await db.collection('cs_sku').where({ name: s.name }).count()
      if (ex.total === 0) {
        await db.collection('cs_sku').add({ data: { ...s, createdAt: db.serverDate() } })
      }
    }

    // 示例配方：焦糖玛奇朵
    const skus = (await db.collection('cs_sku').where({}).limit(100).get()).data
    const find = n => skus.find(s => s.name === n)
    const bean = find('意式拼配咖啡豆')
    const milk = find('鲜牛奶')
    const caramel = find('焦糖酱')
    const rEx = await db.collection('cs_recipe').where({ productName: '焦糖玛奇朵' }).count()
    if (rEx.total === 0 && bean && milk) {
      const items = [
        { skuId: bean._id, skuName: bean.name, amount: 18, unit: bean.unit },
        { skuId: milk._id, skuName: milk.name, amount: 150, unit: milk.unit }
      ]
      if (caramel) items.push({ skuId: caramel._id, skuName: caramel.name, amount: 10, unit: caramel.unit })
      const cost = Math.round(items.reduce((s, i) => s + i.amount * (find(i.skuName).price || 0), 0) * 100) / 100
      await db.collection('cs_recipe').add({
        data: { productName: '焦糖玛奇朵', category: '咖啡', items, cost, createdAt: db.serverDate() }
      })
    }

    // 重算预警
    await cloud.callFunction({ name: 'checkAlert' })

    return { code: 0, message: '示例数据初始化完成' }
  } catch (e) {
    return { code: -1, message: e.message || '初始化失败' }
  }
}
