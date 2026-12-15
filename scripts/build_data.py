#!/usr/bin/env python3
"""Build compact browser data for «Грамотку пришли тайно».

The source corpus is deliberately kept out of the browser build.  This script
reads the CSV files from the repository root and writes small JSON files to
public/data.  It uses only the Python standard library so that it can be run on
any machine with Python 3.8+.
"""

from __future__ import annotations

import ast
import csv
import json
import math
import random
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "data"

# Windows terminals may default to cp1251/cp1252; the script prints Russian
# diagnostics, so force UTF-8 where the stream supports it.
for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

GENRE_GROUPS = {
    "blue": [
        "судебная запись",
        "судебный протокол",
        "завещание",
        "челобитная",
    ],
    "yellow": [
        "иконопись",
        "литургический текст",
        "фрагмент церковного содержания",
        "поминание",
    ],
    "green": [
        "хозяйственная запись",
        "владельческая надпись на предмете",
    ],
}

RARE_FEATURED_GENRES = [
    "иконопись",
    "дразнилка",
    "загадка",
    "календарная запись",
    "заговор",
]


def read_csv(name: str) -> list[dict[str, str]]:
    path = ROOT / name
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def write_json(name: str, payload: object) -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    path = OUT / name
    with path.open("w", encoding="utf-8", newline="\n") as handle:
        json.dump(payload, handle, ensure_ascii=False, separators=(",", ":"))
        handle.write("\n")
    print(f"  {name:<22} {path.stat().st_size / 1024:7.1f} KB")


def collapse(value: str) -> str:
    return re.sub(r"\s+", " ", value or "").strip()


def parse_python_list(value: str, field: str, doc_id: str):
    try:
        parsed = ast.literal_eval(value)
    except (SyntaxError, ValueError) as exc:
        raise SystemExit(
            f"Не удалось разобрать поле {field!r} у документа {doc_id!r}: {exc}"
        ) from exc
    if not isinstance(parsed, list):
        raise SystemExit(
            f"Поле {field!r} у документа {doc_id!r} не является списком"
        )
    return parsed


def clean_ancient(raw: str, field: str, doc_id: str) -> str:
    sentences = parse_python_list(raw, field, doc_id)
    text = " ".join(str(part) for part in sentences)
    # <lbr/> is an editorial line-break marker and is never shown verbatim.
    text = re.sub(r"<\s*lbr\s*/?\s*>", "", text)
    return collapse(text)


def town_slug_from_link(link: str) -> str:
    match = re.match(
        r"^https?://gramoty\.ru/birchbark/document/show/([^/]+)/", link or ""
    )
    if not match:
        raise SystemExit(f"Не удалось вытащить город из ссылки: {link!r}")
    return match.group(1)


def image_base_for(link: str, path: str, number: str) -> tuple[str | None, str | None]:
    """Return (base for .gif/.png candidates, explicit override).

    The site uses different image extensions for different towns.  The client
    tries .gif then .png and hides the image gracefully when neither exists.
    Composite numbers (98/100, 248/249, ...) do not have a simple drawing URL;
    except for the one card requested by the story (the 100th fragment).
    """

    if path == "098_100":
        return (
            None,
            "https://gramoty.ru/thumbs/drawing_novgorod_0098-0100_2%20(100).gif",
        )
    if path == "1189":
        # The preliminary publication of no. 1189 has no drawing yet; use a
        # locally cached, downscaled photograph of the document.
        return None, "card-images/gramota-1189.jpg"
    if path in ("1215_1199", "607_562", "St_R_35"):
        # Preliminary publications: the drawings live on the OSF storage and
        # are served as huge scans — use locally cached, downscaled copies
        # fetched from the document pages on gramoty.ru.
        return None, f"card-images/gramota-{path.lower()}.jpg"

    match = re.match(
        r"^https?://gramoty\.ru/birchbark/document/show/([^/]+)/(.+?)/?$",
        link or "",
    )
    if not match:
        return None, None

    slug, tail = match.group(1), match.group(2)
    parts = [part for part in tail.split("/") if part]
    if len(parts) != 1:
        return None, None
    key = parts[0]
    # pick leading digits even if the key has non-digit characters like "915i"
    numeric_match = re.match(r"^(\d+)", key)
    if numeric_match:
        prefix = numeric_match.group(1)
        rest = key[len(prefix):]
        key = prefix.zfill(4) + rest
    else:
        key = key.zfill(4)
    return f"https://gramoty.ru/thumbs/drawing_{slug}_{key}_1", None


def town_bucket(town: str, excavation: str) -> str:
    if town == "Новгород":
        if excavation == "Троицкий":
            return "nov-troitsky"
        if excavation == "Неревский":
            return "nov-nerevsky"
        return "nov-other"
    if town == "Старая Русса":
        return "staraya-russa"
    if town == "Торжок":
        return "torzhok"
    if town == "Смоленск":
        return "smolensk"
    return "other-cities"


def split_genres(raw: str) -> list[str]:
    return [part.strip() for part in (raw or "").split("|") if part.strip()]


def load_rare_layout(
    rare_genres: list[str],
    rare_points: list[tuple[str, str]],
) -> dict:
    """Deterministic jittered 7×5 grid of rare-genre clusters.

    Coordinates are normalised to 0..1.  The scene scales them to its drawing
    area.  Each point is placed in a small golden-angle spiral around its genre
    centre, so a cluster of five documents does not collapse into one dot.
    """

    cols, rows_count = 7, 5
    if len(rare_genres) > cols * rows_count:
        raise SystemExit("Редких жанров больше, чем ячеек в сетке 7×5")

    seed = 20241215
    rng = random.Random(seed)

    # Stable genre order: larger groups first, then alphabetically.
    counts = Counter(genre for _, genre in rare_points)
    ordered = sorted(rare_genres, key=lambda g: (-counts[g], g))

    genre_to_cell: dict[str, tuple[int, int]] = {}
    for index, genre in enumerate(ordered):
        row = index // cols
        col = index % cols
        genre_to_cell[genre] = (col, row)

    centers: dict[str, tuple[float, float]] = {}
    cell_w, cell_h = 1.0 / cols, 1.0 / rows_count
    for genre, (col, row) in genre_to_cell.items():
        # A tiny deterministic jitter avoids a perfectly mechanical grid.
        jitter_x = rng.uniform(-0.10, 0.10) * cell_w
        jitter_y = rng.uniform(-0.10, 0.10) * cell_h
        centers[genre] = (
            (col + 0.5) * cell_w + jitter_x,
            (row + 0.5) * cell_h + jitter_y,
        )

    by_genre: dict[str, list[str]] = defaultdict(list)
    for path, genre in rare_points:
        by_genre[genre].append(path)

    points: list[list] = []
    golden_angle = math.pi * (3.0 - math.sqrt(5.0))
    for genre in ordered:
        paths = sorted(by_genre[genre])
        cx, cy = centers[genre]
        count = len(paths)
        radius = 0.0085 + 0.0042 * math.sqrt(count)
        genre_seed = (sum(ord(ch) for ch in genre) % 360) * math.pi / 180.0
        for i, path in enumerate(paths):
            angle = genre_seed + i * golden_angle
            distance = radius * math.sqrt((i + 0.5) / count)
            x = cx + math.cos(angle) * distance
            # Keep the vertical spread a little larger than horizontal so
            # labels above/below clusters have some air in a 16:9 frame.
            y = cy + math.sin(angle) * distance * 1.25
            points.append([path, genre, round(x, 5), round(y, 5)])

    return {
        "layout": "jittered-grid-7x5",
        "seed": seed,
        "genres": [
            {
                "name": genre,
                "count": counts[genre],
                "x": round(centers[genre][0], 5),
                "y": round(centers[genre][1], 5),
            }
            for genre in ordered
        ],
        "points": points,
        "featured": RARE_FEATURED_GENRES,
        "totalRows": len(points),
        "uniqueDocs": len({path for path, _ in rare_points}),
    }


def main() -> None:
    print("Читаю исходные CSV…")
    merged_raw = read_csv("df_merged.csv")
    translations_raw = read_csv("df_merged_with_translations.csv")
    boxplot_raw = read_csv("boxplot_genres.csv")
    two_clusters_raw = read_csv("two_genres_clusters.csv")
    town_raw = read_csv("town_distribution.csv")
    date_raw = read_csv("date_distribution.csv")
    names_raw = read_csv("proper_nouns_df.csv")

    if not merged_raw:
        raise SystemExit("df_merged.csv пуст")

    merged_by_path: dict[str, dict[str, str]] = {}
    duplicate_paths: list[str] = []
    for row in merged_raw:
        path = row["path"].strip()
        if path in merged_by_path:
            duplicate_paths.append(path)
            continue
        merged_by_path[path] = row

    translations_by_path: dict[str, dict[str, str]] = {}
    for row in translations_raw:
        translations_by_path.setdefault(row["path"].strip(), row)

    missing_from_translations = sorted(set(merged_by_path) - set(translations_by_path))
    if missing_from_translations:
        raise SystemExit(
            f"В файле переводов нет {len(missing_from_translations)} документов"
        )

    documents: list[dict] = []
    texts: dict[str, list] = {}
    sex_counts: Counter = Counter()
    material_counts: Counter = Counter()
    translation_placeholder = 0

    for path, row in merged_by_path.items():
        number = row["number"].strip()
        link = row["link"].strip()
        slug = town_slug_from_link(link)
        translation_row = translations_by_path[path]
        raw_translation = (translation_row.get("translation") or "").strip()
        if raw_translation and raw_translation != "Перевода нет":
            # У части записей маркер «Перевода нет» прилипает к началу
            # фактического перевода — убираем его.
            raw_translation = re.sub(r"^Перевода нет\b\.?\s*", "", raw_translation)
            translation = raw_translation
        else:
            translation = None
            if raw_translation == "Перевода нет":
                translation_placeholder += 1

        ancient = clean_ancient(row.get("sentence", ""), "sentence", path)
        texts[path] = [ancient, translation]

        image_base, image_override = image_base_for(link, path, number)
        genres = split_genres(row.get("genre", ""))
        gender = row.get("sex", "").strip()
        sex_counts[gender] += 1
        material_counts[row.get("material", "").strip()] += 1

        documents.append(
            {
                "id": path,
                "number": number,
                "town": row.get("town", "").strip(),
                "townSlug": slug,
                "excavation": row.get("excavation", "").strip(),
                "townBucket": town_bucket(
                    row.get("town", "").strip(), row.get("excavation", "").strip()
                ),
                "genre": row.get("genre", "").strip(),
                "genres": genres,
                "category": row.get("category", "").strip(),
                "date": row.get("approx_date", "").strip(),
                "dateValue": float(row["approx_date_simple"]),
                "summary": collapse(row.get("summary", "")),
                "link": link,
                "imageBase": image_base,
                "imageOverride": image_override,
                "sex": gender,
                "material": row.get("material", "").strip(),
                "state": row.get("state_of_preservation", "").strip(),
                "hasTranslation": translation is not None,
            }
        )

    if len(documents) != 1308:
        raise SystemExit(f"Ожидалось 1308 грамот, получилось {len(documents)}")
    if duplicate_paths:
        print(f"  удалено дублей path: {len(duplicate_paths)}")
    else:
        print("  дублей path нет")

    # ------------------------------------------------------------------ boxplot
    boxplot_points: list[list] = []
    boxplot_genre_counts: Counter = Counter()
    for row in boxplot_raw:
        path = row["path"].strip()
        genre = row["genre"].strip()
        if path not in merged_by_path:
            raise SystemExit(f"boxplot_genres.csv: неизвестный path {path!r}")
        try:
            date = float(row["date"])
        except ValueError as exc:
            raise SystemExit(f"boxplot_genres.csv: плохая дата у {path!r}") from exc
        boxplot_points.append([path, genre, date])
        boxplot_genre_counts[genre] += 1

    # ------------------------------------------------------------- two clusters
    cluster_rows_by_path: dict[str, list[dict[str, str]]] = defaultdict(list)
    for row in two_clusters_raw:
        cluster_rows_by_path[row["path"].strip()].append(row)

    two_points: list[list] = []
    two_counts: Counter = Counter()
    dropped_cluster_rows: list[dict] = []
    for path in merged_by_path:
        candidates = cluster_rows_by_path.get(path)
        if not candidates:
            raise SystemExit(f"two_genres_clusters.csv: нет path {path!r}")
        if len(candidates) > 1:
            private = [r for r in candidates if r["cluster"] == "частное письмо"]
            chosen = private[0] if private else candidates[0]
            dropped_cluster_rows.extend(
                [{"path": path, "cluster": r["cluster"]} for r in candidates if r is not chosen]
            )
        else:
            chosen = candidates[0]
        two_counts[chosen["cluster"]] += 1
        two_points.append(
            [
                path,
                chosen["cluster"],
                float(chosen["x"]),
                float(chosen["y"]),
            ]
        )

    if len(two_points) != 1308:
        raise SystemExit(f"two_genres_clusters.csv: ожидалось 1308 точек, {len(two_points)}")
    if two_counts.get("частное письмо") != 649 or two_counts.get("все остальные жанры") != 659:
        raise SystemExit(f"Неожиданные размеры кластеров: {dict(two_counts)}")

    # --------------------------------------------------------------- rare genres
    genre_counts = Counter()
    for row in merged_by_path.values():
        genre_counts.update(split_genres(row.get("genre", "")))

    rare_genres = sorted(genre for genre, count in genre_counts.items() if count < 6)
    rare_points: list[tuple[str, str]] = []
    for path, row in merged_by_path.items():
        for genre in split_genres(row.get("genre", "")):
            if genre_counts[genre] < 6:
                rare_points.append((path, genre))

    rare_layout = load_rare_layout(rare_genres, rare_points)

    # --------------------------------------------------------------------- towns
    town_rows: list[dict] = []
    town_buckets = {
        ("Новгород", "Троицкий"): "nov-troitsky",
        ("Новгород", "Неревский"): "nov-nerevsky",
        ("Новгород", "Другие раскопы"): "nov-other",
        ("Старая Русса", ""): "staraya-russa",
        ("Торжок", ""): "torzhok",
        ("Смоленск", ""): "smolensk",
        ("Другие города", ""): "other-cities",
    }
    for row in town_raw:
        town = row["town"].strip()
        excavation = row["excavation"].strip()
        bucket = town_buckets.get((town, excavation))
        if bucket is None:
            # «Другие города» has no excavation, the rest are grouped by town.
            bucket = town_bucket(town, excavation)
        town_rows.append(
            {
                "town": town,
                "excavation": excavation,
                "count": int(row["documents_count"]),
                "bucket": bucket,
            }
        )
    if sum(row["count"] for row in town_rows) != 1308:
        raise SystemExit("Сумма town_distribution.csv не равна 1308")

    # --------------------------------------------------------------------- dates
    date_rows: list[dict] = []
    for row in date_raw:
        start = int(row["Период_начала"])
        end = int(row["Период_конца"])
        expected = float(row["Ожидаемое_количество_грамот"])
        date_rows.append(
            {
                "start": start,
                "end": end,
                "expected": expected,
                "midpoint": 0,
            }
        )

    if abs(sum(row["expected"] for row in date_rows) - 1308.0) > 1e-9:
        raise SystemExit("Сумма date_distribution.csv не равна 1308")

    for doc in documents:
        value = doc["dateValue"]
        for index, row in enumerate(date_rows):
            last = index == len(date_rows) - 1
            inside = row["start"] <= value <= row["end"] if last else row["start"] <= value < row["end"]
            if inside:
                row["midpoint"] += 1
                break

    if sum(row["midpoint"] for row in date_rows) != 1308:
        raise SystemExit("Не все грамоты попали в 25-летние интервалы")

    # ------------------------------------------------------------- proper names
    name_rows: list[dict] = []
    name_docs: set[str] = set()
    for row in names_raw:
        docs = parse_python_list(row.get("documents", "[]"), "documents", row.get("name", "?"))
        name_docs.update(str(doc) for doc in docs)
        name_rows.append(
            {
                "name": row.get("name", "").strip(),
                "gender": row.get("gender", "").strip(),
                "documents": [str(doc) for doc in docs],
                "mentions": int(row.get("mentions") or 0),
            }
        )
    unknown_docs = sorted(name_docs - set(merged_by_path))
    if unknown_docs:
        raise SystemExit(f"proper_nouns_df.csv ссылается на неизвестные документы: {unknown_docs[:5]}")

    # ----------------------------------------------------------------------- meta
    non_novgorod = sum(1 for doc in documents if doc["town"] != "Новгород")
    meta = {
        "counts": {
            "documents": len(documents),
            "towns": len({doc["town"] for doc in documents}),
            "nonNovgorod": non_novgorod,
            "novgorod": len(documents) - non_novgorod,
            "sex": dict(sex_counts),
            "materials": dict(material_counts),
            "translationsAvailable": sum(1 for doc in documents if doc["hasTranslation"]),
            "translationsMissing": sum(1 for doc in documents if not doc["hasTranslation"]),
            "translationPlaceholder": translation_placeholder,
            "rareGenres": len(rare_genres),
            "rareRows": len(rare_points),
            "rareDocs": rare_layout["uniqueDocs"],
            "boxplotRows": len(boxplot_points),
            "boxplotDocs": len({row[0] for row in boxplot_points}),
            "twoClusterCounts": dict(two_counts),
            "properNameRows": len(name_rows),
            "properNames": len({row["name"] for row in name_rows}),
        },
        "genreGroups": GENRE_GROUPS,
        "rareFeatured": RARE_FEATURED_GENRES,
        "duplicatesDropped": duplicate_paths,
        "clusterRowsDropped": dropped_cluster_rows,
    }

    print("\nПишу JSON в public/data…")
    write_json("documents.json", documents)
    write_json("texts.json", texts)
    write_json(
        "boxplot.json",
        {
            "points": boxplot_points,
            "genreCounts": dict(sorted(boxplot_genre_counts.items())),
            "totalRows": len(boxplot_points),
            "uniqueDocs": len({row[0] for row in boxplot_points}),
        },
    )
    write_json(
        "twoClusters.json",
        {
            "points": two_points,
            "clusterCounts": dict(two_counts),
            "totalRows": len(two_points),
            "uniqueDocs": len({row[0] for row in two_points}),
            "removedDuplicates": sorted({row["path"] for row in dropped_cluster_rows}),
        },
    )
    write_json("rareClusters.json", rare_layout)
    write_json("towns.json", town_rows)
    write_json("dates.json", date_rows)
    write_json("names.json", name_rows)
    write_json("meta.json", meta)

    print("\nПроверка:")
    print(f"  документов: {len(documents)}, уникальных path: {len(merged_by_path)}")
    print(f"  не из Новгорода: {non_novgorod} ({non_novgorod / len(documents) * 100:.2f}%)")
    print(f"  sex: {dict(sex_counts)}")
    print(f"  материалы: {dict(material_counts)}")
    print(f"  переводы: есть {meta['counts']['translationsAvailable']}, нет {meta['counts']['translationsMissing']} (из них «Перевода нет» — {translation_placeholder})")
    print(f"  боксплот: {len(boxplot_points)} строк, {meta['counts']['boxplotDocs']} грамот")
    print(f"  два кластера: {dict(two_counts)}")
    print(f"  редкие жанры: {len(rare_genres)} жанров, {len(rare_points)} строк, {rare_layout['uniqueDocs']} грамот")
    print(f"  towns: {sum(row['count'] for row in town_rows)}")
    print(f"  dates: {sum(row['expected'] for row in date_rows):.0f}, midpoint: {sum(row['midpoint'] for row in date_rows)}")
    if duplicate_paths:
        print(f"  ВНИМАНИЕ: было удалено дублей path: {len(duplicate_paths)}")


if __name__ == "__main__":
    try:
        main()
    except BrokenPipeError:
        sys.exit(0)
