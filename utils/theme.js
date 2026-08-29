// utils/theme.js · 主题切换工具
const THEMES = [
  { key: 'neutral', name: '高级中性', desc: '灰白米色 × 克制墨绿 · 理性专业', navBg: '#FFFFFF', navText: 'black', bg: '#F4F3F0', tabColor: '#9A958C', tabSelected: '#2F5D50', swatch: '#2F5D50' },
  { key: 'morandi', name: '莫兰迪橙', desc: '暖雾橙 × 奶油米 · 温柔高级', navBg: '#F5EFE9', navText: 'black', bg: '#F5EFE9', tabColor: '#A89C8E', tabSelected: '#C08A5E', swatch: '#C08A5E' },
  { key: 'minimal', name: '简约蓝白', desc: '纯净蓝 × 纯白 · 克制留白', navBg: '#1565C0', navText: 'white', bg: '#F5F7FA', tabColor: '#9E9E9E', tabSelected: '#1565C0', swatch: '#1565C0' },
  { key: 'tech', name: '霓虹科技', desc: '电光蓝 × 深空 · 霓虹发光', navBg: '#0F0F1E', navText: 'white', bg: '#0F0F1E', tabColor: '#616161', tabSelected: '#1E5FDB', swatch: '#1E5FDB' }
]

function getTheme() {
  let key = getApp().globalData.theme
  if (!key) {
    try { key = wx.getStorageSync('theme') } catch (e) {}
  }
  // 已移除的主题（如 business）回退到默认，避免无样式可套
  if (!THEMES.some(t => t.key === key)) key = 'neutral'
  return key || 'neutral'
}
function getThemeInfo(key) {
  return THEMES.find(t => t.key === (key || getTheme())) || THEMES[0]
}

function applyTheme(page) {
  const key = getTheme()
  const info = getThemeInfo(key)
  // 同步设置导航栏颜色（onLoad 时即设置，避免先渲染默认色再闪一下）
  wx.setNavigationBarColor({
    frontColor: info.navText === 'white' ? '#ffffff' : '#000000',
    backgroundColor: info.navBg,
    animation: { duration: 0, timingFunc: 'linear' },
    fail: (err) => console.warn('[applyTheme] setNavigationBarColor fail:', err && err.errMsg)
  })
  // 同步自定义 tabBar 主色（图标为图资源，仅文字/高亮与背景跟随主题）
  if (page && typeof page.getTabBar === 'function') {
    const bar = page.getTabBar()
    if (bar && bar.setData) bar.setData({ selectedColor: info.tabSelected || info.navBg, color: info.tabColor || '#9A958C', themeClass: 'theme-' + key })
  }
  if (page && page.setData) page.setData({ themeClass: 'theme-' + key, themeKey: key, themeName: info.name })
}

function setTheme(key) {
  getApp().globalData.theme = key
  try { wx.setStorageSync('theme', key) } catch (e) {}
}

module.exports = { THEMES, getTheme, getThemeInfo, applyTheme, setTheme }
