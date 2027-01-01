import { useState } from 'react'
import { ChevronDown, Eye, Undo2 } from 'lucide-react'
import { name } from '../core/catalog'
import { nearestStations } from '../core/explore'
import { nextStopIndex, unavailable, type Run } from '../core/motion'
import { lateness, possible, sightingDay, sightingsFor, type Sighting } from '../core/sightings'
import { clock, dayLabel, delayLabel } from '../core/time'
import { useApp } from './controller'

const words = { arrive: 'arrived at', depart: 'left' }

// One tap from someone beside the train moves the estimate for the rest of its
// route. It stays on this device, so the app needs no server and no other user.
export function SeenTrain({ r }: { r: Run }) {
  const a = useApp()
  const t = r.train
  const [open, setOpen] = useState(false)
  const [chosen, choose] = useState<number>()
  if (!a.clock.live || t.external || unavailable(r)) return null
  const mine = sightingsFor(a.sightings.list, t.num, r.day)
  const last = mine.at(-1)
  const soon = r.phase !== 'waiting' || r.times[1] - r.mins < 60
  if (!open && !soon && !last)
    return (
      <button className="wide-link" onClick={() => setOpen(true)}>
        <Eye size={15} /> Is an earlier run still on its way?
      </button>
    )

  function likely() {
    if (a.location) {
      for (const { code, distance } of nearestStations(a.location, 3)) {
        const i = t.stops.findIndex(([stop]) => stop === code)
        if (i >= 0 && distance < 2) return i
      }
    }
    if (last) return Math.min(t.stops.length - 1, last.index + Number(last.event === 'depart'))
    if (r.phase === 'running') return nextStopIndex(r)
    return r.phase === 'stopped' ? r.index : r.phase === 'arrived' ? t.stops.length - 1 : 0
  }
  const index = chosen ?? likely()

  function report(event: Sighting['event']) {
    const at = Date.now()
    const day = sightingDay(t, index, event, at, r.day)
    if (day === undefined) {
      a.notify('That is too far from the booked time. Check the station.')
      return
    }
    const seen = { num: t.num, day, index, event, at }
    a.sightings.add(t, seen)
    choose(undefined)
    if (day !== r.day) a.setPage({ kind: 'train', t, day })
    a.notify(
      (day === r.day ? 'Map updated · ' : 'Saved for the ' + dayLabel(day) + ' run · ') +
        delayLabel(lateness(t, seen)),
    )
  }
  return (
    <section className="seen" aria-label="Report this train">
      {last && (
        <p>
          <span>
            You saw it {last.event === 'arrive' ? 'arrive at' : 'leave'}{' '}
            <b>{name(t.stops[last.index][0])}</b> at {clock(last.at)} ·{' '}
            {delayLabel(lateness(t, last), true)}
          </span>
          <button className="text-btn" onClick={() => a.sightings.undo(t.num, r.day)}>
            <Undo2 size={13} /> Undo
          </button>
        </p>
      )}
      <label>
        <span>{last ? 'Seen it again?' : 'Can you see this train?'}</span>
        <select
          aria-label="Station where you see the train"
          value={index}
          onChange={(e) => choose(Number(e.target.value))}
        >
          {t.stops.map(([code], i) => (
            <option key={i} value={i}>
              {name(code)}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </label>
      <div className="split">
        {(['arrive', 'depart'] as const).map((event) => (
          <button
            key={event}
            className="secondary"
            disabled={!possible(t, index, event)}
            aria-label={'It just ' + words[event] + ' ' + name(t.stops[index][0])}
            onClick={() => report(event)}
          >
            It just {event === 'arrive' ? 'arrived' : 'left'}
          </button>
        ))}
      </div>
      <small>Tap when it happens. This corrects the map on your device only.</small>
    </section>
  )
}
