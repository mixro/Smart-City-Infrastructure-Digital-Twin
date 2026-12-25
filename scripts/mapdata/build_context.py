"""
Build the ground context (green space, wetland, railways, busway, trees, place names) from Overture Maps
(OpenStreetMap-derived) extracts. Everything here is mapped geometry; nothing is modelled.

Usage: python3 build_context.py <dir with land/land_use/infrastructure/seg/bld geojson> ../../src/data
"""
import json, math, sys
from shapely import contains_xy
from shapely.geometry import LineString, Polygon, box, shape
from shapely.ops import unary_union

ORIGIN_LON, ORIGIN_LAT = 39.2745, -6.8165
MLAT = 110574
MLON = 111320 * math.cos(math.radians(ORIGIN_LAT))
ZONE = box(-1250, -1100, 1250, 1100)
src, out = sys.argv[1], sys.argv[2]

def loc(c): return ((c[0] - ORIGIN_LON) * MLON, (c[1] - ORIGIN_LAT) * MLAT)
def to_local(g):
    t, c = g['type'], g['coordinates']
    if t == 'Point': return shape({'type': t, 'coordinates': loc(c)})
    if t == 'LineString': return LineString([loc(q) for q in c])
    if t == 'Polygon': return Polygon([loc(q) for q in c[0]]).buffer(0)
    return unary_union([Polygon([loc(q) for q in p[0]]).buffer(0) for p in c])
def load(n):
    for f in json.load(open(f'{src}/{n}.geojson'))['features']:
        yield f['properties'], to_local(f['geometry'])
def name(p): return (p.get('names') or {}).get('primary')
def r1(c): return [round(c[0], 1), round(c[1], 1)]
def polys(g): return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'Polygon' and q.area > 60]
def lines(g): return [q for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.geom_type == 'LineString' and q.length > 5]

KIND = {'wetland': 'wetland', 'grassland': 'grass', 'grass': 'grass', 'park': 'park', 'garden': 'park', 'wood': 'wood', 'forest': 'wood',
        'scrub': 'wood', 'tree_row': 'wood', 'allotments': 'grass', 'pitch': 'pitch', 'playground': 'pitch', 'recreation_ground': 'pitch',
        'cemetery': 'cemetery', 'grave_yard': 'cemetery', 'bus_station': 'station', 'platform': 'station'}
areas, trees = [], []
for n in ('land', 'land_use', 'infrastructure'):
    for p, g in load(n):
        if p['class'] == 'tree' and ZONE.contains(g): trees.append(r1(g.coords[0]))
        k = KIND.get(p['class'])
        if not k or g.geom_type not in ('Polygon', 'MultiPolygon'): continue
        for q in polys(g.intersection(ZONE)):
            areas.append({'k': k, 'poly': [r1(c) for c in list(q.simplify(0.8).exterior.coords)[:-1]]})
ORDER = ['wetland', 'grass', 'park', 'wood', 'cemetery', 'pitch', 'station']
areas.sort(key=lambda a: ORDER.index(a['k']))

rail, busway = [], []
for p, g in load('seg'):
    if g.geom_type != 'LineString': continue
    if p['subtype'] == 'rail':
        sgr = 'SGR' in (name(p) or '')
        for l in lines(g.intersection(ZONE)): rail.append({'sgr': sgr, 'pts': [r1(c) for c in l.simplify(0.3).coords]})
    elif p.get('class') in ('trunk', 'service') and name(p) == 'Morogoro Road':
        denied = any(r['access_type'] == 'denied' and not r.get('when') for r in p.get('access_restrictions') or [])
        building = 'is_under_construction' in json.dumps(p.get('road_flags') or [])
        if denied and not building:
            for l in lines(g.intersection(ZONE)): busway.append([r1(c) for c in l.simplify(0.3).coords])

# trees that fall on a building or a carriageway are dropped (canopies are mapped to a few metres)
roads = json.load(open(f'{out}/roads.json'))['edges']
hard = unary_union([LineString(e['pts']).buffer(e['width'] / 2) for e in roads] + [g for _, g in load('bld') if g.intersects(ZONE)])
trees = [t for t in trees if not contains_xy(hard, *t)]

# place names shown on the 3D view: label → name in the map data
PLACES = {'City Mall': 'City Mall', 'National Central Library': 'National Central Library', 'Central Station (SGR)': 'New Central Railway Station',
          'Azania Secondary School': 'Azania Secondary School', 'Kisutu Market': 'Kisutu Market', 'Tanzania Breweries': 'Tanzania Breweries Company Limited',
          'Mnazi Mmoja Hospital': 'Mnazi Mmoja Hospital', 'DIT': 'DIT Teaching Tower', 'Kisutu Cemetery': 'Kisutu Cemetery',
          'Jangwani Playground': 'Jangwani Playground', 'Gerezani BRT terminal': 'Gerezani', 'Benjamin Mkapa Secondary': 'Benjamini William Mkapa Secondary School'}
found = {}
for n in ('bld', 'land_use', 'infrastructure'):
    for p, g in load(n):
        if name(p) in PLACES.values() and g.area > 0 and ZONE.contains(g.centroid):
            if g.area > found.get(name(p), (0,))[0]: found[name(p)] = (g.area, r1(g.representative_point().coords[0]))
places = [{'name': label, 'pos': found[n][1]} for label, n in PLACES.items() if n in found]

data = {'source': 'OpenStreetMap contributors via Overture Maps (release 2026-11-18.0), ODbL',
        'areas': areas, 'rail': rail, 'busway': busway, 'trees': trees, 'places': places}
json.dump(data, open(f'{out}/context.json', 'w'), separators=(',', ':'), ensure_ascii=False)
print({k: len(v) for k, v in data.items()}, places)
