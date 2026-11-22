"""Thrombin generation measures (paper Fig 1, spec section 6).

The same function is applied to model output and to the published lab curves.

| Measure | Definition |
|---|---|
| lag time | first time thrombin reaches 10 nM (linear interpolation) |
| time to peak | sample time of maximum thrombin; undefined if the curve is still rising at the end of the window or never rises above 0.1 nM |
| peak thrombin | maximum thrombin |
| ETP | area under the thrombin curve over the window (trapezoid rule) |

ETP stands for endogenous thrombin potential: the total amount of thrombin
activity over the assay. The window defaults to the whole lab assay, 0 to
3600 s. With that window, this implementation reproduces the authors'
experimental columns in Figs 3 and 7 (see DECISIONS D15).
"""

from __future__ import annotations

from dataclasses import asdict, dataclass

import numpy as np

LAG_THRESHOLD_NM = 10.0
ASSAY_WINDOW_S = 3600.0
# Below this peak there is no thrombin curve to speak of, so time to peak is
# left undefined rather than reporting the time of numerical noise.
NO_THROMBIN_NM = 0.1


@dataclass(frozen=True)
class Measures:
    lag_time: float | None      # s
    time_to_peak: float | None  # s
    peak: float                 # nM
    etp: float                  # nM * s

    def to_dict(self) -> dict:
        return asdict(self)


def compute(t, thrombin, window: float = ASSAY_WINDOW_S) -> Measures:
    t = np.asarray(t, dtype=float)
    c = np.asarray(thrombin, dtype=float)
    keep = t <= window + 1e-9
    t, c = t[keep], c[keep]
    i_max = int(np.argmax(c))
    peak = float(c[i_max])
    return Measures(
        lag_time=lag_time(t, c),
        time_to_peak=float(t[i_max]) if peak >= NO_THROMBIN_NM and i_max < len(t) - 1 else None,
        peak=peak,
        etp=float(np.trapezoid(c, t)),
    )


def lag_time(t, c, threshold: float = LAG_THRESHOLD_NM) -> float | None:
    above = np.flatnonzero(c >= threshold)
    if above.size == 0:
        return None
    i = int(above[0])
    if i == 0:
        return float(t[0])
    t0, t1, c0, c1 = t[i - 1], t[i], c[i - 1], c[i]
    return float(t0 + (threshold - c0) * (t1 - t0) / (c1 - c0))


def relative(value: float | None, reference: float | None) -> float | None:
    """Percent of the normal-plasma value, as in paper Figs 3 and 7."""
    if value is None or reference is None or reference == 0:
        return None
    return 100.0 * value / reference
