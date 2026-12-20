"""FastAPI app for the Mumbai flat price model.

Run from the project root:
    uvicorn backend.main:app --reload
"""
import logging
import threading
import time
from collections import deque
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

# /chat limits, counted across all users together (Render's free plan runs one process).
CHAT_LIMIT_PER_MINUTE = 10
CHAT_LIMIT_PER_DAY = 200


class ChatLimiter:
    """In-memory sliding-window limit on /chat requests: per minute and per 24 hours."""

    def __init__(self, per_minute=CHAT_LIMIT_PER_MINUTE, per_day=CHAT_LIMIT_PER_DAY, clock=time.monotonic):
        self.per_minute = per_minute
        self.per_day = per_day
        self.clock = clock
        self._lock = threading.Lock()  # sync endpoints run in a thread pool
        self.reset()

    def reset(self):
        self._minute = deque()
        self._day = deque()

    def check(self):
        """Record one request. Returns None if allowed, else "minute" or "day" (the limit hit)."""
        with self._lock:
            now = self.clock()
            while self._minute and now - self._minute[0] >= 60:
                self._minute.popleft()
            while self._day and now - self._day[0] >= 24 * 3600:
                self._day.popleft()
            if len(self._day) >= self.per_day:
                return "day"
            if len(self._minute) >= self.per_minute:
                return "minute"
            self._minute.append(now)
            self._day.append(now)
            return None


chat_limiter = ChatLimiter()

CHAT_LIMIT_MESSAGES = {
    "minute": "The assistant is getting a lot of messages. Wait a minute and try again.",
    "day": "The assistant has reached its daily message limit. Try again later.",
}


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

# Any website may call the API; no cookies or credentials are used.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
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
    limit = chat_limiter.check()
    if limit:
        return JSONResponse(status_code=429, content={
            "detail": {"code": "chat_limit", "message": CHAT_LIMIT_MESSAGES[limit]},
        })
    try:
        return llm.chat(body.messages, body.form_estimate, request.app.state.predictor)
    except llm.ChatError as exc:
        return JSONResponse(status_code=exc.status, content={"detail": {"code": exc.code, "message": exc.message}})
