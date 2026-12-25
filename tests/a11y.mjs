#!/usr/bin/env node
/**
 * Accessibility regression test.
 *
 * Serves the production build and runs axe-core against the screens a logged-out
 * visitor actually sees (sign-in form in LTR and RTL, plus the legal pages). The
 * audit that preceded this update found real a11y defects — unlabeled icon
 * buttons, contrast failures, a missing lang/dir switch — and none of that was
 * guarded by a test. This is that guard.
 *
 * Requires a Chrome/Chromium binary (`CHROME_PATH`, default /usr/bin/google-chrome)
 * and a prior `npm run build`. Serious and critical violations fail the run.
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import process from "node:process";

const PORT = Number(process.env.A11Y_PORT ?? 4319);
const BASE = `http://127.0.0.1:${PORT}`;
const CHROME =
  process.env.CHROME_PATH ??
  ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser"].find((p) =>
    fs.existsSync(p)
  );

if (!CHROME) {
  console.error("No Chrome/Chromium found; set CHROME_PATH to run the accessibility suite.");
  process.exit(1);
}
if (!fs.existsSync(path.resolve("dist/index.html"))) {
  console.error("dist/index.html is missing — run `npm run build` first.");
  process.exit(1);
}

// `detached` gives the preview server its own process group: killing only the
// `npx` wrapper leaves `vite` holding the stdio pipes, which kept Node alive and
// turned a green run into a step timeout.
const preview = spawn(
  "npx",
  ["vite", "preview", "--port", String(PORT), "--strictPort", "--host", "127.0.0.1"],
  { stdio: ["ignore", "pipe", "pipe"], detached: true }
);
let previewLog = "";
preview.stdout.on("data", (d) => (previewLog += d.toString()));
preview.stderr.on("data", (d) => (previewLog += d.toString()));

const stop = () => {
  if (!preview.pid) return;
  try {
    process.kill(-preview.pid, "SIGTERM");
  } catch {
    try {
      preview.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
};
process.on("exit", stop);

// Hard ceiling so a stuck browser can never burn an 8-minute CI step again.
const watchdog = setTimeout(() => {
  console.log("::error title=A11y suite::exceeded 240s — aborting");
  stop();
  process.exit(1);
}, 240_000);
watchdog.unref?.();

async function waitForServer(timeoutMs = 30_000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    try {
      const res = await fetch(BASE, { redirect: "manual" });
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`preview server did not start:\n${previewLog.slice(-2000)}`);
}

const SCENARIOS = [
  { name: "sign-in (LTR, dark)", path: "/", lang: null, theme: "dark" },
  { name: "sign-in (RTL, light)", path: "/", lang: "fa", theme: "light" },
  { name: "privacy policy", path: "/privacy", lang: "fa", theme: "light" },
];

const serious = new Set(["serious", "critical"]);

async function main() {
  await waitForServer();
  const { chromium } = await import("playwright-core");
  const browser = await chromium.launch({ executablePath: CHROME, args: ["--no-sandbox"] });
  // Read axe from disk and evaluate it inside the page: importing axe-core in
  // Node touches `window`, and injecting a <script> would be subject to the
  // production CSP (`script-src 'self'`).
  const require = createRequire(import.meta.url);
  const axeSource = fs.readFileSync(require.resolve("axe-core"), "utf8");
  const failures = [];

  for (const scenario of SCENARIOS) {
    // Entrance animations leave elements at opacity 0 / mid-transform for the
    // first ~600 ms, which makes axe composite them against a half-faded
    // backdrop and report contrast failures that do not exist once settled.
    const context = await browser.newContext({
      viewport: { width: 1280, height: 900 },
      reducedMotion: "reduce",
    });
    const page = await context.newPage();
    // Seed the app's own preferences before the bundle boots.
    await page.addInitScript(
      ({ lang, theme }) => {
        try {
          if (lang) localStorage.setItem("luma-lang", lang);
          if (theme) localStorage.setItem("luma-theme", theme);
        } catch {
          /* ignore */
        }
      },
      { lang: scenario.lang, theme: scenario.theme }
    );
    await page.goto(`${BASE}${scenario.path}`, { waitUntil: "domcontentloaded" });
    // The shell renders after `Booting`; wait for real content, not a timer.
    await page.waitForSelector("main, form, h1, [role=main]", { timeout: 30_000 });
    await page
      .waitForFunction(
        () =>
          [...document.querySelectorAll("*")].every((el) => {
            const style = getComputedStyle(el);
            return style.opacity === "1" && style.transform === "none";
          }),
        null,
        { timeout: 6000 }
      )
      .catch(() => {});
    await page.waitForTimeout(600);
    // Evaluated rather than injected as a <script> tag so the run does not
    // depend on the page's CSP (production sends script-src 'self').
    await page.evaluate(axeSource);
    const result = await page.evaluate(async () => {
      return await window.axe.run(document, {
        runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] },
      });
    });

    const blocking = result.violations.filter((v) => serious.has(v.impact));
    if (blocking.length) {
      // Context that explains a themed contrast failure: which document we are
      // on and what the cascade actually resolved to.
      const env = await page.evaluate(() => ({
        url: location.pathname,
        htmlClass: document.documentElement.className,
        bodyBg: getComputedStyle(document.body).backgroundColor,
        bodyColor: getComputedStyle(document.body).color,
      }));
      console.log(
        `::notice title=A11y context::${JSON.stringify(env).replace(/"/g, "'")}`
      );
    }
    if (blocking.length) {
      // The details matter: CI logs are not always reachable, so the annotation
      // has to name the selector, the offending markup and the axe remedy.
      const detail = blocking
        .map((v) => {
          const nodes = v.nodes
            .slice(0, 4)
            .map(
              (node) =>
                `    ${node.target.join(" ")} | ${node.html.slice(0, 120)} | ${
                  (node.failureSummary ?? "").replace(/\n/g, " ")
                }`
            )
            .join("\n");
          return `  ${v.id} (${v.impact}) ×${v.nodes.length} — ${v.help}\n${nodes}`;
        })
        .join("\n");
      failures.push(`${scenario.name}:\n${detail}`);
    }
    console.log(
      `${blocking.length ? "✗" : "✓"} ${scenario.name} — ${
        result.violations.length
      } violation(s), ${blocking.length} blocking, ${result.passes.length} checks passed`
    );
    await context.close();
  }

  await browser.close();
  stop();

  if (failures.length) {
    console.error("\nAccessibility regressions:");
    for (const failure of failures) {
      console.error(`  · ${failure}`);
      // Workflow command: surfaces in the job annotation even when the log
      // cannot be downloaded.
      console.log(`::error title=Accessibility::${failure.replace(/\n/g, "%0A").slice(0, 6000)}`);
    }
    process.exit(1);
  }
  console.log("\nAccessibility suite OK.");
  clearTimeout(watchdog);
  // The detached preview server is gone; exit explicitly so a lingering handle
  // cannot hold the job open.
  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  const message = (error && (error.stack || error.message)) || String(error);
  console.log(`::error title=A11y suite crashed::${message.replace(/\n/g, " ").slice(0, 900)}`);
  stop();
  process.exit(1);
});
