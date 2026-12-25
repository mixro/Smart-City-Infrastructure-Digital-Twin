"""
Place the modelled equipment on clear ground beside real streets.

No open data gives the position of transformers, pumping stations, bins, sensors or street lighting, so each
one has a target location and is moved to the nearest spot that a real installation could occupy: beside a
street, off the carriageway, clear of every mapped building, stream, river, railway and other equipment, and
turned to face the street.

Usage: python3 place_assets.py bld.geojson ../../src/data
"""
import json, math, sys
import numpy as np
import shapely
from shapely.geometry import LineString, Point, Polygon
from shapely.strtree import STRtree
from build_network import RANK, load_footprints

bld, out = sys.argv[1:3]
load = lambda n: json.load(open(f'{out}/{n}.json'))
roads, util, ctx = load('roads'), load('utilities'), load('context')
edges = roads['edges']
nodes = {n[0]: (n[1], n[2]) for n in roads['nodes']}
centre = [LineString(e['pts']) for e in edges]
carriage = [l.buffer(e['width'] / 2) for l, e in zip(centre, edges)]
houses = [f[0] for f in load_footprints(bld)]
water = [LineString(p).buffer(6) for p in util['reaches'].values()] + [LineString(r['pts']).buffer(r['width'] / 2 + 4) for r in util['river']] \
    + [LineString(d).buffer(1.5) for d in util['drains'] if len(d) > 1] + [Polygon(p['poly']) for p in util['ponds']]
rails = [LineString(r['pts']).buffer(4) for r in ctx['rail']] + [LineString(b).buffer(3.5) for b in ctx['busway']]
other = [Polygon(util['substation']['poly'])] + [Polygon(a['poly']) for a in ctx['areas'] if a['k'] == 'cemetery']
solid = STRtree(houses + water + rails + other)
road_tree = STRtree(carriage)
local_nodes = [n for n in {n for e in edges if RANK[e['hw']] >= 1 for n in (e['a'], e['b'])}]
node_xy = np.array([nodes[n] for n in local_nodes])

def gap(tree, pts):
    """Distance from each point to the nearest geometry in the tree, and its index."""
    (_, idx), d = tree.query_nearest(pts, all_matches=False, return_distance=True)
    return d, idx

placed = []  # (x, y, r)

def place(target, r, back=6.0, within=None, near_node=None):
    """Nearest clear spot to target for equipment of radius r (m), at most `back` m behind the kerb."""
    for reach in (40, 90, 180, 320, 520):  # widen the search only when nothing closer is clear
        res = search(target, r, back, within, near_node, reach)
        if res: return res
    raise SystemExit(f'no clear spot near {target} for r={r}')

def search(target, r, back, within, near_node, reach):
    g = np.arange(-reach, reach + 1, 2.0)
    x, y = (a.ravel() for a in np.meshgrid(target[0] + g, target[1] + g))
    keep = (abs(x) < 1240 - r) & (abs(y) < 1090 - r)
    x, y = x[keep], y[keep]
    if within is not None:
        k = shapely.contains_xy(within, x, y); x, y = x[k], y[k]
    if near_node:
        nd = np.hypot(x[:, None] - node_xy[:, 0], y[:, None] - node_xy[:, 1])
        k = nd.min(1) < near_node; x, y, nd = x[k], y[k], nd[k]
    pts = shapely.points(x, y)
    rd, ri = gap(road_tree, pts)
    k = (rd > r + 0.6) & (rd < r + 0.6 + back)
    x, y, pts, rd, ri = x[k], y[k], pts[k], rd[k], ri[k]
    if near_node: nd = nd[k]
    if not len(x): return None
    sd, _ = gap(solid, pts)
    ok = (rd > r + 0.6) & (rd < r + 0.6 + back) & (sd > r + 0.5)
    for px, py, pr in placed: ok &= np.hypot(x - px, y - py) > r + pr + 3
    if not ok.any(): return None
    d = np.where(ok, np.hypot(x - target[0], y - target[1]), np.inf)
    if d.min() > reach: return None
    i = int(d.argmin())
    placed.append((x[i], y[i], r))
    c = centre[ri[i]]; s = c.project(Point(x[i], y[i]))
    a, b = c.interpolate(max(0, s - 2)), c.interpolate(min(c.length, s + 2))
    res = {'pos': [round(float(x[i]), 1), round(float(y[i]), 1)], 'angle': round(math.atan2(b.y - a.y, b.x - a.x), 3)}
    if near_node: res['node'] = local_nodes[int(nd[i].argmin())]
    print(f'  moved {d[i]:5.0f} m  → {res}', file=sys.stderr)
    return res

cell = {k: Polygon(v['poly']) for k, v in util['floodCells'].items()}
P = {}
def put(id, *a, **k):
    print(id, end='', file=sys.stderr); P[id] = place(*a, **k)

# largest first, so that big plant gets the open ground. (target, radius) in metres
put('R-01', (607, 850), 16, back=60)
put('TS-01', (560, -1000), 14, back=40, near_node=60)
put('PS-01', (-1100, 640), 8, back=30)
put('PS-02', tuple(util['floodCells']['FC-2']['center']), 7, back=30, within=cell['FC-2'])
put('BSP-01', (-1225, 740), 4, back=15)
for id, t in {'TX-01': (-1130, 760), 'TX-02': (-900, 280), 'TX-03': (-290, 400), 'TX-05': (120, 620), 'TX-06': (-700, -330),
              'TX-07': (780, 160), 'TX-08': (920, -620), 'TX-09': (120, -420)}.items():
    put(id, t, 3, back=8)
put('TX-04', tuple(P['PS-02']['pos']), 3, back=30, within=cell['FC-2'])
for id, t in {'CP-01': (-800, 600), 'CP-02': (-400, 300), 'CP-03': (400, 300), 'CP-04': (800, -300), 'CP-05': (400, -600),
              'CP-06': (-400, -600), 'CP-07': (-800, -300), 'CP-08': (120, 60)}.items():
    put(id, t, 2.4, near_node=28, back=10)
for id, t in {'ENV-01': (-600, 40), 'ENV-02': (420, 360), 'ENV-03': (720, -760), 'RG-01': (-700, 960), 'RG-02': (560, -940)}.items():
    put(id, t, 1.2, back=12)

# streetlight columns: every 40 m on the left kerb of main roads, moved along or across where the kerb is blocked
lights = []
grid = {}
for e, l in zip(edges, centre):
    if RANK[e['hw']] < 3: continue
    off = e['width'] / 2 + 0.7
    for d in np.arange(15, l.length - 10, 40):
        done = False
        for side in ((1,) if e['oneway'] else (1, -1)):
            for ds in (0, 6, -6, 12, -12):
                s = d + ds
                if not 3 < s < l.length - 3: continue
                a, b = l.interpolate(s - 1), l.interpolate(s + 1)
                h = math.atan2(b.y - a.y, b.x - a.x)
                q = l.interpolate(s)
                x, y = q.x - side * math.sin(h) * off, q.y + side * math.cos(h) * off
                p = Point(x, y)
                if gap(road_tree, [p])[0][0] < 0.3 or gap(solid, [p])[0][0] < 0.4: continue
                if any(math.hypot(x - u, y - v) < 18 for u, v, _ in lights): continue
                # angle: the way the lamp arm points, from the column towards the carriageway
                lights.append((round(x, 1), round(y, 1), round((h - side * math.pi / 2 + math.pi) % (2 * math.pi) - math.pi, 2)))
                done = True
                break
            if done: break
json.dump({'source': 'Modelled positions (scripts/mapdata/place_assets.py), on clear ground beside real streets', 'assets': P, 'streetlights': lights},
          open(f'{out}/placements.json', 'w'), separators=(',', ':'))
print('streetlights', len(lights), file=sys.stderr)
