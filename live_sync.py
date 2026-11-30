import json
import os
import time
import urllib.parse
import urllib.request

HEADERS = {"User-Agent": "CineAndPop/1.0 (DAV University Minor Project)", "Accept": "application/json"}
TMDB_API_KEY = os.environ.get("TMDB_API_KEY", "0f92adac678096fae822e268ce2e3882")
TMDB_BASE = "https://api.themoviedb.org/3"
TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500"

TMDB_GENRES = {
    28: "Action", 12: "Adventure", 16: "Animation", 35: "Comedy", 80: "Crime",
    18: "Drama", 10751: "Family", 14: "Fantasy", 36: "History", 27: "Horror",
    10402: "Music", 9648: "Mystery", 10749: "Romance", 878: "Sci-Fi", 53: "Thriller",
}

LANG_MAP = {
    "en": "English",
    "hi": "Hindi",
    "pa": "Punjabi",
    "te": "Telugu",
    "ta": "Tamil",
    "ko": "Korean",
    "ja": "Japanese",
    "ml": "Malayalam",
}


def _get_json(url: str, retries: int = 3) -> dict:
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers=HEADERS)
            with urllib.request.urlopen(req, timeout=10) as resp:
                return json.loads(resp.read().decode("utf-8"))
        except Exception as e:
            last_err = e
            time.sleep(0.35 * (attempt + 1))
    raise last_err


def _tmdb_enrich_by_id(movie_id: int) -> dict:
    """Fetch full details, cast, and YouTube trailer for a TMDB movie ID."""
    url = f"{TMDB_BASE}/movie/{movie_id}?api_key={TMDB_API_KEY}&append_to_response=videos,credits"
    data = _get_json(url)

    poster_path = data.get("poster_path") or ""
    poster_url = f"{TMDB_IMG_BASE}{poster_path}" if poster_path else ""

    genres = [g["name"] for g in (data.get("genres") or [])[:2]]
    genre_str = " / ".join(genres) if genres else "Drama"

    cast_list = [c["name"] for c in (data.get("credits", {}).get("cast") or [])[:4]]
    cast_str = ", ".join(cast_list) if cast_list else "Ensemble Cast"

    trailer_url = ""
    videos = data.get("videos", {}).get("results") or []
    for v in videos:
        if v.get("site") == "YouTube" and v.get("type") in ("Trailer", "Teaser") and v.get("key"):
            trailer_url = f"https://www.youtube.com/embed/{v['key']}"
            break

    orig_lang = data.get("original_language", "en")
    lang_name = LANG_MAP.get(orig_lang, orig_lang.upper())
    rating = round(float(data.get("vote_average") or 8.2), 1)
    votes_raw = int(data.get("vote_count") or 1200)
    votes_str = f"{round(votes_raw / 1000, 1)}K" if votes_raw >= 1000 else str(votes_raw)

    return {
        "title": data.get("title") or "",
        "tagline": (data.get("tagline") or "EXPERIENCE IN CINEMAS").upper(),
        "description": (data.get("overview") or "")[:360],
        "genre": genre_str,
        "language": lang_name,
        "duration_mins": int(data.get("runtime") or 140),
        "rating": max(6.5, rating),
        "votes": votes_str,
        "cast_names": cast_str,
        "poster_url": poster_url,
        "trailer_url": trailer_url,
    }


def fetch_tmdb_movie_details(title: str) -> dict:
    """Search TMDB by title and return official poster, trailer, cast, and metadata."""
    if not TMDB_API_KEY:
        return {}
    try:
        q = urllib.parse.urlencode({"api_key": TMDB_API_KEY, "query": title, "include_adult": "false"})
        res = _get_json(f"{TMDB_BASE}/search/movie?{q}")
        hits = res.get("results") or []
        if not hits:
            return {}
        return _tmdb_enrich_by_id(hits[0]["id"])
    except Exception:
        return {}


def fetch_tmdb_now_playing_india(limit: int = 6) -> list:
    """Fetch live Now Playing in India movies from TMDB in a single fast call."""
    if not TMDB_API_KEY:
        return []
    try:
        url = f"{TMDB_BASE}/movie/now_playing?api_key={TMDB_API_KEY}&region=IN&page=1"
        res = _get_json(url, retries=2)
        items = []
        for row in (res.get("results") or [])[:limit]:
            if not row.get("poster_path"):
                continue
            gnames = [TMDB_GENRES.get(gid) for gid in (row.get("genre_ids") or []) if TMDB_GENRES.get(gid)][:2]
            orig_lang = row.get("original_language", "en")
            vcount = int(row.get("vote_count") or 500)
            items.append({
                "title": row.get("title") or "Untitled",
                "tagline": "NOW PLAYING IN INDIA",
                "description": (row.get("overview") or "Experience in cinemas now.")[:360],
                "genre": " / ".join(gnames) if gnames else "Drama",
                "language": LANG_MAP.get(orig_lang, orig_lang.upper()),
                "duration_mins": 142,
                "rating": max(6.5, round(float(row.get("vote_average") or 7.8), 1)),
                "votes": f"{round(vcount / 1000, 1)}K" if vcount >= 1000 else str(vcount),
                "cast_names": "Featured Cast",
                "poster_url": f"{TMDB_IMG_BASE}{row['poster_path']}",
                "trailer_url": "",
            })
        return items
    except Exception:
        return []


def fetch_wikipedia_movie(title: str) -> dict:
    """Fallback Wikipedia REST API movie lookup (zero API key)."""
    slug = urllib.parse.quote(title.strip().replace(" ", "_"))
    summary_url = f"https://en.wikipedia.org/api/rest_v1/page/summary/{slug}"

    data = None
    try:
        data = _get_json(summary_url)
    except Exception:
        data = None

    if not data:
        return {}

    desc_text = (data.get("description") or "").lower()
    extract_text = (data.get("extract") or "").lower()
    if "film" not in desc_text and "movie" not in desc_text and "film" not in extract_text[:120]:
        return {}

    poster = ""
    if isinstance(data.get("originalimage"), dict):
        poster = data["originalimage"].get("source", "")
    if not poster and isinstance(data.get("thumbnail"), dict):
        poster = data["thumbnail"].get("source", "")

    return {
        "title": data.get("title") or title,
        "poster_url": poster,
        "description": (data.get("extract") or "")[:360],
    }


def fetch_city_cinemas_osm(city: str, limit: int = 6) -> list:
    """Fetch real cinema venues for any given city via OpenStreetMap Nominatim API."""
    clean_city = (city or "").strip()
    if not clean_city or clean_city.lower() == "all cities":
        return []
    url = "https://nominatim.openstreetmap.org/search?" + urllib.parse.urlencode({
        "q": f"cinema {clean_city} India",
        "format": "json",
        "addressdetails": 1,
        "limit": limit,
    })
    try:
        items = _get_json(url, retries=2)
    except Exception:
        return []

    cinemas = []
    seen = set()
    for item in items:
        raw_name = (item.get("name") or item.get("display_name", "").split(",")[0]).strip()
        low = raw_name.lower()
        if not raw_name or low in seen or any(w in low for w in ("road", "street", "colony", "marg", "chowk", "lane")):
            continue
        seen.add(low)
        addr = item.get("address") or {}
        area = (addr.get("suburb") or addr.get("road") or addr.get("neighbourhood") or f"{clean_city} Center").strip()
        cinemas.append({
            "name": raw_name,
            "city": clean_city,
            "area": area,
            "amenities": "Dolby Atmos, Digital 4K, Live OSM Venue",
        })
    return cinemas


def fetch_punjab_cinemas_osm(limit_per_city: int = 4) -> list:
    """Fetch real cinema venues across Punjab cities via OpenStreetMap Nominatim API."""
    cities = ["Jalandhar", "Amritsar", "Ludhiana", "Mohali", "Patiala", "Bathinda"]
    cinemas = []
    seen = set()
    for city in cities:
        for c in fetch_city_cinemas_osm(city, limit=limit_per_city):
            if c["name"].lower() not in seen:
                seen.add(c["name"].lower())
                cinemas.append(c)
    return cinemas
