<script setup lang="ts">
import { computed } from "vue";

// 统一的 24 格线性图标。使用内嵌蒙版，跟随父级文字颜色，不依赖远端字体。
const paths = {
  market: "M3 4v16h18M6 14l5-6 4 4 6-8m-5 0h5v5",
  holdings: "M9 7 6 3q3 1 6 0t6 0l-3 4M8 7h8M8 9C1 15 2 21 8 21h8c6 0 7-6 0-12M10 12l2 2 2-2m-2 2v4m-2-3h4",
  calendar: "M5 5h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 2-2M3 10h18M8 3v4m8-4v4m-9 7h1m4 0h1m4 0h.1M7 17h1m4 0h1",
  account: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0M4 21a8 7 0 0 1 16 0",
  plus: "M12 4v16M4 12h16",
  eye: "M2 12Q12-3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0",
  hidden: "M3 3l18 18M5 6Q2 9 2 12q7 10 15 6M9 5q7-2 13 7l-3 4M9 10a3 3 0 0 0 5 5",
  book: "M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14",
  feedback: "M6 4h12q3 0 3 3v8q0 3-3 3h-7l-6 4v-4q-2 0-2-3V7q0-3 3-3M7 9h10M7 13h6",
  cloud: "M8 19H6a5 5 0 1 1 0-10 6 6 0 0 1 12-1 5.5 5.5 0 0 1 0 11h-2M12 21v-9m-3 3 3-3 3 3",
  crown: "M3 6l5 5 4-8 4 8 5-5-2 11H5L3 6ZM6 21h12",
  settings:
    "M10 2h4l1 3 3-1 3 4-2 2v4l2 2-3 4-3-1-1 3h-4l-1-3-3 1-3-4 2-2v-4L3 8l3-4 3 1 1-3ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 0 1 7 0",
  thermometer: "M9 14V5a3 3 0 0 1 6 0v9a5 5 0 1 1-6 0M12 9v9M18 6h2m-2 4h1",
  calculator: "M5 4v6M2 7h6M15 17h6M5 20 19 4",
  copy: "M8 8h12v13H8zM4 16V3h11",
  share: "M12 15V2M8 6l4-4 4 4M5 10H3v11h18V10h-2",
  vault: "M3 14h8l2 6H1l2-6Zm10 0h8l2 6H11m-5-9 2-6h8l2 6H6Z",
  bell: "M5 10a7 7 0 0 1 14 0v4l2 4H3l2-4v-4M10 21q2 2 4 0",
  sliders:
    "M2 5h6m4 0h10M2 12h12m4 0h4M2 19h3m4 0h13M8 5a2 2 0 1 0 4 0 2 2 0 1 0-4 0M14 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M5 19a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  pie: "M10 3a9 9 0 1 0 11 11H10ZM14 2v8h8a9 9 0 0 0-8-8Z",
  history: "M3 11a9 9 0 1 1 1 6M1 8l2 4 4-2M12 7v6l3 2",
  trophy: "M6 3h12v5q0 7-6 7T6 8ZM6 5H2q0 6 5 6m11-6h4q0 6-5 6M12 15v5m-5 1h10",
  layers: "m2 7 10-5 10 5-10 5ZM2 12l10 5 10-5M2 17l10 5 10-5",
  check: "M4 12l5 5L20 6",
};
const props = defineProps<{ name: keyof typeof paths }>();
const mask = computed(() => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="black" stroke-width="1.65" stroke-linecap="round" stroke-linejoin="round"><path d="' +
    paths[props.name] +
    '"/></svg>';
  return 'url("data:image/svg+xml,' + encodeURIComponent(svg) + '")';
});
</script>

<template>
  <view aria-hidden="true" class="gold-icon" :style="{ 'mask-image': mask, '-webkit-mask-image': mask }" />
</template>

<style scoped>
.gold-icon {
  display: block;
  width: 1em;
  height: 1em;
  background: currentColor;
  -webkit-mask-size: contain;
  mask-size: contain;
}
</style>
