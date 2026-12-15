"""Tests de l'assistant : compréhension (sur des questions jamais vues) et extraction des détails."""
from fastapi.testclient import TestClient

from service.app import app
from smartcaisse_ai.assistant import understand
from tests.assistant_eval import EVAL, FINAL, OFF_TOPIC

# Le menu complet du café de démonstration (backend/seed.js) : les tests reflètent les conditions réelles.
PRODUCTS = [
    "Express", "Capucin", "Cappuccino", "Thé à la menthe", "Citronnade", "Jus de fraise", "Eau minérale",
    "Ojja merguez", "Couscous poisson", "Lablabi", "Bambalouni", "Crêpe chocolat", "Fondant au chocolat",
    "Chapati thon",
]
SERVERS = ["Sarra Ben Ali", "Sami Trabelsi"]
TODAY = "2026-12-16"  # un mercredi


def ask(question):
    return understand(question, TODAY, PRODUCTS, SERVERS)


def accuracy(dataset):
    return sum(ask(q)["intent"] == expected for q, expected in dataset) / len(dataset)


def test_comprehension_jeu_de_developpement():
    # Questions jamais apprises, mais utilisées pour régler le modèle : 97 % mesuré.
    assert accuracy(EVAL) >= 0.90


def test_comprehension_jeu_final():
    # Questions écrites APRÈS les réglages : la mesure honnête (84 % mesuré).
    # Seuil volontairement en dessous, pour signaler une régression sans exiger la perfection.
    assert accuracy(FINAL) >= 0.80


def test_periodes():
    assert ask("combien j'ai vendu hier")["entities"]["period"]["start"] == "2026-12-15"
    assert ask("9addech bi3t lbere7")["entities"]["period"]["label"] == "hier"
    week = ask("chiffre de la semaine")["entities"]["period"]
    assert (week["start"], week["end"]) == ("2026-12-10", "2026-12-16")
    # « samedi » : le dernier samedi pour les ventes, le prochain pour une prévision.
    assert ask("ventes de samedi")["entities"]["period"]["start"] == "2026-12-12"
    assert ask("prévision pour samedi")["entities"]["period"]["start"] == "2026-12-19"
    assert ask("ventes du 03/12")["entities"]["period"]["start"] == "2026-12-03"
    # TODAY est un mercredi. « Pourquoi mercredi était faible » : le mercredi de la semaine dernière,
    # car la journée en cours n'est pas finie (bug constaté en ligne, un mardi).
    assert ask("pourquoi mercredi était si faible")["entities"]["period"]["start"] == "2026-12-09"
    assert ask("ventes de mercredi")["entities"]["period"]["start"] == "2026-12-16"


def test_produit_et_serveur_cites():
    result = ask("combien de lablabi vendus cette semaine")
    assert result["intent"] == "product" and result["entities"]["product"] == "Lablabi"
    assert ask("la citronade se vend ?")["entities"]["product"] == "Citronnade"  # faute de frappe tolérée
    assert ask("le capucin marche ?")["entities"]["product"] == "Capucin"  # pas « Cappuccino »
    assert ask("avec quoi on prend l'ojja")["entities"]["product"] == "Ojja merguez"  # apostrophe
    staff = ask("comment travaille sami")
    assert staff["intent"] == "staff" and staff["entities"]["server"] == "Sami Trabelsi"


def test_questions_hors_sujet():
    rejected = sum(ask(q)["intent"] == "unknown" for q in OFF_TOPIC)
    assert rejected >= len(OFF_TOPIC) - 1  # au plus une erreur


def test_route_assistant():
    client = TestClient(app)
    body = client.post(
        "/assistant/understand",
        json={"question": "prévision de demain", "today": TODAY, "products": PRODUCTS, "servers": SERVERS},
    ).json()
    assert body["intent"] == "forecast"
    assert body["entities"]["period"]["start"] == "2026-12-17"
