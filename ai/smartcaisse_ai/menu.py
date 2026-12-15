"""Analyse du menu et des paniers.

1. Ingénierie du menu (méthode Kasavana et Smith, 1982, standard en gestion de restaurant) :
   chaque produit est placé selon deux axes, comparé aux autres produits de sa catégorie :
   - popularité : part des ventes (en quantité) par rapport à une part « normale » ;
   - rentabilité : marge unitaire (prix - coût) par rapport à la marge moyenne pondérée.
   On obtient 4 classes, chacune avec une action conseillée.

2. Analyse des paniers (règles d'association) : quels produits sont achetés ENSEMBLE plus
   souvent que le hasard ne le voudrait. Sert aux suggestions à la caisse (« souvent pris avec »).
   Mesures, pour une paire A -> B :
   - support : part des commandes qui contiennent A et B ;
   - confiance : parmi les commandes avec A, part qui contient aussi B ;
   - lift : confiance / part des commandes avec B. Lift = 1 : pur hasard ; lift = 2 : B est
     pris deux fois plus souvent avec A qu'en général.
"""
from collections import Counter
from itertools import combinations

import pandas as pd

# Une catégorie avec moins de produits n'est pas comparée seule : on compare au menu entier.
MIN_PRODUCTS_PER_GROUP = 3
POPULARITY_FACTOR = 0.7  # règle de Kasavana et Smith : populaire si part >= 70 % de la part moyenne

CLASSES = {
    ("popular", "profitable"): {
        "code": "star",
        "label": "Star",
        "action": "À garder et à mettre en avant : bien placé sur la carte, recommandé par les serveurs.",
    },
    ("popular", "low_margin"): {
        "code": "workhorse",
        "label": "Cheval de labour",
        "action": "Très demandé mais peu rentable : augmenter légèrement le prix, réduire le coût, "
        "ou le proposer avec un produit à forte marge.",
    },
    ("unpopular", "profitable"): {
        "code": "puzzle",
        "label": "Énigme",
        "action": "Rentable mais peu commandé : mieux le présenter, le renommer, le faire suggérer à la caisse.",
    },
    ("unpopular", "low_margin"): {
        "code": "dead_weight",
        "label": "Poids mort",
        "action": "Ni populaire ni rentable : le retirer, ou le repenser (recette, prix, présentation).",
    },
}


def product_sales(orders: list[dict], products: list[dict]) -> pd.DataFrame:
    """Quantités et chiffre d'affaires par produit. Les produits jamais vendus sont gardés (quantité 0)."""
    catalog = pd.DataFrame(products).rename(columns={"id": "product_id"})
    lines = [
        {"product_id": line["product_id"], "quantity": line["quantity"], "revenue": line["quantity"] * line["unit_price"]}
        for order in orders
        for line in order["lines"]
    ]
    sold = (
        pd.DataFrame(lines, columns=["product_id", "quantity", "revenue"]).groupby("product_id", as_index=False).sum()
    )
    table = catalog.merge(sold, on="product_id", how="left").fillna({"quantity": 0, "revenue": 0.0})
    table["unit_margin"] = table["price"] - table["cost"]
    table["total_margin"] = table["quantity"] * table["unit_margin"]
    return table


def _reference_stats(part: pd.DataFrame) -> tuple[float, int, float]:
    """Quantité totale, nombre de produits et marge moyenne pondérée d'un groupe de référence."""
    total_qty = part["quantity"].sum()
    n = len(part)
    # Marge moyenne pondérée par les quantités : la marge d'un plat très vendu compte plus.
    avg_margin = (part["unit_margin"] * part["quantity"]).sum() / total_qty if total_qty else part["unit_margin"].mean()
    return total_qty, n, avg_margin


def _note(row) -> str:
    """Alerte complémentaire, plus urgente que la classe elle-même."""
    if row.quantity == 0:
        return "Jamais vendu sur la période."
    if row.unit_margin <= 0:
        return "Vendu à perte : le prix ne couvre pas le coût de revient."
    return ""


def menu_engineering(orders: list[dict], products: list[dict]) -> list[dict]:
    """Classe chaque produit disponible dans l'une des 4 classes de Kasavana et Smith.

    Chaque produit est comparé aux produits de sa catégorie (un café ne se compare pas à un
    couscous). Une catégorie trop petite (moins de 3 produits) est comparée au menu entier.
    """
    table = product_sales(orders, products)
    table = table[table["available"]].copy()
    counts = table["category"].value_counts()
    whole_menu = _reference_stats(table)

    results = []
    for category, part in table.groupby("category"):
        own_group = counts[category] >= MIN_PRODUCTS_PER_GROUP
        group_name = category if own_group else "Menu entier"
        total_qty, n, avg_margin = _reference_stats(part) if own_group else whole_menu
        threshold_share = POPULARITY_FACTOR / n
        for row in part.itertuples():
            share = row.quantity / total_qty if total_qty else 0.0
            popularity = "popular" if share >= threshold_share else "unpopular"
            profitability = "profitable" if row.unit_margin >= avg_margin else "low_margin"
            klass = CLASSES[(popularity, profitability)]
            results.append(
                {
                    "product_id": row.product_id,
                    "name": row.name,
                    "category": row.category,
                    "group": group_name,
                    "quantity": int(row.quantity),
                    "revenue": round(float(row.revenue), 3),
                    "unit_margin": round(float(row.unit_margin), 3),
                    "total_margin": round(float(row.total_margin), 3),
                    "sales_share_pct": round(share * 100, 1),
                    "popularity_threshold_pct": round(threshold_share * 100, 1),
                    "group_avg_margin": round(float(avg_margin), 3),
                    "class": klass["code"],
                    "label": klass["label"],
                    "action": klass["action"],
                    "note": _note(row),
                }
            )
    return sorted(results, key=lambda r: (r["class"], -r["total_margin"]))


def associations(
    orders: list[dict],
    products: list[dict],
    min_orders: int = 10,
    min_lift: float = 1.2,
    min_suggest_confidence: float = 0.30,
    top: int = 15,
) -> dict:
    """Paires de produits achetées ensemble plus souvent que par hasard, et suggestions par produit.

    min_orders             : une paire doit apparaître dans au moins ce nombre de commandes (sinon c'est du bruit).
    min_lift               : seuil d'association (1 = hasard).
    min_suggest_confidence : pour une suggestion à la caisse, le produit proposé doit être pris par au moins
                             30 % des clients qui ont choisi le premier. Un lift élevé ne suffit pas :
                             « eau -> couscous » peut avoir un lift de 2 alors que seuls 15 % des clients
                             qui prennent une eau prennent un couscous. Le proposer serait absurde.
    """
    names = {p["id"]: p["name"] for p in products}
    available = {p["id"] for p in products if p["available"]}
    baskets = [frozenset(line["product_id"] for line in order["lines"]) for order in orders]
    n_orders = len(baskets)
    if n_orders == 0:
        return {"orders": 0, "pairs": [], "suggestions": {}}

    item_count = Counter(item for basket in baskets for item in basket)
    pair_count = Counter(pair for basket in baskets for pair in combinations(sorted(basket), 2))

    rules = []
    for (a, b), together in pair_count.items():
        if together < min_orders:
            continue
        for x, y in ((a, b), (b, a)):  # une règle dans chaque sens : X -> Y
            confidence = together / item_count[x]
            lift = confidence / (item_count[y] / n_orders)
            if lift >= min_lift:
                rules.append(
                    {
                        "if_product_id": x,
                        "if_name": names.get(x, x),
                        "then_product_id": y,
                        "then_name": names.get(y, y),
                        "orders_together": together,
                        "support_pct": round(together / n_orders * 100, 2),
                        "confidence_pct": round(confidence * 100, 1),
                        "lift": round(lift, 2),
                    }
                )
    rules.sort(key=lambda r: (-r["lift"], -r["orders_together"]))

    # Pour la caisse : jusqu'à 3 suggestions par produit, uniquement des produits disponibles.
    suggestions: dict[str, list[dict]] = {}
    for rule in rules:
        if rule["then_product_id"] not in available or rule["confidence_pct"] < min_suggest_confidence * 100:
            continue
        bucket = suggestions.setdefault(rule["if_product_id"], [])
        if len(bucket) < 3:
            bucket.append(
                {
                    "product_id": rule["then_product_id"],
                    "name": rule["then_name"],
                    "confidence_pct": rule["confidence_pct"],
                    "lift": rule["lift"],
                }
            )

    # Paires uniques pour l'affichage (A-B et B-A ne comptent qu'une fois, sens de plus forte confiance).
    seen, pairs = set(), []
    for rule in sorted(rules, key=lambda r: (-r["lift"], -r["confidence_pct"])):
        key = frozenset((rule["if_product_id"], rule["then_product_id"]))
        if key not in seen:
            seen.add(key)
            pairs.append(rule)
    return {"orders": n_orders, "pairs": pairs[:top], "suggestions": suggestions}


def menu_insights(orders: list[dict], products: list[dict]) -> dict:
    """Point d'entrée du service : ingénierie du menu + paniers + résumé chiffré."""
    matrix = menu_engineering(orders, products)
    summary = Counter(item["class"] for item in matrix)
    return {
        "orders_analyzed": len(orders),
        "menu": matrix,
        "summary": {code: summary.get(code, 0) for code in ("star", "workhorse", "puzzle", "dead_weight")},
        "baskets": associations(orders, products),
    }
