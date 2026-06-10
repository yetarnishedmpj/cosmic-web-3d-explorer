from __future__ import annotations

import argparse
import hashlib
import json
from collections import Counter
from datetime import datetime, timezone
from io import StringIO
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from scipy.spatial import cKDTree

SPEED_OF_LIGHT_KM_S = 299792.458
DEFAULT_RELEASE = "dr19"
DEFAULT_OUTPUT = Path("public/data/sdss-galaxies.json")


def build_query(min_redshift: float, max_redshift: float, sample_threshold: int) -> str:
    return f"""
SELECT
  ra,
  dec,
  z,
  modelMag_r
FROM SpecPhoto
WHERE class = 'GALAXY'
  AND zWarning = 0
  AND modelMag_r > -9999
  AND z BETWEEN {min_redshift:.5f} AND {max_redshift:.5f}
  AND (htmid * 37 & 0x000000000000FFFF) < {sample_threshold}
""".strip()


def fetch_table(endpoint: str, query: str, timeout: int) -> pd.DataFrame:
    cache_dir = Path(".cache")
    cache_dir.mkdir(exist_ok=True)
    
    query_hash = hashlib.md5(query.encode("utf-8")).hexdigest()
    cache_file = cache_dir / f"sdss_{query_hash}.csv"
    
    if cache_file.exists():
        print(f"Loading cached response from {cache_file}")
        frame = pd.read_csv(cache_file, comment="#")
    else:
        print("Fetching data from SDSS endpoint...")
        response = requests.get(endpoint, params={"cmd": query, "format": "csv"}, timeout=timeout)
        response.raise_for_status()
        
        with cache_file.open("w", encoding="utf-8") as f:
            f.write(response.text)
            
        buffer = StringIO(response.text)
        frame = pd.read_csv(buffer, comment="#")

    required_columns = {"ra", "dec", "z", "modelMag_r"}
    if not required_columns.issubset(frame.columns):
        raise RuntimeError(f"Unexpected SDSS response. Columns were {list(frame.columns)}")

    return frame.dropna(subset=list(required_columns)).reset_index(drop=True)


def build_distance_lookup(
    max_redshift: float,
    steps: int = 8192,
    h0: float = 70.0,
    omega_m: float = 0.3,
    omega_lambda: float = 0.7,
) -> tuple[np.ndarray, np.ndarray]:
    z_grid = np.linspace(0.0, max_redshift, steps)
    e_z = np.sqrt(omega_m * np.power(1.0 + z_grid, 3) + omega_lambda)
    integrand = 1.0 / e_z
    dz = z_grid[1] - z_grid[0]

    cumulative = np.concatenate(
        ([0.0], np.cumsum((integrand[:-1] + integrand[1:]) * 0.5 * dz))
    )
    distance_mpc = (SPEED_OF_LIGHT_KM_S / h0) * cumulative
    return z_grid, distance_mpc


def redshift_to_comoving_distance(z_values: np.ndarray, lookup: tuple[np.ndarray, np.ndarray]) -> np.ndarray:
    z_grid, distance_grid = lookup
    return np.interp(z_values, z_grid, distance_grid)


def compute_density_scores(points: np.ndarray, voxel_size_mpc: float) -> np.ndarray:
    tree = cKDTree(points)
    # Using 1.5 * voxel_size_mpc to approximate the previous 3x3x3 voxel neighborhood
    counts = tree.query_ball_point(points, r=voxel_size_mpc * 1.5, return_length=True)

    density = np.array(counts, dtype=np.float32)
    density = np.log1p(density)

    density_min = density.min()
    density_max = density.max()
    if density_max > density_min:
        density = (density - density_min) / (density_max - density_min)
    else:
        density.fill(0.5)

    return density


def export_dataset(
    frame: pd.DataFrame,
    output_path: Path,
    query: str,
    release: str,
    voxel_size_mpc: float,
    queried_count: int,
    sample_threshold: int,
    requested_max_points: int,
) -> None:
    lookup = build_distance_lookup(float(frame["z"].max()) + 0.02)
    ra_radians = np.deg2rad(frame["ra"].to_numpy(dtype=float))
    dec_radians = np.deg2rad(frame["dec"].to_numpy(dtype=float))
    redshift = frame["z"].to_numpy(dtype=float)
    magnitude = frame["modelMag_r"].to_numpy(dtype=float)
    distance = redshift_to_comoving_distance(redshift, lookup)

    cos_dec = np.cos(dec_radians)
    x = distance * cos_dec * np.cos(ra_radians)
    y = distance * np.sin(dec_radians)
    z = distance * cos_dec * np.sin(ra_radians)

    centered = np.column_stack((x, y, z)).astype(np.float32)
    centroid = centered.mean(axis=0)
    centered -= centroid

    density = compute_density_scores(centered, voxel_size_mpc)

    payload = {
        "meta": {
            "source": f"SDSS {release.upper()} SkyServerWS SearchTools SqlSearch",
            "release": release.upper(),
            "generatedAt": datetime.now(timezone.utc).isoformat(),
            "query": query,
            "count": int(len(frame)),
            "queriedCount": int(queried_count),
            "sampleThreshold": int(sample_threshold),
            "requestedMaxPoints": int(requested_max_points),
            "distanceRangeMpc": [round(float(distance.min()), 3), round(float(distance.max()), 3)],
            "redshiftRange": [round(float(redshift.min()), 5), round(float(redshift.max()), 5)],
            "magnitudeRange": [round(float(magnitude.min()), 3), round(float(magnitude.max()), 3)],
            "densityRange": [round(float(density.min()), 3), round(float(density.max()), 3)],
            "raRange": [round(float(frame["ra"].min()), 3), round(float(frame["ra"].max()), 3)],
            "decRange": [round(float(frame["dec"].min()), 3), round(float(frame["dec"].max()), 3)],
            "centroidMpc": [round(float(value), 3) for value in centroid],
            "maxRadiusMpc": round(float(np.linalg.norm(centered, axis=1).max()), 3),
            "voxelSizeMpc": voxel_size_mpc,
            "samplingMethod": "Deterministic SDSS htmid subset with optional fixed-seed row cap",
            "description": "Points are [x, y, z, redshift, rBandMagnitude, normalizedLocalDensity, raDeg, decDeg, comovingDistanceMpc]",
        },
        "points": np.round(
            np.column_stack((centered, redshift, magnitude, density, frame["ra"], frame["dec"], distance)),
            4,
        ).tolist(),
    }

    output_path.parent.mkdir(parents=True, exist_ok=True)
    with output_path.open("w", encoding="utf-8") as file:
        json.dump(payload, file, separators=(",", ":"))


def parse_args() -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Fetch a manageable SDSS galaxy sample and convert it into browser-ready 3D coordinates."
    )
    parser.add_argument("--release", default=DEFAULT_RELEASE, help="SDSS data release slug such as dr19.")
    parser.add_argument("--min-redshift", type=float, default=0.02, help="Minimum galaxy redshift to include.")
    parser.add_argument("--max-redshift", type=float, default=0.25, help="Maximum galaxy redshift to include.")
    parser.add_argument(
        "--sample-threshold",
        type=int,
        default=14000,
        help="Sampling threshold for the SDSS htmid-based pseudo-random subset.",
    )
    parser.add_argument(
        "--max-points",
        type=int,
        default=150000,
        help="Maximum number of rows to keep after sampling.",
    )
    parser.add_argument(
        "--voxel-size-mpc",
        type=float,
        default=22.0,
        help="Voxel size used to estimate local point density in comoving megaparsecs.",
    )
    parser.add_argument("--timeout", type=int, default=120, help="HTTP timeout in seconds.")
    parser.add_argument(
        "--output",
        type=Path,
        default=DEFAULT_OUTPUT,
        help="Path to the generated JSON dataset.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    endpoint = f"https://skyserver.sdss.org/{args.release}/SkyServerWS/SearchTools/SqlSearch"
    query = build_query(args.min_redshift, args.max_redshift, args.sample_threshold)

    frame = fetch_table(endpoint, query, args.timeout)

    if frame.empty:
        raise RuntimeError("The SDSS query returned no galaxy rows.")

    queried_count = len(frame)

    if len(frame) > args.max_points:
        frame = frame.sample(n=args.max_points, random_state=42).reset_index(drop=True)

    export_dataset(
        frame,
        args.output,
        query,
        args.release,
        args.voxel_size_mpc,
        queried_count,
        args.sample_threshold,
        args.max_points,
    )

    print(f"Wrote {len(frame):,} galaxies to {args.output}")
    print(f"Matched rows before optional cap: {queried_count:,}")
    print(f"Redshift span: {frame['z'].min():.4f} - {frame['z'].max():.4f}")
    print(
        f"Sky span: RA {frame['ra'].min():.1f} - {frame['ra'].max():.1f}, "
        f"Dec {frame['dec'].min():.1f} - {frame['dec'].max():.1f}"
    )


if __name__ == "__main__":
    main()
