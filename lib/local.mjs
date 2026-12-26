import { readFile, mkdir } from "node:fs/promises";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";
export async function migrate(db) {
  for (const file of ["001_study.sql", "002_first_week.sql"]) {
    await db.exec(
      await readFile(
        path.join(process.cwd(), "tests/legacy", file),
        "utf8",
      ),
    );
  }
}
export async function openLocal() {
  const dir = path.resolve(process.env.STUDY_DATA_DIR || ".local/db");
  await mkdir(dir, { recursive: true });
  const db = new PGlite(dir);
  await migrate(db);
  return db;
}
export async function rpc(db, op = "read", data = {}) {
  const result = await db.query(
    "select public.study6_diary($1,$2::jsonb) as diary",
    [op, JSON.stringify(data)],
  );
  return result.rows[0].diary;
}
