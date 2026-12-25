import { useMemo, useState } from 'react'
import { METRICS, METRIC_KEYS, SERIES, SERIES_KEYS, type MetricKey, type RunResult, type SeriesKey } from '../../engine/experiment'
import type { LabRun, RunSet } from '../../store/lab'
import { useTheme } from '../../store/theme'
import { fmtNum } from '../../lib/format'
import { SEVERITY_COLOR, SEVERITY_LABEL } from '../../lib/theme'
import type { Severity } from '../../engine/alerts'
import EChart, { type EOption } from '../EChart'

/** One colour per run position, checked for colour-blind separation on both backgrounds. The ordinary day is a dashed grey line. */
const RUN_COLORS = { light: ['#257de0', '#f47230', '#00b894', '#f2a600'], dark: ['#338ced', '#e76624', '#00a888', '#d28e05'] }
const BASE_COLOR = '#8391a5'

const clock = (startHour: number, min: number) => {
  const m = startHour * 60 + min
  return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

function seriesOption(k: SeriesKey, base: RunResult, runs: LabRun[], colors: string[]): EOption {
  const s = SERIES[k], h0 = base.config.startHour
  const pts = (r: RunResult) => r.t.map((t, i) => [t, isFinite(r.series[k][i]) ? r.series[k][i] : null])
  const axisLabel = { color: '#94a3b8', fontSize: 11 }
  const top = Math.max(...[base, ...runs.map((r) => r.result)].flatMap((r) => r.series[k].filter(isFinite)))
  // the limit line is only useful when a run comes near it
  const limit = s.limit != null && top > s.limit * 0.5 ? s.limit : undefined
  return {
    animation: false,
    grid: { left: 44, right: 14, top: 14, bottom: 26 },
    tooltip: {
      trigger: 'axis', confine: true, backgroundColor: '#0f172aee', borderColor: '#334155', textStyle: { color: '#e2e8f0', fontSize: 12 },
      valueFormatter: (v: unknown) => (typeof v === 'number' ? `${v.toFixed(s.decimals)} ${s.unit}` : 'No route'),
      axisPointer: { type: 'line', label: { show: false } },
    },
    xAxis: { type: 'value', min: 0, max: base.t[base.t.length - 1], interval: base.config.hours > 4 ? 120 : base.config.hours > 1 ? 60 : 15, axisLine: { lineStyle: { color: '#334155' } }, axisLabel: { ...axisLabel, formatter: (m: number) => clock(h0, m) }, axisPointer: { label: { show: false } }, splitLine: { show: false } },
    yAxis: { type: 'value', min: 0, max: limit != null && top < limit ? limit : null, axisLabel: { ...axisLabel, formatter: (v: number) => String(+v.toFixed(2)) }, splitLine: { lineStyle: { color: '#1e293b' } }, splitNumber: 4 },
    series: [
      {
        name: 'Ordinary day', type: 'line', showSymbol: false, data: pts(base), lineStyle: { width: 2, type: 'dashed', color: BASE_COLOR }, itemStyle: { color: BASE_COLOR },
        markLine: limit != null ? { symbol: 'none', silent: true, lineStyle: { color: '#ef4444', type: 'dotted', width: 1.5 }, label: { color: '#f87171', fontSize: 11, position: top < limit ? 'insideEndBottom' : 'insideEndTop', formatter: s.limitLabel }, data: [{ yAxis: limit }] } : undefined,
      },
      ...runs.map((r, i) => ({ name: r.label, type: 'line', showSymbol: false, data: pts(r.result), lineStyle: { width: 2, color: colors[i] }, itemStyle: { color: colors[i] } })),
    ],
  }
}

const same = (k: MetricKey, a: number, b: number) => a === b || Math.abs(a - b) < 0.5 * 10 ** -METRICS[k].decimals

function Cell({ k, v, base, run, color }: { k: MetricKey; v: number; base: number; run: string; color: string }) {
  const label = <span className="rs-run"><i style={{ background: color }} />{run}</span>
  const m = METRICS[k]
  const text = isFinite(v) ? fmtNum(v, m.decimals) : 'No route'
  if (same(k, v, base)) return <td className="num eq">{label}{text}<small>no change</small></td>
  const worse = (v > base) === (m.worse === 'up')
  const d = v - base
  return <td className="num">{label}{text}<small className={worse ? 'bad' : 'good'}>{isFinite(d) ? `${d > 0 ? '+' : '−'}${fmtNum(Math.abs(d), m.decimals)}, ` : ''}{worse ? 'worse' : 'better'}</small></td>
}

export default function Results({ set, charts }: { set: RunSet; charts: SeriesKey[] }) {
  const theme = useTheme((s) => s.theme)
  const colors = RUN_COLORS[theme]
  const { base, runs } = set
  const [extra, setExtra] = useState<SeriesKey[]>([])
  const shown = [...charts, ...extra.filter((k) => !charts.includes(k))]
  const options = useMemo(() => shown.map((k) => ({ k, option: seriesOption(k, base, runs, colors) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [shown.join(), base, runs, colors])
  const changed = METRIC_KEYS.filter((k) => runs.some((r) => !same(k, r.result.metrics[k], base.metrics[k])))
  const steady = METRIC_KEYS.filter((k) => !changed.includes(k))
  const [logRun, setLogRun] = useState(0)
  const log = (runs[logRun] ?? runs[0]).result.log
  return (
    <div className="rs">
      <ul className="rs-legend" aria-label="Runs">
        <li><i className="base" />Ordinary day</li>
        {runs.map((r, i) => <li key={r.id}><i style={{ background: colors[i] }} />{r.label}</li>)}
      </ul>
      <div className="rs-charts">
        {options.map(({ k, option }) => (
          <figure key={`${k}-${runs.map((r) => r.id).join()}`}>
            <figcaption>{SERIES[k].label} <span>{SERIES[k].unit}</span></figcaption>
            <EChart option={option} height={190} />
          </figure>
        ))}
      </div>
      {shown.length < SERIES_KEYS.length && (
        <label className="rs-add">Show another chart{' '}
          <select value="" onChange={(e) => setExtra([...extra, e.target.value as SeriesKey])}>
            <option value="" disabled>Choose a reading</option>
            {SERIES_KEYS.filter((k) => !shown.includes(k)).map((k) => <option key={k} value={k}>{SERIES[k].label}</option>)}
          </select>
        </label>
      )}

      <h3>What changed</h3>
      {changed.length > 0 ? (
        <div className="rs-tbl">
          <table>
            <thead><tr><th scope="col">Result</th><th scope="col" className="num">Ordinary day</th>{runs.map((r, i) => <th key={r.id} scope="col" className="num"><i style={{ background: colors[i] }} />{r.label}</th>)}</tr></thead>
            <tbody>
              {changed.map((k) => (
                <tr key={k}>
                  <th scope="row" title={METRICS[k].help}>{METRICS[k].label}{METRICS[k].unit && <span> ({METRICS[k].unit})</span>}</th>
                  <td className="num"><span className="rs-run"><i style={{ background: BASE_COLOR }} />Ordinary day</span>{isFinite(base.metrics[k]) ? fmtNum(base.metrics[k], METRICS[k].decimals) : 'No route'}</td>
                  {runs.map((r, i) => <Cell key={r.id} run={r.label} color={colors[i]} k={k} v={r.result.metrics[k]} base={base.metrics[k]} />)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p>Nothing measurable changed compared with an ordinary day.</p>}
      {changed.length > 0 && steady.length > 0 && <p className="rs-note">Not affected: {steady.map((k) => METRICS[k].label.toLowerCase()).join(', ')}.</p>}

      <h3>What happened, in order</h3>
      {runs.length > 1 && (
        <div className="seg sm rs-seg" role="group" aria-label="Run shown in the event list">
          {runs.map((r, i) => <button key={r.id} className={i === logRun ? 'on' : ''} aria-pressed={i === logRun} onClick={() => setLogRun(i)}>{r.label}</button>)}
        </div>
      )}
      {log.length === 0 ? <p className="rs-note">No warnings or alarms in this run.</p> : (
        <ol className="rs-log">
          {log.map((e, i) => (
            <li key={i}><time>{clock(base.config.startHour, e.min)}</time><span className="rs-sev"><i style={{ background: SEVERITY_COLOR[e.severity as Severity] }} />{SEVERITY_LABEL[e.severity as Severity]}</span><span>{e.text}</span></li>
          ))}
        </ol>
      )}
      <p className="rs-note">All results are simulated with simplified models and sample data. The same settings always give the same results, so a class can compare answers.</p>
    </div>
  )
}
