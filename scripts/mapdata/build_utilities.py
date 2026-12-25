"""
Build real-geometry context for the utility layers from Overture Maps (OpenStreetMap-derived) extracts.

Traced: the Msimbazi River channel, from Sentinel-2 imagery (the map line is 10-40 m off the present channel).
Real (from the map data): stream and drain centrelines, ponds, the mapped substation and its high-voltage tower line, mapped traffic signals, water towers, and the
footprints of the public facilities used in the model.
Modelled (derived here): flood-prone cells (stretches of real streams where they meet main roads),
drainage catchments (land nearest each reach), water service zones.

Usage: python3 build_utilities.py <dir with water/infrastructure/bld/seg geojson> ../../src/data
"""
import collections, heapq, json, math, sys
from shapely.geometry import LineString, MultiLineString, Point, Polygon, box, shape
from shapely.ops import substring, unary_union

ORIGIN_LON, ORIGIN_LAT = 39.2745, -6.8165
MLAT = 110574
MLON = 111320 * math.cos(math.radians(ORIGIN_LAT))
HALF_X, HALF_Y = 1250, 1100
ZONE = box(-HALF_X, -HALF_Y, HALF_X, HALF_Y)

def loc(c): return ((c[0] - ORIGIN_LON) * MLON, (c[1] - ORIGIN_LAT) * MLAT)
def to_local(geom):
    g = geom
    if g['type'] == 'Point': return Point(loc(g['coordinates']))
    if g['type'] == 'LineString': return LineString([loc(c) for c in g['coordinates']])
    if g['type'] == 'Polygon': return Polygon([loc(c) for c in g['coordinates'][0]], [[loc(c) for c in r] for r in g['coordinates'][1:]])
    if g['type'] == 'MultiPolygon': return unary_union([Polygon([loc(c) for c in p[0]]) for p in g['coordinates']])
    return shape(g)
def pts(line, tol=1.0): return [[round(x, 1), round(y, 1)] for x, y in line.simplify(tol).coords]
def ring(poly, tol=4.0):
    p = poly.simplify(tol)
    if p.geom_type != 'Polygon': p = max(p.geoms, key=lambda q: q.area)
    return [[round(x, 1), round(y, 1)] for x, y in list(p.exterior.coords)[:-1]]
def lines_of(g):
    if g.is_empty: return []
    if g.geom_type == 'LineString': return [g]
    if g.geom_type == 'MultiLineString': return list(g.geoms)
    if g.geom_type == 'GeometryCollection': return [x for x in g.geoms if x.geom_type == 'LineString']
    return []

src, out = sys.argv[1], sys.argv[2]
water = json.load(open(f'{src}/water.geojson'))['features']
infra = json.load(open(f'{src}/infrastructure.geojson'))['features']
blds = json.load(open(f'{src}/bld.geojson'))['features']
roads = json.load(open(f'{out}/roads.json'))

# ---------------- streams and drains
waterways = []  # (class, LineString)
river, ponds = [], []
# channel centreline traced from cloud-free Sentinel-2 scenes, July-October 2026 (10 m pixels, so about +/- 5 m)
RIVER_TRACE = [(-1251, 152), (-1201, 196), (-1167, 239), (-1142, 289), (-1132, 339), (-1123, 402), (-1107, 464), (-1092, 527),
               (-1070, 583), (-1039, 633), (-1014, 668), (-995, 706), (-982, 746), (-939, 783), (-889, 833), (-832, 877), (-776, 921),
               (-739, 967), (-707, 1021), (-692, 1064), (-684, 1127)]
river.append({'name': 'Msimbazi River', 'width': 18, 'pts': pts(LineString(RIVER_TRACE).intersection(ZONE), 0.5)})
for f in water:
    p = f['properties']
    g = to_local(f['geometry'])
    if p['class'] in ('stream', 'drain', 'ditch', 'canal'):
        for l in lines_of(g.intersection(ZONE.buffer(150))):
            waterways.append((p['class'], l))
    elif p['class'] == 'river':
        pass  # replaced by RIVER_TRACE below
    elif p['class'] in ('reservoir', 'pond', 'water') and g.geom_type in ('Polygon', 'MultiPolygon'):
        gi = g.intersection(ZONE)
        if ['natural', 'wetland'] in [list(t) for t in p.get('source_tags') or []]: continue  # seasonal wetland: see build_context.py
        if gi.area > 300: ponds.append({'name': (p.get('names') or {}).get('primary') or 'Pond', 'poly': ring(gi, 2)})

# graph over all waterways, endpoints snapped to 6 m
SNAP = 6.0
def key(c): return (round(c[0] / SNAP), round(c[1] / SNAP))
adj = collections.defaultdict(list)
coord = {}
for cls, l in waterways:
    cs = list(l.coords)
    for a, b in zip(cs, cs[1:]):
        ka, kb = key(a), key(b)
        if ka == kb: continue
        coord[ka], coord[kb] = a, b
        d = math.dist(a, b) * (1.0 if cls == 'stream' else 1.6)  # prefer the natural streams
        adj[ka].append((kb, d)); adj[kb].append((ka, d))
def nearest(p): return min(coord, key=lambda k: math.dist(coord[k], p))
def path(a, b):
    s, t = nearest(a), nearest(b)
    dist, prev, pq = {s: 0}, {}, [(0, s)]
    while pq:
        d, u = heapq.heappop(pq)
        if u == t: break
        if d > dist[u]: continue
        for v, w in adj[u]:
            if d + w < dist.get(v, 1e18):
                dist[v] = d + w; prev[v] = u; heapq.heappush(pq, (d + w, v))
    seq = [t]
    while seq[-1] != s: seq.append(prev[seq[-1]])
    return LineString([coord[k] for k in reversed(seq)])

main = path((-541, -803), (-473, 1100)).intersection(ZONE)
main = max(lines_of(main), key=lambda l: l.length)
d_j1 = main.project(Point(-675, -38)); d_j2 = main.project(Point(-441, 525))
reaches = {
    'D1-N': substring(main, 0, d_j1),          # upper reach (south, Mchikichini)
    'D1-M': substring(main, d_j1, d_j2),       # middle reach
    'D1-S': substring(main, d_j2, main.length),  # lower reach, outlet towards the Msimbazi
    'D2': path((-1104, -219), (-675, -38)),     # western tributary
}
for k, v in reaches.items(): print(k, round(v.length), file=sys.stderr)

# ---------------- flood cells: stretch of each reach where it meets a main road, buffered (modelled)
major = [LineString(e['pts']) for e in roads['edges'] if e['hw'] in ('trunk', 'primary', 'secondary', 'tertiary')]
major_u = unary_union(major)
def cell_on(reach, prefer=0.5):
    hits = reach.intersection(major_u)
    cands = [reach.project(g) for g in (hits.geoms if hasattr(hits, 'geoms') else [hits]) if not g.is_empty]
    target = reach.length * prefer
    s = min(cands, key=lambda d: abs(d - target)) if cands else target
    seg = substring(reach, max(0, s - 170), min(reach.length, s + 170))
    poly = seg.buffer(75, cap_style=1, join_style=1).intersection(ZONE)
    c = reach.interpolate(s)
    return poly, (round(c.x, 1), round(c.y, 1))
flood = {}
for fid, rid, pref in (('FC-1', 'D1-N', 0.55), ('FC-3', 'D1-M', 0.35), ('FC-2', 'D1-S', 0.5)):
    poly, c = cell_on(reaches[rid], pref)
    if fid == 'FC-2':  # Jangwani: where the lower stream passes under Morogoro Road, the stretch that floods in practice
        morogoro = unary_union([LineString(e['pts']) for e in roads['edges'] if e['name'] == 'Morogoro Road'])
        hit = main.intersection(morogoro)
        s = main.project(hit.centroid)
        poly = substring(main, s - 120, s + 170).buffer(75, join_style=1).difference(Polygon(flood['FC-3']['poly']).buffer(8))
        poly = max(poly.geoms, key=lambda q: q.area) if hasattr(poly, 'geoms') else poly
        c = (round(hit.centroid.x, 1), round(hit.centroid.y, 1))
    flood[fid] = {'poly': ring(poly, 3), 'center': c, 'reach': rid}

# ---------------- partitions by nearest feature on a 40 m grid (modelled)
def partition(features, clip=None, step=40):
    cells = collections.defaultdict(list)
    y = -HALF_Y
    while y < HALF_Y:
        x = -HALF_X
        while x < HALF_X:
            p = Point(x + step / 2, y + step / 2)
            if clip is None or clip.contains(p):
                k = min(features, key=lambda f: features[f].distance(p))
                cells[k].append(box(x, y, x + step, y + step))
            x += step
        y += step
    return {k: unary_union(v).buffer(1).buffer(-1) for k, v in cells.items()}
catch_of = {'D1-N': 'C1', 'D1-M': 'C2', 'D2': 'C3', 'D1-S': 'C4'}
drain_area = unary_union(list(reaches.values())).buffer(480)
cat = partition({catch_of[r]: g for r, g in reaches.items()}, clip=drain_area)
catchments = {k: ring(v.simplify(20), 0) for k, v in cat.items()}
zones = partition({'WZ-A': Point(-750, -450), 'WZ-B': Point(-350, 750), 'WZ-C': Point(600, 50)}, step=50)
water_zones = {k: ring(v.simplify(20), 0) for k, v in zones.items()}

# minor drains (context layer), clipped to the zone
drains = [pts(l, 1.5) for cls, l in waterways if cls in ('drain', 'ditch', 'canal') for l in lines_of(l.intersection(ZONE)) if l.length > 15]

# ---------------- power: mapped substation and HV tower line
sub, towers, signals, wtowers = None, [], [], []
for f in infra:
    p = f['properties']; g = to_local(f['geometry'])
    if p['class'] == 'substation' and g.geom_type == 'Polygon' and ZONE.contains(g.centroid): sub = g
    elif p['class'] in ('power_tower', 'portal'): towers.append(g)
    elif p['class'] == 'traffic_signals' and ZONE.contains(g): signals.append([round(g.x, 1), round(g.y, 1)])
    elif p['class'] == 'artwork' and (p.get('names') or {}).get('primary') == 'Traffic Lights' and ZONE.contains(g):
        signals.append([round(g.x, 1), round(g.y, 1)])  # signals tagged as artwork by mistake; most sit beside a mapped signal
    elif p['class'] == 'water_tower' and ZONE.contains(g): wtowers.append([round(g.x, 1), round(g.y, 1)])
# overhead lines as mapped, clipped to the zone and drawn from the zone edge to the substation
hv = []
for f in infra:
    if f['properties']['class'] != 'power_line': continue
    for l in lines_of(to_local(f['geometry']).intersection(ZONE)):
        cs = list(l.coords)
        hv.append(cs if Point(cs[-1]).distance(sub) < Point(cs[0]).distance(sub) else cs[::-1])
r1 = lambda c: [round(c[0], 1), round(c[1], 1)]
substation = {'pos': r1(sub.centroid.coords[0]), 'poly': ring(sub, 0.5), 'hv': [[r1(c) for c in l] for l in hv],
              'towers': [r1(t.coords[0]) for t in towers if ZONE.contains(t)]}

# ---------------- facilities: real buildings named in the map data
FAC = {'BLD-HOSP': 'Muhimbili National Hospital', 'BLD-SCH': 'Mchikichini Primary School', 'BLD-MKT': 'Kariakoo Market Corporation',
       'BLD-GOV': None, 'BLD-TERM': 'Old Central Railway Station'}
facilities = {}
for fid, name in FAC.items():
    if not name:  # sample government block: the public office building at this point, shown under a generic name
        cand = [g for g in map(lambda f: to_local(f['geometry']), blds) if g.contains(Point(757, 125))]
    else: cand = [to_local(f['geometry']) for f in blds if ((f['properties'].get('names') or {}).get('primary') == name)]
    cand = [c for c in cand if ZONE.contains(c.centroid)]
    if not cand: print('missing', name, file=sys.stderr); continue
    g = max(cand, key=lambda c: c.area)
    rr = g.minimum_rotated_rectangle; cs = list(rr.exterior.coords)
    l1, l2 = math.dist(cs[0], cs[1]), math.dist(cs[1], cs[2])
    facilities[fid] = {'name': name, 'poly': ring(g, 0.3), 'pos': [round(g.centroid.x, 1), round(g.centroid.y, 1)], 'l': round(l1, 1), 'w': round(l2, 1),
                       'angle': round(math.atan2(cs[1][1] - cs[0][1], cs[1][0] - cs[0][0]), 3), 'footprintM2': round(g.area)}

data = {
    'source': 'OpenStreetMap contributors via Overture Maps (release 2026-11-18.0), ODbL; flood cells, catchments and service zones are modelled',
    'reaches': {k: pts(v, 2) for k, v in reaches.items()},
    'river': river, 'ponds': ponds, 'drains': drains,
    'floodCells': flood, 'catchments': catchments, 'waterZones': water_zones,
    'substation': substation, 'osmSignals': signals, 'waterTowers': wtowers, 'facilities': facilities,
}
json.dump(data, open(f'{out}/utilities.json', 'w'), separators=(',', ':'))
print({k: (len(v) if hasattr(v, '__len__') else v) for k, v in data.items() if k != 'source'}, file=sys.stderr)
print(json.dumps({k: data[k] for k in ('floodCells', 'substation', 'facilities', 'osmSignals')})[:3000], file=sys.stderr)
