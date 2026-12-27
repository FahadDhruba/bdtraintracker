// Delta-encoded paths in ten-thousandths of a degree. See scripts/borders.py.
import type { MultiPolygon, MultiLineString } from 'geojson'

type Paths =
  | { type: 'MultiPolygon'; coordinates: number[][][] }
  | { type: 'MultiLineString'; coordinates: number[][] }
export type Outlines = { country: Paths; edge: Paths; world: Paths; land: Paths; states: Paths }
function decodePath(values: number[]) {
  const points: number[][] = []
  let x = 0,
    y = 0
  for (let i = 0; i < values.length; i += 2)
    points.push([(x += values[i]) / 10000, (y += values[i + 1]) / 10000])
  return points
}
export function decodeShape(shape: Paths): MultiPolygon | MultiLineString {
  return shape.type === 'MultiPolygon'
    ? { type: shape.type, coordinates: shape.coordinates.map((p) => p.map(decodePath)) }
    : { type: shape.type, coordinates: shape.coordinates.map(decodePath) }
}
