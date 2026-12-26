"""Prevent an ordinary correction to a circuit name/city from breaking its public ID."""
import json
import runpy
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
exporter = runpy.run_path(str(ROOT / "scripts/import-circuits.py"))
replay, assign_ids = exporter["replay"], exporter["assign_ids"]
ledger = json.loads((ROOT / "scripts/circuit-ids.json").read_text())
tracks = json.loads((ROOT / "public/data/circuits.json").read_text())["tracks"]
assert len(ledger) == len(tracks)
assert set(ledger.values()) == {t["id"] for t in tracks}

with tempfile.TemporaryDirectory() as tmp:
    directory = Path(tmp)
    seed = directory / "001.sql"
    seed.write_text("insert into public.tracks (name, city) values ('Ancien nom', 'Ville');")
    original, _ = replay([seed])
    original_ids = assign_ids(original, {}, set())
    origin = original[0]["web_origin"]
    public_id = original_ids[origin]

    rename = directory / "002.sql"
    rename.write_text("update public.tracks set name = 'Nouveau nom', city = 'Nouvelle ville' where lower(name) = 'ancien nom';")
    added = directory / "003.sql"
    added.write_text("insert into public.tracks (name, city) values ('Autre circuit', 'Autre ville');")
    updated, _ = replay([seed, rename, added])
    renamed = next(row for row in updated if row["name"] == "Nouveau nom")
    assert renamed["city"] == "Nouvelle ville"
    assert renamed["web_origin"] == origin
    ids = assign_ids(updated, original_ids, {public_id})
    assert ids[origin] == public_id
    assert len(set(ids.values())) == 2

    # A rewritten original seed cannot quietly create a new public URL.
    seed.write_text("insert into public.tracks (name, city) values ('Nom modifié à la source', 'Ville');")
    try:
        rewritten, _ = replay([seed, rename])
        assign_ids(rewritten, original_ids, {public_id})
    except ValueError as exc:
        assert "Source identities disappeared" in str(exc)
    else:
        raise AssertionError("Rewritten seed silently changed an existing identity")

print(f"PASS: {len(ledger)} existing IDs accounted for; name & city correction retains public ID; rewritten seed stops import.")
