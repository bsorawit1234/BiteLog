import { spawn } from "node:child_process";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const server = spawn(
  process.execPath,
  [require.resolve("next/dist/bin/next"), "dev", "--hostname", "127.0.0.1"],
  {
    cwd: new URL("../", import.meta.url),
    env: { ...process.env, BITELOG_LOCAL_LIVE_PROOF: "1" },
    stdio: "inherit",
  },
);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, () => server.kill(signal));
}
server.once("exit", (code) => {
  process.exitCode = code ?? 1;
});
