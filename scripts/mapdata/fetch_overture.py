"""
Download an Overture Maps extract for the demo zone straight from Overture's public S3 bucket.

Usage: python3 fetch_overture.py <type> <theme> <out.geojson>
  e.g. python3 fetch_overture.py segment transportation /tmp/seg.geojson
       python3 fetch_overture.py building buildings /tmp/bld.geojson
"""
import json
import sys
import time

import pyarrow.compute as pc
import pyarrow.dataset as ds
import pyarrow.fs as fs
import shapely.wkb

RELEASE = '2026-11-18.0'
XMIN, YMIN, XMAX, YMAX = 39.2600, -6.8290, 39.2890, -6.8040  # demo zone + margin (WGS84)
KEEP = ('id', 'geometry', 'class', 'subtype', 'names', 'road_flags', 'speed_limits', 'width_rules', 'access_restrictions',
        'road_surface', 'level_rules', 'connectors', 'height', 'num_floors', 'routes', 'categories', 'basic_category',
        'confidence', 'is_intermittent', 'is_salt', 'source_tags')

typ, theme, out = sys.argv[1], sys.argv[2], sys.argv[3]
s3 = fs.S3FileSystem(anonymous=True, region='us-west-2')
d = ds.dataset(f'overturemaps-us-west-2/release/{RELEASE}/theme={theme}/type={typ}/', filesystem=s3, format='parquet')
bbox = (pc.field('bbox', 'xmin') < XMAX) & (pc.field('bbox', 'xmax') > XMIN) & (pc.field('bbox', 'ymin') < YMAX) & (pc.field('bbox', 'ymax') > YMIN)
t0 = time.time()
tbl = d.to_table(filter=bbox, columns=[c for c in d.schema.names if c in KEEP])
print(f'{tbl.num_rows} features in {time.time() - t0:.1f}s', file=sys.stderr)
feats = []
for r in tbl.to_pylist():
    g = shapely.wkb.loads(r.pop('geometry'))
    feats.append({'type': 'Feature', 'properties': r, 'geometry': g.__geo_interface__})
with open(out, 'w') as f:
    json.dump({'type': 'FeatureCollection', 'features': feats}, f, default=str)
