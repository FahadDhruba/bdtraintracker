"""Build the map outline of Bangladesh from OpenStreetMap and Natural Earth.

OpenStreetMap supplies the coast and the country and division borders. Its
country relation includes territorial waters, so the coastline cuts it to land.
Natural Earth supplies the surrounding land and the neighbours' borders.
Run fetch-osm.sh first, then: python scripts/borders.py
"""

from collections import Counter
import gzip
import json
from math import asinh, pi, radians, tan
from pathlib import Path

import numpy as np
from shapely import STRtree, get_parts, line_interpolate_point, make_valid, set_precision
from shapely.geometry import LineString, Point, box, shape
from shapely.ops import linemerge, polygonize, unary_union

from bangladesh import ROOT, divisions, outline, read

REGION = box(74, 11, 106, 35)
ORIGIN = (90, 24)


def natural(cache, name):
    data = json.loads((cache / f'ne_10m_{name}.geojson').read_text(encoding='utf-8'))
    for f in data['features']:
        yield f['properties'], shape(f['geometry'])


def polygons(geometry, smallest=0):
    return [p for p in get_parts(geometry) if p.geom_type == 'Polygon' and p.area > smallest]


def lines(geometry, shortest=0):
    parts = [p for p in get_parts(geometry) if p.geom_type == 'LineString']
    if not parts:
        return []
    merged = linemerge(parts) if len(parts) > 1 else parts[0]
    return [p for p in get_parts(merged) if p.length > shortest]


def encode(coords):
    path, x, y = [], 0, 0
    for lon, lat in coords:
        u, v = round(lon * 10000), round(lat * 10000)
        path.extend((u - x, v - y))
        x, y = u, v
    return path


def areas(parts):
    return {
        'type': 'MultiPolygon',
        'coordinates': [[encode(r.coords) for r in (p.exterior, *p.interiors)] for p in parts],
    }


def paths(parts):
    return {'type': 'MultiLineString', 'coordinates': [encode(p.coords) for p in parts]}


def flat(parts, tolerance):
    result = []
    for p in parts:
        ring = p.exterior if p.geom_type == 'Polygon' else p
        row = []
        for x, y in ring.simplify(tolerance).coords:
            row.append(round((x - ORIGIN[0]) * 1000))
            row.append(round((asinh(tan(radians(y))) * 180 / pi - ORIGIN[1]) * 1000))
        result.append(row)
    return result


def coast(cache, whole):
    """Keep the parts of a country that lie on the land side of the coastline."""
    ways = [LineString([(p['lon'], p['lat']) for p in w['geometry']]) for w in read(cache, 'coast')]
    shore = [p for w in ways for p in lines(w.intersection(whole))]
    # OpenStreetMap draws a coastline with the land on its left.
    left, right = [], []
    for line in shore:
        i = len(line.coords) // 2
        (ax, ay), (bx, by) = line.coords[i - 1 : i + 1]
        size = ((bx - ax) ** 2 + (by - ay) ** 2) ** 0.5
        if not size:
            continue
        x, y = (ax + bx) / 2, (ay + by) / 2
        dx, dy = -(by - ay) / size * 1e-6, (bx - ax) / size * 1e-6
        left.append(Point(x + dx, y + dy))
        right.append(Point(x - dx, y - dy))
    faces = list(polygonize(unary_union([whole.boundary, *shore])))
    dry, wet = STRtree(left), STRtree(right)
    land = []
    for face in faces:
        if not whole.contains(face.representative_point()):
            continue
        votes = len(dry.query(face, 'contains')) - len(wet.query(face, 'contains'))
        if votes > 0:
            land.append(face)
    return unary_union(land)


def layers(cache):
    land = unary_union([make_valid(g).intersection(REGION) for _, g in natural(cache, 'land')])
    whole = outline(read(cache, 'country')[0])
    country = set_precision(coast(cache, whole).simplify(0.0008), 0.0001)
    country = unary_union(polygons(country, 0.0001))
    # Only the land border gets a line. The coast and the islands of the
    # Sundarbans already show where land meets water.
    edge = whole.boundary.intersection(country.buffer(0.03)).simplify(0.0008)
    edge = lines(set_precision(edge, 0.0001), 0.01)
    regions = divisions(cache)
    # Shared edges appear in two outlines. Keep those away from the country edge.
    inner = unary_union([d.boundary for d in regions.values()]).intersection(country.buffer(-0.004))
    states = [p.simplify(0.0008) for p in lines(inner, 0.02)]
    states = lines(set_precision(unary_union(states), 0.0001), 0.02)
    pairs = [{'IND', 'NPL'}, {'IND', 'BTN'}, {'IND', 'MMR'}]
    world = [
        g.intersection(REGION).simplify(0.004)
        for p, g in natural(cache, 'admin_0_boundary_lines_land')
        if {p['ADM0_A3_L'], p['ADM0_A3_R']} in pairs
    ]
    world = lines(set_precision(unary_union([g for g in world if not g.is_empty]), 0.0001))
    ground = set_precision(unary_union([land.simplify(0.003), country]), 0.0001)
    # The browser searches these areas. They are never drawn.
    search = {
        name: set_precision(make_valid(d.simplify(0.002)), 0.0001)
        for name, d in sorted(regions.items())
    }
    return country, edge, states, world, polygons(ground, 0.00005), search


def neighbours(cache, country):
    found = {}
    near = [
        (p['NAME'], g.intersection(REGION))
        for p, g in natural(cache, 'admin_0_countries')
        if p['ADM0_A3'] in ('IND', 'MMR')
    ]
    ring = max(polygons(country), key=lambda p: p.area).exterior
    for p in line_interpolate_point(ring, np.arange(0, ring.length, 0.018)):
        distance, name = min((g.distance(p), n) for n, g in near)
        if distance < 0.03:
            found[(round(p.x, 3), round(p.y, 3))] = name
    return [[x, y, n] for (x, y), n in found.items()]


def main():
    cache = ROOT / '.cache' / 'bd'
    data = ROOT / 'public' / 'data'
    country, edge, states, world, land, search = layers(cache)
    for name, lon, lat in [
        ('Dhaka', 90.41, 23.73),
        ("Cox's Bazar", 91.99, 21.44),
        ('Tetulia', 88.35, 26.49),
        ("Saint Martin's", 92.323, 20.627),
        ('Bandarban', 92.4, 21.8),
    ]:
        if country.distance(Point(lon, lat)) > 0.005:
            raise ValueError(name + ' is outside the country')
    for name, lon, lat in [('Kolkata', 88.36, 22.57), ('Agartala', 91.28, 23.83)]:
        if country.contains(Point(lon, lat)):
            raise ValueError(name + ' is inside the country')

    def save(name, value):
        raw = json.dumps(value, separators=(',', ':')).encode()
        (data / f'{name}.bin').write_bytes(gzip.compress(raw, mtime=0))

    parts = polygons(country)
    save(
        'boundaries',
        dict(
            country=areas(parts),
            edge=paths(edge),
            world=paths(world),
            states=paths(states),
            land=areas(land),
        ),
    )
    save('regions', {k: areas(polygons(v))['coordinates'] for k, v in search.items()})
    index = neighbours(cache, country)
    save('neighbours', index)
    first = dict(
        land=flat([p for p in land if p.area > 0.004], 0.02),
        country=flat([p for p in parts if p.area > 0.002], 0.01),
        edge=flat(edge, 0.01),
        states=flat(states, 0.012),
        borders=flat(world, 0.02),
    )
    path = Path(ROOT / 'src' / 'overview.json')
    path.write_text(json.dumps(first, separators=(',', ':')), encoding='utf-8')
    print('Bounds', [round(v, 3) for v in country.bounds])
    print('Parts', len(parts), 'division lines', len(states), Counter(n for *_, n in index))
    print('Overview', path.stat().st_size, 'boundaries', (data / 'boundaries.bin').stat().st_size)


if __name__ == '__main__':
    main()
