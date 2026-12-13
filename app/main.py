from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import quota
from app.auth import Database, router as auth_router
from app.channels import CurrentUser, router as channels_router
from app.videos import router as videos_router
from app.stats import router as stats_router
from app.analytics import router as analytics_router
from app.history import router as history_router
from app.youtube import YouTubeError

app = FastAPI(title="YouTube Channel Tracker")
app.include_router(auth_router)
app.include_router(channels_router)
app.include_router(videos_router)
app.include_router(history_router)
app.include_router(analytics_router)
app.include_router(stats_router)


@app.exception_handler(YouTubeError)
def youtube_error(request: Request, exc: YouTubeError):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.get("/health")
def health():
    return {"status": "ok"}


@app.exception_handler(quota.QuotaExceeded)
def quota_error(request: Request, exc: quota.QuotaExceeded):
    return JSONResponse(status_code=429, content={"detail": "Исчерпана квота YouTube API"})


@app.get("/quota")
def get_quota(user: CurrentUser, db: Database):
    return quota.usage(db)
