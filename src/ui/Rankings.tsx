import { useMemo } from 'react'
import { trains, numberFormat, shortDistance, type Train } from '../core/catalog'
import { route } from '../core/geometry'
import { dayLabel } from '../core/time'
import { busiestStations } from '../core/explore'
import { useApp } from './controller'
import { Back, Row, StationRow } from './common'

// Split the ranking only once local services are in the timetable.
const localService = () => trains.some(shortDistance)
let longest: { t: Train; d: number }[] | undefined
function getLongest() {
  if (!longest)
    longest = trains
      .map((t) => ({ t, d: route(t).total }))
      .sort((a, b) => b.d - a.d)
      .slice(0, 25)
  return longest
}
function StationRanking() {
  const a = useApp()
  const traffic =
    (a.page.kind === 'rank' && a.page.traffic) || (localService() ? 'intercity' : 'all')
  const ranked = useMemo(() => busiestStations(a.day, traffic), [a.day, traffic, trains])
  return (
    <>
      {localService() && (
        <div className="segmented full traffic-mode">
          {(
            [
              ['intercity', 'Intercity & mail'],
              ['local', 'Commuter & local'],
              ['all', 'All'],
            ] as const
          ).map(([k, label]) => (
            <button
              key={k}
              className={traffic === k ? 'chosen' : ''}
              aria-pressed={traffic === k}
              onClick={() => a.setPage({ kind: 'rank', sort: 'busy', traffic: k })}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      <div className="ranking-label">
        <span>{dayLabel(a.day, true)} · Scheduled stops</span>
        <span>Trains</span>
      </div>
      <div className="rows ranking-list">
        {ranked.map((r, i) => (
          <StationRow code={r.code} key={r.code} rank={i + 1} meta={numberFormat(r[traffic])} />
        ))}
      </div>
      <p className="note">
        Includes origins and destinations. Only trains in this timetable are counted.
      </p>
    </>
  )
}
export function Ranked() {
  const a = useApp()
  const sort = a.page.kind === 'rank' ? a.page.sort : 'speed'
  const title = {
    speed: 'Fastest now',
    busy: 'Busy stations',
    distance: 'Longest routes',
  }[sort]
  const list =
    sort === 'speed'
      ? [...a.all]
          .filter((r) => !r.halt && r.match && r.speedKnown)
          .sort((a, b) => b.speed - a.speed)
          .slice(0, 25)
      : []
  return (
    <>
      <Back label="Explore" />
      <h1>{title}</h1>
      {sort === 'busy' ? (
        <StationRanking />
      ) : (
        <>
          <p className="lead">
            {
              {
                speed: 'Ranked by speed estimated from the timetable and the mapped route.',
                distance: 'Longest services in this timetable by route distance.',
              }[sort]
            }
          </p>
          <div className="rows">
            {sort === 'distance' &&
              a.tracks &&
              getLongest().map((r) => (
                <Row key={r.t.num} train={r.t} meta={numberFormat(r.d) + ' km'} />
              ))}
            {list.map((r) => (
              <Row key={r.id} r={r} />
            ))}
          </div>
        </>
      )}
    </>
  )
}
