// utils/auth.js 小程序端登录态判断与全局拦截
// 登录态以 wx.storage 中的 loggedIn 为真值依据；
// 未登录时 reLaunch 到登录页（清空页面栈，避免返回绕过）。

function isLoggedIn() {
  return !!wx.getStorageSync('loggedIn')
}

// 在页面 onShow 首行调用；返回 false 表示已拦截并重定向
function requireLogin() {
  if (!isLoggedIn()) {
    // 传入 fail 回调：避免导航失败时产生未捕获的 Promise 拒绝（控制台 [object Object]）
    wx.reLaunch({
      url: '/pages/login/login',
      fail: (e) => console.warn('[auth] reLaunch fail:', e && e.errMsg)
    })
    return false
  }
  return true
}

module.exports = { isLoggedIn, requireLogin }
