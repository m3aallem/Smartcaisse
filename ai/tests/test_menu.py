"""Tests de l'analyse du menu et des paniers, sur des données où l'on connaît la bonne réponse."""
import random

from fastapi.testclient import TestClient

from service.app import app
from smartcaisse_ai.menu import associations, menu_engineering

PRODUCTS = [
    # Boissons : le capucin se vend beaucoup avec une bonne marge, le jus à perte se vend peu.
    {"id": "capucin", "name": "Capucin", "category": "Boissons", "price": 3.0, "cost": 0.8, "available": True},
    {"id": "eau", "name": "Eau minérale", "category": "Boissons", "price": 1.5, "cost": 0.6, "available": True},
    {"id": "jus", "name": "Jus de fraise", "category": "Boissons", "price": 4.5, "cost": 4.8, "available": True},
    {"id": "the", "name": "Thé", "category": "Boissons", "price": 2.5, "cost": 0.4, "available": True},
    # Plats
    {"id": "ojja", "name": "Ojja", "category": "Plats", "price": 14.0, "cost": 5.0, "available": True},
    {"id": "couscous", "name": "Couscous", "category": "Plats", "price": 22.0, "cost": 9.0, "available": True},
    {"id": "lablabi", "name": "Lablabi", "category": "Plats", "price": 6.0, "cost": 1.8, "available": True},
    {"id": "fondant", "name": "Fondant", "category": "Desserts", "price": 9.0, "cost": 3.0, "available": True},
]
PRICE = {p["id"]: p["price"] for p in PRODUCTS}


def make_orders(n=600, seed=7):
    """Commandes simulées avec deux associations connues :
    - un plat est souvent accompagné d'une eau minérale ;
    - le lablabi est souvent suivi d'un thé."""
    rnd = random.Random(seed)
    orders = []
    for _ in range(n):
        items = {rnd.choices(["capucin", "the", "jus", "ojja", "couscous", "lablabi"], weights=[40, 20, 3, 15, 8, 14])[0]}
        if items & {"ojja", "couscous", "lablabi"} and rnd.random() < 0.6:
            items.add("eau")
        if "lablabi" in items and rnd.random() < 0.5:
            items.add("the")
        if rnd.random() < 0.15:
            items.add(rnd.choice(["capucin", "the", "ojja"]))
        orders.append({"lines": [{"product_id": i, "quantity": 1, "unit_price": PRICE[i]} for i in items]})
    return orders


def by_id(rows):
    return {r["product_id"]: r for r in rows}


def test_classes_du_menu():
    menu = by_id(menu_engineering(make_orders(), PRODUCTS))
    assert menu["capucin"]["class"] == "star"  # très vendu, marge au-dessus de la moyenne des boissons
    assert menu["jus"]["class"] == "dead_weight"  # peu vendu, marge négative
    assert menu["fondant"]["quantity"] == 0  # jamais vendu, mais présent dans l'analyse
    assert menu["fondant"]["group"] == "Menu entier"  # seul dessert : comparé au menu entier
    assert menu["fondant"]["note"] == "Jamais vendu sur la période."
    assert "à perte" in menu["jus"]["note"]
    assert all(row["action"] for row in menu.values())


def test_produit_seul_dans_sa_categorie_compare_au_menu_entier():
    # Un produit seul dans sa catégorie ne doit pas avoir automatiquement 100 % de part.
    products = PRODUCTS + [
        {"id": "chapati", "name": "Chapati", "category": "Snacks", "price": 5.0, "cost": 2.0, "available": True}
    ]
    orders = make_orders() + [{"lines": [{"product_id": "chapati", "quantity": 1, "unit_price": 5.0}]}] * 5
    chapati = by_id(menu_engineering(orders, products))["chapati"]
    assert chapati["group"] == "Menu entier"
    assert chapati["sales_share_pct"] < 5  # 5 ventes sur tout le menu, pas 100 %
    assert chapati["class"] in {"puzzle", "dead_weight"}


def test_associations_trouvees():
    result = associations(make_orders(), PRODUCTS)
    rules = {(r["if_product_id"], r["then_product_id"]): r for r in result["pairs"]}
    found = {frozenset(k) for k in rules}
    assert frozenset({"lablabi", "the"}) in found
    assert frozenset({"ojja", "eau"}) in found or frozenset({"lablabi", "eau"}) in found
    assert all(r["lift"] >= 1.2 for r in result["pairs"])
    assert any(s["product_id"] == "the" for s in result["suggestions"]["lablabi"])  # suggestion à la caisse


def test_pas_d_association_dans_le_hasard():
    rnd = random.Random(1)
    orders = [
        {"lines": [{"product_id": p, "quantity": 1, "unit_price": PRICE[p]} for p in set(rnd.sample(list(PRICE), 2))]}
        for _ in range(800)
    ]
    assert associations(orders, PRODUCTS, min_lift=1.3)["pairs"] == []  # paniers aléatoires : rien à signaler


def test_produit_indisponible_jamais_suggere():
    products = [dict(p, available=(p["id"] != "the")) for p in PRODUCTS]
    result = associations(make_orders(), products)
    assert all(s["product_id"] != "the" for bucket in result["suggestions"].values() for s in bucket)


def test_route_menu_insights():
    client = TestClient(app)
    body = client.post("/menu-insights", json={"orders": make_orders(200), "products": PRODUCTS}).json()
    assert body["orders_analyzed"] == 200
    assert sum(body["summary"].values()) == len(PRODUCTS)
    assert "pairs" in body["baskets"]


def test_suggestion_exige_une_confiance_minimale():
    # Eau -> plat : association réelle (lift > 1) mais confiance faible : pas de suggestion.
    result = associations(make_orders(), PRODUCTS)
    for s in result["suggestions"].get("eau", []):
        assert s["confidence_pct"] >= 30
    for bucket in result["suggestions"].values():
        assert all(s["confidence_pct"] >= 30 for s in bucket)
