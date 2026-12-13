import os
import re
from itertools import batched
from urllib.parse import unquote, urlsplit

import httpx

from app import quota


class YouTubeError(Exception):
    pass


def channel_filter(value):
    value = value.strip()
    if "/" in value:
        url = urlsplit(value if "://" in value else "https://" + value)
        if url.hostname not in {"youtube.com", "www.youtube.com", "m.youtube.com"}:
            raise ValueError
        parts = unquote(url.path).strip("/").split("/")
        if parts[0] == "user" and len(parts) > 1:
            return {"forUsername": parts[1]}
        value = parts[1] if parts[0] == "channel" and len(parts) > 1 else parts[0]
    if re.fullmatch(r"UC[\w-]{22}", value):
        return {"id": value}
    if re.fullmatch(r"@[^\s/?#]+", value):
        return {"forHandle": value}
    raise ValueError


def request_page(path, **params):
    key = os.getenv("YOUTUBE_API_KEY")
    if not key:
        raise YouTubeError("Не задан YOUTUBE_API_KEY")
    bucket = "video_stats" if path == "videos:batchGetStats" else "general"
    quota.reserve(bucket)
    try:
        response = httpx.get(
            "https://youtube.googleapis.com/youtube/v3/" + path,
            params=params, headers={"X-Goog-Api-Key": key}, timeout=10,
        )
        if response.status_code in (403, 429):
            errors = response.json().get("error", {}).get("errors", [])
            if any(e.get("reason") in {"quotaExceeded", "dailyLimitExceeded"} for e in errors):
                quota.exhausted(bucket)
                raise quota.QuotaExceeded
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError, KeyError) as exc:
        raise YouTubeError(f"Ошибка YouTube API при запросе {path}") from exc


def request(path, **params):
    return request_page(path, **params)["items"]


def find_channel(value):
    items = request("channels", part="snippet,contentDetails,statistics", **channel_filter(value))
    return next(iter(items), None)


def by_ids(path, ids, part, **params):
    items = {}
    for batch in batched(dict.fromkeys(ids), 50):
        for item in request(path, id=",".join(batch), part=part, **params):
            items[item["id"]] = item
    return items


def channels(ids):
    return by_ids("channels", ids, "snippet,contentDetails,statistics")


def uploads(playlist, pages=1):
    ids = []
    params = {"playlistId": playlist, "part": "contentDetails", "maxResults": 50}
    for _ in range(pages):
        page = request_page("playlistItems", **params)
        ids.extend(item["contentDetails"]["videoId"] for item in page["items"])
        if not page.get("nextPageToken"):
            break
        params["pageToken"] = page["nextPageToken"]
    return ids


def videos(ids):
    return by_ids("videos", ids, "snippet,contentDetails,status,liveStreamingDetails,player,statistics", maxWidth=480)


def video_stats(ids):
    return by_ids("videos:batchGetStats", ids, "statistics")
