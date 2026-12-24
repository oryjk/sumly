<script setup lang="ts">
/**
 * 陪伴日历 Canvas 分享海报弹窗（对齐 iOS 1.0.11 GoldCalendarPosterSheet.swift）。
 *
 * 工程约束：
 * - 纯 uni Canvas 上下文绘制，零浏览器 DOM API；
 * - 弹框滚动锁由父页面通过 <page-meta> 控制，子组件不写 page-meta；
 * - 不直接弹出系统确认框，相册权限被拒时通过 emit 交由页面层引导开启设置。
 */
import { getCurrentInstance, nextTick, ref, watch } from "vue";
import type { CalendarPosterData } from "@/utils/holdings/calendar";

const props = defineProps<{
  visible: boolean;
  poster: CalendarPosterData;
}>();

const emit = defineEmits<{
  (e: "close"): void;
  (e: "toggle-privacy"): void;
  (e: "save-permission-denied"): void;
}>();

const instance = getCurrentInstance();
const canvasId = "calendar-poster";
const POSTER_W = 300;
// 31 天需要五行，最后一行结束于 y=428，另留分隔线和日期水印空间。
const POSTER_H = 488;
let saveLabel = "保存到相册";
// #ifdef H5
saveLabel = "预览大图";
// #endif
const saving = ref(false);

function fillRoundRect(
  ctx: UniApp.CanvasContext,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function drawPoster() {
  if (!props.visible) return;
  const ctx = uni.createCanvasContext(canvasId, instance?.proxy);
  const data = props.poster;

  // 1. 暗黑金底板（decorative canvas palette）
  ctx.setFillStyle("#0F1115");
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);

  // 外框卡片与描边
  fillRoundRect(ctx, 12, 12, POSTER_W - 24, POSTER_H - 24, 16);
  ctx.setFillStyle("#1A1D23");
  ctx.fill();
  ctx.setLineWidth(1.5);
  ctx.setStrokeStyle("rgba(246, 198, 102, 0.45)");
  ctx.stroke();

  // 2. 顶部品牌与陪伴徽章
  ctx.setFillStyle("#F6C666");
  ctx.setFontSize(12);
  ctx.fillText("✦ 记金 · 攒金陪伴日历", 26, 38);

  const badgeText = data.companionBadge;
  const badgeWidth = Math.min(110, Math.max(76, badgeText.length * 10 + 18));
  fillRoundRect(ctx, POSTER_W - 24 - badgeWidth, 23, badgeWidth, 22, 11);
  ctx.setFillStyle("#F6C666");
  ctx.fill();
  ctx.setFillStyle("#1A1A1A");
  ctx.setFontSize(10);
  ctx.fillText(badgeText, POSTER_W - 24 - badgeWidth + 10, 38);

  // 3. 周期标题与脱敏标识
  ctx.setFillStyle("#F5F5F7");
  ctx.setFontSize(17);
  ctx.fillText(`${data.periodHeadline} 攒金战报`, 26, 72);

  if (data.hideAmounts) {
    fillRoundRect(ctx, POSTER_W - 88, 56, 62, 20, 10);
    ctx.setFillStyle("#34312F");
    ctx.fill();
    ctx.setFillStyle("#FFE1A3");
    ctx.setFontSize(10);
    ctx.fillText("隐私脱敏", POSTER_W - 77, 70);
  }

  // 4. 累计克重与里程碑核心卡
  fillRoundRect(ctx, 24, 88, POSTER_W - 48, 104, 12);
  ctx.setFillStyle("#0F1115");
  ctx.fill();
  ctx.setLineWidth(1);
  ctx.setStrokeStyle("rgba(255, 255, 255, 0.08)");
  ctx.stroke();

  ctx.setFillStyle("#ACB1BD");
  ctx.setFontSize(11);
  ctx.fillText("累计有效持仓", 38, 110);

  ctx.setFillStyle("#F6C666");
  ctx.setFontSize(28);
  ctx.fillText(data.totalGramsText, 38, 146);

  // 里程碑胶囊
  const titleText = data.milestoneTitle;
  const pillW = Math.min(116, Math.max(72, titleText.length * 10 + 20));
  fillRoundRect(ctx, POSTER_W - 36 - pillW, 122, pillW, 24, 12);
  ctx.setFillStyle("rgba(246, 198, 102, 0.16)");
  ctx.fill();
  ctx.setFillStyle("#FFE1A3");
  ctx.setFontSize(11);
  ctx.fillText(titleText, POSTER_W - 36 - pillW + 10, 138);

  // 里程碑进度条
  const barX = 38;
  const barY = 166;
  const barW = POSTER_W - 76;
  fillRoundRect(ctx, barX, barY, barW, 8, 4);
  ctx.setFillStyle("#34312F");
  ctx.fill();
  if (data.milestoneProgressRatio > 0) {
    const fillW = Math.max(10, Math.round(barW * Math.min(1, data.milestoneProgressRatio)));
    fillRoundRect(ctx, barX, barY, fillW, 8, 4);
    ctx.setFillStyle("#F6C666");
    ctx.fill();
  }

  // 5. 区间 3 项汇总（购入 / 卖出 / 赠送）
  const stats = [
    { label: "本期购入", count: `${data.buyCount} 笔`, grams: data.buyGramsText, color: "#F6C666" },
    { label: "本期卖出", count: `${data.soldCount} 笔`, grams: data.soldGramsText, color: "#FF7474" },
    { label: "本期赠送", count: `${data.giftCount} 笔`, grams: data.giftGramsText, color: "#48D5A0" },
  ];
  const boxGap = 8;
  const boxW = (POSTER_W - 48 - boxGap * 2) / 3;
  stats.forEach((item, index) => {
    const x = 24 + index * (boxW + boxGap);
    const y = 206;
    fillRoundRect(ctx, x, y, boxW, 74, 10);
    ctx.setFillStyle("#0F1115");
    ctx.fill();
    ctx.setFillStyle(item.color);
    ctx.setFontSize(10);
    ctx.fillText(item.label, x + 10, y + 20);
    ctx.setFillStyle("#F5F5F7");
    ctx.setFontSize(13);
    ctx.fillText(item.grams, x + 10, y + 44);
    ctx.setFillStyle("#ACB1BD");
    ctx.setFontSize(10);
    ctx.fillText(item.count, x + 10, y + 62);
  });

  // 6. 月度攒金足迹点阵
  ctx.setFillStyle("#ACB1BD");
  ctx.setFontSize(11);
  ctx.fillText(`本月记金足迹（${data.activeDayIndices.length} 天有记录）`, 26, 304);

  const activeSet = new Set(data.activeDayIndices);
  const cols = 7;
  const cellSize = 18;
  const gapX = (POSTER_W - 52 - cols * cellSize) / (cols - 1);
  const gapY = 6;
  const totalDays = Math.min(31, Math.max(28, data.daysInMonth));
  for (let day = 1; day <= totalDays; day += 1) {
    const idx = day - 1;
    const row = Math.floor(idx / cols);
    const col = idx % cols;
    const cx = 26 + col * (cellSize + gapX);
    const cy = 314 + row * (cellSize + gapY);
    const hit = activeSet.has(day);
    fillRoundRect(ctx, cx, cy, cellSize, cellSize, 5);
    ctx.setFillStyle(hit ? "#F6C666" : "#34312F");
    ctx.fill();
    ctx.setFillStyle(hit ? "#1A1A1A" : "#9097A5");
    ctx.setFontSize(9);
    const label = String(day);
    ctx.fillText(label, cx + (label.length === 1 ? 6 : 3), cy + 12);
  }

  // 7. 底部分割线与日期水印
  ctx.setStrokeStyle("rgba(255, 255, 255, 0.08)");
  ctx.setLineWidth(1);
  ctx.beginPath();
  ctx.moveTo(26, POSTER_H - 42);
  ctx.lineTo(POSTER_W - 26, POSTER_H - 42);
  ctx.stroke();

  ctx.setFillStyle("#ACB1BD");
  ctx.setFontSize(10);
  ctx.fillText("记金 Sumly · 每一克都算数", 26, POSTER_H - 22);
  ctx.setFillStyle("#9097A5");
  ctx.fillText(data.watermarkDate, POSTER_W - 86, POSTER_H - 22);

  ctx.draw();
}

function savePoster() {
  if (saving.value) return;
  saving.value = true;
  uni.canvasToTempFilePath(
    {
      canvasId,
      destWidth: POSTER_W * 3,
      destHeight: POSTER_H * 3,
      fileType: "png",
      success: (res) => {
        const filePath = res.tempFilePath;
        // #ifdef MP-WEIXIN
        uni.saveImageToPhotosAlbum({
          filePath,
          success: () => {
            uni.showToast({ title: "海报已保存到相册", icon: "success" });
          },
          fail: (err) => {
            const msg = String((err as { errMsg?: string })?.errMsg ?? "");
            if (msg.includes("auth deny") || msg.includes("authorize")) {
              emit("save-permission-denied");
            } else {
              uni.showToast({ title: "保存失败，请稍后重试", icon: "none" });
            }
          },
          complete: () => {
            saving.value = false;
          },
        });
        // #endif
        // #ifndef MP-WEIXIN
        uni.previewImage({
          urls: [filePath],
          success: () => {
            uni.showToast({ title: "长按图片即可保存", icon: "none" });
          },
          complete: () => {
            saving.value = false;
          },
        });
        // #endif
      },
      fail: () => {
        saving.value = false;
        uni.showToast({ title: "生成海报失败，请重试", icon: "none" });
      },
    },
    instance?.proxy,
  );
}

watch(
  [() => props.visible, () => props.poster],
  ([visible]) => {
    if (!visible) return;
    void nextTick(() => {
      drawPoster();
    });
  },
  { deep: true, immediate: true },
);
</script>

<template>
  <view v-if="visible" class="poster-modal">
    <view class="poster-mask" @tap="emit('close')" @touchmove.stop.prevent />
    <view class="poster-sheet" @touchmove.stop>
      <view class="poster-sheet-head">
        <text class="poster-sheet-title">攒金陪伴海报</text>
        <text class="poster-privacy-toggle" @tap="emit('toggle-privacy')">
          {{ poster.hideAmounts ? "取消脱敏" : "脱敏分享" }}
        </text>
      </view>

      <view class="poster-canvas-wrap">
        <canvas
          :canvas-id="canvasId"
          :id="canvasId"
          class="poster-canvas"
          :style="{ width: `${POSTER_W}px`, height: `${POSTER_H}px` }"
        />
      </view>

      <view class="poster-actions">
        <button class="gold-plain-button poster-btn" @tap="emit('close')">关闭</button>
        <button
          class="gold-primary-button poster-btn"
          :class="{ 'poster-btn-disabled': saving }"
          :disabled="saving"
          @tap="savePoster"
        >
          {{ saving ? "生成中…" : saveLabel }}
        </button>
      </view>
    </view>
  </view>
</template>

<style scoped>
.poster-modal {
  position: fixed;
  inset: 0;
  z-index: 300;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: var(--gold-space-24);
}

.poster-mask {
  position: absolute;
  inset: 0;
  background: var(--gold-color-overlay);
}

.poster-sheet {
  position: relative;
  width: 100%;
  max-width: 680rpx;
  max-height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: var(--gold-space-20);
  padding: var(--gold-space-24);
  border-radius: var(--gold-radius-lg);
  background: var(--gold-color-surface);
  border: var(--gold-border-card);
  box-shadow: var(--gold-shadow-floating);
}

.poster-sheet-head {
  width: 100%;
  flex-shrink: 0;
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.poster-sheet-title {
  font-size: var(--gold-font-32);
  font-weight: var(--gold-weight-bold);
  color: var(--gold-color-text-primary);
}

.poster-privacy-toggle {
  padding: var(--gold-space-8) var(--gold-space-18);
  border-radius: var(--gold-radius-round);
  background: var(--gold-color-surface-elevated);
  border: var(--gold-border-card);
  font-size: var(--gold-font-22);
  color: var(--gold-color-accent-soft);
}

.poster-canvas-wrap {
  min-height: 0;
  max-width: 100%;
  border-radius: var(--gold-radius-md);
  overflow: auto;
}

.poster-canvas {
  display: block;
}

.poster-actions {
  flex-shrink: 0;
  width: 100%;
  display: flex;
  gap: var(--gold-space-16);
}

.poster-btn {
  flex: 1;
  margin: 0;
  padding: var(--gold-space-20) 0;
  font-size: var(--gold-font-28);
}

.poster-btn-disabled {
  opacity: 0.45;
}
</style>
