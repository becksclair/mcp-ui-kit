import { expect, test } from "@playwright/test";

test("the built registry supports keyboard selection, actions and host themes", async ({
  page,
  baseURL,
}, info) => {
  test.setTimeout(90000);
  const errors: string[] = [];

  page.on("pageerror", (error) => errors.push(error.message));
  page.on("request", (request) => {
    if (new URL(request.url()).origin !== baseURL) errors.push(request.url());
  });
  await page.goto("/registry.html");
  await expect(page.getByRole("heading", { name: "Liquid Glass" })).toBeVisible();
  await expect(page.locator("#host")).toHaveCSS("position", "static");
  await expect(page.locator("#host")).toHaveCSS("padding", "0px");
  await expect(page.locator("#host")).toBeVisible();
  await expect(page.locator("canvas[data-painted]")).toHaveCount(3);
  const button = page.getByRole("button", { name: "Save", exact: true });

  await expect(button).toHaveAttribute("data-glass-ready", "");
  const grid = page.getByRole("radio", { name: "Grid" });

  await page.getByRole("radio", { name: "List" }).press("ArrowRight");
  await expect(grid).toBeChecked();
  await expect(page.locator("output")).toContainText("grid");
  await page.getByRole("slider", { name: "Rating" }).press("ArrowRight");
  await expect(page.locator("output")).toContainText("4");
  await page.keyboard.press("Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("outline-style", "solid");
  await expect(button).toHaveCSS("outline-width", "2px");
  await page.screenshot({ path: info.outputPath("light.png"), fullPage: true });
  await page.getByRole("combobox", { name: "Layout" }).press("Space");
  await page.getByRole("option", { name: "List" }).click();
  await expect(page.locator("output")).toContainText("list");
  await page.locator("html").evaluate((root) => {
    root.dataset.theme = "dark";
  });
  await expect(page.getByText("Layout", { exact: true })).toHaveCSS("color", "rgb(255, 255, 255)");
  await page.getByRole("button", { name: "Actions" }).press("Enter");
  const save = page.getByRole("menuitem", { name: "Save item" });

  await expect(save).toBeVisible();
  await expect(save).toHaveCSS("display", "flex");
  await page.screenshot({ path: info.outputPath("dark.png"), fullPage: true });
  await save.press("Enter");
  await expect(page.getByRole("checkbox", { name: "Saved" })).toBeChecked();
  await expect(page.getByRole("button", { name: "Actions" })).toBeFocused();
  expect(errors).toEqual([]);
});

test("canvas controls remain usable without WebGL2 and with reduced motion", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
  });
  await page.goto("/registry.html");
  const checkbox = page.getByRole("checkbox", { name: "Saved" });
  const alerts = page.getByRole("switch", { name: "Alerts" });

  await checkbox.press("Space");
  await expect(checkbox).toBeChecked();
  await alerts.press("Space");
  await expect(alerts).toBeChecked();
  await expect(alerts).toHaveCSS("background-color", "rgb(24, 97, 203)");
  await page.getByRole("slider", { name: "Rating" }).press("ArrowLeft");
  await expect(page.locator("output")).toContainText("2");
  await expect(page.locator("[data-mcp-slider]")).toHaveCSS("--mcp-value", "25%");
  await expect(page.locator("canvas[data-painted]")).toHaveCount(0);
  await page.locator("html").evaluate((root) => {
    root.dataset.theme = "dark";
  });
  await page.getByRole("button", { name: "Actions" }).press("Enter");
  await expect(page.getByRole("menuitem", { name: "Save item" })).toHaveCSS(
    "color",
    "rgb(255, 255, 255)",
  );
  await page.screenshot({ path: info.outputPath("fallback.png"), fullPage: true });
});

test("fallback popups, fields, disclosure and Sweep work without a context", async ({ page }) => {
  const errors: string[] = [];

  page.on("pageerror", (error) => errors.push(error.message));
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype;

    canvas.getContext = new Proxy(canvas.getContext, {
      apply(target, receiver, args) {
        return args[0] === "webgl2" ? null : Reflect.apply(target, receiver, args);
      },
    });
  });
  await page.goto("/registry.html");
  await expect(page.getByRole("button", { name: "Save", exact: true })).not.toHaveAttribute(
    "data-glass-ready",
    "",
  );
  await page.getByRole("button", { name: "Sort" }).click();
  await page.getByRole("menuitem", { name: "Newest" }).click();
  await page.getByRole("button", { name: "Details" }).click();
  const done = page.getByRole("button", { name: "Done" });

  await expect(done.locator("..")).toHaveCSS("overflow-y", "visible");
  await done.click();
  await page.getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("dialog", { name: "Display settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Settings" })).toBeFocused();
  await page.getByRole("textbox", { name: "Title" }).fill("Sample");
  await page.getByRole("combobox", { name: "Find item" }).fill("Grid");
  await expect(page.getByRole("option", { name: "Grid" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "About" }).click();
  await expect(page.getByText("Sample content")).toBeVisible();
  await page.getByRole("button", { name: "Change view" }).click();
  await expect(page.getByRole("radio", { name: "Grid" })).toBeChecked();
  await page.getByRole("button", { name: "Apply" }).click();
  await expect(page.getByRole("checkbox", { name: "Saved" })).toBeChecked();
  await expect(page.locator("[data-glass-toast]")).toContainText("Saved");
  expect(errors).toEqual([]);
});
