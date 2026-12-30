import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { installNetwork } from '../src/core/catalog.ts'
import { installRails } from '../src/core/geometry.ts'

export const dir = process.env.RAIL_DATA
  ? pathToFileURL(resolve(process.env.RAIL_DATA) + '/')
  : new URL('../public/data/', import.meta.url)
export const file = (name) => readFileSync(new URL(name, dir))
export const read = (name) => JSON.parse(gunzipSync(file(name + '.bin')))
// Tests of report rules need trains that normally run on time, so their
// expected and booked times agree. Leave out the usual delays for those.
export const onTime = (network) => ({
  ...network,
  trains: network.trains.map((t) => (t[5].some((s) => s >= 50) ? t.with(5, []) : t)),
})
export function load({ punctual = false } = {}) {
  const network = read('services')
  installNetwork(punctual ? onTime(network) : network)
  installRails(read('alignments'))
}
