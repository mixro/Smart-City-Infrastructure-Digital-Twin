import { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { LABS, defaults, type LabDef, type LabId, type Values } from '../../learn/labs'
import { fmtNum } from '../../lib/format'
import EChart, { type EOption } from '../EChart'

function curveOption(lab: LabDef, v: Values): EOption {
  const c = lab.curve!
  const axis = { axisLine: { lineStyle: { color: '#334155' } }, axisLabel: { color: '#94a3b8', fontSize: 11 }, nameTextStyle: { color: '#94a3b8', fontSize: 11 } }
  const here = c.here?.(v)
  const xs = c.points(v)
  return {
    animation: false,
    grid: { left: 48, right: 18, top: 30, bottom: 42 },
    tooltip: { trigger: 'axis', backgroundColor: '#0f172aee', borderColor: '#334155', textStyle: { color: '#e2e8f0', fontSize: 12 }, valueFormatter: (x: unknown) => (typeof x === 'number' ? x.toFixed(1) : String(x)) },
    xAxis: { type: 'value', name: c.xLabel, nameLocation: 'middle', nameGap: 26, min: xs[0][0], max: xs[xs.length - 1][0], ...axis, splitLine: { show: false } },
    yAxis: { type: 'value', name: c.yLabel, min: 0, max: c.yMax ?? null, ...axis, nameTextStyle: { ...axis.nameTextStyle, align: 'left', padding: [0, 0, 0, -40] }, splitLine: { lineStyle: { color: '#1e293b' } } },
    series: [
      {
        name: c.yLabel, type: 'line', showSymbol: false, data: xs, lineStyle: { width: 2, color: '#338ced' }, itemStyle: { color: '#338ced' },
        markLine: { symbol: 'none', silent: true, lineStyle: { color: '#ef4444', type: 'dashed', width: 1 }, label: { color: '#f87171', fontSize: 11, position: 'insideStartTop' }, data: (c.limits?.(v) ?? []).map((l) => ({ yAxis: l.y, label: { formatter: l.label } })) },
      },
      { name: 'Your settings', type: 'line', data: here ? [here] : [], symbol: 'circle', symbolSize: 11, itemStyle: { color: '#e76624', borderColor: '#ffffff', borderWidth: 2 }, tooltip: { show: false } },
    ],
  }
}

export default function CalcLab({ id }: { id: LabId }) {
  const lab = LABS[id]
  const [v, setV] = useState<Values>(() => defaults(id))
  const option = useMemo(() => (lab.curve ? curveOption(lab, v) : null), [lab, v])
  return (
    <section className="lx-lab" aria-label={lab.title}>
      <header>
        <h4>{lab.title}</h4>
        <button className="icon-btn" onClick={() => setV(defaults(id))} title="Reset values" aria-label="Reset values"><RotateCcw size={14} /></button>
      </header>
      <p className="lx-task"><b>Try it.</b> {lab.task}</p>
      <div className="lx-lab-g">
        <div className="form">
          {lab.inputs.map((i) => (
            <label key={i.key}>{i.label}<output>{fmtNum(v[i.key], i.step < 0.1 ? 2 : i.step < 1 ? 1 : 0)} {i.unit}</output>
              <input type="range" min={i.min} max={i.max} step={i.step} value={v[i.key]} onChange={(e) => setV({ ...v, [i.key]: +e.target.value })} />
            </label>
          ))}
        </div>
        <dl className="lx-out" aria-live="polite">
          {lab.outputs(v).map((o) => (
            <div key={o.label} className={o.tone ? `t-${o.tone}` : ''}>
              <dt>{o.label}</dt>
              <dd>{isFinite(o.value) ? fmtNum(o.value, o.decimals) : 'Not emptying'} {isFinite(o.value) && <small>{o.unit}</small>}</dd>
              {o.note && <span>{o.note}</span>}
            </div>
          ))}
        </dl>
      </div>
      {option && <EChart option={option} height={220} />}
    </section>
  )
}
