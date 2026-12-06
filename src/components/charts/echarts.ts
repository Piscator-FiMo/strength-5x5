import { use } from 'echarts/core';
// Chart sizing: see Chart.vue (vue-echarts injects its own CSS at runtime).
import { CanvasRenderer } from 'echarts/renderers';
import { BarChart, LineChart, ScatterChart } from 'echarts/charts';
import { GridComponent, LegendComponent, MarkAreaComponent, MarkLineComponent, TooltipComponent } from 'echarts/components';

use([CanvasRenderer, LineChart, BarChart, ScatterChart, GridComponent, TooltipComponent, LegendComponent, MarkAreaComponent, MarkLineComponent]);

/** Categorical colours for per-lift series, distinguishable on the dark background. */
export const PALETTE = ['#f5a524', '#4fb3ff', '#a78bfa', '#2dd4bf', '#f472b6', '#a3e635', '#fb7185'];

export function liftColor(exerciseId: string, allIds: string[]): string {
  const i = allIds.indexOf(exerciseId);
  return PALETTE[(i < 0 ? 0 : i) % PALETTE.length];
}

export const timeAxis = () => ({
  type: 'time' as const,
  ...axisCommon,
  splitLine: { show: false },
  axisLabel: { ...axisCommon.axisLabel, hideOverlap: true },
});

export const C = {
  ink: '#e8edf2',
  muted: '#8b98a8',
  line: '#263141',
  grid: '#1c2530',
  surface: '#131a22',
  accent: '#f5a524',
  ok: '#2fbf71',
  bad: '#ef5350',
  deload: '#38bdf8',
};

export const baseOption = {
  backgroundColor: 'transparent',
  textStyle: { color: C.muted, fontFamily: '-apple-system, system-ui, sans-serif' },
  grid: { left: 8, right: 12, top: 28, bottom: 8, containLabel: true },
  tooltip: {
    trigger: 'axis' as const,
    backgroundColor: C.surface,
    borderColor: C.line,
    textStyle: { color: C.ink, fontSize: 12 },
    confine: true,
  },
  legend: { top: 0, right: 0, textStyle: { color: C.muted, fontSize: 11 }, itemWidth: 14, itemHeight: 8 },
};

export const axisCommon = {
  axisLine: { lineStyle: { color: C.line } },
  axisTick: { show: false },
  axisLabel: { color: C.muted, fontSize: 11 },
  splitLine: { lineStyle: { color: C.grid } },
};
