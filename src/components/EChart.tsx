import { useEffect, useRef } from 'react'
import * as echarts from 'echarts/core'
import { LineChart, BarChart } from 'echarts/charts'
import { GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent } from 'echarts/components'
import { CanvasRenderer } from 'echarts/renderers'

echarts.use([LineChart, BarChart, GridComponent, TooltipComponent, LegendComponent, MarkLineComponent, MarkAreaComponent, CanvasRenderer])

export type EOption = echarts.EChartsCoreOption

export default function EChart({ option, height = 180 }: { option: EOption; height?: number }) {
  const el = useRef<HTMLDivElement>(null)
  const chart = useRef<echarts.ECharts | null>(null)
  useEffect(() => {
    if (!el.current) return
    chart.current = echarts.init(el.current, undefined, { renderer: 'canvas' })
    const ro = new ResizeObserver(() => chart.current?.resize())
    ro.observe(el.current)
    return () => { ro.disconnect(); chart.current?.dispose(); chart.current = null }
  }, [])
  useEffect(() => { chart.current?.setOption(option, { notMerge: false, lazyUpdate: true }) }, [option])
  return <div ref={el} style={{ height, width: '100%' }} />
}

const AXIS = { axisLine: { lineStyle: { color: '#334155' } }, axisLabel: { color: '#94a3b8', fontSize: 10 }, splitLine: { lineStyle: { color: '#1e293b' } } }

/** Standard time-series option in the dark ops style. */
export function tsOption(series: { name: string; data: [number, number][]; color: string; area?: boolean; yAxisIndex?: number; step?: boolean }[], opts: { unit?: string; unit2?: string; min?: number; max?: number; markLine?: number; markLabel?: string } = {}): EOption {
  const fmt = (v: number) => {
    const d = new Date(v + 3 * 3600_000)
    return `${String(d.getUTCHours()).padStart(2, '0')}:${String(d.getUTCMinutes()).padStart(2, '0')}`
  }
  return {
    animation: false,
    grid: { left: 44, right: opts.unit2 ? 44 : 12, top: 26, bottom: 22 },
    legend: { top: 0, right: 0, textStyle: { color: '#94a3b8', fontSize: 10 }, itemWidth: 12, itemHeight: 6, icon: 'roundRect' },
    tooltip: {
      trigger: 'axis', backgroundColor: '#0f172aee', borderColor: '#334155', textStyle: { color: '#e2e8f0', fontSize: 11 },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? v.toFixed(2) : String(v)),
    },
    xAxis: { type: 'time', ...AXIS, splitLine: { show: false }, axisLabel: { ...AXIS.axisLabel, formatter: fmt } },
    yAxis: [
      { type: 'value', name: opts.unit, nameTextStyle: { color: '#64748b', fontSize: 10, align: 'left' }, min: opts.min, max: opts.max, scale: true, ...AXIS },
      ...(opts.unit2 ? [{ type: 'value', name: opts.unit2, nameTextStyle: { color: '#64748b', fontSize: 10 }, scale: true, ...AXIS, splitLine: { show: false } }] : []),
    ],
    series: series.map((s, i) => ({
      name: s.name, type: 'line', showSymbol: false, data: s.data, yAxisIndex: s.yAxisIndex ?? 0, step: s.step ? 'end' : undefined,
      lineStyle: { width: 1.6, color: s.color }, itemStyle: { color: s.color }, connectNulls: false,
      areaStyle: s.area ? { color: new echarts.graphic.LinearGradient(0, 0, 0, 1, [{ offset: 0, color: s.color + '55' }, { offset: 1, color: s.color + '00' }]) } : undefined,
      markLine: i === 0 && opts.markLine != null ? { symbol: 'none', silent: true, lineStyle: { color: '#ef4444', type: 'dashed', width: 1 }, label: { color: '#f87171', fontSize: 9, formatter: opts.markLabel ?? '' }, data: [{ yAxis: opts.markLine }] } : undefined,
    })),
  }
}
