"""Импорт аятов из Quran.com API v4 (arabic Uthmani + русский перевод Кулиева).
Арабский текст и перевод не генерируются, а берутся из API. Результат — content/module02/quran_import.json.
Перед публикацией: проверить условия использования API/переводов (https://quran.com/developers) — это review-пункт.
Запуск: python -I tools/import_quran.py
"""
import json, re, urllib.request, datetime, pathlib

TRANSLATION_ID = 45  # Elmir Kuliev (ru) — по списку /resources/translations
VERSES = ["4:136", "2:285", "112:1", "112:2", "112:3", "112:4", "2:255", "42:11",
          "59:22", "59:23", "59:24", "7:180", "54:49", "98:5", "39:53", "3:159", "65:3",
          "14:7", "2:153", "2:155", "2:156", "2:177", "66:8", "2:186"]
OUT = pathlib.Path(__file__).resolve().parent.parent / "content" / "module02" / "quran_import.json"
import sys
if len(sys.argv) > 2:  # python import_quran.py <out.json> 5:6 4:43 ...
    OUT = pathlib.Path(sys.argv[1]); VERSES = sys.argv[2:]

def get(key):
    url = (f"https://api.quran.com/api/v4/verses/by_key/{key}"
           f"?translations={TRANSLATION_ID}&fields=text_uthmani")
    req = urllib.request.Request(url, headers={"User-Agent": "HUDA-content-importer/0.1", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)["verse"]

def clean(html):
    return __import__("html").unescape(re.sub(r"<sup[^>]*>.*?</sup>|<[^>]+>", "", html)).strip()

out, today = [], datetime.date.today().isoformat()
for key in VERSES:
    v = get(key)
    s, a = key.split(":")
    out.append({
        "id": f"q.{s}.{a}", "surah_number": int(s), "ayah": int(a),
        "text_ar": v["text_uthmani"],
        "translation_ru": clean(v["translations"][0]["text"]),
        "translator": "Эльмир Кулиев",
        "source": "Quran.com API v4",
        "source_url": f"https://quran.com/{s}/{a}",
        "accessed_at": today,
        "verification_status": "review_required",
        "review_notes": "Импортировано автоматически; нужна сверка редактором и проверка условий использования.",
    })
OUT.parent.mkdir(parents=True, exist_ok=True)
OUT.write_text(json.dumps({"verses": out}, ensure_ascii=False, indent=2), encoding="utf-8")
print(f"{len(out)} аятов -> {OUT}")
