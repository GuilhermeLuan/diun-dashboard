// Creates the tables and the deploy-seeded account (AD-005), then serves the app.
import { spawnSync } from "node:child_process";

const run = (args) => spawnSync("npx", args, { stdio: "inherit" }).status ?? 1;
const seeded = run(["tsx", "src/server/boot.ts"]);
if (seeded !== 0) process.exit(seeded);
process.exit(run(["next", "start", "-p", process.env.PORT ?? "3000"]));
