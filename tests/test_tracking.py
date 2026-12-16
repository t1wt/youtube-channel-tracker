from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app import db, quota, sync, worker
from app.main import app
from app.models import ChannelSnapshot, Video, VideoSnapshot


@pytest.fixture(autouse=True)
def database(monkeypatch):
    name = "test_" + uuid4().hex
    admin = db.engine.execution_options(isolation_level="AUTOCOMMIT")
    engine = create_engine(db.engine.url.set(database=name))
    with admin.connect() as conn:
        conn.exec_driver_sql(f"CREATE DATABASE {name}")
        try:
            monkeypatch.setattr(db, "engine", engine)
            monkeypatch.setattr(worker, "engine", engine)
            monkeypatch.setattr(quota, "quota_db", engine)
            monkeypatch.setattr(quota, "limits", {"general": 100, "video_stats": 100})
            monkeypatch.setenv("YOUTUBE_API_KEY", "test")
            command.upgrade(Config("alembic.ini"), "head")
            yield
        finally:
            engine.dispose()
            conn.exec_driver_sql(f"DROP DATABASE {name}")


def login(name):
    client = TestClient(app)
    credentials = {"login": name, "password": "test-password"}
    assert client.post("/auth/register", json=credentials).status_code == 201
    assert client.post("/auth/login", json=credentials).status_code == 200
    return client


@pytest.fixture
def youtube(monkeypatch):
    snippet = {"title": "Channel", "publishedAt": "2023-01-01T00:00:00Z"}
    responses = {
        "channels": [{
            "id": "channel",
            "snippet": snippet,
            "contentDetails": {"relatedPlaylists": {"uploads": "playlist"}},
            "statistics": {"viewCount": "500", "videoCount": "1"},
        }],
        "playlistItems": [{"contentDetails": {"videoId": "clip"}}],
        "videos": [{
            "id": "clip",
            "snippet": {**snippet, "channelId": "channel", "title": "Clip"},
            "status": {"privacyStatus": "public"},
            "contentDetails": {"duration": "PT1M"},
        }],
        "videos:batchGetStats": [{
            "id": "clip", "statistics": {"viewCount": "100", "likeCount": "5"},
        }],
    }

    def get(url, **kwargs):
        items = responses[url.rsplit("/", 1)[1]]
        return httpx.Response(200, json={"items": items}, request=httpx.Request("GET", url))

    monkeypatch.setattr(httpx, "get", get)
    return responses


def test_track_channel_and_view_statistics(youtube):
    client = login("alice")
    channel = {"channel": "@creator"}
    assert client.post("/channels", json=channel).status_code == 201
    assert client.post("/channels", json=channel).status_code == 409
    videos = client.get("/channels/channel/videos?tracked=true").json()
    assert [video["id"] for video in videos] == ["clip"]

    start = datetime(2026, 1, 1, tzinfo=timezone.utc)
    for minute, views in [(0, 100), (0, 101), (60, 109), (180, 124)]:
        youtube["videos:batchGetStats"][0]["statistics"]["viewCount"] = str(views)
        worker.collect(start + timedelta(minutes=minute))

    params = {"start": start.isoformat(), "end": (start + timedelta(hours=4)).isoformat()}
    stats = client.get("/videos/clip/statistics", params=params).json()
    assert stats["interval"] == "1h"
    assert client.get("/videos/clip/statistics?period=60m").status_code == 422
    assert client.get("/videos/clip/statistics?interval=1m").status_code == 422
    assert [p["values"]["views"] for p in stats["points"]] == [100, 109, 124]
    assert [p["changes"]["views"] for p in stats["points"]] == [None, 9, None]
    assert stats["points"][0]["values"]["comments"] is None
    assert client.get("/dashboard").json()["channels"][0]["views"] == 500

    other = login("bob")
    assert other.get("/videos/clip/statistics").status_code == 404
    assert client.delete("/channels/channel").status_code == 204
    assert client.get("/videos").json() == []


def test_lost_access_preserves_history(youtube):
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    worker.collect()
    youtube["videos:batchGetStats"].clear()
    youtube["videos"].clear()
    worker.collect()
    worker.collect()

    assert client.get("/videos/clip").json()["available"] is False
    history = client.get("/videos/clip/history").json()
    assert len(history) == 1
    assert history[0]["changes"]["available"] == {"old": True, "new": False}
    assert client.get("/videos/clip/statistics").json()["points"][0]["values"]["views"] == 100


def test_quota_blocks_requests_until_next_day(youtube, monkeypatch):
    client = login("alice")
    monkeypatch.setitem(quota.limits, "general", 3)
    day = datetime(2026, 1, 1).date()
    monkeypatch.setattr(quota, "today", lambda: day)
    channel = {"channel": "@creator"}
    assert client.post("/channels", json=channel).status_code == 201
    assert client.post("/channels", json=channel).status_code == 429
    buckets = client.get("/quota").json()["buckets"]
    assert buckets["general"]["remaining"] == 0
    assert buckets["video_stats"]["used"] == 0
    day += timedelta(days=1)
    assert client.get("/quota").json()["buckets"]["general"]["remaining"] == 3
    assert client.post("/channels", json=channel).status_code == 409


def test_channel_content_and_tracking_modes(youtube):
    client = login("alice")
    clip = youtube["videos"][0]
    clip["player"] = {"embedWidth": "270", "embedHeight": "480"}
    clip["statistics"] = {"viewCount": "52", "likeCount": "3"}
    live = {**clip, "id": "stream", "liveStreamingDetails": {"actualStartTime": "2023-01-01T00:00:00Z"}}
    youtube["videos"].append(live)
    youtube["playlistItems"].append({"contentDetails": {"videoId": "stream"}})
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    path = "/channels/channel/videos"
    assert client.get(path + "?kind=video").json() == []
    assert client.get(path + "?kind=live").json()[0]["id"] == "stream"
    short = client.get(path + "?kind=short&sort=views").json()[0]
    assert (short["id"], short["views"], short["likes"]) == ("clip", 52, 3)
    assert client.delete("/videos/clip/tracking").status_code == 204
    assert client.put("/videos/clip/tracking?channel_id=other").status_code == 422
    assert client.get(path + "?tracked=false").json()[0]["id"] == "clip"
    assert client.put("/videos/clip/tracking?channel_id=channel").status_code == 204
    assert client.get(path + "?tracked=false").json() == []


def test_channel_history_includes_video_changes_on_request(youtube):
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    youtube["channels"][0]["snippet"]["title"] = "New name"
    worker.collect(datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0))
    youtube["videos"].clear()
    youtube["videos:batchGetStats"].clear()
    worker.collect()

    path = "/channels/channel/history"
    assert [row["entity"] for row in client.get(path).json()] == ["channels"]
    rows = client.get(path, params={"include_videos": True}).json()
    assert [row["entity"] for row in rows] == ["videos", "channels"]
    assert rows[0]["video_title"] == "Clip"
    assert rows[0]["changes"]["available"] == {"old": True, "new": False}
    assert client.get(path + "?include_videos=true&field=title").json() == rows[1:]
    assert client.get(path, params={"include_videos": True, "before": rows[0]["id"]}).json() == rows[1:]
    assert client.get(path, params={"end": rows[1]["changed_at"]}).json() == []
    assert login("bob").get(path + "?include_videos=true").status_code == 404


def test_tracked_views(youtube):
    client = login("alice")
    channel = {"channel": "@creator"}
    assert client.post("/channels", json=channel).status_code == 201
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    worker.collect(now - timedelta(minutes=10))
    youtube["videos:batchGetStats"][0]["statistics"]["viewCount"] = "107"
    worker.collect(now - timedelta(minutes=5))
    path = "/channels/channel/tracked-views"
    assert client.get(path).json()["totals"]["views"] == 7
    assert client.get("/dashboard/activity").json()["channels"] == {"channel": 7}
    top = client.get("/channels/channel/popular").json()
    assert [(v["id"], v["gain"]) for v in top] == [("clip", 7)]
    other = login("bob")
    assert other.get(path).status_code == 404
    assert other.post("/channels", json=channel).status_code == 201
    assert client.delete("/videos/clip/tracking").status_code == 204
    assert client.get(path).json()["points"] == []
    assert client.get("/channels/channel/popular").json() == []
    assert client.get("/dashboard/activity").json()["channels"] == {}
    assert other.get(path).json()["totals"]["views"] == 7


def test_tracking_limit(youtube, monkeypatch):
    monkeypatch.setattr(sync, "TRACKING_LIMIT", 100)
    monkeypatch.setitem(quota.limits, "general", 110)
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    for i in range(1, 101):
        youtube["videos"][0]["id"] = str(i)
        response = client.put(f"/videos/{i}/tracking")
        assert response.status_code == (204 if i < 100 else 409)
    assert client.get("/dashboard").json()["tracked_videos"] == 100
    youtube["channels"][0]["id"] = "second"
    youtube["videos"][0]["snippet"]["channelId"] = "second"
    youtube["videos"][0]["id"] = "another"
    youtube["playlistItems"][0]["contentDetails"]["videoId"] = "another"
    assert client.post("/channels", json={"channel": "@second"}).status_code == 201
    youtube["videos"][0]["id"] = "manual"
    assert client.put("/videos/manual/tracking").status_code == 204
    counts = {c["id"]: c["tracked_videos"] for c in client.get("/dashboard").json()["channels"]}
    assert counts == {"channel": 100, "second": 2}
    youtube["videos"][0]["id"] = "100"
    youtube["videos"][0]["snippet"]["channelId"] = "channel"
    monkeypatch.setattr(sync, "TRACKING_LIMIT", 0)
    assert client.put("/videos/100/tracking").status_code == 204
    assert client.get("/dashboard").json()["tracked_videos"] == 103


def test_collection_schedule(youtube):
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    start = datetime(2026, 1, 1, 12, 0, tzinfo=timezone.utc)
    for minute in [5, 10, 15]:
        worker.collect(start + timedelta(minutes=minute))
    usage = client.get("/quota").json()["buckets"]
    assert usage["video_stats"]["used"] == 3
    assert usage["general"]["used"] == 3 + 3 + 1 + 1


def test_dashboard_rankings(youtube):
    client = login("alice")
    now = datetime.now(timezone.utc).replace(second=0, microsecond=0)
    youtube["videos"][0]["snippet"]["publishedAt"] = (now - timedelta(days=9)).isoformat()
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    path = "/dashboard/rankings"
    row = client.get(path).json()["channel"]
    assert row["views"] is None and row["videos"] == 0
    assert client.get(path + "?period=28d").json()["channel"]["videos"] == 1
    assert login("bob").get(path).json() == {}
    with Session(db.engine) as session:
        for days, views in [(14, 200), (7, 300)]:
            session.add(ChannelSnapshot(channel_id="channel", recorded_at=now-timedelta(days=days),
                                        views=views, video_count=1))
        session.commit()
    row = client.get(path).json()["channel"]
    assert row["views"] == 200 and row["previous"] == 100
    assert row["subscribers"] is None


def test_hour_boundaries(youtube, monkeypatch):
    from app import stats

    class Clock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 14, 15, 21, tzinfo=timezone.utc)

    monkeypatch.setattr(stats, "datetime", Clock)
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    hour = Clock.now().replace(minute=0)
    for minute, count in [(-200, 80), (-10, 100), (-1, 120), (0, 130), (20, 135), (22, 200)]:
        youtube["videos:batchGetStats"][0]["statistics"]["viewCount"] = str(count)
        worker.collect(hour + timedelta(minutes=minute))
    for url in ["/channels/channel/tracked-views", "/videos/clip/statistics?period=48h"]:
        result = client.get(url).json()
        assert datetime.fromisoformat(result["start"]) == hour - timedelta(hours=47)
        assert result["totals"]["views"] == 55
        assert result["points"][-1]["changes"]["views"] == 15
    hourly = client.get("/channels/channel/tracked-views").json()["points"]
    assert [datetime.fromisoformat(p["time"]) for p in hourly] == [
        hour - timedelta(hours=1), hour,
    ]
    assert [p["changes"]["views"] for p in hourly] == [20, 15]
    assert client.get("/channels/channel/popular").json()[0]["gain"] == 55


def test_publication_window_and_video_comparison(youtube):
    client = login("alice")
    assert client.post("/channels", json={"channel": "@creator"}).status_code == 201
    youtube["videos"][0]["id"] = "older"
    assert client.put("/videos/older/tracking").status_code == 204
    start = datetime(2025, 1, 1, 21, tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    with Session(db.engine) as session:
        for key, published in [("clip", start), ("older", end)]:
            session.get(Video, key).published_at = published
            for hours, views in [(1, 100), (23, 112), (24, 126), (72, 140)]:
                session.add(VideoSnapshot(video_id=key, recorded_at=published + timedelta(hours=hours),
                                          views=views))
        session.commit()

    params = {"start": start.isoformat(), "end": end.isoformat(), "include_publications": True}
    path = "/channels/channel/statistics"
    rows = client.get(path, params=params).json()["publications"]
    assert [v["id"] for v in rows] == ["clip"]
    other = login("bob")
    assert other.get(path, params=params).status_code == 404

    path = "/analytics/compare/videos"
    params = {"video_ids": ["older", "clip"], "age_days": 7}
    rows = client.get(path, params=params).json()
    assert [r["id"] for r in rows] == ["older", "clip"]
    assert [datetime.fromisoformat(r["start"]) for r in rows] == [end, start]
    for row in rows:
        assert row["totals"]["views"] == 40
        assert [p["changes"]["views"] for p in row["points"]] == [12, 14, None]
    assert other.get(path, params=params).status_code == 404
    assert client.get(path, params={"video_ids": ["clip", "clip"]}).status_code == 422
    assert client.get(path, params={"video_ids": ["clip"]}).status_code == 422
    params = {"video_ids": ["older", "clip"], "start": start.isoformat(), "end": end.isoformat()}
    rows = client.get(path, params=params).json()
    assert not rows[0]["points"]
    assert rows[1]["totals"]["views"] == 12
