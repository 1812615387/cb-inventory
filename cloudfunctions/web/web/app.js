// Web 管理后台：与 HTTP 网关同源（页面和 /gw API 都在 ap-shanghai.app.tcloudbase.com）
const GW_URL = '/release/gw'

const store = {
  token: localStorage.getItem('cs_token') || '',
  user: localStorage.getItem('cs_user') || '',
  tab: 'logs',
  alertTab: 'low',
  logs: [], page: 1, total: 0,
  filter: { type: '', status: '', sku: '', operator: '', start: '', end: '' },
  stock: [], alerts: [], recipes: [],
  importFile: null, importRows: []
}
const $ = id => document.getElementById(id)

async function gwFetch(body) {
  const res = await fetch(GW_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  })
  if (!res.ok) throw new Error('网络错误 ' + res.status)
  return res.json()
}

async function boot() {
  bindUI()
  if (store.token) showApp()
  else showLogin()
}
function showApp() {
  $('loginMask').style.display = 'none'
  $('userName').textContent = store.user || '管理员'
  showTab('logs')
}
function showLogin() { $('loginMask').style.display = 'flex' }

async function callFn(name, data = {}) {
  const payload = Object.assign({ token: store.token }, data)
  const r = await gwFetch({ op: 'call', fn: name, data: payload })
  if (!r) throw new Error('调用失败')
  if (r.code === 401) { store.token = ''; localStorage.removeItem('cs_token'); showLogin(); throw new Error(r.message || '登录已失效') }
  if (r.code !== 0) throw new Error(r.message || '调用失败')
  return r
}

async function doLogin() {
  const u = $('username').value.trim(), p = $('password').value
  const err = $('loginErr'); err.textContent = ''
  if (!u || !p) { err.textContent = '请输入账号和密码'; return }
  $('loginBtn').disabled = true
  try {
    const res = await callFn('webLogin', { action: 'login', username: u, password: p })
    store.token = res.token; store.user = res.username
    localStorage.setItem('cs_token', res.token); localStorage.setItem('cs_user', res.username)
    $('password').value = ''
    showApp()
  } catch (e) { err.textContent = e.message || '登录失败' }
  finally { $('loginBtn').disabled = false }
}
async function doLogout() {
  try { await callFn('webLogin', { action: 'logout', token: store.token }) } catch (e) {}
  store.token = ''; store.user = ''
  localStorage.removeItem('cs_token'); localStorage.removeItem('cs_user')
  showLogin()
}
async function doChangePwd() {
  const oldPwd = $('oldPwd').value, n1 = $('newPwd').value, n2 = $('newPwd2').value
  const err = $('pwdErr'); err.textContent = ''
  if (!oldPwd || !n1 || !n2) { err.textContent = '请填写完整'; return }
  if (n1.length < 6) { err.textContent = '新密码至少 6 位'; return }
  if (n1 !== n2) { err.textContent = '两次输入不一致'; return }
  $('pwdBtn').disabled = true
  try {
    const res = await callFn('webLogin', { action: 'changePassword', oldPwd, newPwd: n1 })
    alert(res.message || '密码已修改，请重新登录')
    store.token = ''; store.user = ''
    localStorage.removeItem('cs_token'); localStorage.removeItem('cs_user')
    $('pwdMask').style.display = 'none'
    $('oldPwd').value = ''; $('newPwd').value = ''; $('newPwd2').value = ''
    showLogin()
  } catch (e) { err.textContent = e.message || '修改失败' }
  finally { $('pwdBtn').disabled = false }
}

function bindUI() {
  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)))
  document.querySelectorAll('.subnav .nav-btn[data-atab]').forEach(b => b.addEventListener('click', () => showAlertTab(b.dataset.atab)))
  $('loginBtn').addEventListener('click', doLogin)
  $('password').addEventListener('keydown', e => { if (e.key === 'Enter') doLogin() })
  $('logoutBtn').addEventListener('click', doLogout)
  $('changePwdBtn').addEventListener('click', () => { $('pwdMask').style.display = 'flex'; $('pwdErr').textContent = '' })
  $('pwdClose').addEventListener('click', () => { $('pwdMask').style.display = 'none' })
  $('pwdBtn').addEventListener('click', doChangePwd)
  $('newPwd2').addEventListener('keydown', e => { if (e.key === 'Enter') doChangePwd() })
  $('fType').addEventListener('change', () => { store.filter.type = $('fType').value; loadLogs(1) })
  $('fStatus').addEventListener('change', () => { store.filter.status = $('fStatus').value; loadLogs(1) })
  $('fStart').addEventListener('change', () => { store.filter.start = $('fStart').value; loadLogs(1) })
  $('fEnd').addEventListener('change', () => { store.filter.end = $('fEnd').value; loadLogs(1) })
  $('btnQuery').addEventListener('click', () => {
    store.filter.sku = $('fSku').value.trim(); store.filter.operator = $('fOperator').value.trim()
    loadLogs(1)
  })
  $('btnExport').addEventListener('click', exportLogs)
  $('prevPage').addEventListener('click', () => { if (store.page > 1) loadLogs(store.page - 1) })
  $('nextPage').addEventListener('click', () => { if (store.page * 20 < store.total) loadLogs(store.page + 1) })
  $('alertBody').addEventListener('click', e => { const b = e.target.closest('button[data-id]'); if (b) resolveAlert(b.dataset.id) })
  $('importFile').addEventListener('change', onImportFile)
  $('importBtn').addEventListener('click', doImport)
  $('importConfirm').addEventListener('click', confirmImport)
}

function showTab(tab) {
  store.tab = tab
  document.querySelectorAll('.nav-btn[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === tab))
  ['logs', 'stock', 'alert', 'recipe', 'import'].forEach(t => { $('tab-' + t).style.display = (t === tab) ? '' : 'none' })
  if (tab === 'logs') loadLogs(store.page)
  if (tab === 'stock') loadStock()
  if (tab === 'alert') loadAlerts()
  if (tab === 'recipe') loadRecipes()
}
function showAlertTab(t) {
  store.alertTab = t
  document.querySelectorAll('.subnav .nav-btn[data-atab]').forEach(b => b.classList.toggle('active', b.dataset.atab === t))
  loadAlerts()
}

async function loadLogs(page) {
  if (page) store.page = page
  try {
    const f = store.filter
    const r = await callFn('stockLogs', { action: 'list', type: f.type, status: f.status, skuKeyword: f.sku, operator: f.operator, start: f.start, end: f.end, page: store.page, pageSize: 20 })
    store.logs = r.list || []; store.total = r.total || 0
    renderLogs()
  } catch (e) { $('logsMeta').textContent = e.message }
}
function renderLogs() {
  const totalAmt = store.logs.reduce((s, x) => s + (x.amount || 0), 0)
  $('logsMeta').textContent = `共 ${store.total} 条 · 本页 ${store.logs.length} 条 · 金额合计 ¥${totalAmt.toFixed(2)}`
  $('logsBody').innerHTML = store.logs.map(x => `
    <tr>
      <td>${fmt(x.time)}</td>
      <td><span class="tag ${x.type}">${x.type === 'in' ? '入库' : '出库'}</span></td>
      <td>${x.skuName}</td>
      <td>${x.quantity}${x.unit || ''}</td>
      <td>¥${(x.unitPrice || 0).toFixed(2)}</td>
      <td>¥${(x.amount || 0).toFixed(2)}</td>
      <td>${x.operator || '—'}</td>
      <td>${x.source || '—'}</td>
      <td><span class="tag ${x.status === 'void' ? 'error' : 'normal'}">${x.status === 'void' ? '已冲红' : '正常'}</span></td>
    </tr>`).join('')
  $('pageInfo').textContent = `${store.page} / ${Math.max(1, Math.ceil(store.total / 20))}`
}

async function loadStock() {
  try {
    const r = await callFn('stockLogs', { action: 'snapshot' })
    store.stock = (r.list || []).map(s => ({ ...s, low: s.safetyStock != null && s.qty < s.safetyStock }))
    const total = store.stock.reduce((s, x) => s + (x.value || 0), 0)
    $('stockMeta').textContent = `库存总额 ¥${total.toFixed(2)} · ${store.stock.length} 种原料`
    $('stockBody').innerHTML = store.stock.map(s => `
      <tr>
        <td>${s.name}</td>
        <td>${s.category || '未分类'}</td>
        <td>${s.qty}${s.unit}</td>
        <td>${s.unit}</td>
        <td>${s.safetyStock}${s.unit}</td>
        <td>¥${(s.value || 0).toFixed(2)}</td>
        <td>${s.low ? '<span class="tag low">低于安全库存</span>' : '<span class="tag ok">正常</span>'}</td>
      </tr>`).join('')
  } catch (e) { $('stockMeta').textContent = e.message }
}

async function loadAlerts() {
  try {
    const r = await callFn('alerts', { action: 'list', type: store.alertTab })
    store.alerts = r.list || []
    $('alertBody').innerHTML = store.alerts.length
      ? store.alerts.map(a => `
        <tr>
          <td>${a.skuName}</td>
          <td>${a.type === 'low_stock' ? '低库存' : '临期'}</td>
          <td>${a.message || ''}</td>
          <td>${a.status === 'active' ? '<span class="tag pending">待处理</span>' : '<span class="tag ok">已处理</span>'}</td>
          <td>${a.status === 'active' ? `<button class="btn ghost" data-id="${a._id}">标记处理</button>` : ''}</td>
        </tr>`).join('')
      : '<tr><td colspan="5" style="text-align:center;color:var(--subtext)">暂无预警</td></tr>'
  } catch (e) { $('alertBody').innerHTML = `<tr><td colspan="5">${e.message}</td></tr>` }
}
async function resolveAlert(id) {
  try { await callFn('alerts', { action: 'resolve', id, note: 'Web 后台处理' }); loadAlerts() }
  catch (e) { alert(e.message) }
}

async function loadRecipes() {
  try {
    const r = await callFn('recipe', { action: 'list' })
    store.recipes = r.list || []
    $('recipeBody').innerHTML = store.recipes.map(r => `
      <tr>
        <td>${r.productName}</td>
        <td>${r.category || '未分类'}</td>
        <td>${(r.items || []).map(i => i.skuName + (i.amount ? '×' + i.amount + i.unit : '')).join('、')}</td>
        <td>¥${r.cost || 0}</td>
      </tr>`).join('')
  } catch (e) { $('recipeBody').innerHTML = `<tr><td colspan="4">${e.message}</td></tr>` }
}

async function exportLogs() {
  try {
    const f = store.filter
    const r = await callFn('stockLogs', { action: 'list', type: f.type, status: f.status, skuKeyword: f.sku, operator: f.operator, start: f.start, end: f.end, page: 1, pageSize: 1000 })
    const list = r.list || []
    const header = ['时间', '类型', '原料', '数量', '单位', '单价', '金额', '操作人', '来源', '批次', '状态']
    const rows = list.map(x => [fmt(x.time), x.type === 'in' ? '入库' : '出库', x.skuName, x.quantity, x.unit || '', x.unitPrice || '', x.amount || '', x.operator || '', x.source || '', x.batchNo || '', x.status === 'void' ? '已冲红' : '正常'])
    const csv = [header, ...rows].map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(',')).join('\n')
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'stock_logs.csv'; a.click()
  } catch (e) { $('logsMeta').textContent = e.message }
}

function fmt(d) {
  if (!d) return '—'
  if (typeof d === 'string') return d
  try { return new Date(d.$date || d).toLocaleString('zh-CN') } catch (e) { return '—' }
}

function onImportFile(e) {
  const file = e.target.files[0]
  store.importFile = file
  $('importBtn').disabled = !file
  $('importConfirm').disabled = true
  $('importMsg').textContent = file ? '已选择：' + file.name : ''
  $('importList').innerHTML = ''
}
function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onload = () => {
      const result = fr.result || ''
      resolve(result.split(',')[1] || result)
    }
    fr.onerror = reject
    fr.readAsDataURL(file)
  })
}
async function doImport() {
  const file = store.importFile
  if (!file) return
  const ext = file.name.split('.').pop().toLowerCase()
  const msg = $('importMsg'); msg.textContent = '上传并解析中…'
  try {
    const base64 = await fileToBase64(file)
    const up = await gwFetch({ op: 'upload', fileName: file.name, content: base64 })
    if (up.code !== 0) throw new Error(up.message || '上传失败')
    const res = await callFn('batchParse', { fileID: up.fileID, ext })
    if (res.needOcr) { msg.textContent = res.message; return }
    store.importRows = res.rows || []
    renderImport(res.rows || [], res.ocrMode ? res.message : '')
    $('importConfirm').disabled = !store.importRows.some(r => r.valid)
  } catch (e) { msg.textContent = '解析失败：' + (e.message || e) }
}
function renderImport(rows, note) {
  const msg = $('importMsg')
  const valid = rows.filter(r => r.valid).length
  msg.textContent = (note ? note + '；' : '') + `共 ${rows.length} 行，有效可导入 ${valid} 行`
  $('importList').innerHTML = rows.map(r => `
    <div class="imp-row ${r.valid ? 'ok' : 'bad'}">
      <div>
        <div class="imp-name">${r.skuName || '(未识别名称)'}${r.valid ? '' : ' <span class="imp-reason">' + (r.reason || '无效') + '</span>'}</div>
        <div class="imp-sub">数量 ${r.quantity} · 单价 ¥${r.unitPrice} · 批次 ${r.batchNo || '—'} · 到期 ${r.expiryDate || '—'}${r.raw ? '<br>原文：' + r.raw : ''}</div>
      </div>
      <div class="imp-flag">${r.valid ? '可导入' : '跳过'}</div>
    </div>`).join('')
}
async function confirmImport() {
  const rows = store.importRows.filter(r => r.valid)
  if (!rows.length) { $('importMsg').textContent = '没有可导入的有效行'; return }
  let ok = 0
  for (const r of rows) {
    try {
      await callFn('stockIn', { skuId: r.skuId, quantity: r.quantity, unitPrice: r.unitPrice, batchNo: r.batchNo, inDate: r.inDate, expiryDate: r.expiryDate, source: 'Web批量导入', operator: store.user })
      ok++
    } catch (e) {}
  }
  $('importMsg').textContent = `已导入 ${ok}/${rows.length} 条有效记录`
  store.importRows = []
  $('importList').innerHTML = ''
  $('importConfirm').disabled = true
}

window.addEventListener('DOMContentLoaded', boot)
