"""Request/response shapes and the fixed option lists the model was trained on."""
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AREA_TYPES = ("Carpet Area", "Built-up Area", "Super Built-up Area")
PROPERTY_AGES = (
    "Under Construction",
    "0 to 1 Year Old",
    "1 to 5 Year Old",
    "5 to 10 Year Old",
    "10+ Year Old",
)
FACINGS = (
    "North", "North-East", "East", "South-East",
    "South", "South-West", "West", "North-West",
)

# Amenity key used by the API -> label for the form.
# The model column is "amenity_" + key.
AMENITIES = {
    "lift": "Lift",
    "gym": "Gym",
    "swimming_pool": "Swimming pool",
    "clubhouse": "Clubhouse",
    "park": "Park",
    "visitor_parking": "Visitor parking",
    "security": "Security",
    "power_backup": "Power backup",
    "intercom": "Intercom",
    "piped_gas": "Piped gas",
    "rainwater_harvesting": "Rainwater harvesting",
    "maintenance_staff": "Maintenance staff",
    "wifi": "Wi-Fi",
    "central_ac": "Central AC",
    "shopping_centre": "Shopping centre",
    "vaastu": "Vaastu compliant",
}

AreaType = Literal[AREA_TYPES]
PropertyAge = Literal[PROPERTY_AGES]
Facing = Literal[FACINGS]


class Amenities(BaseModel):
    """Each amenity is true/false. Any amenity left out is set to the locality's typical
    value: present if over 50% of its listings have it (city-wide figures if the locality
    has fewer than 10 listings or isn't in the data)."""

    model_config = ConfigDict(extra="forbid")

    lift: Optional[bool] = None
    gym: Optional[bool] = None
    swimming_pool: Optional[bool] = None
    clubhouse: Optional[bool] = None
    park: Optional[bool] = None
    visitor_parking: Optional[bool] = None
    security: Optional[bool] = None
    power_backup: Optional[bool] = None
    intercom: Optional[bool] = None
    piped_gas: Optional[bool] = None
    rainwater_harvesting: Optional[bool] = None
    maintenance_staff: Optional[bool] = None
    wifi: Optional[bool] = None
    central_ac: Optional[bool] = None
    shopping_centre: Optional[bool] = None
    vaastu: Optional[bool] = None


class PredictRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # Required
    locality: str = Field(min_length=1, max_length=100)
    bedrooms: int = Field(ge=1, le=10)
    bathrooms: int = Field(ge=1, le=10)
    area_sqft: float = Field(ge=100, le=20000)
    area_type: AreaType

    # Optional: the model fills these in itself when they are missing
    property_age: Optional[PropertyAge] = None
    facing: Optional[Facing] = None
    floor: Optional[int] = Field(default=None, ge=0, le=150)
    total_floors: Optional[int] = Field(default=None, ge=1, le=150)
    amenities: Amenities = Field(default_factory=Amenities)

    @field_validator("locality")
    @classmethod
    def locality_not_blank(cls, value: str) -> str:
        value = " ".join(value.split())
        if not value:
            raise ValueError("locality must not be blank")
        return value

    @model_validator(mode="after")
    def floor_within_building(self):
        if self.floor is not None and self.total_floors is not None and self.floor > self.total_floors:
            raise ValueError("floor cannot be higher than total_floors")
        return self


class PriceRange(BaseModel):
    low_crore: float
    high_crore: float


class SimilarFlat(BaseModel):
    locality: str
    society: Optional[str]
    bedrooms: int
    bathrooms: int
    area_sqft: float
    area_type: str
    floor: Optional[int]
    total_floors: Optional[int]
    price_crore: float
    same_locality: bool


class PredictResponse(BaseModel):
    price_crore: float
    price_range: PriceRange
    locality: str = Field(description="Locality name as matched in the data (or as given, if unknown).")
    locality_listings: int = Field(description="Number of listings for this locality in the training data.")
    low_confidence: bool
    low_confidence_reason: Optional[str]
    size_warning: Optional[str] = Field(
        description="Set when the area is outside the range listed for this many bedrooms and this area type."
    )
    assumed_amenities: list[str] = Field(
        description="Amenities not given in the request, set to the locality's typical value "
                    "(city-wide if it has fewer than 10 listings or isn't in the data)."
    )
    similar_flats: list[SimilarFlat]


class AmenityOption(BaseModel):
    key: str
    label: str


class OptionsResponse(BaseModel):
    localities: list[str]
    area_types: list[str]
    property_ages: list[str]
    facings: list[str]
    amenities: list[AmenityOption]
    typical_amenities: dict[str, list[str]] = Field(
        description="Locality -> amenity keys present in over 50% of its listings "
                    "(city-wide figures for localities with fewer than 10 listings)."
    )
    city_typical_amenities: list[str] = Field(description="Typical amenities for localities not in the data.")


# ---------- Chat ----------

class ChatMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=4000)

    @field_validator("content")
    @classmethod
    def content_not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("message must not be blank")
        return value


class ChatRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    messages: list[ChatMessage] = Field(min_length=1, max_length=40)
    form_estimate: Optional[PredictRequest] = Field(
        default=None,
        description="The form's inputs for the estimate on screen, if any. The price is recalculated, never trusted.",
    )

    @model_validator(mode="after")
    def last_message_from_user(self):
        if self.messages[-1].role != "user":
            raise ValueError("the last message must be from the user")
        return self


class ChatResponse(BaseModel):
    reply: str
    tools_used: list[str] = Field(description="Tools the assistant called for this reply.")
