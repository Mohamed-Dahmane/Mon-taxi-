import osmium, sqlite3, os, time, math, statistics, unicodedata
db=sqlite3.connect('belgium-poi.sqlite')
db.executescript('CREATE TABLE poi(id INTEGER PRIMARY KEY,name TEXT,lat REAL,lon REAL,category TEXT); CREATE INDEX poi_lat ON poi(lat);')
db.execute('CREATE TABLE address(label TEXT NOT NULL, normalized TEXT NOT NULL, lat REAL, lon REAL, street_label TEXT NOT NULL, house_number TEXT NOT NULL)')
addresses=[]
def normalize(value):
    return ' '.join(''.join(c for c in unicodedata.normalize('NFKD',value.casefold()) if not unicodedata.combining(c)).split())
def address(tags,lat,lon):
    street=tags.get('addr:street') or (tags.get('name') if tags.get('highway') else None)
    if not street: return
    city=tags.get('addr:city') or tags.get('addr:place') or ''
    postcode=tags.get('addr:postcode') or ''
    number=tags.get('addr:housenumber') or ''
    label=', '.join(filter(None,[street+(' '+number if number else ''),' '.join(filter(None,[postcode,city]))]))
    street_label=', '.join(filter(None,[street,' '.join(filter(None,[postcode,city]))]))
    addresses.append((label,normalize(label),lat,lon,street_label,number))
    if len(addresses)>=10000: flush_addresses()
def flush_addresses():
    db.executemany('INSERT INTO address VALUES(?,?,?,?,?,?)',addresses)
    addresses.clear()
rows=[]
def add(tags,lat,lon):
    name=tags.get('name')
    cat=next((tags.get(k) for k in ('amenity','tourism','shop') if tags.get(k)),None)
    if name and cat: rows.append((name,lat,lon,cat))
    if len(rows)>=10000: flush()
def flush():
    db.executemany('INSERT INTO poi(name,lat,lon,category) VALUES(?,?,?,?)',rows)
    rows.clear()
class Handler(osmium.SimpleHandler):
    def node(self,n):
        if n.location.valid():
            add(n.tags,n.location.lat,n.location.lon)
            address(n.tags,n.location.lat,n.location.lon)
    def way(self,w):
        if not (w.tags.get('addr:street') or (w.tags.get('highway') and w.tags.get('name'))): return
        pts=[n.location for n in w.nodes if n.location.valid()]
        if pts: address(w.tags,pts[len(pts)//2].lat,pts[len(pts)//2].lon)
    def area(self,a):
        if not a.tags.get('name') or not any(a.tags.get(k) for k in ('amenity','tourism','shop')): return
        pts=[n.location for ring in a.outer_rings() for n in ring if n.location.valid()]
        if pts: add(a.tags,sum(p.lat for p in pts)/len(pts),sum(p.lon for p in pts)/len(pts))
Handler().apply_file('belgium.pbf',locations=True,idx='flex_mem')
flush()
flush_addresses()
db.execute('CREATE INDEX address_normalized ON address(normalized)')
assert db.execute('SELECT count(*) FROM address').fetchone()[0]>10000
print('Address rows:',db.execute('SELECT count(*) FROM address').fetchone()[0])
db.commit()
db.execute('VACUUM')
count=db.execute('SELECT count(*) FROM poi').fetchone()[0]
assert count>10000
times=[]
for lat,lon in [(50.8467,4.3525),(51.2194,4.4025),(50.6326,5.5797)]*100:
    t=time.perf_counter()
    dy=150/111195
    dx=dy/math.cos(math.radians(lat))
    candidates=db.execute('SELECT name,lat,lon FROM poi WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ?',(lat-dy,lat+dy,lon-dx,lon+dx)).fetchall()
    hits=sorted((d,n) for n,y,x in candidates if (d:=111195*math.hypot(y-lat,(x-lon)*math.cos(math.radians(lat))))<=150)
    times.append((time.perf_counter()-t)*1000)
print('POI:',count,'SQLite bytes:',os.path.getsize('belgium-poi.sqlite'),'median ms:',statistics.median(times),'p95 ms:',sorted(times)[int(len(times)*.95)-1])
