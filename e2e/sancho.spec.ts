import { type Page, expect, test } from "@playwright/test";

const onPhone = (page: Page) => (page.viewportSize()?.width ?? 0) < 900;

/** Fails a journey on any script error or anything the security policy blocks, whatever else looked fine. */
const problems = new WeakMap<Page, string[]>();
test.beforeEach(async ({ page }) => {
  const found: string[] = [];
  problems.set(page, found);
  page.on("pageerror", (e) => found.push(e.message));
  page.on("console", (m) => m.type() === "error" && /Content Security Policy|Uncaught|React/.test(m.text()) && found.push(m.text()));
  await page.route(/images\.unsplash\.com|images\.pexels\.com/, (r) => r.abort()); // photos aren't under test, and nor is Unsplash
});
test.afterEach(({ page }) => expect(problems.get(page)).toEqual([]));

async function planTrip(page: Page) {
  await page.goto("/");
  await page.getByLabel("Describe your trip").fill("10 days in Portugal for two, must see Pena Palace");
  await page.getByRole("button", { name: "Plan it" }).click();
  await expect(page.getByRole("heading", { name: "Lisbon to Porto by train", level: 1 })).toBeVisible();
  await expect(page).toHaveURL(/\?trip=[0-9a-f-]{36}$/);
}

const section = (page: Page, name: string) => page.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name });
const openBook = (page: Page) =>
  onPhone(page) ? page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Book" }).click() : section(page, "Book").click();

test("from a vague wish to a finished booking list", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Describe your trip").fill("Somewhere warm in Portugal");
  await page.getByRole("button", { name: "Plan it" }).click();

  const card = page.getByRole("region", { name: "A few quick questions" });
  await card.getByRole("button", { name: "Couple" }).click();
  await card.getByLabel("Anything you've set your heart on?").fill("Pena Palace");
  await card.getByRole("button", { name: "Build my trip" }).click();
  await expect(page.getByRole("heading", { name: "Portugal is coming together" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Lisbon to Porto by train", level: 1 })).toBeVisible();
  await expect(page.getByText("Selling fast")).toHaveCount(0);

  await openBook(page);
  await expect(page.getByRole("heading", { name: "8 bookings, home and back" })).toBeVisible();
  const flight = page.getByRole("link", { name: /Book on aviasales\.com/ }).first();
  await expect(flight).toHaveAttribute("href", "https://www.aviasales.com/search/LON1604LIS2?marker=1234");
  const train = page.getByRole("link", { name: /Book on trains\.example/ }); // names the real site, not the tracking address
  const inner = new URL(new URL((await train.getAttribute("href"))!).searchParams.get("u")!);
  expect(Object.fromEntries(inner.searchParams)).toEqual({ from: "Lisbon", to: "Porto", on: "2027-04-19" });
  await expect(page.getByText("earn Sancho a small commission")).toBeVisible();

  const boxes = page.getByRole("checkbox");
  for (let i = 0; i < 8; i++) await boxes.nth(i).check();
  await expect(page.getByRole("heading", { name: "You're going to Portugal!" })).toBeVisible();
  await page.reload();
  await openBook(page);
  await expect(page.getByText("8 of 8 booked")).toBeVisible();
});

test("swap a stop, see what it changed, undo it", async ({ page }) => {
  await planTrip(page);
  await page.getByRole("button", { name: "Porto 2 nights" }).click();
  await page.getByRole("button", { name: /Tuesday|Tue/ }).first().click();
  await page.getByRole("button", { name: "Swap Port cellars in Gaia" }).click();
  const sheet = page.getByRole("dialog");
  await sheet.getByRole("listitem").filter({ hasText: "Tram to the sea at Foz" }).getByRole("button", { name: "Swap to this" }).click();
  await expect(page.getByRole("button", { name: "Swap Tram to the sea at Foz" })).toBeVisible();
  await expect(page.getByText(/Port cellars in Gaia → Tram to the sea at Foz · -€32/)).toBeVisible();
  await page.keyboard.press("Control+z");
  await expect(page.getByRole("button", { name: "Swap Port cellars in Gaia" })).toBeVisible();
});

test("try an idea, compare it, make it the plan", async ({ page }) => {
  await planTrip(page);
  await page.getByRole("button", { name: "Try an idea" }).click();
  await page.getByLabel("Or in your own words").fill("Make it cheaper");
  await page.getByRole("button", { name: "Try it", exact: true }).click();
  const compare = page.getByRole("dialog");
  await expect(compare.getByText("Lowest")).toBeVisible();
  await expect(compare.getByText("€1,987")).toBeVisible();
  await expect(compare.getByText("€1,798")).toBeVisible(); // 35 less a night in Lisbon, 42 less in Porto
  await compare.getByRole("button", { name: "Make this the plan" }).click();
  const url = page.url();
  await page.goto(url);
  await expect(page.getByRole("button", { name: "Your plan" })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("button", { name: "First plan" })).toBeVisible();
  await expect(page.getByText("€1,798").first()).toBeVisible();
});

test("share with a friend, who makes their own copy", async ({ page, browser }) => {
  await planTrip(page);
  const friend = await (await browser.newContext()).newPage();
  await friend.goto(page.url());
  await expect(friend.getByText("Someone shared this trip with you")).toBeVisible();
  await expect(friend.getByRole("button", { name: "Swap Livraria Lello" })).toHaveCount(0);
  await friend.getByRole("button", { name: "Make it mine" }).click();
  await expect(friend).not.toHaveURL(page.url());
  await expect(friend.getByRole("button", { name: "Delete trip" })).toBeVisible();
  await friend.context().close();
});

test("carry on on another device, then erase everything from it", async ({ page, browser }) => {
  await planTrip(page);
  if (onPhone(page)) await page.getByRole("navigation", { name: "Main" }).getByRole("button", { name: "Chat" }).click();
  await page.getByRole("button", { name: "Use on another device" }).click();
  const link = page.getByRole("textbox", { name: "Your one-time link" });
  await expect(link).toHaveValue(/#join=/);

  const other = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  await other.goto(await link.inputValue());
  await expect(other.getByRole("heading", { name: "Carry on with your trips here?" })).toBeVisible();
  await other.getByRole("button", { name: "Yes, they're mine" }).click();
  await expect(other.getByRole("heading", { name: "Lisbon to Porto by train", level: 1 })).toBeVisible();
  await expect(other.getByText("10 days in Portugal for two")).toBeVisible();
  await expect(other.getByRole("button", { name: "Delete trip" })).toBeVisible();

  await other.getByRole("button", { name: "Privacy" }).click();
  await other.getByRole("button", { name: "Erase everything about me" }).click();
  await expect(other.getByText("has been erased")).toBeVisible();
  await page.reload();
  await expect(page.getByText("I couldn't find that trip")).toBeVisible();
  await other.context().close();
});

test("the keyless demo: a two-city route, the trailer, and a ready-made idea", async ({ page }) => {
  await page.route("**/api/**", (r) => r.fulfill({ status: 404, body: "" })); // as on GitHub Pages, where there is no server
  await page.goto("/");
  await page.getByRole("button", { name: "See a finished trip" }).click();
  const route = page.getByRole("list", { name: "Your route" });
  await expect(route.getByRole("listitem")).toHaveText([/Lisbon/, /Porto/]);

  await page.getByRole("button", { name: "Watch your trip" }).click();
  const trailer = page.getByRole("dialog", { name: /Preview of/ });
  for (let i = 0; i < 4; i++) await trailer.getByRole("button", { name: "Next" }).click();
  await trailer.getByRole("button", { name: "See what to book" }).click();
  await expect(page.getByText("0 of 8 booked")).toBeVisible();

  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Make this the plan" }).click();
  await expect(page.getByText("is your plan now")).toBeAttached();
  await expect(page.getByRole("button", { name: "Use on another device" })).toHaveCount(0);
});

test("the operator page opens only with the token", async ({ page }) => {
  await planTrip(page);
  const id = new URL(page.url()).searchParams.get("trip")!;
  await page.goto("/admin");
  await page.getByLabel("Operator token").fill("not-the-token");
  await page.getByRole("button", { name: "Show trips" }).click();
  await expect(page.getByRole("alert")).toHaveText("That token isn't right.");
  await page.getByLabel("Operator token").fill("an-admin-token-for-tests-only");
  await page.getByRole("button", { name: "Show trips" }).click();
  const row = page.getByRole("row").filter({ has: page.locator(`a[href$="${id}"]`) });
  await expect(row).toContainText("€1,987");
  await expect(row).toContainText("0 of 8");
});

test("nothing spills off the side of the screen", async ({ page }) => {
  await planTrip(page);
  for (const tab of ["Your days", "Stays", "Travel", "Book"]) {
    await section(page, tab).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), tab).toBeLessThanOrEqual(0);
  }
});
