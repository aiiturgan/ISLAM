"""Импорт хадисов из hadith-API (fawazahmed0, jsdelivr): арабский + английский, narrator берётся из текста.
Нумерация — как в API (для Бухари совпадает с общепринятой нумерацией аль-Фатх, требует сверки).
Оценки: у Абу Дауда/Тирмизи в API есть список оценщиков; для Бухари/Муслима пусто -> grades=[], статус review_required.
Запуск: python -I tools/import_hadith.py content/module03/hadith_import.json bukhari:135 bukhari:159 ...
"""
import json, sys, re, datetime, pathlib, urllib.request

BASE = "https://cdn.jsdelivr.net/gh/fawazahmed0/hadith-api@1/editions"
NAMES = {"bukhari": ("Сахих аль-Бухари", "аль-Бухари"), "muslim": ("Сахих Муслим", "Муслим"),
         "abudawud": ("Сунан Абу Дауд", "Абу Дауд"), "tirmidhi": ("Джами ат-Тирмизи", "ат-Тирмизи"),
         "ibnmajah": ("Сунан Ибн Маджа", "Ибн Маджа"), "nasai": ("Сунан ан-Насаи", "ан-Насаи"), "malik": ("Муватта имама Малика", "Малик")}

def get(ed, n):
    import time
    for attempt in range(4):
        try:
            r = urllib.request.Request(f"{BASE}/{ed}/{n}.json", headers={"User-Agent": "HUDA-content-importer/0.1"})
            return json.load(urllib.request.urlopen(r, timeout=40))
        except Exception:
            time.sleep(2 * (attempt + 1))
    raise RuntimeError(f"failed: {ed}/{n}")

out_path = pathlib.Path(sys.argv[1]); items = []
for spec in sys.argv[2:]:
    col, n = spec.split(":")
    en = get(f"eng-{col}", n); ar = get(f"ara-{col}", n)
    e, a = en["hadiths"][0], ar["hadiths"][0]
    m = re.match(r"Narrated ([^:]+):", e["text"]) or re.match(r"([^:]{2,40}?) narrated(?: that|:)", e["text"])
    items.append({
        "id": f"hadith.{col}.{n}", "collection": NAMES[col][0], "collector": NAMES[col][1],
        "hadith_number": n, "numbering_edition": "hadith-api fawazahmed0 (сверить с печатным изданием)",
        "book_number_in_collection": e.get("reference", {}).get("book"),
        "narrator": m.group(1).strip() if m else None,
        "text_ar": a["text"], "text_en": e["text"], "text_ru": None,
        "grades": [{"authority": x["name"], "grade": x["grade"]} for x in e.get("grades", [])],
        "grade_disagreement": len({x["grade"] for x in e.get("grades", [])}) > 1,
        "source_url": f"https://sunnah.com/{col}:{n}",
        "data_source": "hadith-api (fawazahmed0)", "accessed_at": datetime.date.today().isoformat(),
        "verification_status": "review_required",
        "review_notes": "Автоимпорт. Русского перевода нет. Оценка не указана API. Сверить текст/номер/передатчика.",
    })
out_path.parent.mkdir(parents=True, exist_ok=True)
out_path.write_text(json.dumps({"hadiths": items}, ensure_ascii=False, indent=2), encoding="utf-8")
print(len(items), "->", out_path)
