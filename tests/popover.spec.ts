import { expect, test, type Locator } from "@playwright/test";

async function expectRing(button: Locator) {
  await expect(button).toBeFocused();
  await expect
    .poll(() =>
      button.evaluate((el) => {
        const rect = el.getBoundingClientRect();
        const clip = el.closest(".settings-surface")!.getBoundingClientRect();
        const style = getComputedStyle(el);

        return (
          el.matches(":focus-visible") &&
          parseFloat(style.outlineWidth) + parseFloat(style.outlineOffset) === 6 &&
          Math.min(
            rect.top - clip.top,
            clip.right - rect.right,
            clip.bottom - rect.bottom,
            rect.left - clip.left,
          ) >= 6
        );
      }),
    )
    .toBe(true);
}

for (const mode of ["glass", "fallback"]) {
  test.describe(mode, () => {
    if (mode === "fallback") {
      test.beforeEach(async ({ page }) => {
        await page.addInitScript(() => {
          Object.defineProperty(window, "WebGL2RenderingContext", { value: undefined });
        });
      });
    }

    test("opening reveals a single action below the fold", async ({ page }, info) => {
      await page.setViewportSize({ width: 320, height: 224 });
      await page.goto("/registry.html?popover#single");
      await page.getByRole("button", { name: "Preferences" }).press("Enter");
      const surface = page.locator(".settings-surface");

      await expect(surface).toHaveCSS("opacity", "1", { timeout: 15000 });
      await expectRing(page.getByRole("button", { name: "Save" }));
      expect(await surface.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await page.screenshot({ path: info.outputPath("initial.png") });
    });

    test("scrollable popover fits a short iframe", async ({ page, baseURL }, info) => {
      await page.setContent(
        `<iframe width="320" height="224" src="${baseURL}/registry.html?popover"></iframe>`,
      );
      const iframe = page.locator("iframe");
      const frame = iframe.contentFrame();
      const trigger = frame.getByRole("button", { name: "Preferences" });
      const panel = frame.locator(".settings");
      const surface = frame.locator(".settings-surface");
      const close = frame.getByRole("button", { name: "Close" });
      const save = frame.getByRole("button", { name: "Save" });

      await trigger.press("Enter");
      await expect(panel).toBeVisible();
      await expect
        .poll(() =>
          panel.evaluate((el) => {
            const { top, bottom } = el.getBoundingClientRect();

            return [Math.round(top), Math.round(bottom)];
          }),
        )
        .toEqual([8, 216]);
      if (mode === "fallback") await expect(panel).toHaveAttribute("data-glass-off", "");
      else await expect(panel).toHaveAttribute("data-glass-tone", /light|dark/);
      await expect(surface).toHaveCSS("opacity", "1", { timeout: 15000 });
      await expect(surface).toHaveCSS("overflow-y", "auto");
      await expect(surface).toHaveCSS("scrollbar-width", "none");
      await expect(surface).toHaveCSS("background-color", "rgba(132, 158, 255, 0.2)");
      await expect(surface).toHaveCSS("padding", "13px 17px");
      await expect
        .poll(() =>
          surface.evaluate((el) => {
            const parent = el.parentElement!;

            return (
              el.clientWidth === parent.clientWidth &&
              el.clientHeight === parent.clientHeight &&
              getComputedStyle(el).borderRadius === getComputedStyle(parent).borderRadius &&
              getComputedStyle(el).borderRadius !== "0px"
            );
          }),
        )
        .toBe(true);

      await expectRing(close);
      await iframe.screenshot({ path: info.outputPath("close.png") });

      for (let i = 0; i < 3; i++) await page.keyboard.press("Tab");
      await expectRing(save);
      expect(await surface.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      await iframe.screenshot({ path: info.outputPath("save.png") });

      for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+Tab");
      await expectRing(close);
      await page.keyboard.press("Escape");
      await expect(trigger).toBeFocused();
      await expect(panel).toBeHidden();
    });
  });
}

test("fitting content stays visible without a scroll range as the frame grows", async ({
  page,
}, info) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 224 });
  await page.goto("/registry.html?popover#center");
  const surface = page.locator(".settings-surface");
  const trigger = page.getByRole("button", { name: "Preferences" });

  await trigger.press("Enter");
  await expect(surface).toHaveCSS("opacity", "1");
  await expect
    .poll(() => surface.evaluate((el) => el.scrollHeight - el.clientHeight))
    .toBeGreaterThan(0);
  await expect(page.locator(".settings")).toHaveCSS("height", "192px");
  await page.setViewportSize({ width: 400, height: 460 });
  await expect(surface).toHaveCSS("padding", "19px 23px");
  await expect
    .poll(() =>
      surface.evaluate((el) => {
        const rect = el.getBoundingClientRect();

        return {
          range: el.scrollHeight - el.clientHeight,
          center: Math.round(rect.top + rect.height / 2),
        };
      }),
    )
    .toEqual({ range: 0, center: 230 });
  await page.screenshot({ path: info.outputPath("fit.png") });
});
