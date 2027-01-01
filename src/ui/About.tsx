import { type ReactNode } from 'react'
import {
  Box,
  ChevronRight,
  Compass,
  Keyboard,
  Layers,
  Milestone,
  Share,
  TrainFront,
  Satellite,
} from 'lucide-react'
import { asof, numberFormat, since, stationList, serviceCount } from '../core/catalog'
import { dayLabel, today } from '../core/time'
import { useApp } from './controller'
import { partners } from '../core/partners'
import { site } from '../core/site'
import { features } from '../core/features'
import { Wordmark } from '../Wordmark'

function SatelliteCredit({ year }: { year: 2016 | 2025 }) {
  return year === 2025 ? (
    <p>
      Contains modified Copernicus Sentinel data (2025). We combine and colour-correct the visible
      bands of the{' '}
      <Link to="https://source.coop/tge-labs/sentinel-2-quarterly-cloudless-mosaics">
        Sentinel-2 quarterly mosaics
      </Link>{' '}
      from the Copernicus Data Space, via Taylor Geospatial.
    </p>
  ) : (
    <p>
      <Link to="https://cloudless.eox.at">EOxCloudless</Link> by{' '}
      <Link to="https://eox.at/">EOX IT Services GmbH</Link> (Contains modified Copernicus Sentinel
      data 2016). Draped over terrain under{' '}
      <Link to="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</Link>.
    </p>
  )
}

function Link({ to, children }: { to: string; children: ReactNode }) {
  return (
    <a href={to} rel="noreferrer" target="_blank">
      {children}
    </a>
  )
}
export function About() {
  const a = useApp()
  return (
    <div className="about">
      <div className="about-id">
        <img src="/icon.svg" alt="" width="42" height="42" />
        <div>
          <Wordmark />
          <span>
            Built on <Link to="https://github.com/CodeSarthak/trainradar">TrainRadar</Link> by
            Sarthak Aggarwal
          </span>
        </div>
        <button
          className="icon subtle"
          aria-label={'Share ' + site.name}
          title={'Share ' + site.name}
          onClick={() => a.show('invite')}
        >
          <Share size={18} />
        </button>
      </div>
      <div className="coverage-stats">
        <span>
          <b>{numberFormat(serviceCount())}</b> services
        </span>
        <span>
          <b>{numberFormat(stationList.length)}</b> stations
        </span>
      </div>
      <p>
        <strong>This is not an official Bangladesh Railway service.</strong> Confirm travel plans
        with <Link to={site.enquiry}>{site.enquiryName}</Link>.
      </p>
      <h3>How the map works</h3>
      <p>
        Train positions are estimates. We take the published timetable, add the delay each train
        usually has, place it on the mapped track and model how it speeds up and brakes between
        stops. A train that runs on time today will be ahead of its marker. The map has no live
        reports yet, so it can’t show today’s delay, a cancellation or a changed route.
      </p>
      <p>
        You can correct a train yourself. Open it and tap “It just arrived” or “It just left” when
        you see it. We keep that on your device for a day and a half and send it to nobody. Each
        train links to live tracking on <Link to={partners.kothay.site}>TrainKothay</Link> and
        TrainKothai, where available.
      </p>
      <p>
        A dotted route means we couldn’t match that section to a track. When train icons overlap, a
        small dot and line show where each train is estimated to be.
      </p>
      <h3>What’s included</h3>
      <p>
        Intercity trains from the timetable that took effect on {dayLabel(today(Date.parse(since)))}{' '}
        {since.slice(0, 4)}, with changes we could confirm by {dayLabel(today(Date.parse(asof)))}{' '}
        {asof.slice(0, 4)}. Mail, commuter and local trains come from TrainKothay. We include those
        it recorded at least three times in 30 days, so some short local services are missing.
        Cross-border trains are suspended and not shown.
      </p>
      <p>
        Station codes are short labels made for this map. They aren’t official Bangladesh Railway
        codes. A few small stations have an approximate position.
      </p>
      <h3>Sources & credits</h3>
      <p>
        Intercity timetable from <Link to={site.enquiry}>Bangladesh Railway</Link>. Other
        timetables, average delays and some station positions from{' '}
        <Link to={partners.kothay.site}>TrainKothay</Link>. Live pages by TrainKothay and{' '}
        <Link to={partners.kothai.site}>TrainKothai</Link>. Tracks, stations, coastline and division
        borders ©{' '}
        <Link to="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</Link> (ODbL).
        Neighbouring country borders from Natural Earth.
      </p>
      <p>
        Background map by <Link to="https://openfreemap.org/">OpenFreeMap</Link> and{' '}
        <Link to="https://openmaptiles.org/">OpenMapTiles</Link>.{' '}
        <Link to="https://registry.opendata.aws/terrain-tiles/">Mapzen terrain</Link> ·{' '}
        <Link to="/terrain-credits.txt">Terrain credits</Link>.
      </p>
      <p>
        Borders are generalised for display. They don’t settle any question about where a border
        lies.
      </p>
      <p>
        <Link to="/data/README.txt">Rail data and licence terms</Link> ·{' '}
        <Link to="/third-party-licences.txt">Software credits</Link>
      </p>
      <h3>Privacy</h3>
      <p>
        Saved trains, searches, settings and Rail Passport journeys stay in your browser. Your
        annual ticket shows totals. You can choose to include the station codes for your longest
        ride. Nearby matching runs on your device. Map providers receive tile requests for the area
        you view.
        {import.meta.env.VITE_ANALYTICS_HOST === location.hostname &&
          ' Cloudflare Web Analytics measures visits and page performance.'}
      </p>
      {!a.small && (
        <button className="wide-link" onClick={() => a.show('shortcuts')}>
          <Keyboard size={16} />
          Keyboard shortcuts <ChevronRight size={16} />
        </button>
      )}
    </div>
  )
}
export function Shortcuts() {
  return (
    <div className="shortcut-list">
      {[
        ['/', 'Search trains or stations'],
        ['Esc', 'Go back or close'],
        ['R', 'Show whole route'],
        ['F', 'Follow train'],
        ...(features.rides ? [['3', 'Enter or leave 3D']] : []),
        ['T', 'Change map time'],
        ['D', 'Toggle dark mode'],
      ].map(([k, v]) => (
        <div key={k} className="split">
          <span>{v}</span>
          <kbd>{k}</kbd>
        </div>
      ))}
      <p className="note">
        Click a selected train again to clear it. Right-click or long-press a point on the map to
        see passing trains.
      </p>
    </div>
  )
}
export function SceneInfo() {
  const a = useApp()
  const service = a.selected
  if (!service) return null
  const here = a.scenery
  const feature = a.adventure
  const status = (value: boolean | undefined, yes: string, no: string) =>
    value === undefined ? 'Loading…' : value ? yes : no
  return (
    <div className="scene-info">
      <div className="chapter-route">
        <b>{service.train.num}</b>
        <span>{feature?.title ?? service.train.name}</span>
      </div>
      <p>
        {feature
          ? 'This scenic replay follows the railway at a real crossing. We modelled the bridge, banks and skyline for this ride.'
          : 'This is a 3D reconstruction. These details reflect the area around the train.'}
      </p>
      <dl>
        <div>
          <dt>
            <TrainFront />
            Route
          </dt>
          <dd>{service.match ? 'Mapped track' : 'Approximate path'}</dd>
        </div>
        <div>
          <dt>
            <Layers />
            Terrain
          </dt>
          <dd>{status(here?.elevation, 'Elevation data', 'Illustrated')}</dd>
        </div>
        <div>
          <dt>
            <Satellite />
            Satellite
          </dt>
          <dd>
            {here
              ? here.satellite
                ? 'Sentinel-2 · ' + here.satellite
                : 'Illustrated ground'
              : 'Loading…'}
          </dd>
        </div>
        {feature ? (
          <div>
            <dt>
              <Box />
              Surroundings
            </dt>
            <dd>Hand-built scene</dd>
          </div>
        ) : (
          <>
            <div>
              <dt>
                <Compass />
                Local map
              </dt>
              <dd>{status(here?.streets, 'OpenStreetMap', 'Illustrated')}</dd>
            </div>
            <div>
              <dt>
                <Box />
                Buildings
              </dt>
              <dd>
                {here
                  ? here.buildings
                    ? numberFormat(here.buildings) +
                      ' mapped ' +
                      (here.buildings === 1 ? 'outline' : 'outlines')
                    : 'No mapped outlines'
                  : 'Loading…'}
              </dd>
            </div>
            {!!(here?.platforms || here?.illustratedPlatforms || here?.footbridges) && (
              <div>
                <dt>
                  <Milestone />
                  Stations
                </dt>
                <dd>
                  {!!here?.platforms && (
                    <span>
                      {here.platforms} mapped {here.platforms === 1 ? 'platform' : 'platforms'}
                    </span>
                  )}
                  {!!here?.footbridges && (
                    <span>
                      {here.footbridges} mapped{' '}
                      {here.footbridges === 1 ? 'footbridge' : 'footbridges'}
                    </span>
                  )}
                  {!!here?.illustratedPlatforms && <span>Illustrated platforms</span>}
                </dd>
              </div>
            )}
          </>
        )}
      </dl>
      {here?.satellite && <SatelliteCredit year={here.satellite} />}
      {!!here?.landmarks?.length && <p>Modelled nearby · {here.landmarks.join(' · ')}</p>}
      {here?.tracks && <p>Nearby tracks and sidings follow mapped rail lines.</p>}
      {!!here?.illustratedBuildings && (
        <p>
          The local map is unavailable. We added {numberFormat(here.illustratedBuildings)}{' '}
          {here.illustratedBuildings === 1 ? 'building' : 'buildings'} as scenery.
        </p>
      )}
      <p>
        The window follows the first coach. Terrain is smoothed near the track. The train’s
        position, platform choice and building heights are approximate. Trees, people, lighting and
        façades are illustrated. A nearby landmark may be hidden by buildings.
      </p>
      <button className="source-link" onClick={() => a.show('about')}>
        Sources &amp; credits <ChevronRight size={15} />
      </button>
    </div>
  )
}
