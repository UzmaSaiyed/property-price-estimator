# Mumbai Flat Price Estimator

Estimates the asking price of a residential flat in Mumbai from its locality, size and amenities.

**Live app:** https://property-price-predictor-mumbai.vercel.app
(The first load can take about a minute while the server wakes up.)

## Screenshots

**Form and estimate**

![Form and price estimate](docs/estimate.png)

**Similar listings**

![Similar listings table](docs/similar.png)

**Assistant**

![Chat assistant](docs/chatbot.png)

## Business problem

Estate agents spend time checking listings by hand to price a flat.

## How this tool helps

To price a flat by hand, an agent has to search property sites, open several listings, and compare their size, locality and amenities. This tool needs only one form. It shows an estimate, a price range and similar flats on one page.

## Features

- **Simple form:** locality (with search), bedrooms, bathrooms, area and area type. Under "More details" you can add the property age, facing, floor and total floors.
- **Amenities filled in for you:** the locality's typical amenities are ticked for you (those in over 50% of its listings). Localities with fewer than 10 listings use city-wide figures.
- **Estimate:** the estimated asking price, the price per sq ft, and a likely low–high range.
- **Warnings:** shown when the model knows little about the locality, or when the size is unusual for the number of bedrooms.
- **Similar listings:** 5 real listings closest in size, bedrooms, bathrooms and area type, from the same locality first.
- **Copy client summary:** copies a short text summary of the estimate.
- **Chat assistant:** ask in plain English. It can price a flat, find similar flats and compare localities.

## Tools and technologies

- **Model:** Python, pandas, scikit-learn, XGBoost, Jupyter (matplotlib, seaborn)
- **Backend:** FastAPI, Uvicorn
- **Frontend:** React, Vite
- **Assistant:** Google Gemini (`google-genai` SDK) with function calling
- **Tests:** pytest
- **Hosting:** Vercel (frontend), Render (backend)

AI tools were used to help build this project.

## How it works

```
   Browser (React)
        |
        |  /options, /predict, /chat
        v
     FastAPI  ---------------------->  Gemini (chat only)
        |       /chat: Gemini picks a tool,     |
        |       FastAPI runs it  <--------------+
        v
  XGBoost model  +  listings CSV
  (price, range)    (similar flats)
```

- The form calls `/predict`. FastAPI runs the XGBoost model and finds similar listings in the data.
- The assistant calls `/chat`. Gemini reads the question and chooses one of three tools: `predict_price`, `find_similar_flats` or `compare_localities`. FastAPI runs the tool with the same model and data as `/predict`, and Gemini writes the reply from the result.
- **Prices come from the model, not from Gemini.** If a reply has a price that no tool returned, Gemini is asked to fix it once. If the reply still has one, the assistant sends a set message instead.

## Model results

Three models were compared with 5-fold cross-validation. The table below uses the **society split**: all listings from one building are in the same fold, so the model is always tested on buildings it has never seen. This matches real use. Scores are averages over the 5 folds.

| Model | MAE (crore) | R² | Median % error |
|---|---|---|---|
| Linear Regression | 1.18 | 0.54 | 16.2% |
| Random Forest | 1.11 | 0.78 | 18.6% |
| **XGBoost** | **0.92** | **0.84** | **14.6%** |

**Why XGBoost:** the rule was to pick the model with the lowest MAE on the society split, and XGBoost had it. It also had the best R² and median % error.

**Price range:** the range comes from the model's errors on unseen buildings (the 10th and 90th percentiles). Low = estimate × 0.74 and high = estimate × 1.33. In testing, 79.6% of real prices fell inside the range.

The training steps and charts are in `notebooks/train_model.ipynb`. All scores are in `models/metrics.json`.

## Run it locally (Windows)

You need Python and Node.js. Run these commands from the project folder in PowerShell.

**1. Backend**

```powershell
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
Copy-Item .env.example .env
```

Open `.env` and set your own values:

```
GEMINI_API_KEY=your-key-here          # needed only for the chat assistant
GEMINI_MODEL=gemini-3.1-flash-lite    # optional
GEMINI_FALLBACK_MODEL=gemini-3.8-flash   # optional
```

You can get a key at https://aistudio.google.com/apikey. The form works without a key. Only the assistant needs one.

Start the API:

```powershell
uvicorn backend.main:app --reload
```

The API runs at http://127.0.0.1:8000, and the API docs are at http://127.0.0.1:8000/docs.

**2. Frontend** (in a second terminal)

```powershell
cd frontend
Copy-Item .env.example .env    # sets VITE_API_URL=http://localhost:8000
npm install
npm run dev
```

Open http://localhost:5173.

**Tests:** run `pytest` from the project folder.
**Retrain the model:** run `notebooks/train_model.ipynb`. It writes `models/price_model.joblib` and `models/metrics.json`.

## Limitations

- Prices are **asking prices** from listings posted in **late 2025**. They are not sale prices or valuations.
- The model learned from only **1,972 flats**.
- It covers **Mumbai only**. Localities with fewer than 10 listings are grouped as "other", so their estimates are less reliable.
- The price range is wide: about 26% below to 33% above the estimate.

## Data credit

The data comes from [mumbai-flat-real-estate-intelligence](https://github.com/vikasmaurya9769/mumbai-flat-real-estate-intelligence) by vikasmaurya9769. It was originally collected from 99acres.

## License

This project uses the MIT License. See [LICENSE](LICENSE).
