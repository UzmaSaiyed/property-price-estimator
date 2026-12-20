"""Tests for the FastAPI backend. Run from the project root: pytest"""
import json

import pandas as pd
import pytest
from fastapi.testclient import TestClient

from backend.predictor import DATA_PATH, METRICS_PATH, MODEL_PATH
from backend.schemas import AMENITIES

if not MODEL_PATH.exists() or not METRICS_PATH.exists():
    pytest.skip("Train the model first (notebooks/train_model.ipynb)", allow_module_level=True)

from backend.main import app  # noqa: E402

LISTINGS = pd.read_csv(DATA_PATH)
COUNTS = LISTINGS["locality"].value_counts()
COMMON_LOCALITY = COUNTS.index[0]
RARE_LOCALITY = COUNTS[COUNTS < 10].index[0]

VALID = {
    "locality": COMMON_LOCALITY,
    "bedrooms": 2,
    "bathrooms": 2,
    "area_sqft": 850,
    "area_type": "Carpet Area",
}


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:  # "with" runs startup, which loads the model
        yield c


# ---------- GET /options ----------

def test_options_lists_form_choices(client):
    response = client.get("/options")
    assert response.status_code == 200
    body = response.json()

    assert body["localities"] == sorted(LISTINGS["locality"].unique())
    for key, column in [("area_types", "area_type"), ("property_ages", "property_age"), ("facings", "facing")]:
        assert set(body[key]) == set(LISTINGS[column].dropna())

    features = json.loads(METRICS_PATH.read_text())["features"]
    amenity_columns = [f for f in features if f.startswith("amenity_")]
    assert ["amenity_" + a["key"] for a in body["amenities"]] == amenity_columns
    assert all(a["label"] for a in body["amenities"])


def typical_from_data(rows):
    """Amenity keys present in over 50% of the given listings."""
    return [key for key in AMENITIES if rows["amenity_" + key].mean() > 0.5]


CITY_TYPICAL = typical_from_data(LISTINGS)


def test_options_typical_amenities(client):
    body = client.get("/options").json()
    typical = body["typical_amenities"]

    assert body["city_typical_amenities"] == CITY_TYPICAL
    assert set(typical) == set(LISTINGS["locality"])
    assert all(set(keys) <= set(AMENITIES) for keys in typical.values())
    assert typical[COMMON_LOCALITY] == typical_from_data(LISTINGS[LISTINGS["locality"] == COMMON_LOCALITY])
    assert typical[RARE_LOCALITY] == CITY_TYPICAL


# ---------- POST /predict: successful predictions ----------

def test_predict_minimal_request(client):
    response = client.post("/predict", json=VALID)
    assert response.status_code == 200
    body = response.json()

    assert body["price_crore"] > 0
    assert body["price_range"]["low_crore"] < body["price_crore"] < body["price_range"]["high_crore"]
    assert body["low_confidence"] is False
    assert body["low_confidence_reason"] is None
    assert body["size_warning"] is None
    assert body["locality_listings"] == COUNTS[COMMON_LOCALITY]
    assert body["assumed_amenities"] == list(AMENITIES)

    assert len(body["similar_flats"]) == 5
    for flat in body["similar_flats"]:
        assert flat["locality"] == COMMON_LOCALITY
        assert flat["same_locality"] is True
        assert flat["price_crore"] > 0


def test_predict_matches_model_for_a_listing(client):
    """The API must build the same input the model was trained on, including NaN for blanks."""
    row = LISTINGS[LISTINGS["facing"].isna() & LISTINGS["property_age"].notna()].iloc[0]
    request = {
        "locality": row["locality"],
        "bedrooms": int(row["bedrooms"]),
        "bathrooms": int(row["bathrooms"]),
        "area_sqft": float(row["area_sqft"]),
        "area_type": row["area_type"],
        "property_age": row["property_age"],
        "amenities": {key: bool(row["amenity_" + key]) for key in AMENITIES},
    }
    if pd.notna(row["floor"]):
        request["floor"] = int(row["floor"])
        request["total_floors"] = int(row["total_floors"])

    predictor = client.app.state.predictor
    expected = predictor.model.predict(LISTINGS.loc[[row.name], predictor.features])[0]

    body = client.post("/predict", json=request).json()
    assert body["price_crore"] == pytest.approx(expected, abs=0.005)
    assert body["assumed_amenities"] == []


def test_given_amenities_are_not_assumed(client):
    body = client.post("/predict", json={**VALID, "amenities": {"lift": True, "gym": False}}).json()
    assert "lift" not in body["assumed_amenities"]
    assert "gym" not in body["assumed_amenities"]
    assert len(body["assumed_amenities"]) == len(AMENITIES) - 2


@pytest.mark.parametrize("locality, typical", [
    (COMMON_LOCALITY, typical_from_data(LISTINGS[LISTINGS["locality"] == COMMON_LOCALITY])),
    (RARE_LOCALITY, CITY_TYPICAL),
    ("Atlantis", CITY_TYPICAL),
])
def test_missing_amenities_use_typical_values(client, locality, typical):
    request = {**VALID, "locality": locality}
    implicit = client.post("/predict", json=request).json()
    explicit = client.post("/predict", json={
        **request, "amenities": {key: key in typical for key in AMENITIES},
    }).json()

    assert implicit["assumed_amenities"] == list(AMENITIES)
    assert explicit["assumed_amenities"] == []
    assert implicit["price_crore"] == explicit["price_crore"]


def test_amenities_change_the_price(client):
    none = client.post("/predict", json={**VALID, "amenities": {k: False for k in AMENITIES}}).json()["price_crore"]
    all_ = client.post("/predict", json={**VALID, "amenities": {k: True for k in AMENITIES}}).json()["price_crore"]
    assert none != all_


def test_locality_match_ignores_case_and_spaces(client):
    messy = "  " + COMMON_LOCALITY.upper().replace(" ", "   ") + " "
    body = client.post("/predict", json={**VALID, "locality": messy}).json()
    assert body["locality"] == COMMON_LOCALITY
    assert body["low_confidence"] is False


def test_typical_size_has_no_warning(client):
    assert client.post("/predict", json=VALID).json()["size_warning"] is None


@pytest.mark.parametrize("bedrooms, area_sqft", [(1, 2000), (1, 150), (4, 400), (9, 3000)])
def test_unusual_size_warns(client, bedrooms, area_sqft):
    body = client.post("/predict", json={**VALID, "bedrooms": bedrooms, "area_sqft": area_sqft}).json()
    assert body["size_warning"] == f"Unusual size for a {bedrooms} BHK, so this estimate is less reliable."


def test_size_range_depends_on_area_type(client):
    rows = LISTINGS[LISTINGS["bedrooms"] == 1]
    largest_carpet = rows[rows["area_type"] == "Carpet Area"]["area_sqft"].max()
    largest_super = rows[rows["area_type"] == "Super Built-up Area"]["area_sqft"].max()
    assert largest_carpet < largest_super
    flat = {**VALID, "bedrooms": 1, "bathrooms": 1, "area_sqft": float(largest_super)}
    assert client.post("/predict", json={**flat, "area_type": "Super Built-up Area"}).json()["size_warning"] is None
    assert client.post("/predict", json={**flat, "area_type": "Carpet Area"}).json()["size_warning"] is not None


def test_unknown_locality_is_low_confidence(client):
    response = client.post("/predict", json={**VALID, "locality": "Atlantis"})
    assert response.status_code == 200
    body = response.json()
    assert body["low_confidence"] is True
    assert body["locality_listings"] == 0
    assert "not in the training data" in body["low_confidence_reason"]
    assert len(body["similar_flats"]) == 5
    assert not any(f["same_locality"] for f in body["similar_flats"])


def test_rare_locality_is_low_confidence(client):
    body = client.post("/predict", json={**VALID, "locality": RARE_LOCALITY}).json()
    assert body["low_confidence"] is True
    assert body["locality_listings"] == COUNTS[RARE_LOCALITY] < 10
    # Same-locality flats come first, then others fill up to 5.
    same = [f["same_locality"] for f in body["similar_flats"]]
    assert len(same) == 5
    assert same == sorted(same, reverse=True)
    assert sum(same) == min(COUNTS[RARE_LOCALITY], 5)


def test_optional_fields_accepted(client):
    request = {**VALID, "property_age": "1 to 5 Year Old", "facing": "North-East", "floor": 5, "total_floors": 12}
    assert client.post("/predict", json=request).status_code == 200


# ---------- POST /predict: validation ----------

@pytest.mark.parametrize("field", ["locality", "bedrooms", "bathrooms", "area_sqft", "area_type"])
def test_required_fields(client, field):
    request = {k: v for k, v in VALID.items() if k != field}
    response = client.post("/predict", json=request)
    assert response.status_code == 422
    assert field in json.dumps(response.json())


@pytest.mark.parametrize("change", [
    {"locality": "   "},
    {"bedrooms": 0},
    {"bedrooms": 2.5},
    {"bathrooms": -1},
    {"area_sqft": 0},
    {"area_sqft": "big"},
    {"area_type": "Plot Area"},
    {"property_age": "100 years"},
    {"facing": "Up"},
    {"floor": 10, "total_floors": 5},
    {"amenities": {"helipad": True}},
    {"amenity_gym": 1},
])
def test_invalid_input_rejected(client, change):
    assert client.post("/predict", json={**VALID, **change}).status_code == 422


# ---------- CORS ----------

def test_cors_preflight_allows_any_origin(client):
    response = client.options("/predict", headers={
        "Origin": "https://my-frontend.onrender.com",
        "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "Content-Type",
    })
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "*"
    assert "access-control-allow-credentials" not in response.headers


def test_cors_allows_any_origin_without_credentials(client):
    response = client.get("/options", headers={"Origin": "https://example.com"})
    assert response.headers["access-control-allow-origin"] == "*"
    assert "access-control-allow-credentials" not in response.headers
