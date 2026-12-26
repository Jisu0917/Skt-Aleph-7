import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const result = spawnSync(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "build", "--webpack"],
  {
    stdio: "inherit",
    env: { ...process.env, STUDY_PAGES: "1", NEXT_TELEMETRY_DISABLED: "1" },
  },
);
if (result.status !== 0) process.exit(result.status ?? 1);
const html = readFileSync("out/index.html", "utf8");
if (!html.includes("/Skt-Aleph-7/_next/")) throw Error("Missing project path");
writeFileSync("out/.nojekyll", "");
