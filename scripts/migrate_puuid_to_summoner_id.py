"""
Migration script: Push PUUID to summoners, replace with 52-bit MD5 hash summoner_id in participants.
"""

import sys
from pathlib import Path
import duckdb

REPO_ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = REPO_ROOT / "data"

sys.path.insert(0, str(REPO_ROOT / "server"))
from injestion_to_parquet import _update_manifest

def migrate():
    con = duckdb.connect()

    # 1. Migrate summoners.parquet
    summ_path = DATA_DIR / "summoners.parquet"
    if summ_path.exists():
        print(f"Migrating {summ_path}...")
        tmp_summ = DATA_DIR / "_summoners_migrated.parquet"
        summ_path_str = str(summ_path).replace("\\", "/")
        tmp_summ_str = str(tmp_summ).replace("\\", "/")

        con.execute(f"""
            COPY (
                SELECT
                    ('0x' || substring(md5(puuid), 1, 13))::BIGINT AS summoner_id,
                    puuid,
                    summoner_name,
                    tagline,
                    region,
                    updated_at
                FROM read_parquet('{summ_path_str}')
            ) TO '{tmp_summ_str}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)
        """)
        tmp_summ.replace(summ_path)
        print("Migrated summoners.parquet successfully.")

    # 2. Migrate participants
    part_dir = DATA_DIR / "participants"
    if part_dir.exists():
        patch_dirs = sorted(part_dir.glob("patch=*"))
        print(f"Found {len(patch_dirs)} participant patch partitions to migrate.")

        for p_dir in patch_dirs:
            parquet_files = sorted(p_dir.glob("*.parquet"))
            if not parquet_files:
                continue

            print(f"Migrating {p_dir.name} ({len(parquet_files)} files)...")
            in_glob = str(p_dir / "*.parquet").replace("\\", "/")
            tmp_out = p_dir / "_migrated.parquet"
            tmp_out_str = str(tmp_out).replace("\\", "/")

            con.execute(f"""
                COPY (
                    SELECT
                        match_id,
                        ('0x' || substring(md5(puuid), 1, 13))::BIGINT AS summoner_id,
                        patch,
                        game_date,
                        champ_id,
                        team_id,
                        win,
                        kills,
                        deaths,
                        assists,
                        pentakills,
                        total_damage_dealt,
                        magic_damage,
                        physical_damage,
                        true_damage_dealt,
                        total_damage_taken,
                        damage_self_mitigated,
                        damage_to_objectives,
                        gold_earned,
                        total_heal,
                        time_cc_others,
                        items,
                        augments
                    FROM read_parquet('{in_glob}', hive_partitioning = false)
                    ORDER BY champ_id, game_date, match_id
                ) TO '{tmp_out_str}' (FORMAT parquet, COMPRESSION zstd, ROW_GROUP_SIZE 100000)
            """)

            for fp in parquet_files:
                if fp.name != "_migrated.parquet":
                    fp.unlink()
            tmp_out.replace(p_dir / "data.parquet")

    con.close()

    # 3. Update manifest.json
    print("Updating manifest.json...")
    _update_manifest(REPO_ROOT)
    print("Migration completed successfully!")

if __name__ == "__main__":
    migrate()
