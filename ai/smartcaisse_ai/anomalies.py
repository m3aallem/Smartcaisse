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

from .calendar import calendar_features

RECENT_DAYS = 14  # fenêtre examinée
LEVEL_DEADBAND = 0.15  # changement de niveau des jours voisins ignoré en dessous de ±15 % (voir unusual_days)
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
                    # Valeurs brutes : l'interface rédige le message dans la langue du gérant (français, derja).
                    "params": {"server": server, "cancelled": k, "orders": n, "days": RECENT_DAYS,
                               "rate": round(rate, 3), "peer_rate": round(peer_rate, 3), "p_value": float(p)},
                    "message": (
                        f"{server} : {k} annulations sur {n} commandes en {RECENT_DAYS} jours ({rate:.0%}), "
                        f"contre {peer_rate:.0%} pour le reste de l'équipe. "
                        f"Probabilité que ce soit le hasard : {_chance(p)}."
                    ),
                }
            )
    return alerts


# ------------------------------------------------------------------ 2. journées anormales
CLOSED_SHARE = 0.05  # journée « fermée » : moins de 5 % du CA médian des jours ouverts
CATCH_ALL = ("divers", "autre", "autres", "misc")  # touches fourre-tout de la caisse : pas un vrai produit


def _expected_days(end: pd.Timestamp, country: str, days: pd.DatetimeIndex) -> set:
    """Jours fériés, veilles de fête et jours d'Aïd : leurs ventes inhabituelles sont attendues."""
    if len(days) == 0:
        return set()
    try:
        cal = calendar_features(days.min(), max(days.max(), end) + pd.Timedelta(days=1), country)
    except ValueError:
        return set()
    flag = (cal["holiday"] == 1) | (cal["holiday_eve"] == 1) | (cal["eid_fitr_day"] > 0) | (cal["eid_adha_day"] > 0)
    return set(cal.loc[flag, "date"])


def unusual_days(daily: pd.Series, end: pd.Timestamp, threshold: float = 3.5, min_effect: float = 0.35,
                 country: str = "TN") -> list[dict]:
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
    # Jours fermés (constaté sur la vraie boulangerie : fermeture le mercredi, congés annuels, confinement).
    # Ils ne servent pas à calculer la normale : sinon, à la réouverture, on « attendait » 1 € et la
    # journée normale ressortait à +31 776 %. La fermeture elle-même est signalée à part (type « fermeture »).
    open_median = daily[daily > 0].median()
    closed = daily < CLOSED_SHARE * open_median if open_median > 0 else daily <= 0
    base = daily.where(~closed)
    weeks = pd.concat([base.shift(7 * k) for k in range(1, 5)], axis=1)
    valid = weeks.notna().sum(axis=1)
    expected = weeks.median(axis=1).where(valid >= 3)  # au moins 3 des 4 mêmes jours précédents ouverts
    raw_gap = np.log((daily + 1) / (expected + 1)).where((expected > 0) & ~closed)
    full_weeks = valid == 4  # la variation habituelle n'est mesurée que sur des jours aux 4 semaines complètes
    # Correction par les jours VOISINS (3 avant, 3 après, sans dépasser `end`) : quand toute la
    # semaine monte ou baisse ensemble (début de l'été, Ramadan, vacances), c'est un changement de
    # rythme, pas une journée anormale. Sans cette correction, le début de l'été d'une vraie
    # boulangerie donnait 10 alertes « journée » d'affilée. Le changement de rythme lui-même est
    # signalé une seule fois par rhythm_change().
    known = raw_gap[raw_gap.index <= end]
    neighbours = pd.concat([known.shift(k) for k in (-3, -2, -1, 1, 2, 3)], axis=1)
    level = neighbours.median(axis=1).fillna(0.0)
    # Seuil doux : sur un petit café, la médiane des voisins est elle-même bruitée. On ne corrige que
    # la part du niveau au-delà de ±15 % (log 0,15) : un café normal garde son comportement d'avant,
    # une hausse de saison de +50 % est ramenée à un écart d'environ +16 %, sous le seuil de 35 %.
    level = np.sign(level) * (level.abs() - LEVEL_DEADBAND).clip(lower=0)
    log_gap = (known - level).dropna()
    expected_adj = expected * np.exp(level.reindex(expected.index).fillna(0.0))
    ratio = daily / expected_adj.where(expected_adj > 0) - 1  # écart en %, pour le message seulement
    history = log_gap[(log_gap.index <= end - pd.Timedelta(days=RECENT_DAYS)) & full_weeks.reindex(log_gap.index).to_numpy()].dropna()
    if len(history) < 21:  # au moins 3 semaines d'écarts pour connaître la normale
        return []
    center = history.median()
    mad = (history - center).abs().median() * 1.4826  # 1,4826 : rend la MAD comparable à un écart-type
    if mad == 0:
        return []
    alerts = []
    window = (daily.index > end - pd.Timedelta(days=RECENT_DAYS)) & (daily.index <= end)
    # Jours fériés, veilles et Aïd : un écart y est attendu (Ascension à +131 %, 1er janvier fermé...).
    # Constaté sur la vraie boulangerie : ces jours représentaient l'essentiel des alertes « journée ».
    skip = _expected_days(end, country, daily.index[window])
    for day in daily.index[window & closed.to_numpy()]:
        if day in skip or not expected.get(day, 0) > 0:
            continue  # fermeture habituelle (ex. tous les mercredis) ou jour férié : rien à signaler
        alerts.append(
            {
                "type": "fermeture",
                "level": "info",
                "params": {"date": day.strftime("%Y-%m-%d"), "expected": round(float(expected[day]))},
                "message": (
                    f"{DAY_NAMES[day.day_of_week].capitalize()} {day.day:02d}/{day.month:02d} : aucune vente "
                    f"(ou presque), au lieu d'environ {expected[day]:.0f} DT. Fermeture prévue, ou panne de caisse ?"
                ),
            }
        )
    recent = log_gap[log_gap.index > end - pd.Timedelta(days=RECENT_DAYS)].dropna()
    for day, gap in recent.items():
        if day in skip:
            continue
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
                    "params": {"date": day.strftime("%Y-%m-%d"), "actual": round(float(daily[day])),
                               "expected": round(float(expected_adj[day])), "gap": round(float(value), 3)},
                    "message": (
                        f"{DAY_NAMES[day.day_of_week].capitalize()} {day.day:02d}/{day.month:02d} : "
                        f"{daily[day]:.0f} DT au lieu d'environ {expected_adj[day]:.0f} DT attendus "
                        f"({value:+.0%}, très {direction} des variations habituelles du café)."
                    ),
                }
            )
    return alerts


# Clés stables des contextes de calendrier, pour traduire le message dans l'interface.
CONTEXT_KEYS = {
    "Ramadan": "ramadan",
    "la fin du Ramadan et l'Aïd": "fin_ramadan",
    "les vacances scolaires": "vacances",
    "le changement de saison touristique": "saison",
    "un jour férié": "ferie",
}


def calendar_context(end: pd.Timestamp, country: str) -> str:
    """Un événement du calendrier explique-t-il un changement de rythme sur les 7 derniers jours ?"""
    try:
        cal = calendar_features(end - pd.Timedelta(days=34), end, country).set_index("date")
    except ValueError:
        return ""
    last7, before = cal.iloc[-7:], cal.iloc[:-7]
    if last7["is_ramadan"].any() and not before["is_ramadan"].all():
        return "Ramadan"
    if before["is_ramadan"].any() and not last7["is_ramadan"].any():
        return "la fin du Ramadan et l'Aïd"
    if last7["school_holiday"].mean() != before["school_holiday"].iloc[-21:].mean():
        return "les vacances scolaires"
    if last7["tourist_season"].mean() != before["tourist_season"].iloc[-21:].mean():
        return "le changement de saison touristique"
    if last7["holiday"].any():
        return "un jour férié"
    return ""


def rhythm_change(daily: pd.Series, end: pd.Timestamp, threshold: float = 3.5, min_effect: float = 0.30,
                  country: str = "TN") -> list[dict]:
    """Les 7 derniers jours, pris ensemble, sont-ils très loin du rythme des semaines précédentes ?

    Une seule alerte au plus. Même méthode que pour les journées (échelle log, score robuste MAD),
    appliquée aux totaux glissants sur 7 jours. Utile au gérant : une semaine entière à -40 %
    (concurrent, travaux, panne) compte davantage qu'une journée isolée. Peut aussi être un effet
    de saison connu (été, Ramadan) : le message le dit.
    """
    daily = daily.sort_index()
    expected = pd.concat([daily.shift(7 * k) for k in range(1, 5)], axis=1).median(axis=1, skipna=False)
    actual7 = daily.rolling(7).sum()
    expected7 = expected.rolling(7).sum()
    gap = np.log((actual7 + 1) / (expected7 + 1)).where(expected7 > 0)
    # Historique : une semaine sur sept seulement, pour que les semaines comparées ne se chevauchent pas.
    history = gap[gap.index <= end - pd.Timedelta(days=RECENT_DAYS)].dropna().iloc[::-7]
    if len(history) < 6 or end not in gap.index or np.isnan(gap[end]):
        return []
    center = history.median()
    mad = (history - center).abs().median() * 1.4826
    if mad == 0:
        return []
    score = (gap[end] - center) / mad
    value = actual7[end] / expected7[end] - 1
    if abs(score) < threshold or abs(value) < min_effect:
        return []
    down = value < 0
    context = calendar_context(end, country)
    if context:
        hint = f"Période concernée par {context} : un effet de calendrier est probable."
    elif down:
        hint = "Aucun événement du calendrier ne l'explique : concurrence, travaux, panne, météo ?"
    else:
        hint = "Aucun événement du calendrier ne l'explique : nouvelle clientèle ? Pensez au stock et au personnel."
    return [
        {
            "type": "rythme",
            "level": "warning" if down and not context else "info",
            "calendar_context": context,
            "score": round(float(score), 1),
            "gap_pct": round(float(value) * 100, 1),
            "params": {"actual": round(float(actual7[end])), "expected": round(float(expected7[end])),
                       "gap": round(float(value), 3), "context": CONTEXT_KEYS.get(context, ""), "merged": 0},
            "message": (
                f"7 derniers jours : {actual7[end]:.0f} DT au lieu d'environ {expected7[end]:.0f} DT au rythme "
                f"des semaines précédentes ({value:+.0%}). {hint}"
            ),
        }
    ]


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
    totals = totals[[not str(n).strip().lower().startswith(CATCH_ALL) for n in totals.index]]
    recent_totals = recent.groupby("name").size()
    # Les 14 jours juste avant la fenêtre : si le produit avait DÉJÀ chuté, l'alerte a été donnée à ce
    # moment-là. Constaté sur la vraie boulangerie : la même galette (retirée après l'Épiphanie) était
    # signalée 3 quinzaines de suite.
    prior_start = recent_start - pd.Timedelta(days=RECENT_DAYS)
    early = base[base["date"] <= prior_start].groupby("name").size()
    prior = base[base["date"] > prior_start].groupby("name").size()
    early_days = base_days - RECENT_DAYS
    tested = int((totals / base_days * RECENT_DAYS >= min_expected).sum())  # nombre de tests réalisés
    alerts = []
    for product, count in totals.items():
        # Rythme attendu CORRIGÉ de l'activité du café : si tout le café ralentit (Ramadan, fin de saison),
        # chaque produit baisse sans être en cause. On compare donc au reste de la carte (sans le produit
        # lui-même, pour qu'une rupture d'un gros produit ne masque pas sa propre chute). Sans cette
        # correction, un mois de Ramadan à -45 % signalait tous les produits.
        others_base = len(base) - count
        others_recent = len(recent) - int(recent_totals.get(product, 0))
        activity = (others_recent / RECENT_DAYS) / (others_base / base_days) if others_base and others_recent else 1.0
        # Même seuil doux que pour les journées : sur un petit café, l'activité mesurée est bruitée ;
        # on ne corrige que la part au-delà de ±15 % (sinon : 11 fausses alertes au lieu de 3 sur 200 petits cafés).
        log_act = np.log(activity)
        activity = float(np.exp(np.sign(log_act) * max(abs(log_act) - LEVEL_DEADBAND, 0.0)))
        expected = count / base_days * RECENT_DAYS * activity
        observed = int(recent_totals.get(product, 0))
        if expected < min_expected or observed >= 0.6 * expected:  # seulement les chutes de plus de 40 %
            continue
        early_rate = early.get(product, 0) / early_days * RECENT_DAYS
        if early_rate >= min_expected and prior.get(product, 0) < 0.6 * early_rate:
            continue  # chute déjà en cours la quinzaine précédente : déjà signalée
        p = min(1.0, poisson.cdf(observed, expected) * tested)  # correction de Bonferroni
        if p < P_VALUE:
            alerts.append(
                {
                    "type": "produit",
                    "level": _level(p),
                    "p_value": float(p),
                    "params": {"product": product, "observed": observed, "days": RECENT_DAYS,
                               "expected": round(float(expected))},
                    "message": (
                        f"« {product} » : commandé {observed} fois en {RECENT_DAYS} jours, contre environ {expected:.0f} "
                        f"attendues au rythme habituel du café ({observed / expected - 1:+.0%}). Rupture de stock, qualité, prix ?"
                    ),
                }
            )
    return alerts


# ------------------------------------------------------------------ point d'entrée
def detect_anomalies(orders: list[dict], end: str | None = None, country: str = "TN") -> dict:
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

    days = unusual_days(daily, end_day, country=country)
    rhythm = rhythm_change(daily, end_day, country=country)
    if rhythm:
        # Les journées qui vont dans le même sens que le changement de rythme sont expliquées par lui :
        # une seule alerte au lieu de plusieurs (constaté sur les données réelles French Bakery).
        up = rhythm[0]["gap_pct"] > 0
        explained = [d for d in days if d["type"] == "journee" and (d["gap_pct"] > 0) == up]
        days = [d for d in days if d not in explained]
        if explained:
            rhythm[0]["params"]["merged"] = len(explained)
            rhythm[0]["message"] += f" ({len(explained)} journée(s) inhabituelle(s) dans ce sens incluses.)"
    alerts = cancellation_anomalies(frame, end_ts) + days + rhythm + product_drops(lines, end_day)
    order = {"danger": 0, "warning": 1, "info": 2}
    alerts.sort(key=lambda a: order[a["level"]])
    return {
        "alerts": alerts,
        "orders_analyzed": int(len(frame)),
        "period_end": end_day.strftime("%Y-%m-%d"),
        "window_days": RECENT_DAYS,
    }
