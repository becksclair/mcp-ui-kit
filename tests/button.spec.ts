import { expect, test, type Locator } from "@playwright/test";

function face(button: Locator) {
  return button.locator("canvas").evaluate((canvas: HTMLCanvasElement) => {
    const { width, height } = canvas;
    const pixel = canvas.getContext("2d")!.getImageData(width / 2, height / 2, 1, 1);

    return [...pixel.data];
  });
}

test("native activation preserves focus and disabled and submit semantics", async ({ page }) => {
  await page.goto("/");
  const toggle = page.getByRole("button", { name: "Show more" });
  const less = page.getByRole("button", { name: "Show less" });

  await page.keyboard.press("Tab");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveCSS("outline-style", "solid");
  await expect(toggle).toHaveAttribute("type", "button");
  await expect(toggle).toHaveCSS("font-size", "14px");
  await expect(toggle).toHaveCSS("padding-left", "20px");

  await page.keyboard.press("Enter");
  await expect(less).toBeFocused();
  await expect(less).toHaveAttribute("aria-expanded", "true");

  await page.keyboard.press("Space");
  await expect(toggle).toBeFocused();
  await expect(toggle).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("Tab");
  const submit = page.getByRole("button", { name: "Submit" });

  await expect(page.getByRole("button", { name: "Disabled" })).toBeDisabled();
  await expect(submit).toBeFocused();
  await expect(submit).toHaveCSS("min-height", "32px");
  await expect(submit).toHaveCSS("padding-left", "16px");
  await expect(submit).toHaveCSS("color", "rgb(255, 255, 255)");

  await page.keyboard.press("Enter");
  await expect(toggle).toBeFocused();
  await toggle.click();
  await expect(less).toBeFocused();
});

test("glass paints and follows a mounted host's theme", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Show more" });

  await expect.poll(async () => (await face(button))[0]).toBeGreaterThan(200);
  await button.focus();
  await page.locator("html").evaluate((root) => {
    root.dataset.theme = "dark";
  });
  await expect.poll(async () => (await face(button))[0]).toBeLessThan(80);
  await expect.poll(async () => (await face(button))[3]).toBe(255);
  await expect(button).toHaveCSS("color", "rgb(255, 255, 255)");
  await expect(button).toBeFocused();

  await button.hover();
  await expect(button).toHaveCSS("scale", "1.04");

  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(button).toHaveCSS("scale", "1");
  await expect.poll(() => face(button)).toEqual([0, 0, 0, 0]);
});

for (const mode of ["reduced motion", "no WebGL2"]) {
  test(`the CSS button works with ${mode}`, async ({ page }) => {
    if (mode === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" });
    else
      await page.addInitScript(() => {
        const proto = HTMLCanvasElement.prototype;

        proto.getContext = new Proxy(proto.getContext, {
          apply(target, canvas, args) {
            return args[0] === "webgl2" ? null : Reflect.apply(target, canvas, args);
          },
        });
      });

    await page.goto("/");
    const button = page.getByRole("button", { name: "Show more" });

    await button.hover();
    await button.press("Enter");
    const less = page.getByRole("button", { name: "Show less" });

    await expect(less).toBeFocused();
    await expect(less).toHaveCSS("scale", "1");
    await expect(less).toHaveCSS("background-color", "rgb(238, 241, 247)");
    expect(await face(less)).toEqual([0, 0, 0, 0]);
  });
}

test("the glass layer stays inside its frame and needs only the local bundle", async ({
  page,
  baseURL,
}) => {
  const unexpected: string[] = [];

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.origin !== baseURL ||
      !["document", "script", "stylesheet"].includes(request.resourceType())
    )
      unexpected.push(url.href);
  });
  await page.setContent(`<iframe title="Example" src="${baseURL}/"></iframe>`);
  const button = page.frameLocator("iframe").getByRole("button", { name: "Show more" });

  await expect.poll(async () => (await face(button))[3]).toBe(255);
  await button.hover();
  await page.mouse.down();
  await expect(button).toHaveCSS("scale", "1.08");
  await page.mouse.move(15, 15);
  await page.mouse.up();
  await expect(button).toHaveCSS("scale", "1");
  await expect(page.locator("canvas")).toHaveCount(0);
  expect(unexpected).toEqual([]);
});

test("inline changes repaint the tint and hidden removes the control", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Show more" });

  await expect.poll(async () => (await face(button))[0]).toBeGreaterThan(200);
  await button.evaluate((el) => {
    el.style.backgroundColor = "#238264";
  });
  await expect.poll(async () => (await face(button))[0]).toBeLessThan(50);
  await expect.poll(async () => (await face(button))[1]).toBeGreaterThan(100);

  await button.evaluate((el) => el.setAttribute("hidden", ""));
  await expect(page.getByText("Show more")).toBeHidden();
});
