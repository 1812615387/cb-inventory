// 云函数 batchParse：采购单据解析（Excel/CSV 自动解析；图片走腾讯云 OCR）
const cloud = require('wx-server-sdk')
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })
const db = cloud.database()
const XLSX = require('xlsx')
const auth = require('./auth')

// OCR 凭据：在云函数「环境变量」中配置（控制台 → 批量解析函数 → 配置 → 环境变量）
const SECRET_ID = process.env.TENCENT_OCR_SECRET_ID || ''
const SECRET_KEY = process.env.TENCENT_OCR_SECRET_KEY || ''
// 智能结构化模板 ID（在腾讯云 OCR 控制台创建「采购单」模板后获取）。
// 配置了此 ID 即走「智能结构化（按模板）」识别，准确率更高；未配置则降级为通用 OCR + 启发式。
const TEMPLATE_ID = process.env.TENCENT_OCR_TEMPLATE_ID || ''

// 按中文表头别名取值
function headerVal(row, aliases) {
  const keys = Object.keys(row)
  for (const a of aliases) {
    const k = keys.find(k => (k || '').toString().trim().includes(a))
    if (k !== undefined && row[k] !== '' && row[k] !== null && row[k] !== undefined) return row[k]
  }
  return ''
}

// Excel 序列号 / 字符串 → YYYY-MM-DD
function excelDateToStr(v) {
  if (v === '' || v == null) return ''
  if (typeof v === 'number') {
    if (v > 20000) {
      const d = new Date((v - 25569) * 86400 * 1000)
      const y = d.getFullYear()
      const m = ('0' + (d.getMonth() + 1)).slice(-2)
      const day = ('0' + d.getDate()).slice(-2)
      return `${y}-${m}-${day}`
    }
    return String(v)
  }
  return String(v).trim()
}

// 在对象字段中取别名值（用于智能结构化 / Excel 字段匹配）
function pick(m, aliases) {
  for (const a of aliases) {
    const k = Object.keys(m || {}).find(k => (k || '').includes(a))
    if (k !== undefined && m[k] !== '' && m[k] != null && m[k] !== undefined) return m[k]
  }
  return ''
}

// 通用印刷体 OCR：启发式匹配已知原料 + 相邻数字
function parseOcr(texts, skus) {
  const rows = []
  for (const s of skus) {
    const idx = texts.findIndex(t => t && t.includes(s.name))
    if (idx < 0) continue
    const window = texts.slice(idx, idx + 2).join(' ')
    const nums = (window.match(/\d+(?:\.\d+)?/g) || []).map(Number)
    const quantity = nums[0] || 0
    const unitPrice = nums[1] || 0
    rows.push({
      skuId: s._id, skuName: s.name, quantity,
      unitPrice: Math.round(unitPrice * 100) / 100,
      batchNo: '', inDate: '', expiryDate: '',
      valid: quantity > 0,
      reason: quantity > 0 ? '' : '未识别到数量',
      raw: texts[idx]
    })
  }
  return rows
}

// 智能结构化识别：优先按模板，返回结构化字段（表格按行聚合）
async function ocrRecognize(buffer) {
  const OcrClient = require('tencentcloud-sdk-nodejs-ocr').ocr.v20181119.Client
  const client = new OcrClient({
    credential: { secretId: SECRET_ID, secretKey: SECRET_KEY },
    region: 'ap-guangzhou',
    profile: { httpProfile: { endpoint: 'ocr.tencentcloudapi.com' } }
  })
  if (TEMPLATE_ID) {
    // 智能结构化（按模板）：准确率最高
    const resp = await client.SmartStructuralOCR({ ImageBase64: buffer.toString('base64'), TemplateId: TEMPLATE_ID })
    return { mode: 'smart', infos: flattenStructured(resp) }
  }
  // 降级：通用印刷体 OCR
  const resp = await client.GeneralBasicOCR({ ImageBase64: buffer.toString('base64') })
  return { mode: 'basic', texts: (resp.TextDetections || []).map(t => t.DetectedText) }
}

// 将智能结构化返回展平为 [{Name, Value, RowIndex, ColIndex}] 列表
function flattenStructured(resp) {
  const infos = []
  if (resp.TableRecognizeInfos && resp.TableRecognizeInfos.length) {
    for (const tbl of resp.TableRecognizeInfos) {
      const body = tbl.Body || tbl.RecognizeInfos || []
      for (const c of body) infos.push(c)
    }
  } else if (resp.RecognizeInfos && resp.RecognizeInfos.length) {
    for (const c of resp.RecognizeInfos) infos.push({ Name: c.Name, Value: c.Value })
  }
  return infos
}

// 按 RowIndex 聚合成「一行记录」，再按字段别名匹配原料
function parseSmart(infos, skus) {
  const groups = {}
  for (const it of infos) {
    const ri = (typeof it.RowIndex === 'number') ? it.RowIndex : 0
    ;(groups[ri] = groups[ri] || []).push(it)
  }
  const rows = []
  Object.keys(groups).sort((a, b) => Number(a) - Number(b)).forEach(ri => {
    const m = {}
    groups[ri].forEach(it => { m[(it.Name || '').trim()] = it.Value })
    const skuName = String(pick(m, ['品名', '名称', '原料', '商品', '货物']) || '').trim()
    if (!skuName) return // 跳过空白行
    const quantity = Number(pick(m, ['数量', '入库数量', '收货数量', '采购数量']) || 0)
    const unitPrice0 = Number(pick(m, ['单价', '价格', '单价(元)']) || 0)
    const amount = Number(pick(m, ['金额', '小计', '合计']) || 0)
    const unitPrice = unitPrice0 || (amount && quantity > 0 ? amount / quantity : 0)
    const batchNo = String(pick(m, ['批次', '批次号', '批号']) || '').trim()
    const inDate = String(pick(m, ['入库日期', '日期', '到货日期']) || '').trim()
    const expiryDate = String(pick(m, ['到期日期', '保质期', '过期日期']) || '').trim()
    const sku = skus.find(s => s.name === skuName)
    const valid = !!(sku && quantity > 0)
    rows.push({
      skuId: sku ? sku._id : '',
      skuName, quantity,
      unitPrice: Math.round(unitPrice * 100) / 100,
      batchNo, inDate, expiryDate,
      valid,
      reason: !sku ? '未匹配原料' : (quantity <= 0 ? '数量无效' : ''),
      raw: `${skuName} / ${quantity}`
    })
  })
  return rows
}

exports.main = async (event) => {
  const g = await auth.guard(event)
  if (!g.ok) return { code: g.code, message: g.message }

  const { fileID, ext } = event
  try {
    if (!fileID) return { code: -1, message: '缺少文件' }

    const isImage = /image|png|jpg|jpeg|gif|webp/i.test(ext || '') ||
      /\.(png|jpe?g|gif|webp)$/i.test(fileID)
    const res = await cloud.downloadFile({ fileID })
    const buffer = res.fileContent
    const skus = (await db.collection('cs_sku').where({}).limit(1000).get()).data

    // 图片单据：调用腾讯云 OCR
    if (isImage) {
      if (!SECRET_ID || !SECRET_KEY) {
        return {
          code: 0, rows: [], needOcr: true, ocrText: '',
          message: '未配置腾讯云 OCR 凭据（云函数环境变量 TENCENT_OCR_SECRET_ID / TENCENT_OCR_SECRET_KEY），无法自动识别图片。请先在云函数配置中添加，或改用 Excel 模板 / 单笔录入。'
        }
      }
      try {
        const ocr = await ocrRecognize(buffer)
        let rows, ocrText
        if (ocr.mode === 'smart') {
          rows = parseSmart(ocr.infos, skus)
          ocrText = JSON.stringify(ocr.infos, null, 2)
        } else {
          rows = parseOcr(ocr.texts, skus)
          ocrText = ocr.texts.join('\n')
        }
        return {
          code: 0, rows, ocrText, ocrMode: true, smart: ocr.mode === 'smart',
          message: rows.length
            ? `识别到 ${rows.length} 条记录${ocr.mode === 'smart' ? '（智能结构化·按模板）' : '（通用OCR·启发式匹配）'}，请核对后导入`
            : '未在图片中匹配到已知原料，请先「初始化示例数据」或手动录入'
        }
      } catch (e) {
        return { code: 0, rows: [], needOcr: true, ocrText: '', message: 'OCR 识别失败：' + (e.message || e) }
      }
    }

    // Excel / CSV 解析
    const wb = XLSX.read(buffer, { type: 'buffer' })
    const ws = wb.Sheets[wb.SheetNames[0]]
    const raw = XLSX.utils.sheet_to_json(ws, { defval: '' })

    const rows = raw.map(r => {
      const skuName = String(headerVal(r, ['品名', '名称', '原料', '商品']) || '').trim()
      const quantity = Number(headerVal(r, ['数量', '入库数量', '收货数量']) || 0)
      const unitPrice = Number(headerVal(r, ['单价', '价格', '单价(元)']) || 0)
      const batchNo = String(headerVal(r, ['批次', '批次号', '批号']) || '').trim()
      const inDate = excelDateToStr(headerVal(r, ['入库日期', '日期', '到货日期']))
      const expiryDate = excelDateToStr(headerVal(r, ['到期日期', '保质期', '过期日期']))
      const sku = skus.find(s => s.name === skuName)
      const valid = !!(sku && quantity > 0)
      return {
        skuId: sku ? sku._id : '',
        skuName, quantity,
        unitPrice: Math.round(unitPrice * 100) / 100,
        batchNo, inDate, expiryDate,
        valid,
        reason: !sku ? '未匹配原料' : (quantity <= 0 ? '数量无效' : '')
      }
    })

    return { code: 0, rows }
  } catch (e) {
    return { code: -1, message: e.message }
  }
}
