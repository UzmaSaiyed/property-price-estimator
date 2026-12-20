"""Loads the trained model, its metrics and the listings CSV, and makes predictions."""
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from backend.schemas import AMENITIES, AREA_TYPES, FACINGS, PROPERTY_AGES, PredictRequest

PROJECT_ROOT = Path(__file__).resolve().parent.parent
MODEL_PATH = PROJECT_ROOT / "models" / "price_model.joblib"
METRICS_PATH = PROJECT_ROOT / "models" / "metrics.json"
DATA_PATH = PROJECT_ROOT / "data" / "mumbai_flats_2025_clean.csv"

# The saved pipeline contains src.features.RareLocalityGrouper, so the project
# root must be importable before the model is unpickled.
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

N_SIMILAR = 5

# An amenity is "typical" for a locality when more than TYPICAL_SHARE of its
# listings have it. Localities with fewer than TYPICAL_MIN_LISTINGS listings
# (or not in the data) use the city-wide figures instead.
TYPICAL_SHARE = 0.5
TYPICAL_MIN_LISTINGS = 10


class PricePredictor:
    def __init__(self, model_path=MODEL_PATH, metrics_path=METRICS_PATH, data_path=DATA_PATH):
        self.model = joblib.load(model_path)
        with open(metrics_path, encoding="utf-8") as f:
            metrics = json.load(f)

        self.features = metrics["features"]
        self.min_listings = metrics["locality_min_count"]
        self.low_multiplier = metrics["price_range"]["low_multiplier"]
        self.high_multiplier = metrics["price_range"]["high_multiplier"]
        self._check_features()

        self.listings = pd.read_csv(data_path)
        self._check_categories()
        self.locality_counts = self.listings["locality"].value_counts()
        # Lower-cased name -> name as written in the data, so "andheri west" matches.
        self._locality_lookup = {name.lower(): name for name in self.locality_counts.index}
        self._compute_typical_amenities()
        # (bedrooms, area type) -> (smallest, largest) area in the listings.
        self.area_ranges = {
            key: (float(low), float(high))
            for key, (low, high) in self.listings.groupby(["bedrooms", "area_type"])["area_sqft"].agg(["min", "max"]).iterrows()
        }

    def size_warning(self, request: PredictRequest):
        """A warning if the area is outside the range listed for this many bedrooms and this area type."""
        area_range = self.area_ranges.get((request.bedrooms, request.area_type))
        if area_range is None or not area_range[0] <= request.area_sqft <= area_range[1]:
            return f"Unusual size for a {request.bedrooms} BHK, so this estimate is less reliable."
        return None

    def _compute_typical_amenities(self):
        columns = ["amenity_" + key for key in AMENITIES]

        def typical(shares):
            return [key for key, column in zip(AMENITIES, columns) if shares[column] > TYPICAL_SHARE]

        self.city_typical_amenities = typical(self.listings[columns].mean())
        by_locality = self.listings.groupby("locality")[columns].mean()
        self.typical_amenities = {
            locality: (
                typical(shares)
                if self.locality_counts[locality] >= TYPICAL_MIN_LISTINGS
                else list(self.city_typical_amenities)
            )
            for locality, shares in by_locality.iterrows()
        }

    def typical_for(self, locality):
        """Typical amenity keys for a locality as written in the data; city-wide if unknown."""
        return self.typical_amenities.get(locality, self.city_typical_amenities)

    def _check_features(self):
        """Fail at startup if the model expects columns this API doesn't send."""
        api_columns = {
            "locality", "area_type", "property_age", "facing",
            "bedrooms", "bathrooms", "area_sqft", "floor", "total_floors",
        } | {"amenity_" + key for key in AMENITIES}
        if set(self.features) != api_columns:
            raise RuntimeError(
                "Model features don't match the API inputs. "
                f"Only in model: {sorted(set(self.features) - api_columns)}; "
                f"only in API: {sorted(api_columns - set(self.features))}"
            )

    def _check_categories(self):
        """Fail at startup if the data has a category the form can't offer."""
        for column, allowed in [("area_type", AREA_TYPES), ("property_age", PROPERTY_AGES), ("facing", FACINGS)]:
            unexpected = set(self.listings[column].dropna()) - set(allowed)
            if unexpected:
                raise RuntimeError(f"Unexpected {column} values in the data: {sorted(unexpected)}")

    @property
    def localities(self):
        return sorted(self.locality_counts.index)

    def match_locality(self, name):
        """Return (name as in the data, listing count). Unknown localities get a count of 0."""
        matched = self._locality_lookup.get(name.lower())
        if matched is None:
            return name, 0
        return matched, int(self.locality_counts[matched])

    def predict(self, request: PredictRequest):
        locality, listings = self.match_locality(request.locality)

        typical = set(self.typical_for(locality))
        assumed_amenities = []
        row = {
            "locality": locality,
            "area_type": request.area_type,
            # Missing values must be NaN, not None: the pipeline's imputers only
            # treat NaN as missing, and None gives a different (wrong) prediction.
            "property_age": _or_nan(request.property_age),
            "facing": _or_nan(request.facing),
            "bedrooms": request.bedrooms,
            "bathrooms": request.bathrooms,
            "area_sqft": request.area_sqft,
            "floor": _or_nan(request.floor),
            "total_floors": _or_nan(request.total_floors),
        }
        for key in AMENITIES:
            value = getattr(request.amenities, key)
            if value is None:
                assumed_amenities.append(key)
                value = key in typical
            row["amenity_" + key] = int(value)

        X = pd.DataFrame([row])[self.features]
        price = float(self.model.predict(X)[0])

        if listings == 0:
            reason = f"'{locality}' is not in the training data, so the model can't use its location."
        elif listings < self.min_listings:
            reason = (
                f"'{locality}' has only {listings} listing(s) in the training data "
                f"(under {self.min_listings}), so the model treats it as a generic locality."
            )
        else:
            reason = None

        return {
            "price_crore": round(price, 2),
            "price_range": {
                "low_crore": round(price * self.low_multiplier, 2),
                "high_crore": round(price * self.high_multiplier, 2),
            },
            "locality": locality,
            "locality_listings": listings,
            "low_confidence": reason is not None,
            "low_confidence_reason": reason,
            "size_warning": self.size_warning(request),
            "assumed_amenities": assumed_amenities,
            "similar_flats": self.similar_flats(locality, request),
        }

    def similar_flats(self, locality, request: PredictRequest, n=N_SIMILAR):
        """Closest listings by size, bedrooms, bathrooms and area type.

        Flats in the same locality always come first; others fill in if it has fewer than n.
        """
        df = self.listings
        distance = (
            np.abs(np.log(df["area_sqft"] / request.area_sqft)) / 0.25   # 25% size gap ~ 1 bedroom
            + np.abs(df["bedrooms"] - request.bedrooms)
            + 0.5 * np.abs(df["bathrooms"] - request.bathrooms)
            + 0.5 * (df["area_type"] != request.area_type)
        )
        ranked = df.assign(
            same_locality=df["locality"] == locality,
            distance=distance,
        ).sort_values(["same_locality", "distance"], ascending=[False, True], kind="stable")

        return [
            {
                "locality": r.locality,
                "society": _or_none(r.society),
                "bedrooms": int(r.bedrooms),
                "bathrooms": int(r.bathrooms),
                "area_sqft": float(r.area_sqft),
                "area_type": r.area_type,
                "floor": _int_or_none(r.floor),
                "total_floors": _int_or_none(r.total_floors),
                "price_crore": float(r.price_crore),
                "same_locality": bool(r.same_locality),
            }
            for r in ranked.head(n).itertuples()
        ]


def _or_nan(value):
    return np.nan if value is None else value


def _or_none(value):
    return None if pd.isna(value) else value


def _int_or_none(value):
    return None if pd.isna(value) else int(value)
