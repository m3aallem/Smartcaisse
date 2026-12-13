"""Tests du service web : formats, sécurité et choix de la méthode."""
import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

from service.app import app

client = TestClient(app)


def make_history(days: int, start: str = "2026-01-01") -> list[dict]:
    rng = np.random.default_rng(1)
    dates = pd.date_range(start, periods=days, freq="D")
    weekly = np.where(dates.day_of_week >= 4, 1.3, 1.0)  # week-end plus chargé
    values = 300 * weekly * rng.uniform(0.9, 1.1, size=days)
    return [{"date": d.strftime("%Y-%m-%d"), "value": round(float(v), 3)} for d, v in zip(dates, values)]


def test_health():
    assert client.get("/health").json()["status"] == "ok"


def make_growing_history(days: int) -> list[dict]:
    """Café en croissance : la règle simple (4 semaines en arrière) est toujours en retard."""
    history = make_history(days)
    for i, day in enumerate(history):
        day["value"] = round(day["value"] * (1 + 0.012 * i), 3)
    return history


def test_prevision_format_et_dates():
    response = client.post("/forecast", json={"history": make_history(120), "horizon": 7})
    body = response.json()
    assert response.status_code == 200
    assert body["method"] in {"lightgbm", "same_weekday_mean"}
    assert set(body["validation"]) == {"weeks", "wmape_model", "wmape_rule"}
    assert len(body["forecast"]) == 7
    assert body["forecast"][0]["date"] == "2026-05-01"  # le lendemain du dernier jour connu
    assert all(250 < day["value"] < 500 for day in body["forecast"])  # ordre de grandeur cohérent


def test_le_modele_gagne_sur_un_cafe_en_croissance():
    body = client.post("/forecast", json={"history": make_growing_history(150)}).json()
    assert body["method"] == "lightgbm"
    assert body["validation"]["wmape_model"] < body["validation"]["wmape_rule"]


def test_la_methode_retenue_est_la_plus_precise():
    body = client.post("/forecast", json={"history": make_history(120)}).json()
    v = body["validation"]
    expected = "lightgbm" if v["wmape_model"] < v["wmape_rule"] else "same_weekday_mean"
    assert body["method"] == expected
    if expected == "same_weekday_mean":
        assert body["forecast"] == body["baseline"]


def test_historique_court_methode_simple():
    body = client.post("/forecast", json={"history": make_history(40)}).json()
    assert body["method"] == "same_weekday_mean"
    assert body["forecast"] == body["baseline"]


def test_historique_trop_court_refuse():
    response = client.post("/forecast", json={"history": make_history(10)})
    assert response.status_code == 400


def test_valeur_negative_refusee():
    history = make_history(60)
    history[5]["value"] = -3
    assert client.post("/forecast", json={"history": history}).status_code == 422


def test_cle_obligatoire_si_configuree(monkeypatch):
    monkeypatch.setenv("AI_SERVICE_KEY", "secret-test")
    payload = {"history": make_history(60)}
    assert client.post("/forecast", json=payload).status_code == 401
    assert client.post("/forecast", json=payload, headers={"X-AI-Key": "mauvaise"}).status_code == 401
    assert client.post("/forecast", json=payload, headers={"X-AI-Key": "secret-test"}).status_code == 200


def test_cache_meme_requete():
    import time

    payload = {"history": make_growing_history(130)}
    start = time.perf_counter()
    first = client.post("/forecast", json=payload).json()
    first_duration = time.perf_counter() - start
    start = time.perf_counter()
    second = client.post("/forecast", json=payload).json()
    assert second == first
    assert time.perf_counter() - start < first_duration / 5  # servi depuis le cache
