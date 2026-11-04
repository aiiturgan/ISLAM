"""Полный импорт Корана из Quran.com API v4: 114 сур (метаданные) + 6236 аятов (Uthmani + русский перевод Кулиева).
Результат: content/module05/surahs.json и content/module05/verses/NNN.json.
Поля main_theme/lessons/asbab_nuzul/tafsir НЕ заполняются автоматически (null) — только проверенным человеком.
Условия использования API и перевода проверить до публикации.
Запуск: python -I tools/import_quran_full.py
"""
import json, re, time, datetime, pathlib, urllib.request

API = "https://api.quran.com/api/v4"
TRANSLATION_ID = 45  # Elmir Kuliev
OUT = pathlib.Path(__file__).resolve().parent.parent / "content" / "module05"
today = datetime.date.today().isoformat()

def get(path):
    for attempt in range(4):
        try:
            r = urllib.request.Request(API + path, headers={"User-Agent": "HUDA-content-importer/0.1", "Accept": "application/json"})
            return json.load(urllib.request.urlopen(r, timeout=40))
        except Exception:
            time.sleep(2 * (attempt + 1))
    raise RuntimeError("API failed: " + path)

def clean(html):
    return __import__("html").unescape(re.sub(r"<sup[^>]*>.*?</sup>|<[^>]+>", "", html)).strip()

(OUT / "verses").mkdir(parents=True, exist_ok=True)
chapters = get("/chapters?language=ru")["chapters"]
surahs, total = [], 0
for c in chapters:
    n = c["id"]; verses = []; page = 1
    while True:
        d = get(f"/verses/by_chapter/{n}?translations={TRANSLATION_ID}&fields=text_uthmani&per_page=50&page={page}")
        for v in d["verses"]:
            a = v["verse_number"]
            verses.append({"id": f"q.{n}.{a}", "surah_number": n, "ayah": a, "text_ar": v["text_uthmani"],
                           "translation_ru": clean(v["translations"][0]["text"]), "translator": "Эльмир Кулиев",
                           "source_url": f"https://quran.com/{n}/{a}"})
        if not d["pagination"].get("next_page"): break
        page = d["pagination"]["next_page"]
    assert len(verses) == c["verses_count"], (n, len(verses), c["verses_count"])
    total += len(verses)
    (OUT / "verses" / f"{n:03d}.json").write_text(json.dumps({"surah": n, "verses": verses}, ensure_ascii=False, indent=1), encoding="utf-8")
    surahs.append({"number": n, "name_ar": c["name_arabic"], "name_translit": c["name_simple"],
                   "name_ru": c["translated_name"]["name"], "verse_count": c["verses_count"],
                   "revelation_place": c["revelation_place"], "revelation_order": c["revelation_order"],
                   "bismillah_pre": c["bismillah_pre"],
                   "main_theme": None, "lessons": None, "asbab_nuzul": None, "tafsir": None,
                   "source": "Quran.com API v4", "accessed_at": today, "verification_status": "review_required"})
    print(n, len(verses))
(OUT / "surahs.json").write_text(json.dumps({"surahs": surahs}, ensure_ascii=False, indent=1), encoding="utf-8")
print("surahs", len(surahs), "verses", total)
