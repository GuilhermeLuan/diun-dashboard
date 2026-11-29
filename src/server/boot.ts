import { createAuth } from "@/lib/auth";
import { openDb } from "@/lib/db";
import { seedAdmin } from "./seed";

openDb();
seedAdmin(createAuth())
  .then((n) => console.log(n ? "admin account created" : "admin account already present"))
  .catch((e: Error) => {
    console.error(e.message);
    process.exit(1);
  });
