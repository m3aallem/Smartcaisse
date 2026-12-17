"""Tests de la détection d'anomalies : elle doit trouver ce qui est planté, et rester muette sur le bruit."""
import random
from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from service.app import app
from smartcaisse_ai.anomalies import detect_anomalies

END = datetime(2026, 6, 30)


def make_orders(days=70, seed=3, cancel_rates=None, collapse_day=None, stockout=None, n_per_day=30, max_qty=1):
    """Commandes simulées. Options pour planter des anomalies :
    cancel_rates : taux d'annulation par serveur ; collapse_day : jour (index) à 30 % des ventes ;
    stockout : produit qui ne se vend plus pendant les 10 derniers jours."""
    rnd = random.Random(seed)
    cancel_rates = cancel_rates or {"Sarra": 0.03, "Sami": 0.03}
    orders = []
    for d in range(days):
        day = END - timedelta(days=days - 1 - d)
        count = n_per_day + (10 if day.weekday() >= 4 else 0) + rnd.randint(-3, 3)
        if collapse_day is not None and d == collapse_day:
            count = int(count * 0.3)
        for _ in range(count):
            server = rnd.choice(list(cancel_rates))
            product = rnd.choice(["Capucin", "Thé", "Citronnade", "Ojja"])
            if stockout and product == stockout and d >= days - 10:
                product = "Capucin"
            cancelled = rnd.random() < cancel_rates[server]
            orders.append(
                {
                    "created_at": (day + timedelta(hours=rnd.randint(8, 22))).isoformat(),
                    "server_name": server,
                    "status": "annulee" if cancelled else "payee",
                    "total": round(rnd.uniform(5, 25), 3),
                    "lines": [{"name": product, "quantity": rnd.randint(1, max_qty)}],
                }
            )
    return orders


def types(result):
    return [a["type"] for a in result["alerts"]]


def test_donnees_normales_aucune_alerte():
    result = detect_anomalies(make_orders(), end=END.strftime("%Y-%m-%d"))
    assert result["alerts"] == []  # le bruit normal ne doit pas déclencher d'alerte


def test_serveur_qui_annule_beaucoup():
    result = detect_anomalies(make_orders(cancel_rates={"Sarra": 0.03, "Sami": 0.20}), end="2026-06-30")
    alerts = [a for a in result["alerts"] if a["type"] == "annulations"]
    assert len(alerts) == 1 and alerts[0]["message"].startswith("Sami")
    assert alerts[0]["p_value"] < 0.01


def test_pas_d_alerte_sur_un_petit_nombre():
    orders = make_orders()
    # Un nouveau serveur : 6 commandes, 2 annulées (33 %), trop peu pour conclure.
    for i in range(6):
        orders.append(
            {
                "created_at": (END - timedelta(days=1, hours=i)).isoformat(),
                "server_name": "Nouveau",
                "status": "annulee" if i < 2 else "payee",
                "total": 10.0,
                "lines": [{"name": "Capucin", "quantity": 1}],
            }
        )
    assert "annulations" not in types(detect_anomalies(orders, end="2026-06-30"))


def test_journee_effondree():
    result = detect_anomalies(make_orders(collapse_day=62), end="2026-06-30")  # 8 jours avant la fin
    days = [a for a in result["alerts"] if a["type"] == "journee"]
    assert len(days) == 1 and days[0]["score"] < -3.5


def test_produit_en_rupture():
    result = detect_anomalies(make_orders(stockout="Citronnade"), end="2026-06-30")
    drops = [a for a in result["alerts"] if a["type"] == "produit"]
    assert len(drops) == 1 and "Citronnade" in drops[0]["message"]


def test_route_anomalies():
    client = TestClient(app)
    body = client.post("/anomalies", json={"orders": make_orders(days=40), "end": "2026-06-30"}).json()
    assert body["window_days"] == 14
    assert isinstance(body["alerts"], list)


def test_journee_effondree_dans_un_cafe_tres_variable():
    # Petit café (8 commandes par jour) : les ventes varient beaucoup d'un jour à l'autre.
    # Avec un écart mesuré en %, une journée effondrée restait sous le seuil (une baisse ne
    # dépasse jamais -100 %). L'échelle logarithmique corrige ce défaut.
    detected = sum(
        # « fermeture » compte aussi : une journée tombée à presque rien est signalée comme telle.
        any(a["type"] in ("journee", "fermeture") for a in detect_anomalies(make_orders(seed=s, n_per_day=8, collapse_day=62), end="2026-06-30")["alerts"])
        for s in range(1, 11)
    )
    false_alarms = sum(
        sum(a["type"] == "journee" for a in detect_anomalies(make_orders(seed=s, n_per_day=8), end="2026-06-30")["alerts"])
        for s in range(1, 11)
    )
    assert detected >= 8  # détectée dans au moins 8 cafés sur 10
    assert false_alarms <= 1


def test_pas_de_fausse_alerte_produit_avec_des_quantites_variables():
    # Des lignes de 1 à 3 unités : les unités varient plus que ne le suppose la loi de Poisson.
    # On compte donc les commandes : aucune fausse alerte « produit en chute » sur 20 cafés normaux.
    false_alarms = sum(
        sum(a["type"] == "produit" for a in detect_anomalies(make_orders(seed=s, max_qty=3), end="2026-06-30")["alerts"])
        for s in range(1, 21)
    )
    assert false_alarms == 0
    assert any(  # la vraie rupture reste détectée
        a["type"] == "produit"
        for a in detect_anomalies(make_orders(stockout="Citronnade", max_qty=3), end="2026-06-30")["alerts"]
    )


def _season(orders, factor, days_ago, seed=7):
    """Change de niveau toutes les ventes depuis `days_ago` jours (début de l'été, Ramadan...)."""
    start = (END - timedelta(days=days_ago - 1)).isoformat()
    rnd, out = random.Random(seed), []
    for o in orders:
        if o["created_at"] >= start:
            if factor < 1 and rnd.random() > factor:
                continue
            if factor > 1 and rnd.random() < factor - 1:
                out.append(dict(o))
        out.append(o)
    return out


def test_changement_de_saison_une_seule_alerte():
    # Constaté sur la vraie boulangerie (French Bakery) : au début de l'été, chaque journée était
    # signalée une par une. Un changement de niveau de toute la semaine = UNE alerte « rythme ».
    for factor in (1.5, 0.6):
        result = detect_anomalies(_season(make_orders(days=120), factor, 10), end="2026-06-30")
        assert types(result).count("rythme") == 1
        assert "journee" not in types(result)


def test_pas_d_alerte_rythme_sur_des_donnees_normales():
    assert not any(
        "rythme" in types(detect_anomalies(make_orders(days=120, seed=s), end="2026-06-30")) for s in range(1, 11)
    )


def test_tout_le_cafe_ralentit_pas_d_alerte_produit():
    # Ramadan, fin de saison : tout le café baisse de 40 %. Aucun produit n'est en cause.
    result = detect_anomalies(_season(make_orders(days=120), 0.6, 14), end="2026-06-30")
    assert "produit" not in types(result)
    assert types(result).count("rythme") == 1


def test_rythme_pendant_le_ramadan_explique_par_le_calendrier():
    # Ramadan 1447 : du 19 février au 19 mars 2026 en Tunisie.
    end = datetime(2026, 2, 25)
    orders = [o for o in make_orders(days=120) if o["created_at"] <= "2026-06-30"]
    shift = END - end  # on recale les commandes simulées pour finir le 25 février
    orders = [{**o, "created_at": (datetime.fromisoformat(o["created_at"]) - shift).isoformat()} for o in orders]
    orders = _season_until(orders, 0.6, start="2026-02-19")
    rhythm = [a for a in detect_anomalies(orders, end="2026-02-25")["alerts"] if a["type"] == "rythme"]
    assert len(rhythm) == 1 and rhythm[0]["calendar_context"] == "Ramadan" and rhythm[0]["level"] == "info"


def _season_until(orders, factor, start, seed=7):
    rnd = random.Random(seed)
    return [o for o in orders if o["created_at"] < start or rnd.random() <= factor]


def _move_to(orders, new_end):
    shift = END - new_end
    return [{**o, "created_at": (datetime.fromisoformat(o["created_at"]) - shift).isoformat()} for o in orders]


def test_jour_ferie_pas_signale():
    # Constaté sur la vraie boulangerie : l'Ascension, le 14 juillet, le 1er janvier faisaient l'essentiel
    # des alertes « journée ». Ici : ventes à 30 % le 25 juillet 2026 (fête de la République, férié en Tunisie).
    orders = _move_to(make_orders(days=120, collapse_day=113), datetime(2026, 7, 31))
    result = detect_anomalies(orders, end="2026-07-31")
    assert not any(a["type"] in ("journee", "fermeture") for a in result["alerts"])


def test_fermeture_puis_reouverture():
    # Une semaine de congés : chaque jour fermé est signalé une fois comme « fermeture », et la
    # réouverture n'est PAS une journée « +31 776 % » (constaté sur la vraie boulangerie).
    closed = {(END - timedelta(days=k)).date() for k in range(8, 13)}
    orders = [o for o in make_orders(days=120) if datetime.fromisoformat(o["created_at"]).date() not in closed]
    result = detect_anomalies(orders, end="2026-06-30")
    assert types(result).count("fermeture") == 5
    assert "journee" not in types(result)


def test_chute_de_produit_signalee_une_seule_fois():
    # Produit retiré de la carte il y a 3 semaines : la chute a été signalée la quinzaine précédente.
    orders = make_orders(days=120)
    cut = (END - timedelta(days=20)).isoformat()
    for o in orders:
        if o["created_at"] >= cut and o["lines"][0]["name"] == "Citronnade":
            o["lines"] = [{"name": "Capucin", "quantity": 1}]
    assert "produit" not in types(detect_anomalies(orders, end="2026-06-30"))


def test_touche_divers_ignoree():
    orders = make_orders(days=120, stockout="Citronnade")
    for o in orders:
        o["lines"] = [{**line, "name": "DIVERS BOISSONS" if line["name"] == "Citronnade" else line["name"]} for line in o["lines"]]
    assert "produit" not in types(detect_anomalies(orders, end="2026-06-30"))
