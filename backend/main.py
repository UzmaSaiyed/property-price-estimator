"""FastAPI app for the Mumbai flat price model.

Run from the project root:
    uvicorn backend.main:app --reload
"""
import logging
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from backend import llm

from backend.predictor import PricePredictor
from backend.schemas import (
    AMENITIES, AREA_TYPES, FACINGS, PROPERTY_AGES,
    ChatRequest, ChatResponse, OptionsResponse, PredictRequest, PredictResponse,
)

# React dev servers: Vite (5173) and Create React App (3000).
# Override with a comma-separated CORS_ORIGINS environment variable.
DEFAULT_CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
]


def cors_origins():
    value = os.getenv("CORS_ORIGINS")
    if not value:
        return DEFAULT_CORS_ORIGINS
    return [origin.strip() for origin in value.split(",") if origin.strip()]


# Show the backend's own INFO logs (e.g. every Gemini attempt) under uvicorn,
# which only sets up handlers for its own loggers.
_backend_logger = logging.getLogger("backend")
_backend_logger.setLevel(logging.INFO)
if not logging.getLogger().handlers and not _backend_logger.handlers:
    _handler = logging.StreamHandler()
    _handler.setFormatter(logging.Formatter("%(levelname)s:     %(name)s: %(message)s"))
    _backend_logger.addHandler(_handler)


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load the model, metrics and listings once, not on every request.
    app.state.predictor = PricePredictor()
    yield


app = FastAPI(title="Mumbai Flat Price Predictor", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/options", response_model=OptionsResponse)
def options(request: Request):
    """Choices for the prediction form."""
    predictor = request.app.state.predictor
    return {
        "localities": predictor.localities,
        "area_types": list(AREA_TYPES),
        "property_ages": list(PROPERTY_AGES),
        "facings": list(FACINGS),
        "amenities": [{"key": key, "label": label} for key, label in AMENITIES.items()],
        "typical_amenities": predictor.typical_amenities,
        "city_typical_amenities": predictor.city_typical_amenities,
    }


@app.post("/predict", response_model=PredictResponse)
def predict(body: PredictRequest, request: Request):
    """Predicted price in crore, a likely range, and 5 similar listings."""
    return request.app.state.predictor.predict(body)


@app.post("/chat", response_model=ChatResponse, responses={429: {}, 502: {}, 503: {}})
def chat(body: ChatRequest, request: Request):
    """Assistant reply to the last user message. Prices come only from the model's tools."""
    try:
        return llm.chat(body.messages, body.form_estimate, request.app.state.predictor)
    except llm.ChatError as exc:
        return JSONResponse(status_code=exc.status, content={"detail": {"code": exc.code, "message": exc.message}})
