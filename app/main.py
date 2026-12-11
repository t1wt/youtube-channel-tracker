from fastapi import FastAPI

app = FastAPI(title="YouTube Channel Tracker")


@app.get("/health")
def health():
    return {"status": "ok"}
