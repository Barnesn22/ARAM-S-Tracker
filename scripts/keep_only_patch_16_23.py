"""
Clean up all match and participant data for patches other than 16.23,
prune summoners.parquet to only summoners active in 16.23,
and update manifest.json.
"""

import shutil
import sys
from pathlib import Path
import duckdb

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"

sys.path.insert(0, str(REPO_ROOT / "server"))
from injestion_to_parquet import _update_manifest

TARGET_PATCH = "16.23"
TARGET_DIR_NAME = f"patch={TARGET_PATCH}"

def cleanup():
    con = duckdb.connect()

    # 1. Clean matches directories
    matches_dir = DATA_DIR / "matches"
    deleted_matches = 0
    if matches_dir.exists():
        for p in matches_dir.iterdir():
            if p.is_dir() and p.name != TARGET_DIR_NAME:
                print(f"Deleting matches partition: {p.name}")
                shutil.rmtree(p)
                deleted_matches += 1

    # 2. Clean participants directories
    participants_dir = DATA_DIR / "participants"
    deleted_parts = 0
    if participants_dir.exists():
        for p in participants_dir.iterdir():
            if p.is_dir() and p.name != TARGET_DIR_NAME:
                print(f"Deleting participants partition: {p.name}")
                shutil.rmtree(p)
                deleted_parts += 1

    print(f"Deleted {deleted_matches} matches partitions and {deleted_parts} participants partitions.")

    # 3. Prune summoners.parquet to only summoners present in patch 16.23
    summ_path = DATA_DIR / "summoners.parquet"
    target_part_glob = str(participants_dir / TARGET_DIR_NAME / "*.parquet").replace("\\", "/")
    tmp_summ = DATA_DIR / "_summoners_pruned.parquet"
    summ_str = str(summ_path).replace("\\", "/")
    tmp_summ_str = str(tmp_summ).replace("\\", "/")

    if summ_path.exists():
        print("Pruning summoners.parquet to only patch 16.23 summoners...")
        con.execute(f"""
            COPY (
                SELECT s.*
                FROM read_parquet('{summ_str}') s
                WHERE s.summoner_id IN (
                    SELECT DISTINCT summoner_id
                    FROM read_parquet('{target_part_glob}')
                )
                ORDER BY s.updated_at
            ) TO '{tmp_summ_str}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)
        """)
        tmp_summ.replace(summ_path)

        before_count = con.execute(f"SELECT count(*) FROM read_parquet('{summ_str}')").fetchone()[0]
        print(f"summoners.parquet now has {before_count} summoners.")

    con.close()

    # 4. Regenerate manifest.json
    print("Updating manifest.json...")
    _update_manifest(REPO_ROOT)
    print("Cleanup completed successfully!")

if __name__ == "__main__":
    cleanup()
