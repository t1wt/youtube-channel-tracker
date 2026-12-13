from unittest.mock import Mock

import pytest

from app import youtube
from app.sync import duration_seconds


@pytest.mark.parametrize(("value", "expected"), [
    ("@creator", {"forHandle": "@creator"}),
    ("https://www.youtube.com/@creator/videos", {"forHandle": "@creator"}),
    ("youtube.com/user/example", {"forUsername": "example"}),
    ("https://youtube.com/channel/UC1234567890123456789012", {"id": "UC1234567890123456789012"}),
])
def test_channel_links(value, expected):
    assert youtube.channel_filter(value) == expected


@pytest.mark.parametrize("value", ["", "https://example.org/@name", "youtube.com/watch?v=123"])
def test_invalid_channel_links(value):
    with pytest.raises(ValueError):
        youtube.channel_filter(value)


def test_batching_skips_duplicates_and_missing_videos(monkeypatch):
    ids = [str(i) for i in range(51)]
    request = Mock(side_effect=[
        [{"id": key} for key in ids[:49]],
        [{"id": "50"}],
    ])
    monkeypatch.setattr(youtube, "request", request)

    result = youtube.video_stats(ids + ["0", "50"])

    assert set(result) == set(ids) - {"49"}
    batches = [call.kwargs["id"].split(",") for call in request.call_args_list]
    assert batches == [ids[:50], ids[50:]]


@pytest.mark.parametrize(("duration", "seconds"), [
    ("PT45S", 45), ("PT1H2M", 3720), ("P1DT3S", 86403), ("unknown", None),
])
def test_duration(duration, seconds):
    assert duration_seconds(duration) == seconds


def test_initial_uploads_follow_next_page(monkeypatch):
    request = Mock(side_effect=[
        {"items": [{"contentDetails": {"videoId": "a"}}], "nextPageToken": "next"},
        {"items": [{"contentDetails": {"videoId": "b"}}]},
    ])
    monkeypatch.setattr(youtube, "request_page", request)
    assert youtube.uploads("playlist", pages=2) == ["a", "b"]
    assert request.call_args.kwargs["pageToken"] == "next"
