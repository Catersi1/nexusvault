#!/usr/bin/env python3
"""Probe free/open APIs for real access facts: status, CORS, auth prompt, shape."""
import json
import urllib.request
import urllib.error

ORIGIN = 'http://127.0.0.1:4175'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125 Safari/537.36'

CANDIDATES = [
    ('wikidata-search', 'https://www.wikidata.org/w/api.php?action=wbsearchentities&search=Tulsa&language=en&format=json&limit=3&origin=*'),
    ('wikidata-entity', 'https://www.wikidata.org/wiki/Special:EntityData/Q44989.json'),
    ('wikidata-sparql', 'https://query.wikidata.org/sparql?query=SELECT%20%3Fp%20%3FpLabel%20WHERE%20%7B%20wd%3AQ44989%20wdt%3AP31%20%3Fp%20SERVICE%20wikibase%3Alabel%20%7B%20bd%3AserviceParam%20wikibase%3Alanguage%20%22en%22%20%7D%20%7D%20LIMIT%203&format=json'),
    ('openlibrary', 'https://openlibrary.org/search.json?q=oklahoma&limit=3'),
    ('internet-archive', 'https://archive.org/advancedsearch.php?q=oklahoma&fl%5B%5D=identifier&fl%5B%5D=title&rows=3&output=json'),
    ('semanticscholar', 'https://api.semanticscholar.org/graph/v1/paper/search?query=oklahoma&limit=3&fields=title,year,abstract,externalIds,citationCount'),
    ('semanticscholar-bulk', 'https://api.semanticscholar.org/graph/v1/paper/search/bulk?query=oklahoma&fields=title,year'),
    ('gleif', 'https://api.gleif.org/api/v1/lei-records?filter%5Bentity.legalName%5D=northwind&page%5Bsize%5D=3'),
    ('google-books', 'https://www.googleapis.com/books/v1/volumes?q=oklahoma&maxResults=3'),
    ('arxiv', 'https://export.arxiv.org/api/query?search_query=all:oklahoma&max_results=3'),
    ('pubmed-esearch', 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=oklahoma&retmode=json&retmax=3'),
    ('sec-edgar-fts', 'https://efts.sec.gov/LATEST/search-index?q=%22oklahoma%22'),
    ('courtlistener', 'https://www.courtlistener.com/api/rest/v4/search/?q=oklahoma&type=o'),
    ('govtrack', 'https://www.govtrack.us/api/v2/role?current=true&limit=3'),
    ('worldbank', 'https://api.worldbank.org/v2/country/US?format=json'),
    ('restcountries', 'https://restcountries.com/v3.1/name/france?fields=name,capital,population'),
    ('open-meteo', 'https://api.open-meteo.com/v1/forecast?latitude=35.47&longitude=-97.52&current=temperature_2m'),
    ('nominatim', 'https://nominatim.openstreetmap.org/search?format=jsonv2&q=Tulsa,+Oklahoma&limit=1'),
    ('overpass', 'https://overpass-api.de/api/interpreter?data=%5Bout%3Ajson%5D%3Bnode%5B%22place%22%3D%22city%22%5D%5B%22name%22%3D%22Tulsa%22%5D%3Bout%201%3B'),
    ('dbpedia', 'https://dbpedia.org/data/Tulsa,_Oklahoma.json'),
    ('datagov-ckan', 'https://catalog.data.gov/api/3/action/package_search?q=oklahoma&rows=3'),
    ('usgs-earthquake', 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&limit=1'),
    ('opencorporates', 'https://api.opencorporates.com/v0.4/companies/search?q=northwind'),
    ('opensanctions', 'https://api.opensanctions.org/search/default?q=marcus%20webb&limit=3'),
    ('crossref', 'https://api.crossref.org/works?query=oklahoma&rows=3&select=DOI,title,issued,abstract'),
    ('openalex', 'https://api.openalex.org/works?search=oklahoma&per-page=3'),
    ('wikipedia', 'https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=oklahoma&format=json&origin=*&srlimit=3'),
]

rows = []
for name, url in CANDIDATES:
    request = urllib.request.Request(url, headers={'User-Agent': UA, 'Origin': ORIGIN, 'Accept': 'application/json'})
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            body = response.read(400_000)
            acao = response.headers.get('access-control-allow-origin')
            ctype = (response.headers.get('content-type') or '').split(';')[0]
            status = response.status
    except urllib.error.HTTPError as error:
        body = error.read(2000)
        acao = error.headers.get('access-control-allow-origin')
        ctype = (error.headers.get('content-type') or '').split(';')[0]
        status = error.code
    except Exception as error:  # noqa: BLE001
        rows.append((name, 'ERR', '-', '-', 0, str(error)[:60]))
        continue
    snippet = body[:120].decode('utf-8', 'replace').replace('\n', ' ')
    rows.append((name, status, acao or '-', ctype or '-', len(body), snippet))

print(f'{"source":<22}{"status":<7}{"CORS":<10}{"type":<18}{"bytes":<8}snippet')
print('-' * 150)
for name, status, acao, ctype, size, snippet in rows:
    browser_ok = 'BROWSER-OK' if str(status) == '200' and acao in ('*', ORIGIN) else ''
    print(f'{name:<22}{str(status):<7}{acao:<10}{ctype:<18}{size:<8}{snippet[:56]} {browser_ok}')

usable = [r[0] for r in rows if str(r[1]) == '200' and r[2] in ('*', ORIGIN)]
print()
print(f'usable directly from the browser tab ({len(usable)}): ' + ', '.join(usable))
json.dump([{'source': r[0], 'status': r[1], 'cors': r[2], 'type': r[3], 'bytes': r[4]} for r in rows],
          open('scratch/api_probe_results.json', 'w'), indent=1)
