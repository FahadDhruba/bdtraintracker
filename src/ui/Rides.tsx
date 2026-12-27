import { Play } from 'lucide-react'
import { Cover } from './Photos'
import { landmarks, exampleTrains } from '../core/places'
import { placeAlbum } from '../core/photos'
import { adventures } from '../core/rides'
import { Panorama } from '../Panorama'
import { numbered } from '../core/catalog'
import { useApp } from './controller'
import { Heading } from './common'

export function RidePreview({ index, onChoose }: { index: number; onChoose?: () => void }) {
  const a = useApp()
  const v = adventures[index]
  return (
    <button
      className="ride-preview"
      aria-label={'Ride ' + v.title + ' in 3D'}
      onClick={onChoose || (() => a.ride(v))}
      disabled={!a.hasRails(v.num) || !numbered.has(v.num)}
    >
      <Panorama kind={v.kind} dark={a.dark} />
      <span className="ride-label">
        <strong>{v.title}</strong>
        <span>{v.place}</span>
      </span>
      <span className="play-poster">
        <Play fill="currentColor" size={12} /> Ride 3D
      </span>
    </button>
  )
}
export function WindowSeats() {
  const a = useApp()
  const places = landmarks.filter((p) => numbered.has(exampleTrains[p.id]))
  if (!places.length) return null
  return (
    <section className="window-examples">
      <Heading title="Window seats" />
      <p className="lead">Choose a place to ride past it in 3D.</p>
      <div className="rows places">
        {places.map((place) => (
          <div key={place.id} className="landmark-entry">
            <Cover small frames={placeAlbum(place.id)} />
            <button type="button" className="station-row" onClick={() => a.visit(place.id)}>
              <span className="body">
                <strong>{place.title}</strong>
                <span>{exampleTrains[place.id]}</span>
              </span>
              <Play size={16} className="blue" fill="currentColor" />
            </button>
          </div>
        ))}
      </div>
    </section>
  )
}
export function ScenicRides() {
  return (
    <>
      <Heading title="Scenic rides" />
      <div className="ride-grid">
        {adventures.map((v, i) => (
          <RidePreview index={i} key={v.num} />
        ))}
      </div>
      <WindowSeats />
    </>
  )
}
