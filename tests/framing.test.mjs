import test from 'node:test'
import assert from 'node:assert/strict'
import { read } from './data.mjs'
import { phoneOverview, sheetInset } from '../src/core/framing.ts'

// Each ring holds differences between points in ten-thousandths of a degree.
function points(geometry) {
  const all = []
  for (const rings of geometry.coordinates)
    for (const ring of rings) {
      let x = 0,
        y = 0
      for (let i = 0; i < ring.length; i += 2)
        all.push([(x += ring[i]) / 1e4, (y += ring[i + 1]) / 1e4])
    }
  return all
}
const boundary = points(read('boundaries').country)
const ordinate = (y) => (Math.asinh(Math.tan((y * Math.PI) / 180)) * 180) / Math.PI

test('phone framing fits the whole outline of Bangladesh above the sheet', () => {
  assert(boundary.length > 1000)
  for (const [w, h, top] of [
    [320, 568, 0],
    [375, 667, 0],
    [360, 720, 0],
    [390, 844, 0],
    [393, 852, 59],
    [430, 932, 47],
    [412, 781, 0],
    [600, 800, 0],
  ]) {
    const area = h - 56 - top - 14 - sheetInset(h, 'half')
    const { zoom, center } = phoneOverview(w, area)
    const scale = (512 * 2 ** zoom) / 360
    let width = 0,
      height = 0
    for (const [lon, lat] of boundary) {
      const x = Math.abs(lon - center[0]) * scale,
        y = Math.abs(ordinate(lat) - ordinate(center[1])) * scale
      assert(x <= w / 2 - 7.9 && y <= area / 2 - 4.9)
      width = Math.max(width, x / (w / 2))
      height = Math.max(height, y / (area / 2))
    }
    assert(Math.max(width, height) > 0.93, 'the map should fill the space')
  }
})

test('the phone camera reserves the space occupied by the active sheet', () => {
  assert.equal(sheetInset(568, 'half'), 193)
  assert.equal(sheetInset(844, 'half'), 298)
  assert.equal(sheetInset(844, 'mini'), 94)
  assert.equal(sheetInset(844, 'mini', { train: true }), 110)
  assert.equal(sheetInset(844, 'half', { train: true }), 346)
  assert.equal(sheetInset(844, 'half', { station: true }), 354)
  assert.equal(sheetInset(844, 'half', { passport: true }), 414)
  assert.equal(sheetInset(568, 'half', { passport: true }), 278)
  assert.equal(sheetInset(844, 'full', { station: true }), 764)
  assert.equal(sheetInset(844, 'full', { three: true, train: true }), 187)
  assert.equal(sheetInset(844, 'half', { three: true, fullscreen: true }), 0)
})
