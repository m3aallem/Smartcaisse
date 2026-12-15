"""Détection d'anomalies : ce qui sort de l'ordinaire POUR CE CAFÉ, avec une mesure du hasard.

Les anciennes alertes utilisaient des seuils fixes (« plus de 15 % d'annulations »). Problèmes :
15 % peut être normal dans un café et alarmant dans un autre, et avec 6 commandes, une seule
annulation fait déjà 17 %. Ici, chaque détecteur compare l'observé à la normale du café, et
un test statistique mesure la probabilité que l'écart soit dû au hasard (la « p-valeur »).
On n'alerte que si cette probabilité est très faible ET l'écart assez grand pour compter.

Plusieurs comparaisons à la fois (tous les serveurs, tous les produits) augmentent la chance
qu'une seule paraisse anormale par hasard : on applique la correction de Bonferroni
(p-valeur multipliée par le nombre de tests).

Trois détecteurs :
1. annulations par serveur, comparées au reste de l'équipe (test exact de Fisher) ;
2. journées anormales : chiffre d'affaires comparé à la normale du même jour de la semaine,
   jugé par rapport aux variations habituelles du café (score robuste) ;
3. produits dont les ventes s'effondrent par rapport aux semaines précédentes (test de Poisson).
"""
import numpy as np
import pandas as pd
from scipy.stats import fisher_exact, poisson

RECENT_DAYS = 14  # fenêtre examinée
P_VALUE = 0.01  # probabilité maximale que l'écart soit dû au hasard (1 %)

DAY_NAMES = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"]


def _chance(p: float) -> str:
    """Formule lisible de la p-valeur."""
    return "moins de 1 sur 1000" if p < 0.001 else f"environ {p * 100:.1f} %"


def _level(p: float) -> str:
    return "danger" if p < 0.001 else "warning"


# ------------------------------------------------------------------ 1. annulations par serveur
def cancellation_anomalies(orders: pd.DataFrame, end: pd.Timestamp, min_orders: int = 10) -> list[dict]:
    """Un serveur annule-t-il nettement plus que le reste de l'équipe, au-delà du hasard ?

    Test exact de Fisher sur le tableau 2 × 2 (ce serveur / les autres × annulées / payées).
    Il tient compte de l'incertitude des DEUX groupes : le taux de l'équipe est lui aussi
    mesuré sur un échantillon. (Un test binomial qui le traiterait comme exact donnait de
    fausses alertes sur des données simulées sans anomalie.)
    """
    recent = orders[orders["created_at"] > end - pd.Timedelta(days=RECENT_DAYS)]
    candidates = [(s, own) for s, own in recent.groupby("server_name") if len(own) >= min_orders]
    alerts = []
    for server, own in candidates:
        others = recent[recent["server_name"] != server]
        if others.empty:
            continue
        n, k = len(own), int((own["status"] == "annulee").sum())
        n_o, k_o = len(others), int((others["status"] == "annulee").sum())
        rate, peer_rate = k / n, k_o / n_o
        _, p = fisher_exact([[k, n - k], [k_o, n_o - k_o]], alternative="greater")
        p = min(1.0, p * len(candidates))  # correction de Bonferroni
        if p < P_VALUE and rate >= 1.5 * max(peer_rate, 0.005):
            alerts.append(
                {
                    "type": "annulations",
                    "level": _level(p),
                    "p_value": float(p),
                    "message": (
                        f"{server} : {k} annulations sur {n} commandes en {RECENT_DAYS} jours ({rate:.0%}), "
                        f"contre {peer_rate:.0%} pour le reste de l'équipe. "
                        f"Probabilité que ce soit le hasard : {_chance(p)}."
                    ),
                }
            )
    return alerts


# ------------------------------------------------------------------ 2. journées anormales
def unusual_days(daily: pd.Series, end: pd.Timestamp, threshold: float = 3.5, min_effect: float = 0.35) -> list[dict]:
    """Journées dont le chiffre d'affaires s'écarte fortement de la normale.

    - Valeur attendue d'un jour = médiane des 4 mêmes jours de la semaine précédents.
    - Écart mesuré sur une échelle LOGARITHMIQUE : log((réel + 1) / (attendu + 1)).
      Pourquoi ? En pourcentage, une baisse ne peut pas dépasser -100 % alors qu'une hausse n'a
      pas de limite : sur un café aux ventes très variables, même une journée fermée restait sous
      le seuil. En logarithme, une division par 2 et une multiplication par 2 sont symétriques.
      Le « + 1 » évite le logarithme de zéro pour un jour sans vente.
    - Score robuste = écart / dispersion habituelle des écarts du café (MAD : écart absolu médian,
      peu sensible aux valeurs extrêmes, contrairement à l'écart-type).
    Un score de 3,5 ou plus (en valeur absolue) est très inhabituel pour ce café.

    Il faut AUSSI un écart d'au moins 35 % (min_effect). Le score seul signalait des écarts de
    +13 % sur des cafés très réguliers : statistiquement réels, sans intérêt pour un gérant. La
    dispersion habituelle est estimée sur quelques semaines seulement, donc imprécise. Réglage
    mesuré sur 200 cafés simulés sans anomalie, et sur des journées effondrées plantées :
      seuil 3,5 et écart 25 % : 21 fausses alertes, 100 % des journées détectées (88 % si café variable)
      seuil 3,5 et écart 35 % :  7 fausses alertes, 100 % des journées détectées (88 % si café variable)
      seuil 5,0 et écart 25 % :  5 fausses alertes, mais seulement 62 % sur un café variable
    Relever l'écart minimal supprime les fausses alertes sans perdre de détection ; relever le
    seuil du score, si. D'où le choix : score 3,5 et écart 35 %.
    """
    daily = daily.sort_index()
    expected = pd.concat([daily.shift(7 * k) for k in range(1, 5)], axis=1).median(axis=1, skipna=False)
    log_gap = np.log((daily + 1) / (expected + 1))
    ratio = daily / expected.where(expected > 0) - 1  # écart en %, pour le message seulement
    history = log_gap[log_gap.index <= end - pd.Timedelta(days=RECENT_DAYS)].dropna()
    if len(history) < 21:  # au moins 3 semaines d'écarts pour connaître la normale
        return []
    center = history.median()
    mad = (history - center).abs().median() * 1.4826  # 1,4826 : rend la MAD comparable à un écart-type
    if mad == 0:
        return []
    alerts = []
    recent = log_gap[log_gap.index > end - pd.Timedelta(days=RECENT_DAYS)].dropna()
    for day, gap in recent.items():
        score = (gap - center) / mad
        value = ratio.get(day, np.nan)
        if abs(score) >= threshold and abs(value) >= min_effect:
            direction = "en dessous" if value < 0 else "au-dessus"
            alerts.append(
                {
                    "type": "journee",
                    "level": "danger" if score < 0 else "info",
                    "score": round(float(score), 1),
                    "gap_pct": round(float(value) * 100, 1),
                    "message": (
                        f"{DAY_NAMES[day.day_of_week].capitalize()} {day.day:02d}/{day.month:02d} : "
                        f"{daily[day]:.0f} DT au lieu d'environ {expected[day]:.0f} DT attendus "
                        f"({value:+.0%}, très {direction} des variations habituelles du café)."
                    ),
                }
            )
    return alerts


# ------------------------------------------------------------------ 3. produits en chute
def product_drops(lines: pd.DataFrame, end: pd.Timestamp, base_weeks: int = 6, min_expected: float = 10) -> list[dict]:
    """Produits dont les ventes récentes sont très inférieures à leur rythme des semaines précédentes.

    Test de Poisson : avec le rythme habituel, combien de COMMANDES contenant ce produit
    attendait-on sur les 14 derniers jours, et quelle est la probabilité d'en observer aussi peu
    par hasard ?

    On compte les commandes, pas les unités : une ligne peut contenir 1, 2 ou 3 unités, et les
    unités varient alors bien plus que ce que suppose la loi de Poisson. Compter les unités
    donnait de fausses alertes (constaté sur les données de démonstration en ligne).
    """
    recent_start = end - pd.Timedelta(days=RECENT_DAYS)
    base_start = recent_start - pd.Timedelta(weeks=base_weeks)
    base = lines[(lines["date"] > base_start) & (lines["date"] <= recent_start)]
    recent = lines[lines["date"] > recent_start]
    base_days = (recent_start - base_start).days

    totals = base.groupby("name").size()  # nombre de lignes de commande (une par commande et produit)
    tested = int((totals / base_days * RECENT_DAYS >= min_expected).sum())  # nombre de tests réalisés
    alerts = []
    for product, count in totals.items():
        expected = count / base_days * RECENT_DAYS
        observed = int((recent["name"] == product).sum())
        if expected < min_expected or observed >= 0.6 * expected:  # seulement les chutes de plus de 40 %
            continue
        p = min(1.0, poisson.cdf(observed, expected) * tested)  # correction de Bonferroni
        if p < P_VALUE:
            alerts.append(
                {
                    "type": "produit",
                    "level": _level(p),
                    "p_value": float(p),
                    "message": (
                        f"« {product} » : commandé {observed} fois en {RECENT_DAYS} jours, contre environ {expected:.0f} "
                        f"au rythme habituel ({observed / expected - 1:+.0%}). Rupture de stock, qualité, prix ?"
                    ),
                }
            )
    return alerts


# ------------------------------------------------------------------ point d'entrée
def detect_anomalies(orders: list[dict], end: str | None = None) -> dict:
    """orders : [{created_at, server_name, status, total, lines: [{name, quantity}]}]

    `end` = dernier jour COMPLET analysé (par défaut : la veille de la commande la plus récente).
    """
    frame = pd.DataFrame(orders)
    if frame.empty:
        return {"alerts": [], "orders_analyzed": 0}
    frame["created_at"] = pd.to_datetime(frame["created_at"])
    frame["date"] = frame["created_at"].dt.normalize()
    end_day = pd.Timestamp(end).normalize() if end else frame["date"].max() - pd.Timedelta(days=1)
    frame = frame[frame["date"] <= end_day]
    end_ts = end_day + pd.Timedelta(days=1) - pd.Timedelta(seconds=1)

    paid = frame[frame["status"] == "payee"]
    daily = paid.groupby("date")["total"].sum()
    daily = daily.reindex(pd.date_range(daily.index.min(), end_day, freq="D"), fill_value=0.0)

    lines = pd.DataFrame(
        [
            {"date": row.date, "name": line["name"], "quantity": line["quantity"]}
            for row in paid.itertuples()
            for line in row.lines
        ],
        columns=["date", "name", "quantity"],
    )

    alerts = (
        cancellation_anomalies(frame, end_ts)
        + unusual_days(daily, end_day)
        + product_drops(lines, end_day)
    )
    order = {"danger": 0, "warning": 1, "info": 2}
    alerts.sort(key=lambda a: order[a["level"]])
    return {
        "alerts": alerts,
        "orders_analyzed": int(len(frame)),
        "period_end": end_day.strftime("%Y-%m-%d"),
        "window_days": RECENT_DAYS,
    }
