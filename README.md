# Property Price Predictor

A machine learning project that predicts property prices from features such as location, size and amenities.

## Project structure

```
property-price-predictor/
├── data/
│   ├── raw/          # Original, untouched datasets (not committed)
│   └── processed/    # Cleaned / feature-engineered data (not committed)
├── models/           # Trained model and its metrics (committed, used by the API)
├── notebooks/        # Jupyter notebooks for exploration
├── src/              # Source code (data prep, training, prediction)
├── tests/            # Unit tests
├── requirements.txt
└── README.md
```

## Setup

```bash
# Create and activate a virtual environment
python -m venv .venv
.venv\Scripts\activate        # Windows
# source .venv/bin/activate   # macOS / Linux

# Install dependencies
pip install -r requirements.txt
```

## Usage

Train the model by running `notebooks/train_model.ipynb`. This writes `models/price_model.joblib` and `models/metrics.json`.

Start the API from the project root:

```bash
uvicorn backend.main:app --reload
```

- `GET /options` returns the choices for the form: localities, area types, property ages, facings and amenities. It also returns the typical amenities for each locality (those in over 50% of its listings; city-wide figures for localities with fewer than 10 listings).
- `POST /predict` returns the price in crore, a low–high range, 5 similar listings, and a `low_confidence` flag. Amenities that aren't sent are set to the locality's typical values and listed in `assumed_amenities`.
- `POST /chat` is the assistant. It takes the chat history (`messages`) and, optionally, the form's inputs (`form_estimate`), and returns a `reply`. It uses Gemini with function calling (`backend/llm.py`, no agent framework). Gemini can call three tools: `predict_price`, `find_similar_flats` and `compare_localities`. They use the same model and data as `/predict`, and every price in a reply has to come from one of them. Errors come back as `{"detail": {"code", "message"}}`. The codes are `missing_key` (503), `busy` (503), `rate_limited` (429) and `llm_error` (502).
- Interactive docs: http://127.0.0.1:8000/docs

### Chat assistant setup

```bash
cp .env.example .env
```

Then set `GEMINI_API_KEY` in `.env` (get a key at https://aistudio.google.com/apikey). `GEMINI_MODEL` defaults to `gemini-3.8-flash`, which has a free tier. Each Gemini call times out after 12 seconds, and the SDK's own retries are off. If the main model answers 503 (overloaded), it is retried once after a short backoff with jitter. If it still fails, or if it times out, `GEMINI_FALLBACK_MODEL` takes over for the rest of the request, if it is set. If neither model answers, or the whole `/chat` request reaches 45 seconds, the assistant says it is busy. Every attempt is logged with the model, the result and the time taken. Restart the API after changing `.env`.

On the Gemini free tier, Google may use prompts to improve its products, so don't type clients' personal details into the assistant. Use a paid-tier key if that matters.

CORS allows requests from any website, without credentials. `/chat` is limited to 10 messages a minute and 200 a day, counted across all users together; over the limit it answers 429. The counts are kept in memory, so they reset when the server restarts.

Run the tests with `pytest`.

### Frontend

A React (Vite) page for estate agents, in `frontend/`. Start the API first, then:

```bash
cd frontend
cp .env.example .env   # sets VITE_API_URL=http://localhost:8000
npm install
npm run dev            # http://localhost:5173
```

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
