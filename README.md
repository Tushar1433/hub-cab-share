# HubRide (`hub-cab-share`)

Hub-Based Shared Cab & Co-Passenger Matching web application (MCA 3rd-Semester Minor Project).

## Project Structure

- `/backend` — Python FastAPI API server, MongoDB Atlas (`motor`/`2dsphere`) + automatic in-memory fallback store, OSRM route-detour engine, and distance-weighted fair fare splitter.
- `/frontend` — React + Vite + Tailwind CSS + MapLibre GL client application.

## Quick Start (Backend)

```bash
cd backend
python -m venv .venv
# Windows: .venv\Scripts\activate
pip install -r requirements.txt
python seed.py
uvicorn main:app --reload --port 8000
```

API docs available at `http://localhost:8000/docs`.
