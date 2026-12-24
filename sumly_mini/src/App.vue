<script setup lang="ts">
import { onHide, onLaunch, onPageNotFound, onShow } from "@dcloudio/uni-app";
import { trackProductEvent } from "@/api/events";
import { useMiniReviewStatus } from "@/composables/useMiniReviewStatus";
import { useAppConfigStore } from "@/stores/appConfig";
import { getSession } from "@/utils/sessionBridge";

// #ifdef H5
import { isPreview } from "@/config/preview";
import { preparePreviewLedger } from "@/mock/preview";
// #endif

const HOME_PAGE_PATH = "/pages/home/index";

onLaunch(() => {
  // #ifdef H5
  if (isPreview) {
    preparePreviewLedger();
  }
  // #endif
  // 只恢复已保存的会话，不在启动时自动登录。
  // 手动退出过（hasManualLogout）时保持游客态。
  getSession().ensureSessionReady();
  void useMiniReviewStatus().ensureMiniReviewReady();
  void useAppConfigStore().refresh();
  void trackProductEvent({ event: "app_open" });
});

onShow(() => {
  // 返回前台时若 access 已过期，做一次静默刷新，并按 TTL 刷新审核态与远程配置
  const session = getSession();
  if (session.isLoggedIn.value && session.needsRefresh()) {
    void session.refreshAccess();
  }
  void useMiniReviewStatus().ensureMiniReviewReady();
  void useAppConfigStore().refresh();
});

onHide(() => {
  // 后台暂停行情轮询由各页面自行处理
});

onPageNotFound(() => {
  uni.reLaunch({
    url: HOME_PAGE_PATH,
  });
});
</script>

<style>
/* 三层设计令牌与全局基础样式 */
@import "./styles/gold-tokens.css";
@import "./uni.css";
</style>
