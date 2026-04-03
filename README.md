# The Cosmic Web 3D Data Explorer

This project turns real Sloan Digital Sky Survey galaxy observations into a browser-based 3D point cloud that you can orbit around or fly through.

## Stack

- Python + `pandas` + `numpy` for SDSS data download and preprocessing
- Three.js + Vite for the interactive point-cloud explorer
- Real SDSS spectroscopic galaxy rows from the SkyServer SQL API

## Quick Start

```bash
npm install
npm run fetch:data
npm run dev
```

`npm run fetch:data` now generates the larger default catalog, capped at about `150,000` galaxies for a denser cosmic-web view. Open the local Vite URL in your browser. The app reads `public/data/sdss-galaxies.json`.

## Regenerate The Dataset

```bash
python scripts/fetch_sdss_cosmic_web.py --max-points 150000 --sample-threshold 14000
```

Useful options:

- `--release dr19` selects the SDSS data release endpoint.
- `--min-redshift 0.02 --max-redshift 0.25` changes the depth of the cosmic volume.
- `--voxel-size-mpc 22` changes the density estimator used for coloring.
- `npm run fetch:data:lite` regenerates the lighter 60k-point catalog if you want faster filtering on weaker hardware.
- `npm run fetch:data:expanded` pushes the catalog even further when you want a heavier search space.

## Notes

- The exported coordinates are comoving distances in megaparsecs using a flat Lambda-CDM approximation with `H0=70`, `OmegaM=0.3`, and `OmegaLambda=0.7`.
- The viewer colors galaxies by local voxel density, redshift, or apparent `r`-band magnitude.
- SDSS is not a full-sky survey, so the visible 3D geometry reflects the real survey footprint as well as the underlying structure.
