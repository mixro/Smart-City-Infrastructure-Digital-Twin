"""
Build the bundled road network and building footprints from an Overture Maps extract.

Input : segment GeoJSON and building GeoJSON written by fetch_overture.py
Output: src/data/roads.json, src/data/buildings.json

Road data © OpenStreetMap contributors (ODbL), distributed by the Overture Maps Foundation.
Coordinates are converted to the app's local frame (metres east/north of ORIGIN in src/engine/geo.ts).

Usage: python3 build_network.py seg.geojson bld.geojson ../../src/data
"""
import json, math, sys, collections
from shapely.geometry import LineString, Polygon, box, shape
from shapely.ops import substring

ORIGIN_LON, ORIGIN_LAT = 39.2745, -6.8165
MLAT = 110574
MLON = 111320 * math.cos(math.radians(ORIGIN_LAT))
HALF_X, HALF_Y = 1250, 1100  # demo zone half-extent (m)

def to_local(lon, lat):
    return ((lon - ORIGIN_LON) * MLON, (lat - ORIGIN_LAT) * MLAT)

DRIVABLE = {'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential', 'living_street'}
# hw class → (model class, lanes, capacity veh/h both directions, free speed km/h)
PARAMS = {
    'trunk': ('arterial', 4, 3400, 50),
    'primary': ('arterial', 4, 3000, 50),
    'secondary': ('collector', 2, 1900, 40),
    'tertiary': ('collector', 2, 1500, 40),
    'unclassified': ('local', 2, 900, 30),
    'residential': ('local', 2, 800, 30),
    'living_street': ('local', 1, 400, 20),
}
RANK = {'trunk': 6, 'primary': 5, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'residential': 1, 'living_street': 0}

def oneway_of(p):
    ar = p.get('access_restrictions') or []
    general_denied = any(r['access_type'] == 'denied' and not r.get('when') for r in ar)
    if general_denied:
        return None  # bus-only / private: not part of the general traffic network
    for r in ar:
        w = r.get('when') or {}
        if r['access_type'] == 'denied' and w.get('heading') == 'backward' and not w.get('mode') and not w.get('vehicle'):
            return 'fwd'
        if r['access_type'] == 'denied' and w.get('heading') == 'forward' and not w.get('mode') and not w.get('vehicle'):
            return 'bwd'
    return 'no'

def build_roads(path):
    feats = json.load(open(path))['features']
    zone = box(-HALF_X, -HALF_Y, HALF_X, HALF_Y)
    pieces = []  # (a, b, coords, props)
    bcount = 0
    for f in feats:
        p = f['properties']
        if p.get('subtype') != 'road' or p.get('class') not in DRIVABLE:
            continue
        flags = json.dumps(p.get('road_flags') or [])
        if 'is_under_construction' in flags and '"between": null' in flags:
            continue
        ow = oneway_of(p)
        if ow is None:
            continue
        g = f['geometry']
        if g['type'] != 'LineString':
            continue
        line = LineString([to_local(*c[:2]) for c in g['coordinates']])
        if not line.intersects(zone):
            continue
        cons = sorted(p.get('connectors') or [], key=lambda c: c['at'])
        if not cons or cons[0]['at'] > 1e-6:
            cons = [{'connector_id': f"{p['id']}:s", 'at': 0.0}] + cons
        if cons[-1]['at'] < 1 - 1e-6:
            cons = cons + [{'connector_id': f"{p['id']}:e", 'at': 1.0}]
        name = (p.get('names') or {}).get('primary')
        for c0, c1 in zip(cons, cons[1:]):
            if c1['at'] - c0['at'] <= 0:
                continue
            seg = substring(line, c0['at'], c1['at'], normalized=True)
            if seg.length < 0.5:
                continue
            a, b = c0['connector_id'], c1['connector_id']
            if ow == 'bwd':
                seg = LineString(list(seg.coords)[::-1]); a, b = b, a
            inside0 = zone.contains(shape({'type': 'Point', 'coordinates': seg.coords[0]}))
            inside1 = zone.contains(shape({'type': 'Point', 'coordinates': seg.coords[-1]}))
            if not (inside0 and inside1):
                clipped = seg.intersection(zone)
                if clipped.is_empty or clipped.geom_type != 'LineString' or clipped.length < 5:
                    continue
                # boundary nodes get synthetic ids
                if not inside0:
                    bcount += 1; a = f'edge{bcount}'
                if not inside1:
                    bcount += 1; b = f'edge{bcount}'
                seg = clipped
            pieces.append({'a': a, 'b': b, 'pts': list(seg.coords), 'hw': p['class'], 'name': name, 'oneway': ow != 'no'})

    # merge degree-2 chains with the same attributes
    def key(e): return (e['hw'], e['name'], e['oneway'])
    alive = dict(enumerate(pieces))
    inc = collections.defaultdict(set)
    for i, e in alive.items():
        inc[e['a']].add(i); inc[e['b']].add(i)
    changed = True
    while changed:
        changed = False
        for n in list(inc):
            ids = inc[n]
            if len(ids) != 2:
                continue
            i, j = tuple(ids)
            if i == j or i not in alive or j not in alive:
                continue
            e1, e2 = alive[i], alive[j]
            if key(e1) != key(e2):
                continue
            # orient e1 to end at n, e2 to start at n
            if e1['oneway']:
                if not (e1['b'] == n and e2['a'] == n):
                    if e2['b'] == n and e1['a'] == n:
                        e1, e2, i, j = e2, e1, j, i
                    else:
                        continue
            else:
                if e1['b'] != n:
                    e1 = {**e1, 'a': e1['b'], 'b': e1['a'], 'pts': e1['pts'][::-1]}
                if e2['a'] != n:
                    e2 = {**e2, 'a': e2['b'], 'b': e2['a'], 'pts': e2['pts'][::-1]}
            if e1['a'] == e2['b']:
                continue  # would form a loop
            merged = {**e1, 'b': e2['b'], 'pts': e1['pts'] + e2['pts'][1:]}
            del alive[j]
            alive[i] = merged
            inc[n] = set()
            inc[e2['b']].discard(j); inc[e2['b']].add(i)
            changed = True
    edges = list(alive.values())

    # largest connected component (ignoring direction). One-way streets cut by the zone boundary
    # become entry or exit gateways: the app spawns and removes vehicles there.
    adj = collections.defaultdict(set)
    for e in edges:
        adj[e['a']].add(e['b']); adj[e['b']].add(e['a'])
    seen, best = set(), set()
    for n in adj:
        if n in seen: continue
        comp, stack = set(), [n]
        while stack:
            u = stack.pop()
            if u in comp: continue
            comp.add(u); stack.extend(adj[u] - comp)
        seen |= comp
        if len(comp) > len(best): best = comp
    edges = [e for e in edges if e['a'] in best]

    # node ids and positions
    pos = {}
    for e in edges:
        pos.setdefault(e['a'], e['pts'][0]); pos.setdefault(e['b'], e['pts'][-1])
    order = sorted(pos, key=lambda n: (-round(pos[n][1], -1), pos[n][0]))
    nid = {n: f'J{i + 1:04d}' for i, n in enumerate(order)}
    nodes = [[nid[n], round(pos[n][0], 1), round(pos[n][1], 1)] for n in order]

    def simplify(pts):
        ls = LineString(pts).simplify(0.8, preserve_topology=False)
        return [[round(x, 1), round(y, 1)] for x, y in ls.coords]

    edges.sort(key=lambda e: (-RANK[e['hw']], -LineString(e['pts']).length))
    out = []
    unnamed = collections.Counter()
    for i, e in enumerate(edges):
        cls, lanes, cap, spd = PARAMS[e['hw']]
        if e['oneway']:
            cap = int(cap * 0.6)
        name = e['name']
        if not name:
            unnamed[e['hw']] += 1
            name = f"Unnamed {e['hw'].replace('_', ' ')} road"
        out.append({'id': f'R{i + 1:04d}', 'name': name, 'hw': e['hw'], 'cls': cls, 'a': nid[e['a']], 'b': nid[e['b']],
                    'oneway': e['oneway'], 'lanes': lanes, 'capacity': cap, 'freeSpeed': spd, 'pts': simplify(e['pts'])})
    return {'source': 'OpenStreetMap contributors via Overture Maps (release 2026-11-18.0), ODbL', 'nodes': nodes, 'edges': out}

def build_buildings(path):
    feats = json.load(open(path))['features']
    out = []
    for f in feats:
        g = f['geometry']
        if g['type'] == 'MultiPolygon':
            g = {'type': 'Polygon', 'coordinates': max(g['coordinates'], key=lambda r: len(r[0]))}
        if g['type'] != 'Polygon':
            continue
        poly = Polygon([to_local(*c[:2]) for c in g['coordinates'][0]])
        c = poly.centroid
        if abs(c.x) > HALF_X + 50 or abs(c.y) > HALF_Y + 50 or poly.area < 12:
            continue
        rr = poly.minimum_rotated_rectangle
        xs = list(rr.exterior.coords)[:4]
        l1 = math.dist(xs[0], xs[1]); l2 = math.dist(xs[1], xs[2])
        ang = math.atan2(xs[1][1] - xs[0][1], xs[1][0] - xs[0][0])
        # shrink the rectangle to keep the footprint area
        k = math.sqrt(poly.area / max(1e-6, l1 * l2))
        p = f['properties']
        h = p.get('height')
        floors = p.get('num_floors')
        if h is None and floors is not None:
            h = floors * 3.2
        out.append([round(c.x, 1), round(c.y, 1), round(l1 * k, 1), round(l2 * k, 1), round(ang, 3), round(h, 1) if h else 0])
    return {'source': 'OpenStreetMap contributors and others via Overture Maps (release 2026-11-18.0), ODbL', 'b': out}

if __name__ == '__main__':
    seg, bld, outdir = sys.argv[1:4]
    r = build_roads(seg)
    json.dump(r, open(f'{outdir}/roads.json', 'w'), separators=(',', ':'))
    b = build_buildings(bld)
    json.dump(b, open(f'{outdir}/buildings.json', 'w'), separators=(',', ':'))
    print('nodes', len(r['nodes']), 'edges', len(r['edges']), 'buildings', len(b['b']))
    print(collections.Counter(e['hw'] for e in r['edges']))
