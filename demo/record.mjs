// Records the demo footage by driving the LIVE site in Chrome with Playwright.
// Usage: node record.mjs [clip ...]   clips: home upload recipe extras  (default: all)
import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";

const SITE = "https://main.d3pn2q0030pivq.amplifyapp.com";
const RECIPE = "r_f0a48ebb8c0a41ca941e7b823c596154";
const SAMPLE = path.resolve("../backend/samples/nani_suji_halwa.m4a");
const OUT = path.resolve("footage");
const W = 1440, H = 900;
fs.mkdirSync(OUT, { recursive: true });

// A visible cursor + click ripple (Playwright videos have no mouse pointer).
const CURSOR = `
  window.addEventListener('DOMContentLoaded', () => {
    const c = document.createElement('div');
    c.style.cssText = 'position:fixed;z-index:99999;width:22px;height:22px;margin:-4px 0 0 -4px;pointer-events:none;' +
      'background:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27%3E%3Cpath d=%27M3 2l7 19 2.5-8L21 10z%27 fill=%27%23111%27 stroke=%27white%27 stroke-width=%271.5%27/%3E%3C/svg%3E") no-repeat;left:-50px;top:-50px;transition:left .02s,top .02s';
    document.body.appendChild(c);
    addEventListener('mousemove', e => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', e => {
      const r = document.createElement('div');
      r.style.cssText = 'position:fixed;z-index:99998;pointer-events:none;border:3px solid #d9a43a;border-radius:50%;' +
        'width:10px;height:10px;left:' + (e.clientX - 5) + 'px;top:' + (e.clientY - 5) + 'px;transition:all .45s ease-out;opacity:1';
      document.body.appendChild(r);
      requestAnimationFrame(() => Object.assign(r.style, { width: '46px', height: '46px', left: e.clientX - 23 + 'px', top: e.clientY - 23 + 'px', opacity: 0 }));
      setTimeout(() => r.remove(), 500);
    }, true);
  });`;

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function clip(name, fn) {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  const context = await browser.newContext({
    viewport: { width: W, height: H },
    recordVideo: { dir: OUT, size: { width: W, height: H } },
  });
  await context.addInitScript(CURSOR);
  const page = await context.newPage();
  page.mouse.at = { x: W / 2, y: H / 2 };
  try {
    await fn(page);
  } finally {
    const video = page.video();
    await context.close();
    await browser.close();
    fs.renameSync(await video.path(), path.join(OUT, `${name}.webm`));
    console.log("recorded", name);
  }
}

// Glide the cursor to an element, then click it.
async function glideClick(page, locator, { click = true } = {}) {
  const box = await locator.boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y, { steps: 25 });
  await wait(250);
  if (click) await page.mouse.click(x, y);
}

async function smoothScroll(page, dy, ms = 1500) {
  const steps = Math.max(10, Math.round(ms / 16));
  for (let i = 0; i < steps; i++) {
    await page.mouse.wheel(0, dy / steps);
    await wait(16);
  }
}

const clips = {
  // 1. Home: the hook, then pick "Nani".
  async home(page) {
    await page.goto(SITE, { waitUntil: "networkidle" });
    await page.mouse.move(300, 300);
    await wait(2500);
    await glideClick(page, page.getByRole("button", { name: "Nani", exact: true }));
    await wait(1200);
    await glideClick(page, page.locator(".hero-thread .thread-foot"), { click: false });
    await wait(3000);
    await glideClick(page, page.locator(".action-card").first(), { click: false });
    await wait(2000);
  },

  // 2. A REAL upload of the sample clip, through every processing stage, to the recipe.
  async upload(page) {
    await page.goto(SITE, { waitUntil: "networkidle" });
    await glideClick(page, page.getByRole("button", { name: "Nani", exact: true }));
    await glideClick(page, page.locator(".action-card").first(), { click: false });
    await page.locator('input[type="file"]').setInputFiles(SAMPLE);
    await page.locator(".stages").waitFor({ timeout: 60000 });
    await page.mouse.move(700, 450, { steps: 20 });
    await page.locator(".recipe-head").waitFor({ timeout: 300000 }); // ~2 min of real processing
    await wait(4000);
  },

  // 3. The recipe: thread cards, badges, and tapping a timestamp.
  async recipe(page) {
    await page.goto(`${SITE}/?r=${RECIPE}&by=Nani`, { waitUntil: "networkidle" });
    await page.locator(".recipe-head").waitFor();
    await page.mouse.move(900, 400);
    await wait(2500);
    await glideClick(page, page.locator(".ingredients li").nth(1), { click: false }); // ek katori
    await wait(2500);
    await glideClick(page, page.locator(".ingredients li").nth(2), { click: false }); // itni cheeni
    await wait(1500);
    await smoothScroll(page, 520, 1800);
    await wait(1500);
    await glideClick(page, page.locator(".step").nth(2).locator(".thread-foot"), { click: false });
    await wait(1500);
    await glideClick(page, page.locator(".step").nth(2).locator(".timeline")); // ▶ 0:08
    await wait(3500);
    await smoothScroll(page, 900, 2500);
    await wait(1500);
    await smoothScroll(page, 700, 2000);
    await wait(3000);
  },

  // 4. Cook mode, Keep & pass it on, My recipes.
  async extras(page) {
    await page.goto(`${SITE}/?r=${RECIPE}&by=Nani`, { waitUntil: "networkidle" });
    await page.locator(".recipe-head").waitFor();
    await wait(800);
    await glideClick(page, page.getByRole("button", { name: /Start cook mode/ }));
    await wait(1200);
    for (const n of [0, 1, 3]) {
      await glideClick(page, page.locator(".gather input").nth(n));
      await wait(400);
    }
    await glideClick(page, page.getByRole("button", { name: /Start cooking/ }));
    await wait(2200);
    for (let i = 0; i < 2; i++) {
      await glideClick(page, page.getByRole("button", { name: /Next step/ }));
      await wait(2200);
    }
    await glideClick(page, page.getByRole("button", { name: /Keep & pass it on/ }));
    await wait(3000);
    await glideClick(page, page.locator(".keep-grid .action-card").nth(1), { click: false });
    await wait(1500);
    await glideClick(page, page.getByRole("button", { name: "My recipes" }));
    await wait(3500);
  },
};

const wanted = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(clips);
for (const name of wanted) await clip(name, clips[name]);
