"""Test anti-fuite : les variables d'une coupure ne doivent dépendre que du passé."""
import numpy as np
import pandas as pd

from smartcaisse_ai.calendar import calendar_features
from smartcaisse_ai.forecast import BASE_FEATURES, build_rows


def test_aucune_fuite_du_futur():
    dates = pd.date_range("2026-01-01", periods=80, freq="D")
    rng = np.random.default_rng(0)
    values = rng.uniform(100, 200, size=(80, 2))
    calendar = calendar_features(dates.min(), dates.max(), country="TN")
    cutoff = 60

    before = build_rows(dates, values, cutoff, None, calendar)
    altered = values.copy()
    altered[cutoff + 1 :] *= 10  # on modifie tout le futur
    after = build_rows(dates, altered, cutoff, None, calendar)

    # Les variables sont identiques : seul le réel (y) a changé.
    pd.testing.assert_frame_equal(before[BASE_FEATURES], after[BASE_FEATURES])
    assert not np.allclose(before["y"], after["y"])
