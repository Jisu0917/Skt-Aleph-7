import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
const port = 33266;
process.env.STUDY_TEST_URL = "http://127.0.0.1:" + port;
const server = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "-H",
    "127.0.0.1",
    "-p",
    String(port),
  ],
  {
    windowsHide: true,
    stdio: "inherit",
    env: {
      ...process.env,
      SUPABASE_URL: " ",
      SUPABASE_PUBLISHABLE_KEY: " ",
      STUDY_DATA_DIR: ".local/test-" + randomUUID(),
      NEXT_TELEMETRY_DISABLED: "1",
    },
  },
);
try {
  for (let i = 0; i < 40; i++) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    if (server.exitCode !== null) throw Error("Test server stopped");
    try {
      if ((await fetch(process.env.STUDY_TEST_URL)).ok) break;
    } catch {}
  }
  await import("./ui.mjs");
} finally {
  server.kill();
}
