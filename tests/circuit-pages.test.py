"""HTTP regression tests for the directory, individual circuit pages and sitemap."""
import json
import re
import socket
import subprocess
import time
import urllib.error
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
data_path = ROOT / "public/data/circuits.json"
original_data = data_path.read_text()
tracks = json.loads(original_data)["tracks"]
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
base = f"http://127.0.0.1:{port}"

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

opener = urllib.request.build_opener(NoRedirect())

def get(path):
    try:
        response = opener.open(base + path, timeout=5)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        return response.status, response.headers, response.read().decode("utf-8")

class Page(HTMLParser):
    def __init__(self, content):
        super().__init__(convert_charrefs=True)
        self.links = []
        self.meta = {}
        self.canonical = None
        self.h1_count = 0
        self.text = []
        self.feed(content)
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "a": self.links.append(attrs.get("href"))
        if tag == "h1": self.h1_count += 1
        if tag == "link" and attrs.get("rel") == "canonical": self.canonical = attrs["href"]
        if tag == "meta" and "name" in attrs: self.meta[attrs["name"]] = attrs.get("content")
    def handle_data(self, data):
        self.text.append(data)

server = subprocess.Popen(
    ["php", "-S", f"127.0.0.1:{port}", "-t", "public", "tests/circuit-router.php"],
    cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL
)
try:
    for _ in range(50):
        try:
            status, _, listing = get("/circuits")
            break
        except urllib.error.URLError:
            time.sleep(.1)
    else:
        raise AssertionError("PHP server unavailable")
    assert status == 200
    directory = Page(listing)
    assert directory.canonical == "https://kartrivals.fr/circuits"
    assert directory.h1_count == 1
    assert "robots" not in directory.meta
    links = set(x for x in directory.links if x and x.startswith("/circuits/"))
    assert len(links) == len(tracks)
    status, _, xml = get("/sitemap-circuits.xml")
    assert status == 200
    urls = {x.text for x in ET.fromstring(xml).findall(".//{http://www.sitemaps.org/schemas/sitemap/0.9}loc")}
    assert urls == {"https://kartrivals.fr/circuits"} | {"https://kartrivals.fr" + x for x in links}
    by_id = {t["id"]: t for t in tracks}
    for path in links:
        track = by_id[path.rsplit("-", 1)[1]]
        status, _, html = get(path)
        assert status == 200, path
        page = Page(html)
        assert page.canonical == "https://kartrivals.fr" + path, path
        assert page.h1_count == 1 and track["name"] in page.text, path
        assert track["city"] in " ".join(page.text), path
        assert page.meta["description"] and "robots" not in page.meta, path
    inwall = next(t for t in tracks if t["name"] == "Inwall Kart")
    path = next(x for x in links if x.endswith(inwall["id"]))
    status, headers, _ = get("/circuits/" + inwall["id"])
    assert status == 301 and headers["Location"] == path
    status, headers, _ = get("/circuits/ancien-nom-" + inwall["id"])
    assert status == 301 and headers["Location"] == path
    status, _, html = get("/circuits/ce-circuit-n-existe-pas")
    assert status == 404 and Page(html).meta["robots"] == "noindex,follow"
    status, _, html = get("/circuits?q=Ponts+de+C%C3%A9")
    assert status == 200 and path in Page(html).links and Page(html).meta["robots"] == "noindex,follow"
    status, _, html = get("/circuits?region=Pays+de+la+Loire&type=outdoor")
    selected = set(x for x in Page(html).links if x and x.startswith("/circuits/"))
    assert selected and all(not by_id[x.rsplit("-",1)[1]]["is_indoor"] and by_id[x.rsplit("-",1)[1]]["region"] == "Pays de la Loire" for x in selected)
    status, _, html = get("/circuits?q=" + urllib.parse.quote('<script>alert(1)</script>'))
    assert status == 200 and "<script>alert(1)</script>" not in html
    assert "Aucun circuit" in html
    assert get("/circuits?q[]=test")[0] == 200
    # Simulate the output of a new export after the track name and city change.
    # The published URL must redirect to the updated page, not become a 404.
    renamed_data = json.loads(original_data)
    renamed = next(t for t in renamed_data["tracks"] if t["id"] == inwall["id"])
    renamed["name"] = "Inwall Kart Nouveau Nom"
    renamed["city"] = "Nouvelle ville"
    data_path.write_text(json.dumps(renamed_data, ensure_ascii=False))
    status, headers, _ = get(path)
    assert status == 301, "old public URL did not redirect"
    new_path = headers["Location"]
    assert new_path != path and new_path.endswith(inwall["id"])
    status, _, renamed_html = get(new_path)
    assert status == 200 and renamed["name"] in Page(renamed_html).text
    assert Page(renamed_html).canonical == "https://kartrivals.fr" + new_path
    print(f"PASS: {len(tracks)} pages, sitemap, HTTP redirects/404, filters, escaping, old URL after rename.")
finally:
    data_path.write_text(original_data)
    server.terminate()
    server.wait(timeout=5)
