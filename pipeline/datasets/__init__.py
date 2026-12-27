"""Dataset runners: one module per dataset, each with run(ctx) -> result dict (see base.py).

refresh.py loops over pipeline/sources.yaml and calls the runner registered here for each source id.
To add a dataset: write pipeline/datasets/<name>.py with a run(ctx) function and a docstring naming its
source, schedule and output file, add its entry to pipeline/sources.yaml, then add one line below.
"""
from __future__ import annotations

from typing import Any, Callable

from . import acs, broadband, build_prices, closed_sales, decennial, flood, parcels, permits, population, population_region, sales, slope, soils, zillow
from .base import Context

REGISTRY: dict[str, Callable[[Context], dict[str, Any]]] = {
    "county_verified_sales": sales.run,
    "fema_nfhl": flood.run,
    "vgin_parcels": parcels.run,
    "usgs_3dep": slope.run,
    "usda_soils": soils.run,
    "zillow_zhvi_county": zillow.run_county,
    "zillow_zhvi_zip": zillow.run_zip,
    "zillow_zhvi_metro": zillow.run_metro,
    "redfin_market_tracker": closed_sales.run,
    "acs5": acs.run,
    "decennial": decennial.run,
    "census_bps": permits.run,
    "census_price_uc": build_prices.run,
    "acs5_broadband": broadband.run,
    "census_popest": population_region.run,
    "cooper_population_estimates": population.run,
    "cooper_population_projections": population.run,
}

__all__ = ["REGISTRY", "Context"]
