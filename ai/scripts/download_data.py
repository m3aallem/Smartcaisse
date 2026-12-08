"""Télécharge les données publiques utilisées pour entraîner et tester les modèles.

Usage :  python scripts/download_data.py
Les fichiers vont dans data/raw/ (ignoré par Git : on ne redistribue pas les données).
"""
import io
import json
import time
import urllib.error
import urllib.request
import zipfile
from pathlib import Path

RAW = Path(__file__).resolve().parents[1] / "data" / "raw"

# Maven Analytics "Coffee Shop Sales" : 3 cafés à New York, janvier à juin 2023.
COFFEE_URL = "https://maven-datasets.s3.amazonaws.com/Coffee+Shop+Sales/Coffee+Shop+Sales.zip"

# Open-Meteo : météo historique gratuite (usage non commercial). New York pour le dataset.
WEATHER_URL = (
    "https://archive-api.open-meteo.com/v1/archive?latitude=40.75&longitude=-73.95"
    "&start_date=2023-01-01&end_date=2023-06-30"
    "&daily=temperature_2m_max,precipitation_sum&timezone=America%2FNew_York"
)


def download(url: str, attempts: int = 4) -> bytes:
    """Télécharge une URL, en réessayant en cas d'erreur réseau passagère (5 s, 10 s, 20 s)."""
    for attempt in range(1, attempts + 1):
        try:
            with urllib.request.urlopen(url, timeout=120) as response:
                return response.read()
        except (urllib.error.URLError, ConnectionError) as error:
            if attempt == attempts:
                raise
            wait = 5 * 2 ** (attempt - 1)
            print(f"  échec ({error}), nouvel essai dans {wait} s...")
            time.sleep(wait)


def main() -> None:
    RAW.mkdir(parents=True, exist_ok=True)

    print("Téléchargement des ventes du coffee shop...")
    archive = zipfile.ZipFile(io.BytesIO(download(COFFEE_URL)))
    (RAW / "coffee_shop_sales.xlsx").write_bytes(archive.read("Coffee Shop Sales.xlsx"))

    print("Téléchargement de la météo historique de New York...")
    weather = json.loads(download(WEATHER_URL))
    (RAW / "weather_new_york_2023.json").write_text(json.dumps(weather["daily"]))

    print(f"OK : fichiers enregistrés dans {RAW}")


if __name__ == "__main__":
    main()
