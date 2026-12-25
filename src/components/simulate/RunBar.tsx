import { useLab } from '../../store/lab'

/** Progress of the running experiment, with a way to stop it. */
export default function RunBar({ what }: { what: string }) {
  const job = useLab((s) => s.job)
  const cancel = useLab((s) => s.cancel)
  if (job?.for !== what) return null
  const pct = Math.round(job.progress * 100)
  return (
    <div className="runbar">
      <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Simulation progress"><div className="bar"><i style={{ width: `${pct}%` }} /></div></div>
      <span>Simulating the city, {pct} %</span>
      <button className="btn" onClick={cancel}>Stop</button>
    </div>
  )
}
