"""
Fetch profileIconId and summonerLevel from the local League Client (LCU) API
for each profile in data/summoners.parquet and add them as columns.

Endpoint:
    https://127.0.0.1:{port}/lol-summoner/v2/summoners/puuid/{puuid}
"""

import argparse
import base64
import json
import re
import ssl
import subprocess
import sys
import time
import urllib.error
import urllib.request
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path

import duckdb

REPO_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_PARQUET = REPO_ROOT / "data" / "summoners.parquet"


def get_lcu_credentials() -> tuple[str, str]:
    """Extract LCU --app-port and --remoting-auth-token from LeagueClientUx.exe."""
    cmd = [
        "powershell",
        "-NoProfile",
        "-Command",
        "Get-CimInstance Win32_Process | Where-Object { $_.Name -eq 'LeagueClientUx.exe' } | Select-Object -ExpandProperty CommandLine",
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    stdout = result.stdout.strip()
    if result.returncode != 0 or not stdout:
        raise RuntimeError("League client (LeagueClientUx.exe) is not running.")

    port_match = re.search(r"--app-port=(\d+)", stdout)
    token_match = re.search(r"--remoting-auth-token=([\w-]+)", stdout)
    if not port_match or not token_match:
        raise RuntimeError("Could not extract LCU port/token from LeagueClientUx.exe.")

    return port_match.group(1), token_match.group(1)


def make_ssl_context() -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    ctx.check_hostname = False
    ctx.verify_mode = ssl.CERT_NONE
    return ctx


def fetch_summoner_profile(
    puuid: str,
    port: str,
    auth_header: str,
    ssl_ctx: ssl.SSLContext,
    timeout: float = 5.0,
) -> tuple[str, int | None, int | None]:
    """Fetch profileIconId and summonerLevel for a single PUUID."""
    url = f"https://127.0.0.1:{port}/lol-summoner/v2/summoners/puuid/{puuid}"
    req = urllib.request.Request(
        url,
        headers={
            "Authorization": auth_header,
            "Accept": "application/json",
        },
    )
    try:
        with urllib.request.urlopen(req, context=ssl_ctx, timeout=timeout) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            icon_id = data.get("profileIconId")
            level = data.get("summonerLevel")
            return puuid, icon_id, level
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return puuid, None, None
        return puuid, None, None
    except Exception:
        return puuid, None, None


def save_parquet(con: duckdb.DuckDBPyConnection, parquet_path: Path, results: dict[str, tuple[int | None, int | None]]) -> None:
    """Merge fetched results into summoners.parquet atomically."""
    parquet_str = str(parquet_path).replace("\\", "/")
    tmp_path = parquet_path.with_name(f"_{parquet_path.stem}_updated.parquet")
    tmp_str = str(tmp_path).replace("\\", "/")

    con.execute("CREATE OR REPLACE TEMP TABLE _updates (puuid VARCHAR, profileIconId INTEGER, summonerLevel INTEGER)")
    if results:
        rows = [(puuid, vals[0], vals[1]) for puuid, vals in results.items()]
        con.executemany("INSERT INTO _updates VALUES (?, ?, ?)", rows)

    existing_cols = [
        row[0]
        for row in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{parquet_str}')").fetchall()
    ]
    has_icon = "profileIconId" in existing_cols
    has_level = "summonerLevel" in existing_cols

    base_cols = [c for c in existing_cols if c not in ("profileIconId", "summonerLevel")]
    select_parts = [f"s.{c}" for c in base_cols]

    if has_icon:
        select_parts.append("COALESCE(u.profileIconId, s.profileIconId) AS profileIconId")
    else:
        select_parts.append("u.profileIconId AS profileIconId")

    if has_level:
        select_parts.append("COALESCE(u.summonerLevel, s.summonerLevel) AS summonerLevel")
    else:
        select_parts.append("u.summonerLevel AS summonerLevel")

    select_clause = ",\n                ".join(select_parts)

    con.execute(f"""
        COPY (
            SELECT
                {select_clause}
            FROM read_parquet('{parquet_str}') s
            LEFT JOIN _updates u ON s.puuid = u.puuid
        ) TO '{tmp_str}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)
    """)
    tmp_path.replace(parquet_path)


def main() -> None:
    parser = argparse.ArgumentParser(description="Fetch profileIconId and summonerLevel from LCU for summoners.parquet.")
    parser.add_argument("--parquet", type=Path, default=DEFAULT_PARQUET, help="Path to summoners.parquet")
    parser.add_argument("--port", type=str, default=None, help="LCU port (auto-detected if omitted)")
    parser.add_argument("--token", type=str, default=None, help="LCU auth token (auto-detected if omitted)")
    parser.add_argument("--workers", type=int, default=16, help="Number of concurrent worker threads")
    parser.add_argument("--limit", type=int, default=0, help="Max profiles to fetch (0 = all)")
    parser.add_argument("--checkpoint-every", type=int, default=5000, help="Save progress every N profiles")
    parser.add_argument("--refetch-all", action="store_true", help="Refetch even if profileIconId is already populated")
    args = parser.parse_args()

    if not args.parquet.exists():
        print(f"Error: {args.parquet} not found.", file=sys.stderr)
        sys.exit(1)

    if args.port and args.token:
        port, token = args.port, args.token
    else:
        port, token = get_lcu_credentials()

    print(f"Connected to LCU on port {port}.")
    auth_bytes = f"riot:{token}".encode("utf-8")
    auth_header = "Basic " + base64.b64encode(auth_bytes).decode("ascii")
    ssl_ctx = make_ssl_context()

    con = duckdb.connect()
    parquet_str = str(args.parquet).replace("\\", "/")
    existing_cols = [
        row[0]
        for row in con.execute(f"DESCRIBE SELECT * FROM read_parquet('{parquet_str}')").fetchall()
    ]

    if "profileIconId" in existing_cols and not args.refetch_all:
        query = f"SELECT puuid FROM read_parquet('{parquet_str}') WHERE puuid IS NOT NULL AND profileIconId IS NULL"
    else:
        query = f"SELECT puuid FROM read_parquet('{parquet_str}') WHERE puuid IS NOT NULL"

    if args.limit > 0:
        query += f" LIMIT {args.limit}"

    puuids = [row[0] for row in con.execute(query).fetchall()]
    total = len(puuids)
    print(f"Found {total} profiles to fetch.")
    if total == 0:
        con.close()
        return

    results: dict[str, tuple[int | None, int | None]] = {}
    completed = 0
    succeeded = 0
    start_time = time.time()

    with ThreadPoolExecutor(max_workers=args.workers) as executor:
        futures = {
            executor.submit(fetch_summoner_profile, puuid, port, auth_header, ssl_ctx): puuid
            for puuid in puuids
        }
        for future in as_completed(futures):
            puuid, icon_id, level = future.result()
            completed += 1
            if icon_id is not None or level is not None:
                results[puuid] = (icon_id, level)
                succeeded += 1

            if completed % 1000 == 0 or completed == total:
                elapsed = time.time() - start_time
                rate = completed / elapsed if elapsed > 0 else 0
                print(f"Progress: {completed}/{total} ({succeeded} succeeded, {rate:.1f} req/s)")

            if args.checkpoint_every > 0 and completed % args.checkpoint_every == 0 and results:
                print(f"Checkpointing {len(results)} updated rows to {args.parquet}...")
                save_parquet(con, args.parquet, results)
                results.clear()

    if results or "profileIconId" not in existing_cols or "summonerLevel" not in existing_cols:
        print(f"Saving final {len(results)} updated rows to {args.parquet}...")
        save_parquet(con, args.parquet, results)

    con.close()
    print("Done.")


if __name__ == "__main__":
    main()
