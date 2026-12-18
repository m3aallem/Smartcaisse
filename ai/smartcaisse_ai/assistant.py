"""Compréhension des questions du gérant (assistant gratuit, sans API payante).

Deux étapes :
1. Classer l'INTENTION de la question (ventes passées, prévision, menu, serveurs...) avec un
   petit modèle d'apprentissage automatique : TF-IDF sur des groupes de 2 à 4 caractères ET sur
   les mots (et paires de mots), puis régression logistique. Les caractères rendent le modèle
   tolérant aux fautes et aux écritures de la derja (« 9addech », « kadech ») ; les mots lui
   donnent le sens des termes métier (« recette », « plaintes »). Mesuré sur des questions jamais
   vues : 87 % avec les caractères seuls, 90 % avec les deux.
   La derja en LETTRES ARABES est aussi comprise (« قدّاش بعت البارح؟ ») : orthographe unifiée par
   normalize(), exemples d'apprentissage dédiés (TRAINING_DARIJA), et noms de produits latins
   reconnus à l'oreille (« الكابوسان » = « Capucin »). Voir docs/PHASE4_ASSISTANT.md, §9.
2. Extraire les DÉTAILS (entités) avec des règles : la période (« hier », « lbere7 », « mercredi »),
   le produit et le serveur cités.

Le modèle ne calcule aucun chiffre : il dit seulement CE QUE le gérant demande. Les chiffres sont
calculés par l'API Express sur les vraies données du café. Ainsi, l'assistant ne peut pas
inventer un résultat. Plus tard, cette partie pourra être remplacée par un grand modèle de
langage, sans changer les outils qui calculent les réponses.
"""
import difflib
import re
import unicodedata
from datetime import date, timedelta

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline, make_union

# ------------------------------------------------------------------ exemples d'apprentissage
# Pour chaque intention : des formulations variées (français, derja en lettres latines, anglais).
TRAINING = {
    "sales": [
        "encaissements de la veille",
        "le revenu de la journée",
        "quel chiffre on a fait",
        "les ventes ont été bonnes hier soir",
        "total sales last month",
        "9addech jebna el jem3a elli fetet",
        "combien j'ai vendu aujourd'hui",
        "combien on a vendu hier",
        "chiffre d'affaires de la semaine",
        "quelle est la recette du jour",
        "bilan de la journée",
        "les ventes de mercredi",
        "combien de commandes aujourd'hui",
        "le panier moyen d'hier",
        "ca du mois",
        "total des ventes ce mois-ci",
        "9addech bi3t lyoum",
        "kadech dakhalt lbere7",
        "9addech el recette mta3 el jem3a",
        "chnowa el chiffre lyoum",
        "how much did we sell today",
        "revenue yesterday",
        "ventes de la semaine dernière",
        "on a fait combien samedi",
    ],
    "forecast": [
        "attendu pour demain",
        "projection des ventes",
        "combien de couverts prévoir samedi",
        "predicted revenue for saturday",
        "combien je vais vendre demain",
        "prévision pour demain",
        "prévisions de la semaine prochaine",
        "ça va être chargé samedi",
        "combien de clients demain",
        "qu'est-ce que tu prévois pour ce week-end",
        "estimation des ventes de vendredi prochain",
        "il faut préparer combien pour demain",
        "9addech bech nbi3 ghodwa",
        "chnowa tetwa9a3 ghodwa",
        "ghodwa bech ykoun fama 3bed barcha",
        "forecast for tomorrow",
        "how much will we sell next week",
        "les 7 prochains jours",
        "demain ça s'annonce comment",
        "prévoir les achats de demain",
    ],
    "anomalies": [
        "pourquoi le chiffre a chuté",
        "les ventes sont en baisse pourquoi",
        "signaler les problèmes",
        "el bi3 9al 3lech",
        "why did sales go down",
        "pourquoi les ventes ont baissé",
        "il y a un problème",
        "est-ce qu'il y a quelque chose d'anormal",
        "quelles sont les alertes",
        "pourquoi mercredi était si faible",
        "qu'est-ce qui ne va pas",
        "y a-t-il des anomalies",
        "pourquoi on a moins vendu",
        "quelque chose de bizarre cette semaine",
        "ach sar",
        "3lech el bi3 ta7",
        "fama mochkla",
        "what is wrong",
        "any problem this week",
        "pourquoi la journée d'hier était mauvaise",
        "y a-t-il des fraudes ou des pertes",
    ],
    "top_products": [
        "le produit vedette",
        "ce qui s'écoule le plus",
        "les articles les plus demandés",
        "most popular items",
        "quels sont les meilleurs produits",
        "le produit le plus vendu",
        "qu'est-ce qui se vend le mieux",
        "top des ventes",
        "les plats les plus commandés",
        "quelle boisson marche le mieux",
        "classement des produits",
        "les best-sellers",
        "chnowa akther 7aja tetba3",
        "chnowa ya5ou fih el 3bed akther",
        "best selling products",
        "what sells the most",
        "les produits qui rapportent le plus",
        "meilleures ventes du mois",
    ],
    "menu": [
        "je perds de l'argent sur quoi",
        "produits déficitaires",
        "rentabilité des plats",
        "est-ce que mes prix sont bons",
        "faut-il baisser ou augmenter des prix",
        "que dois-je retirer du menu",
        "quels produits ne sont pas rentables",
        "sur quels plats augmenter le prix",
        "y a-t-il des produits vendus à perte",
        "analyse du menu",
        "les marges des produits",
        "comment améliorer ma carte",
        "quels produits mettre en avant",
        "quels plats supprimer",
        "conseils pour le menu",
        "kifech n7assen el menu",
        "chnowa nna7i mel carte",
        "which items should I remove",
        "menu engineering",
        "les produits qui ne se vendent pas",
        "prix à revoir",
    ],
    "product": [
        "ventes du capucin",
        "le lablabi rapporte combien",
        "quantité de citronnade vendue",
        "combien de lablabi vendus",
        "le capucin se vend bien",
        "marge du cappuccino",
        "les ventes de la citronnade",
        "comment marche l'ojja",
        "combien rapporte le couscous",
        "est-ce que le thé se vend",
        "chiffres de l'express",
        "9addech bi3t men el lablabi",
        "el capucin yemchi walla",
        "how is the couscous doing",
        "statistiques du produit fondant",
        "le jus de fraise est rentable",
    ],
    "staff": [
        "qui annule le plus",
        "performance des serveurs",
        "quel serveur vend le plus",
        "les annulations des serveurs",
        "comment travaille sami",
        "classement de l'équipe",
        "quel employé a le plus de commandes",
        "est-ce qu'un serveur annule trop",
        "chkoun ylaghi akther",
        "el serveurs kifech 5edmin",
        "which waiter cancels the most",
        "staff performance",
        "les chiffres de sarra",
        "le personnel cette semaine",
    ],
    "reviews": [
        "les plaintes des clients",
        "réclamations récentes",
        "mauvaises notes",
        "feedback des clients",
        "que disent les clients",
        "avis négatifs",
        "la satisfaction des clients",
        "note moyenne des avis",
        "les clients sont contents",
        "les derniers commentaires",
        "de quoi se plaignent les clients",
        "est-ce qu'on a de mauvais avis",
        "chnowa y9oulou el 3bed",
        "el clients far7anin walla",
        "customer reviews",
        "what do customers complain about",
        "les étoiles des clients",
        "retours clients de la semaine",
    ],
    "peak_hours": [
        "quelles sont les heures de pointe",
        "à quelle heure il y a le plus de monde",
        "quand est-ce qu'on est le plus chargé",
        "combien de serveurs le soir",
        "l'affluence par heure",
        "à quelle heure renforcer l'équipe",
        "les heures creuses",
        "quand faire une promotion",
        "wa9tech fama barcha 3bed",
        "ama wa9t el café m3abi",
        "busiest hours",
        "when are we the busiest",
        "planning du personnel selon l'affluence",
    ],
    "upsell": [
        "augmenter le ticket moyen",
        "vendre plus à chaque client",
        "qu'est-ce qu'on commande avec ce plat",
        "produits complémentaires",
        "que proposer avec le lablabi",
        "quels produits vont ensemble",
        "suggestions de ventes additionnelles",
        "qu'est-ce que les clients prennent avec un café",
        "comment augmenter le panier moyen",
        "quels produits associer",
        "que suggérer à la caisse",
        "chnowa nzid m3a el ojja",
        "chnowa yechriw m3a el capucin",
        "what goes well with couscous",
        "cross selling ideas",
        "produits achetés ensemble",
    ],
    # Hors sujet : questions sans rapport avec le café, ou incompréhensibles. Sans cette classe,
    # le modèle serait obligé de ranger « quelle heure est-il à Tokyo » dans une intention métier.
    "out_of_scope": [
        "quel temps fera-t-il demain à Paris",
        "qui a gagné le match hier",
        "raconte-moi une blague",
        "quelle est la capitale de l'Australie",
        "comment faire une pizza",
        "quelle heure est-il à New York",
        "le chat dort sur le canapé",
        "écris-moi un poème",
        "combien coûte une voiture",
        "chkoun rbe7 el match",
        "what is the meaning of life",
        "translate this into english",
        "azerty uiop",
        "blabla test test",
        "j'aime le football",
        "recette du gâteau au chocolat",
    ],
    "help": [
        "à quoi tu sers",
        "présente-toi",
        "quelles sont tes fonctions",
        "bonjour",
        "salut",
        "aide",
        "que peux-tu faire",
        "comment ça marche",
        "quelles questions je peux poser",
        "aslema",
        "ahla",
        "chnowa ta3ref ta3mel",
        "hello",
        "help",
        "merci",
        "bonsoir",
    ],
}


# Derja en LETTRES ARABES (et quelques arabizi de plus). Les mots sont écrits après normalize() :
# « ة » et « ه » sont confondus, les hamzas et les voyelles courtes enlevées, donc « قدّاش » = « قداش ».
# Ces phrases sont volontairement DIFFÉRENTES de celles du jeu de test (tests/assistant_eval.py).
TRAINING_DARIJA = {
    "sales": [
        "قداش بعنا", "قداش دخل الكاسة اليوم", "شحال بعنا البارح", "قداش جبنا هالجمعة",
        "المدخول متاع اليوم", "قداش الروسات", "قداش عملت كاسة", "شحال دخلنا الشهر هذا",
        "المبيعات متاع الجمعة اللي فاتت", "قداش من كوموند اليوم", "قداش من حريف جا اليوم",
        "9adeh dkhal lyoum", "ch7al bi3na", "kadeh 3malna el youm", "9adech el recette",
        "qaddech dkhalna lbere7", "ch7al el madkhoul",
    ],
    "forecast": [
        "قداش باش نبيعو غدوة", "التوقعات متاع الجمعة الجاية", "كيفاش باش يكون نهار الأحد",
        "شنوة تتوقع للويكاند", "باش يكون فما خدمة غدوة", "قداش باش ندخلو السبت",
        "توقع المبيعات", "شنوة باش يصير الجمعة الجاية", "قداش لازمني نحضر لغدوة",
        "9adeh bech ndakhlou ghodwa", "ch7al bech nbi3ou el weekend", "chnowa tetwa9a3 l ghodwa",
    ],
    "anomalies": [
        "علاش نقص الدخل", "علاش طاحت المبيعات", "فما حاجة موش طبيعية", "فما مشكل في الكاسة",
        "علاش البارح كان ضعيف", "شنوة صار نهار الثلاثاء", "علاش البيع طايح هالجمعة",
        "فما حاجة غريبة", "التنبيهات", "علاش الدخل قليل",
        "3lech dkhal n9es", "fama mochkel fel caisse", "3lach el bi3 ta7",
    ],
    "top_products": [
        "شنوة أكثر سلعة تتباع", "أحسن حاجات عندي", "السلع الأحسن في الكافي", "شنوة يحبو الحرفاء أكثر", "الترتيب متاع السلع",
        "أكثر حاجات بعناهم", "شنوة السلعة الأولى", "شنية الحاجات اللي ماشية برشا",
        "chnowa akther sel3a tetba3", "chniya el 7ajet elli mechya",
    ],
    "menu": [
        "شنوة نبدل في المنيو", "السلع اللي فيها خسارة", "شنوة نزيد في السوم", "الماراج متاع المنيو",
        "شنوة اللي ما يتباعش", "الأسوام متاع المنيو", "الأسعار متاعي غالية", "السوم متاع القهوة مريقل", "نحي حاجة من الكارطة", "الحاجات اللي ما تجيبش فلوس",
        "تحليل المنيو", "شنوة السلع الرابحة", "شنوة ننقص من المنيو",
        "chnowa nbadel fel menu", "ach men 7aja ma tetba3ch", "el marge mte3 el menu",
    ],
    "product": [
        "قداش بعت من القهوة", "الكسكسي ماشي ولا لا", "قداش تباع من العصير", "الكريب يتباع؟",
        "كيفاش ماشي الشاي", "قداش بعنا من الأوجة",
        "9adeh bi3t mel kapsin", "el lablebi mechi walla", "ch7al tba3 mel jus",
    ],
    "staff": [
        "شكون أحسن سرفور", "السرفورة متاعي كيفاش", "شكون يبطل برشا كوموندات", "الخدامة متاعي",
        "شكون فسخ برشا تيكيات", "كيفاش خدم السرفور", "الإلغاءات متاع السرفورة",
        "chkoun a7sen serveur", "chkoun ylaghi barcha", "el khaddema kifech",
    ],
    "reviews": [
        "آراء الحرفاء", "شنوة قالو الحرفاء", "الحرفاء مقلقين", "التقييمات", "الشكاوي متاع الحرفاء",
        "قداش من نجمة عندي", "شنوة رايهم فينا", "الآراء الباهية", "التعليقات السلبية",
        "chnowa 9alou el 7rafa", "el 7rafa far7anin", "les avis mta3 el clients",
    ],
    "peak_hours": [
        "أكثر وقت فيه عباد", "وقتاش يتعبى القهوة", "الساعات اللي فيها زحمة", "وقتاش نحتاج سرفورة زايدين",
        "شنوة الوقت اللي فيه برشا خدمة", "وقت الذروة", "الذروة وقتاش", "ساعات الخدمة الكبيرة",
        "wa9tech yet3abba el café", "ch7al men 3bed fel 9a3da", "wa9tech fama zo7ma",
    ],
    "upsell": [
        "شنوة نزيد مع القهوة", "شنوة يمشي مع الكريب", "شنوة نعرض على الحريف مع الشاي",
        "الحاجات اللي يشريوهم مع بعضهم", "شنوة يتلم مع الكسكسي",
        "chnowa nzid m3a el kahwa", "chnowa yechriw m3a el crêpe",
    ],
    "out_of_scope": [
        "الطقس غدوة كيفاش", "باش تصب الشتاء", "شكون باش يربح الدربي", "الترجي ولا النجم",
        "قلي نكتة", "درجة الحرارة في تونس", "باش تكون سخانة",  "احكيلي حكاية", "كيفاش نطيب الكسكسي", "شكون الرئيس", "شنوة أحسن فيلم",
        "قداش سوم الكرهبة", "اكتبلي قصيدة", "chkoun bech yerba7 el derby", "a7kili nokta",
    ],
    "help": [
        "عسلامة", "أهلا", "مرحبا", "شنوة تنجم تعمل", "كيفاش نستعمل", "شنوة نسألك", "يعيشك", "معاونة",
        "salam", "chnowa tnajem ta3mel",
    ],
}
for _intent, _examples in TRAINING_DARIJA.items():
    TRAINING[_intent].extend(_examples)

# En dessous, l'assistant dit qu'il n'a pas compris et propose des exemples. Avec 11 intentions,
# les probabilités se répartissent : un seuil de 30 % refusait des questions bien comprises
# (précision mesurée de 69 % au lieu de 87 %). 15 % ne rejette que les questions vraiment floues.
MIN_CONFIDENCE = 0.15


ARABIC = "\u0600-\u06ff"
# Lettres arabes écrites de plusieurs façons en derja : on garde une seule forme.
_ARABIC_UNIFY = str.maketrans({"ة": "ه", "ى": "ي", "ـ": None, "؟": "?", "،": ",", "ڤ": "ف", "پ": "ب", "گ": "ق"})
_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")


def normalize(text: str) -> str:
    """Minuscules, sans accents, espaces simplifiés : « Prévision d'Aujourd'hui » -> « prevision d'aujourd'hui ».

    En lettres arabes : sans voyelles courtes ni chadda, hamzas ramenées à la lettre de base
    (« أ إ آ » -> « ا », « ؤ » -> « و », « ئ » -> « ي »), « ة » = « ه », « ى » = « ي » :
    « قدّاش » et « قداش », « الإربعاء » et « الاربعاء » deviennent identiques.
    """
    text = unicodedata.normalize("NFKD", text.lower())  # sépare aussi les hamzas (أ -> ا + ٔ)
    text = "".join(c for c in text if not unicodedata.combining(c))
    text = text.replace("ء", "").translate(_ARABIC_UNIFY).translate(_ARABIC_DIGITS)
    text = text.replace("’", "'")
    return re.sub(r"\s+", " ", text).strip()


def train_model():
    phrases, labels = [], []
    for intent, examples in TRAINING.items():
        for example in examples:
            phrases.append(normalize(example))
            labels.append(intent)
    model = make_pipeline(
        make_union(
            # char_wb : groupes de caractères pris à l'intérieur des mots (avec les bords de mot).
            TfidfVectorizer(analyzer="char_wb", ngram_range=(2, 4), sublinear_tf=True),
            # mots et paires de mots
            TfidfVectorizer(analyzer="word", ngram_range=(1, 2), sublinear_tf=True, token_pattern=rf"[a-z0-9'{ARABIC}]+"),
        ),
        LogisticRegression(max_iter=3000, C=8.0),
    )
    model.fit(phrases, labels)
    return model


MODEL = train_model()  # entraîné une fois au démarrage du service (moins d'une seconde)


# ------------------------------------------------------------------ extraction de la période
WEEKDAYS = {
    0: ["lundi", "ethnin", "athnin", "monday", "الاثنين", "اثنين", "الاثنان", "التنين"],
    1: ["mardi", "thletha", "thlatha", "tuesday", "الثلاثاء", "ثلاثاء", "الثلاث", "التلاتا"],
    2: ["mercredi", "larb3a", "lerb3a", "arb3a", "wednesday", "الاربعاء", "اربعاء", "الاربعا", "الربوع"],
    3: ["jeudi", "lkhmis", "khmis", "thursday", "الخميس", "خميس"],
    # En derja, « الجمعة » seule veut dire LA SEMAINE ; le vendredi, c'est « نهار الجمعة ».
    4: ["vendredi", "jom3a", "ejjom3a", "friday", "نهار الجمعه", "نهار جمعه", "nhar ejjem3a", "nhar el jem3a"],
    5: ["samedi", "sebt", "essebt", "saturday", "السبت", "سبت"],
    6: ["dimanche", "a7ad", "la7ad", "sunday", "الاحد", "نهار احد"],
}


# Petits mots collés devant un mot arabe : « و » (et), « ف » (alors), « ب » « ل » « ك » (avec, pour,
# comme), l'article « ال », « لل » (pour le), « ه » de « هالجمعة » (cette semaine).
_AR_PREFIX = "(?:[وف]?(?:[بلكه]?ال|لل|[بلكه]))?"


def _word_pattern(word: str) -> str:
    w = normalize(word)
    if re.match(rf"[{ARABIC}]", w):
        if w.startswith("ال"):  # l'article est demandé : on accepte aussi « بال », « لل », « هال »...
            core = "(?:[وف]?(?:[بلكه]?ال|لل))" + re.escape(w[2:])
        else:
            core = _AR_PREFIX + re.escape(w)
        return rf"(?<![a-z0-9{ARABIC}]){core}(?![a-z0-9{ARABIC}])"
    return rf"(?<![a-z0-9{ARABIC}]){re.escape(w)}(?![a-z0-9{ARABIC}])"


def _has(text: str, words: list[str]) -> bool:
    return any(re.search(_word_pattern(w), text) for w in words)


def extract_period(text: str, today: date, future: bool, strictly_past: bool = False) -> dict | None:
    """Période citée dans la question.

    `future` : pour une prévision, « samedi » = samedi PROCHAIN.
    `strictly_past` : pour une question sur un problème passé (« pourquoi mardi était faible »),
    un jour de la semaine qui tombe aujourd'hui désigne celui de la semaine DERNIÈRE : la journée
    en cours n'est pas finie, on ne peut pas encore la juger.
    """
    t = normalize(text)

    def day(d: date, label: str) -> dict:
        return {"kind": "day", "start": d.isoformat(), "end": d.isoformat(), "label": label}

    def span(start: date, end: date, label: str) -> dict:
        return {"kind": "range", "start": start.isoformat(), "end": end.isoformat(), "label": label}

    match = re.search(r"\b(\d{1,2})/(\d{1,2})(?:/(\d{2,4}))?\b", t)
    if match:
        d, m, y = int(match[1]), int(match[2]), match[3]
        year = int(y) + (2000 if y and len(y) == 2 else 0) if y else today.year
        try:
            target = date(year, m, d)
            return day(target, target.strftime("%d/%m/%Y"))
        except ValueError:
            pass
    if _has(t, ["avant-hier", "avant hier", "awel lbere7", "awel el bera7", "قبل البارح", "اول البارح", "اولبارح"]):
        return day(today - timedelta(days=2), "avant-hier")
    if _has(t, ["apres-demain", "apres demain", "ba3d ghodwa", "بعد غدوه", "بعد غدا"]):
        return day(today + timedelta(days=2), "après-demain")
    if _has(t, ["hier", "lbere7", "lbare7", "bera7", "el bera7", "yesterday", "البارح", "بارح", "امس"]):
        return day(today - timedelta(days=1), "hier")
    if _has(t, ["demain", "ghodwa", "ghedwa", "tomorrow", "غدوه", "غدا"]):
        return day(today + timedelta(days=1), "demain")
    if _has(t, ["aujourd'hui", "aujourdhui", "lyoum", "el youm", "today", "du jour", "ce jour", "journee", "اليوم", "ليوم"]):
        return day(today, "aujourd'hui")
    if _has(t, WEEKDAYS[4][-4:]):  # « نهار الجمعة » : le vendredi, pas la semaine
        if future:
            target = today + timedelta(days=(4 - today.weekday()) % 7 or 7)
        else:
            offset = (today.weekday() - 4) % 7
            target = today - timedelta(days=offset or (7 if strictly_past else 0))
        return day(target, "vendredi")
    if _has(t, ["semaine derniere", "semaine passee", "last week", "jem3a elli fetet", "الجمعه اللي فاتت", "الجمعه الي فاتت", "الجمعه الفايته", "الجمعه اللي عدات", "الاسبوع الفارط", "الاسبوع اللي فات"]):
        return span(today - timedelta(days=13), today - timedelta(days=7), "la semaine dernière")
    if _has(t, ["semaine prochaine", "next week", "7 prochains jours", "prochains jours", "jem3a jeya", "الجمعه الجايه", "الاسبوع الجاي", "الايام الجايه"]):
        return span(today + timedelta(days=1), today + timedelta(days=7), "les 7 prochains jours")
    if _has(t, ["week-end", "weekend", "week end", "الويكاند", "ويكاند", "الويك اند", "الويكند"]):
        saturday = today + timedelta(days=(5 - today.weekday()) % 7) if future else today - timedelta(days=(today.weekday() - 5) % 7)
        return span(saturday, saturday + timedelta(days=1), "le week-end")
    if _has(t, ["semaine", "jem3a", "this week", "week", "الجمعه", "جمعه", "الاسبوع", "اسبوع"]):
        if future:
            return span(today + timedelta(days=1), today + timedelta(days=7), "les 7 prochains jours")
        return span(today - timedelta(days=6), today, "les 7 derniers jours")
    if _has(t, ["mois", "chhar", "month", "الشهر", "شهر"]):
        return span(today.replace(day=1), today, "ce mois-ci")
    for weekday, words in WEEKDAYS.items():
        if _has(t, words):
            if future:
                offset = (weekday - today.weekday()) % 7 or 7
                target = today + timedelta(days=offset)
            else:
                offset = (today.weekday() - weekday) % 7
                if offset == 0 and strictly_past:
                    offset = 7
                target = today - timedelta(days=offset)
            return day(target, WEEKDAYS[weekday][0])
    return None


# ------------------------------------------------------------------ produits et serveurs cités
# Les produits de la caisse sont écrits en lettres latines (« Capucin »), mais le gérant peut écrire
# « الكابوسان ». On compare alors le SQUELETTE des consonnes : les deux écritures sont ramenées à
# des sons proches (c/k/q -> k, p/b -> b, ch/ش -> x...), sans voyelles : « Capucin » -> « kbsn »,
# « كابوسان » -> « kbsn ».
_AR_TO_LATIN = {
    "ا": "a", "ب": "b", "ت": "t", "ث": "t", "ج": "j", "ح": "h", "خ": "kh", "د": "d", "ذ": "d", "ر": "r",
    "ز": "z", "س": "s", "ش": "ch", "ص": "s", "ض": "d", "ط": "t", "ظ": "d", "ع": "", "غ": "gh", "ف": "f",
    "ق": "k", "ك": "k", "ل": "l", "م": "m", "ن": "n", "ه": "a", "و": "ou", "ي": "i",
}


def _spoken(word: str) -> str:
    """Mot arabe écrit en lettres latines, sans l'article : « الكابوسان » -> « kabousan »."""
    w = normalize(word)
    if w.startswith(("ال", "لل")) and len(w) > 4:
        w = w[2:]
    elif w.startswith(("بال", "وال", "فال", "مال")) and len(w) > 5:
        w = w[3:]
    return "".join(_AR_TO_LATIN.get(c, "") for c in w)


def _skeleton(word: str) -> str:
    w = normalize(word)
    if re.match(rf"[{ARABIC}]", w):
        w = _spoken(w)
    for a, b in (("sch", "x"), ("ch", "x"), ("sh", "x"), ("kh", "k"), ("gh", "g"), ("ph", "f"), ("qu", "k"), ("th", "t")):
        w = w.replace(a, b)
    w = re.sub(r"c(?=[eiy])", "s", w)
    w = w.translate(str.maketrans({"c": "k", "q": "k", "p": "b", "v": "f", "z": "s", "g": "j"}))
    w = re.sub(r"[aeiouyhw'0-9]", "", w)  # voyelles et lettres faibles
    return re.sub(r"(.)\1+", r"\1", w)  # lettres doublées


def _match_name(text: str, names: list[str]) -> str | None:
    """Nom cité dans la question : nom complet, ou un mot significatif proche (fautes tolérées),
    ou un mot en lettres arabes qui se prononce comme lui."""
    t = normalize(text)
    # Mots sans apostrophe : « l'ojja » doit donner « l » et « ojja », sinon l'ojja n'est pas reconnue.
    words = re.findall(r"[a-z0-9]+", t)
    arabic_skeletons = {_skeleton(w) for w in re.findall(rf"[{ARABIC}]{{3,}}", t)} - {""}
    best, best_score = None, 0.0
    for name in names:
        n = normalize(name)
        if n in t:
            score = 1.0 + len(n) / 100  # nom complet trouvé : le plus long l'emporte
        else:
            score = 0.0
            for token in re.findall(r"[a-z0-9]+", n):
                if len(token) < 4:
                    continue
                close = difflib.get_close_matches(token, words, n=1, cutoff=0.82)
                if close:
                    score = max(score, difflib.SequenceMatcher(None, token, close[0]).ratio() * 0.9)
                skeleton = _skeleton(token)
                if len(skeleton) >= 2 and arabic_skeletons:
                    if skeleton in arabic_skeletons and len(skeleton) >= 3:
                        score = max(score, 0.88)
                    elif skeleton in arabic_skeletons:
                        # deux consonnes seulement (« Sami » -> « sm ») : il faut aussi les mêmes voyelles,
                        # sinon « الأسوام » (les prix) serait pris pour Sami.
                        spoken = {_spoken(w) for w in re.findall(rf"[{ARABIC}]{{3,}}", t)}
                        if difflib.get_close_matches(token, list(spoken), n=1, cutoff=0.75):
                            score = max(score, 0.8)
                    elif len(skeleton) >= 4:
                        close = difflib.get_close_matches(skeleton, list(arabic_skeletons), n=1, cutoff=0.8)
                        if close:
                            score = max(score, 0.8)
        if score > best_score:
            best, best_score = name, score
    return best if best_score >= 0.74 else None


# ------------------------------------------------------------------ garde-fou : vocabulaire du café
# Un petit classifieur ne connaît pas tout ce qui est HORS de son domaine : « la météo de Sousse »
# ressemble pour lui à une question de ventes. Second garde-fou, simple : une question doit
# contenir au moins un mot du vocabulaire du café (ou un produit, un serveur, une période),
# sauf pour les salutations. Les racines (« vend », « client ») couvrent les variantes.
DOMAIN_ROOTS = [
    # français
    "vend", "vent", "chiffre", "recette", "encaiss", "commande", "client", "produit", "plat", "boisson",
    "article", "menu", "carte", "prix", "marge", "rentab", "perte", "perd", "serveur", "equipe", "personnel",
    "employe", "annul", "avis", "note", "etoile", "plainte", "reclamation", "commentaire", "satisf",
    "heure", "affluence", "monde", "plein", "calme", "charge", "pointe", "promo", "prevision", "prevoi",
    "prevu", "attend", "anormal", "probleme", "souci", "alerte", "baisse", "chute", "fraude", "propos",
    "suggere", "suggestion", "ensemble", "associ", "panier", "ticket", "couvert", "achat", "stock",
    "resultat", "bilan", "revenu", "top", "meilleur", "classement", "palmares", "vedette", "journee",
    "semaine", "mois", "week", "cafe", "restaurant", "caisse", "aide", "merci", "fonction",
    # derja (lettres latines)
    "bi3", "dakhl", "3bed", "serv", "ylaghi", "tetba3", "ya5ou", "rbe7", "yerb7", "na9s", "ta7", "mochkla",
    "tawa99", "wa9t", "m3abi", "nzid", "yechri", "jebna", "3malna", "rodh", "far7",
    "dkhal", "dakhal", "madkhoul", "bi3", "nbi3", "tba3", "n9es", "mochkel", "3lach", "3lech", "akther",
    "sel3a", "7aja", "menu", "7rafa", "zo7ma", "m3abbi", "khaddem", "yalghi", "tetwa9a3",
    # derja (lettres arabes, après normalize)
    "بيع", "بعت", "بعنا", "باع", "تباع", "مبيع", "دخل", "مدخول", "روسات", "كاسه", "قداش", "شحال",
    "جبنا", "عملنا", "كوموند", "حريف", "حرفاء", "عباد", "سلع", "حاجه", "حاجات", "منيو", "كارطه",
    "سوم", "اسوام", "ماراج", "تربح", "يربح", "نربح", "رابح", "خسار", "فلوس", "سرفور", "خدام", "يخدم",
    "خدم", "ساعات", "الذروه", "سلبي", "حرفا", "الارا", "يلغي", "يبطل", "فسخ", "الغاء", "ملغ", "راي", "اراء", "تقييم", "نجم", "شكاو", "فرحان",
    "مقلق", "توقع", "نحضر", "مشكل", "نقص", "طاح", "ضعيف", "غريب", "تنبيه", "ذروه", "وقتاش",
    "زحمه", "يتعبي", "معبي", "نزيد", "نقترح", "نعرض", "يشري", "يمشي مع", "قهوه", "كافي", "ننحي",
    "نبدل", "اكثر", "احسن",
    # anglais
    "sell", "sale", "revenue", "number", "order", "customer", "item", "waiter", "staff", "cancel",
    "review", "complain", "busy", "busiest", "forecast", "expected", "wrong", "problem", "goes well",
    "cross",
]


_DOMAIN = [normalize(r) for r in DOMAIN_ROOTS]

# Sujets sans rapport avec le café, même avec une période (« la météo demain ») : refusés.
OFF_TOPIC_ROOTS = [normalize(r) for r in [
    "meteo", "temperature", "pluie", "match", "football", "ta9s", "skhana",
    "طقس", "سخانه", "حراره", "شتاء", "مطر", "ماتش", "كوره", "دربي",
]]


def in_domain(text: str, has_entity: bool) -> bool:
    t = normalize(text)
    return has_entity or any(root in t for root in _DOMAIN)


def off_topic(text: str) -> bool:
    t = normalize(text)
    return any(re.search(_word_pattern(r), t) for r in OFF_TOPIC_ROOTS)


# ------------------------------------------------------------------ point d'entrée
def understand(question: str, today: str, products: list[str] | None = None, servers: list[str] | None = None) -> dict:
    """Intention + détails d'une question. `today` : date du jour du café (AAAA-MM-JJ)."""
    clean = normalize(question)
    probabilities = MODEL.predict_proba([clean])[0]
    ranked = sorted(zip(MODEL.classes_, probabilities), key=lambda x: -x[1])
    intent, confidence = ranked[0]

    product = _match_name(question, products or [])
    server = _match_name(question, servers or [])
    # Un produit précis cité dans une question de ventes ou de classement : question sur CE produit.
    if product and intent in {"sales", "top_products", "menu", "unknown"} or (product and confidence < 0.3 and intent in {"help", "out_of_scope"}):
        intent = "product"
    if server and (intent in {"sales", "top_products"} or confidence < MIN_CONFIDENCE or intent in {"help", "out_of_scope"}):
        intent = "staff"  # un serveur de l'équipe est cité : la question parle de lui
    reference = date.fromisoformat(today)
    period = extract_period(question, reference, future=(intent == "forecast"), strictly_past=(intent == "anomalies"))
    if intent == "sales" and period and period["start"] > today:
        intent = "forecast"  # « combien on vend après-demain » : c'est une prévision
    if (confidence < MIN_CONFIDENCE and intent not in {"product", "staff"}) or intent == "out_of_scope" or (off_topic(question) and not (product or server)):
        intent = "unknown"
    elif intent != "help" and not in_domain(question, bool(product or server or period)):
        intent = "unknown"  # aucun mot du café dans la question : hors sujet
    return {
        "intent": intent,
        "confidence": round(float(confidence), 3),
        "alternatives": [
            {"intent": str(i), "confidence": round(float(p), 3)} for i, p in ranked if str(i) != intent
        ][:2],
        "entities": {
            "period": period,
            "product": product,
            "server": server,
        },
    }
