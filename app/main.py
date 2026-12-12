from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app.auth import router as auth_router
from app.channels import router as channels_router
from app.videos import router as videos_router
from app.youtube import YouTubeError

app = FastAPI(title="YouTube Channel Tracker")
app.include_router(auth_router)
app.include_router(channels_router)
app.include_router(videos_router)


@app.exception_handler(YouTubeError)
def youtube_error(request: Request, exc: YouTubeError):
    return JSONResponse(status_code=502, content={"detail": str(exc)})


@app.get("/health")
def health():
    return {"status": "ok"}
