/** 自定义导航的四个主页面，内容从微信胶囊下方开始。 */
export function tabPageInsets() {
  // #ifdef MP-WEIXIN
  const bottom = uni.getMenuButtonBoundingClientRect()?.bottom;
  if (bottom > 0) return { "--gold-navigation-bottom": bottom + "px" };
  // #endif
  return {};
}
