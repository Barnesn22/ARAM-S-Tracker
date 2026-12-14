import { DuckDBInstance } from "@duckdb/node-api";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve("data");
const db = await DuckDBInstance.create(":memory:");
const conn = await db.connect();

async function run(sql) {
  const result = await conn.runAndReadAll(sql);
  return result.getRowObjectsJson();
}

const badMatches = await run(`
  SELECT match_id
  FROM read_parquet('${root.replaceAll("\\", "/")}/matches/*/*.parquet',
                    hive_partitioning = false)
  WHERE game_mode <> 2400
`);

const orphanedParticipantMatches = [
  "NA1_5691485086",
  "NA1_5689638304",
  "NA1_5689686775",
  "NA1_5690120320",
  "NA1_5690149331",
  "NA1_5690175532",
  "NA1_5690205649",
  "NA1_5690648380",
  "NA1_5690676236",
  "NA1_5690725764",
  "NA1_5690740496",
  "NA1_5690763691",
];

const ids = badMatches.map(row => `'${String(row.match_id).replaceAll("'", "''")}'`);
if (ids.length === 0) {
  console.log("No non-ARAM Mayhem matches found.");
  process.exit(0);
}

const idList = ids.join(", ");

for (const table of ["matches", "participants"]) {
  const dir = path.join(root, table);
  for (const patchDir of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!patchDir.isDirectory()) continue;

    const file = path.join(dir, patchDir.name, "data.parquet");
    if (!fs.existsSync(file)) continue;

    const escapedFile = file.replaceAll("\\", "/").replaceAll("'", "''");
    const temp = `${escapedFile}.filtered`;

    const where = table === "matches"
      ? "game_mode = 2400"
      : `match_id NOT IN (${idList}) AND match_id NOT IN (${orphanedParticipantMatches
          .map(id => `'${id}'`)
          .join(", ")})`;

    await conn.run(`
      COPY (
        SELECT * FROM read_parquet('${escapedFile}')
        WHERE ${where}
      ) TO '${temp}' (FORMAT PARQUET)
    `);

    fs.renameSync(temp, file);
  }
}

console.log(`Removed ${badMatches.length} non-ARAM Mayhem matches.`);
console.log("Regenerate data/manifest.json before publishing this dataset.");
