import { test as setup } from "@playwright/test";
import { signIn } from "./helpers";

// one sign-in for every signed-in spec: Better Auth allows 3 sign-in attempts per 10 s
setup("sign in", async ({ page }) => {
  await signIn(page);
  await page.context().storageState({ path: "test-results/.auth.json" });
});
