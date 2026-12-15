"""Service web de prévision (FastAPI), appelé par l'API Express de SmartCaisse.

Lancer en local :  uvicorn service.app:app --reload --port 8000
Documentation interactive générée automatiquement :  http://localhost:8000/docs

Sécurité : si la variable d'environnement AI_SERVICE_KEY est définie, chaque appel à
/forecast doit envoyer la même valeur dans l'en-tête X-AI-Key. Seule l'API Express la connaît :
le navigateur n'appelle jamais ce service directement.
"""
import hashlib
import json
import os
import secrets
import time
from collections import OrderedDict

from fastapi import FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from smartcaisse_ai.anomalies import detect_anomalies
from smartcaisse_ai.assistant import understand
from smartcaisse_ai.menu import menu_insights
from smartcaisse_ai.predict import forecast_next_days

app = FastAPI(title="SmartCaisse AI", version="1.0.0")

# Cache des prévisions déjà calculées (clé = empreinte de la requête).
# Utile sur un serveur lent : si l'API Express abandonne l'attente, le calcul se termine
# quand même ici, et l'appel suivant reçoit le résultat immédiatement.
CACHE_TTL_SECONDS = 3600
CACHE_MAX_ITEMS = 128
_cache: "OrderedDict[str, tuple[float, dict]]" = OrderedDict()


def cache_key(request) -> str:
    raw = json.dumps(request.model_dump(), sort_keys=True).encode()
    return hashlib.sha256(raw).hexdigest()


def cache_get(key: str) -> dict | None:
    item = _cache.get(key)
    if item and item[0] > time.time():
        _cache.move_to_end(key)
        return item[1]
    _cache.pop(key, None)
    return None


def cache_set(key: str, value: dict) -> None:
    _cache[key] = (time.time() + CACHE_TTL_SECONDS, value)
    _cache.move_to_end(key)
    while len(_cache) > CACHE_MAX_ITEMS:  # on oublie les plus anciennes
        _cache.popitem(last=False)


class DayValue(BaseModel):
    date: str = Field(examples=["2026-12-01"])
    value: float = Field(ge=0, examples=[412.5])


class ForecastRequest(BaseModel):
    history: list[DayValue] = Field(min_length=1, max_length=730)  # 2 ans maximum
    country: str = "TN"
    horizon: int = Field(default=7, ge=1, le=7)


class Validation(BaseModel):
    weeks: int
    wmape_model: float  # erreur du modèle sur les dernières semaines, en %
    wmape_rule: float  # erreur de la règle simple, en %


class ForecastResponse(BaseModel):
    method: str  # méthode retenue : "lightgbm" ou "same_weekday_mean"
    forecast: list[DayValue]
    baseline: list[DayValue]
    history_days: int
    message: str
    validation: Validation | None = None


def check_key(provided: str | None) -> None:
    expected = os.environ.get("AI_SERVICE_KEY")
    # compare_digest : comparaison en temps constant (ne révèle pas la clé par le temps de réponse).
    if expected and not (provided and secrets.compare_digest(provided, expected)):
        raise HTTPException(status_code=401, detail="Clé du service IA invalide")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "service": "SmartCaisse AI"}


@app.post("/forecast", response_model=ForecastResponse)
def forecast(request: ForecastRequest, x_ai_key: str | None = Header(default=None)) -> ForecastResponse:
    check_key(x_ai_key)
    key = cache_key(request)
    cached = cache_get(key)
    if cached:
        return ForecastResponse(**cached)
    try:
        result = forecast_next_days(
            [day.model_dump() for day in request.history], country=request.country, horizon=request.horizon
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    response = ForecastResponse(
        method=result.method,
        forecast=[DayValue(date=d, value=v) for d, v in zip(result.dates, result.values)],
        baseline=[DayValue(date=d, value=v) for d, v in zip(result.dates, result.baseline)],
        history_days=result.history_days,
        message=result.message,
        validation=result.validation,
    )
    cache_set(key, response.model_dump())
    return response


# ------------------------------------------------------------------ analyse du menu et des paniers
class OrderLine(BaseModel):
    product_id: str
    quantity: int = Field(ge=1)
    unit_price: float = Field(ge=0)


class Order(BaseModel):
    lines: list[OrderLine] = Field(min_length=1)


class Product(BaseModel):
    id: str
    name: str
    category: str
    price: float = Field(ge=0)
    cost: float = Field(ge=0)
    available: bool = True


class MenuRequest(BaseModel):
    orders: list[Order] = Field(max_length=50000)
    products: list[Product] = Field(min_length=1, max_length=2000)


@app.post("/menu-insights")
def menu(request: MenuRequest, x_ai_key: str | None = Header(default=None)) -> dict:
    """Ingénierie du menu (Kasavana et Smith) et règles d'association sur les paniers."""
    check_key(x_ai_key)
    key = "menu:" + cache_key(request)
    cached = cache_get(key)
    if cached:
        return cached
    data = request.model_dump()
    result = menu_insights(data["orders"], data["products"])
    cache_set(key, result)
    return result


# ------------------------------------------------------------------ détection d'anomalies
class AnomalyLine(BaseModel):
    name: str
    quantity: int = Field(ge=1)


class AnomalyOrder(BaseModel):
    created_at: str
    server_name: str
    status: str
    total: float = Field(ge=0)
    lines: list[AnomalyLine] = []


class AnomalyRequest(BaseModel):
    orders: list[AnomalyOrder] = Field(max_length=100000)
    end: str | None = None  # dernier jour complet analysé (AAAA-MM-JJ)


@app.post("/anomalies")
def anomalies(request: AnomalyRequest, x_ai_key: str | None = Header(default=None)) -> dict:
    """Annulations anormales, journées inhabituelles et produits en chute, avec tests statistiques."""
    check_key(x_ai_key)
    key = "anomalies:" + cache_key(request)
    cached = cache_get(key)
    if cached:
        return cached
    data = request.model_dump()
    result = detect_anomalies(data["orders"], data["end"])
    cache_set(key, result)
    return result


# ------------------------------------------------------------------ assistant du gérant
class UnderstandRequest(BaseModel):
    question: str = Field(min_length=1, max_length=500)
    today: str  # date du jour du café (AAAA-MM-JJ)
    products: list[str] = Field(default=[], max_length=2000)
    servers: list[str] = Field(default=[], max_length=500)


@app.post("/assistant/understand")
def assistant_understand(request: UnderstandRequest, x_ai_key: str | None = Header(default=None)) -> dict:
    """Intention de la question et détails (période, produit, serveur). Aucun chiffre n'est calculé ici."""
    check_key(x_ai_key)
    try:
        return understand(request.question, request.today, request.products, request.servers)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error
