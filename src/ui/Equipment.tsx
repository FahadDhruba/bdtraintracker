import { useState } from 'react'
import { TrainFront } from 'lucide-react'
import { type Run } from '../core/motion'
import { stock, coachName } from '../core/fleet'
import { trainAlbum, coachAlbum } from '../core/photos'
import { AlbumStrip, Cover } from './Photos'
import { checkFormation } from '../core/reports'
import { Heading } from './common'
import { useApp } from './controller'
import { SourceLink, Facts } from './detailParts'

export function Equipment({ r }: { r: Run }) {
  const t = r.train
  const a = useApp()
  const s = stock(t, r.fix)
  const archive = trainAlbum(t)
  const listed = a.formations[t.num]
  const [loading, setLoading] = useState(false)
  const [none, setNone] = useState(false)
  async function check() {
    setLoading(true)
    try {
      const coaches = await checkFormation(t, r.day)
      a.setFormations((prev) => ({ ...prev, [t.num]: coaches }))
    } catch {
      setNone(true)
    } finally {
      setLoading(false)
    }
  }
  const order = s.coaches ?? listed
  const [coach, setCoach] = useState(0)
  const [flip, setFlip] = useState(false)
  const layout = flip ? order?.slice().reverse() : order
  return (
    <div className="equipment">
      <Heading title={s.title}>
        {(s.cars || order) && <span className="badge">{order?.length || s.cars} coaches</span>}
      </Heading>
      <p className="stock-type">{s.kind}</p>
      {!!archive.length && <AlbumStrip frames={archive} />}
      <p className="lead">{s.blurb}</p>
      {s.facts.length > 0 && <Facts facts={s.facts} />}
      {!order && !t.regional && (
        <button className="secondary wide" disabled={loading || none} onClick={check}>
          <TrainFront size={15} />
          {loading ? 'Checking formation…' : none ? 'No coach order returned' : 'Check coach order'}
        </button>
      )}
      {layout?.length ? (
        <div>
          <Heading title="Coach order">
            <button
              className="text-btn"
              onClick={() => {
                setFlip(!flip)
                setCoach(layout.length - 1 - coach)
              }}
            >
              Reverse view
            </button>
          </Heading>
          <p className="note">Usual order from {t.from}. Formations can change.</p>
          <div className="coach-grid">
            {layout.map((c, i) => (
              <button
                key={i}
                aria-pressed={coach === i}
                title={coachName(c)}
                onClick={() => setCoach(i)}
                className={'coach ' + (coach === i ? 'chosen' : '')}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="car-label">
            <Cover frames={coachAlbum(layout[coach])} small />
            <span>
              {layout[coach]} · {coachName(layout[coach])}
            </span>
            <b>
              {flip ? layout.length - coach : coach + 1} of {layout.length}
            </b>
          </div>
        </div>
      ) : null}
      {s.source && <SourceLink href={s.source}>{s.sourceName}</SourceLink>}
    </div>
  )
}
