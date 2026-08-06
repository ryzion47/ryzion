"""Minimal FastAPI stub — the Ryzion app is a monolithic TanStack Start server on port 3000.
This exists only to satisfy the default supervisor config so it doesn't crash-loop.
"""
from fastapi import FastAPI

app = FastAPI(title="Ryzion Backend Stub")


@app.get("/api/health")
async def health():
    return {"status": "ok", "note": "Ryzion runs monolithically on port 3000"}


@app.get("/api")
async def root():
    return {"message": "This is a stub. The Ryzion TanStack Start app runs on port 3000."}
