// custom-tab-bar/index.js 自定义 tabBar
// 图标在文字上方；未选中灰色图标+灰字，选中红色图标+红字。
// 选中态由各 tab 页 onShow 调用 getTabBar().setData({selected: n}) 同步，
// 避免 switchTab 后高亮错位（官方推荐做法）。
Component({
  data: {
    selected: 0,
    color: '#B6B0A9',
    selectedColor: '#2F5D50',
    themeClass: 'theme-neutral',
    hidden: false,
    list: [
      {
        pagePath: '/pages/index/index',
        text: '看板',
        iconPath: '/assets/tabbar/home.png',
        selectedIconPath: '/assets/tabbar/home-active.png'
      },
      {
        pagePath: '/pages/stock/stock',
        text: '出入库',
        iconPath: '/assets/tabbar/stock.png',
        selectedIconPath: '/assets/tabbar/stock-active.png'
      },
      {
        pagePath: '/pages/recipe/recipe',
        text: '配方',
        iconPath: '/assets/tabbar/recipe.png',
        selectedIconPath: '/assets/tabbar/recipe-active.png'
      },
      {
        pagePath: '/pages/alert/alert',
        text: '预警',
        iconPath: '/assets/tabbar/alert.png',
        selectedIconPath: '/assets/tabbar/alert-active.png'
      },
      {
        pagePath: '/pages/mine/mine',
        text: '我的',
        iconPath: '/assets/tabbar/mine.png',
        selectedIconPath: '/assets/tabbar/mine-active.png'
      }
    ]
  },

  methods: {
    switchTab(e) {
      const { index, path } = e.currentTarget.dataset
      if (index === this.data.selected) return
      wx.switchTab({
        url: path,
        fail: (err) => console.warn('[tabbar] switchTab fail:', err && err.errMsg)
      })
      // 立即更新高亮，避免等待页面 onShow 造成的视觉延迟
      this.setData({ selected: index })
    }
  }
})
