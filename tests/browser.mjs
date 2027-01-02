import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:net";
const BASE = process.env.TEST_URL || "http://127.0.0.1:18080";
const { p, d, adminPassword, clientLink } = JSON.parse(
  await fs.readFile(
    process.env.TEST_FIXTURE || "/tmp/vali-fixture.json",
    "utf8",
  ),
);
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || undefined,
  headless: true,
  args: ["--no-sandbox"],
});
const narrowWidths = [320, 360, 560, 820];
const reviewPillStyles = {
  review: ["rgb(255, 243, 220)", "rgb(128, 87, 30)", "400"],
  action: ["rgb(255, 227, 168)", "rgb(102, 64, 0)", "700"],
  completed: ["rgb(232, 240, 227)", "rgb(63, 98, 54)", "400"],
};

async function checkChevronSize(locator) {
  assert.deepEqual(
    await locator.first().evaluate((el) => {
      const box = el.getBoundingClientRect();
      return { width: box.width, height: box.height };
    }),
    { width: 12, height: 12 },
  );
}

async function checkReviewPill(scope, label, expectedStyle) {
  const badge = scope
    .locator(".pill")
    .and(scope.getByText(label, { exact: true }));
  await badge.waitFor();
  await badge.locator(".dot").waitFor();
  const style = await badge.evaluate((el) => {
    const { backgroundColor, color, fontWeight } = getComputedStyle(el);
    return [backgroundColor, color, fontWeight];
  });
  assert.deepEqual(style, expectedStyle, label);
}

async function checkNarrowLayout(page, width, name, selectors) {
  const overflow = await page.evaluate((selectors) => {
    if (document.documentElement.scrollWidth > innerWidth) return "page";
    return selectors.find((selector) => {
      const el = document.querySelector(selector);
      return el && el.scrollWidth > el.clientWidth + 1;
    });
  }, selectors);
  assert.equal(overflow, undefined, `${name} à ${width} px`);
  if (process.env.VALI_LAYOUT_SCREENSHOTS)
    await page.screenshot({
      path: `${process.env.TEST_ARTIFACTS}/${name}-${width}.png`,
    });
}

async function checkCompletedDocument(
  page,
  documentID,
  label,
  viewportPage = page,
) {
  const viewport = viewportPage.viewportSize();
  const status = page.locator(`.doc-row[data-id="${documentID}"] .doc-status`);
  for (const width of [561, 560]) {
    await viewportPage.setViewportSize({ width, height: viewport.height });
    await checkReviewPill(status, label, reviewPillStyles.completed);
    assert.equal(await status.locator(".pill").count(), 1);
    assert.equal(await status.locator(".doc-lock").count(), 0);
  }
  await viewportPage.setViewportSize(viewport);
}

async function selectCommunicationDocument(page, action, documentName) {
  await page.getByRole("button", { name: action, exact: true }).click();
  const picker = page.locator("dialog");
  await picker
    .locator(".communication-document")
    .filter({ hasText: documentName })
    .locator('input[type="radio"]')
    .check();
  await picker.getByRole("button", { name: "Continuer", exact: true }).click();
}

async function waitForFittedPDF(page) {
  await page.waitForFunction(() => {
    const area = document.querySelector("#canvasArea");
    const padding = getComputedStyle(area);
    const available =
      area.clientWidth -
      parseFloat(padding.paddingLeft) -
      parseFloat(padding.paddingRight);
    return (
      Math.abs(area.querySelector(".canvas-wrap").offsetWidth - available) <= 1
    );
  });
}

async function checkFeedback(width, storageState) {
  const hasTouch = width < 600;
  const page = await browser.newPage({
    viewport: { width, height: 900 },
    storageState,
    hasTouch,
  });
  try {
    const time = new Date();
    await page.clock.install({ time });
    await page.clock.pauseAt(new Date(time.getTime() + 1000));
    await page.goto(BASE);
    assert.equal(
      await page.evaluate(() => matchMedia("(hover: hover)").matches),
      !hasTouch,
    );
    const toast = page.locator("#toast");
    const close = toast.getByRole("button", { name: "Fermer le message" });
    const row = page.locator(`.proj-row[data-id="${p.id}"]`);
    const projectAPI = `${BASE}/api/projects/${p.id}`;
    let projectError = "Projet indisponible.";
    await page.route(projectAPI, (route) =>
      route.fulfill({ status: 500, json: { error: projectError } }),
    );
    await row.waitFor();
    const box = await row.boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    assert.equal(
      await row.evaluate((el) => getComputedStyle(el).filter),
      "brightness(0.93)",
    );
    await page.mouse.up();
    await toast.getByText("Projet indisponible.", { exact: true }).waitFor();
    assert.equal(
      await toast.getByRole("status").textContent(),
      "Projet indisponible.",
    );
    if (hasTouch)
      assert.equal(
        await row.evaluate((el) => getComputedStyle(el).transform),
        "none",
      );
    await page.clock.runFor(7999);
    assert.ok(await toast.isVisible());
    await page.clock.runFor(1);
    assert.ok(!(await toast.isVisible()));

    projectError =
      "Le projet n’a pas pu être ouvert. Le serveur est temporairement indisponible. Veuillez attendre quelques instants avant d’essayer de nouveau.";
    await row.click({ force: true });
    await toast.getByText(projectError, { exact: true }).waitFor();
    await page.clock.runFor(8000);
    assert.ok(await toast.isVisible());
    const bounds = await toast.boundingBox();
    assert.ok(bounds.x >= 0 && bounds.x + bounds.width <= width);
    if (hasTouch) await close.tap({ force: true });
    else await close.click({ force: true });
    assert.ok(!(await toast.isVisible()));

    await page.unroute(projectAPI);
    await row.click({ force: true });
    await page
      .getByRole("button", { name: "Accès actif", exact: true })
      .click({ force: true });
    const copyLink = page.locator("dialog").getByRole("button", {
      name: "Copier le lien",
      exact: true,
    });
    await page.evaluate(() => {
      Object.defineProperty(navigator, "clipboard", {
        configurable: true,
        value: { writeText: async () => {} },
      });
    });
    await copyLink.click({ force: true });
    await page.locator("dialog").getByText("Lien copié").waitFor();
    await page.clock.runFor(2000);
    await page
      .locator("dialog")
      .getByRole("button", { name: "Copier le lien", exact: true })
      .waitFor();
    await toast
      .getByText("Copié dans le presse-papiers.", { exact: true })
      .waitFor();
    assert.ok(!(await close.isVisible()));
    await page.clock.runFor(1999);
    assert.ok(await toast.isVisible());
    await page.clock.runFor(1);
    assert.ok(!(await toast.isVisible()));

    if (!hasTouch) {
      await page.evaluate(() => {
        Object.defineProperty(navigator, "clipboard", { value: undefined });
        document.execCommand = (command) =>
          command === "copy" &&
          document.activeElement?.matches("dialog textarea") &&
          document.activeElement.value ===
            document.querySelector("#shareUrl").value;
      });
      await copyLink.click({ force: true });
      await toast
        .getByText("Copié dans le presse-papiers.", { exact: true })
        .waitFor();
      await page.clock.runFor(4000);
      await page.evaluate(() => {
        document.execCommand = () => false;
      });
      const manualCopy = page.waitForEvent("dialog");
      const click = copyLink.click({ force: true });
      const prompt = await manualCopy;
      assert.equal(prompt.message(), "Copiez ce texte :");
      assert.match(prompt.defaultValue(), /\/r\//);
      await prompt.dismiss();
      await click;
      assert.ok(!(await toast.isVisible()));
    }
  } finally {
    await page.close();
  }
}

async function checkExport(
  page,
  label,
  endpoint,
  extension,
  checkExpiry = false,
) {
  const link = page.locator(`[href="${endpoint}"]`).filter({ hasText: label });
  const preparation = new URL(endpoint, BASE);
  preparation.searchParams.set("prepare", "1");
  const release = Promise.withResolvers();
  const error = "Le fichier ne peut pas être préparé.";
  let requests = 0;
  const mock = async (route) => {
    requests++;
    await release.promise;
    await route.fulfill({ status: 409, json: { error } });
  };
  await page.route(preparation.href, mock);
  try {
    const request = page.waitForRequest(preparation.href);
    await link.click();
    await request;
    const busy = page.getByRole("link", {
      name: "Préparation du téléchargement…",
    });
    await busy.waitFor();
    assert.equal(await busy.getAttribute("aria-disabled"), "true");
    await busy.evaluate((el) => el.click());
    release.resolve();
    await page.locator("#toast").getByText(error, { exact: true }).waitFor();
    assert.equal(requests, 1);
  } finally {
    release.resolve();
    await page.unroute(preparation.href, mock);
  }
  if (checkExpiry) {
    await page.route(
      "**/api/downloads/*",
      async (route) => {
        const taken = await page.request.get(route.request().url());
        assert.equal(taken.status(), 200);
        await route.continue();
      },
      { times: 1 },
    );
    await link.click();
    await page
      .locator("#toast")
      .getByText("Téléchargement indisponible ou expiré.", { exact: true })
      .waitFor();
  }
  const downloading = page.waitForEvent("download");
  await link.click();
  const download = await downloading;
  assert.ok(download.suggestedFilename().endsWith(extension));
  assert.equal(await download.failure(), null);
  return download;
}

try {
  const a = await browser.newPage({ viewport: { width: 1440, height: 950 } });
  a.on("pageerror", (e) => console.error("UI erreur:", e.message));
  a.on("console", (m) => {
    if (m.type() === "error") console.error("UI console:", m.text());
  });
  await a.route("**/api/settings/version", (route) =>
    route.fulfill({ json: { latest: "0.9.4", available: true } }),
  );
  await a.goto(BASE);
  const passwordInput = a.locator("#loginForm input[name=password]");
  await passwordInput.fill("mot-de-passe-invalide");
  await a.getByRole("button", { name: "Accéder" }).click();
  const loginError = a.getByText("Mot de passe incorrect.", { exact: true });
  await loginError.waitFor();
  await a.locator("input[name=password]").fill(adminPassword);
  await a.getByRole("button", { name: "Accéder" }).click();
  await a.getByRole("heading", { name: "Vos projets" }).waitFor();
  const projectsContentWidth = await a.locator("#projectsList").evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  const dashboardProject = a.locator('.proj-row[data-id="' + p.id + '"]');
  const avatar = a.locator(".topbar .user-toggle .avatar");
  assert.equal(await avatar.textContent(), "OI");
  assert.deepEqual(
    await avatar.evaluate((element) => {
      const style = getComputedStyle(element);
      const box = element.getBoundingClientRect();
      return {
        width: box.width,
        height: box.height,
        background: style.backgroundColor,
        color: style.color,
      };
    }),
    {
      width: 38,
      height: 38,
      background: "rgb(161, 115, 44)",
      color: "rgb(255, 255, 255)",
    },
  );
  const rowArt = await dashboardProject.locator(".proj-art svg").innerHTML();
  assert.ok(rowArt.includes("<rect"), "La ligne projet affiche une illustration");
  for (const svg of await a.locator("#projectsList .proj-art svg").all()) {
    const html = await svg.innerHTML();
    assert.ok(
      html.includes("<") && !html.includes("undefined"),
      "Chaque ligne projet affiche une illustration valide",
    );
  }
  assert.equal(
    await dashboardProject.locator(".proj-row-access .access-badge").count(),
    1,
  );
  assert.equal(
    await dashboardProject
      .locator(".proj-row-name strong")
      .evaluate((element) => getComputedStyle(element).overflowWrap),
    "anywhere",
  );
  assert.equal(
    await dashboardProject.locator("p.muted").count(),
    0,
    "L’e-mail ne doit plus apparaître sous le nom du projet",
  );
  const sidebar = a.locator("#studioSidebar");
  const sandwich = a.locator(".studio-sandwich");
  const mobileAction = (name) =>
    a
      .locator("#studioSidebar .studio-mobile-actions")
      .getByRole("button", { name, exact: true });
  const openMobileDrawer = async () => {
    await sandwich.click();
    await sidebar.waitFor({ state: "visible" });
  };
  const checkSidebar = async () => {
    await sidebar.waitFor({ state: "visible" });
    assert.equal(await a.locator("#projectNav").count(), 1);
    assert.equal(await sidebar.locator(".brand").count(), 0);
    assert.ok(await a.locator("header .brand-name").isVisible());
    assert.equal(await a.locator(".topbar .studio-logo").count(), 0);
    assert.ok(await sidebar.locator(".nav-label").first().isVisible());
  };
  await checkSidebar();
  const barPositions = () =>
    Promise.all(
      [".topbar", ".topbar .brand", ".topbar .user-toggle"].map((selector) =>
        a.locator(selector).boundingBox(),
      ),
    );
  const waitForDocument = (name) =>
    a
      .locator(".viewer-title h3")
      .filter({ hasText: name })
      .waitFor({ state: "attached" });
  await a.setViewportSize({ width: 390, height: 700 });
  await sandwich.waitFor({ state: "visible" });
  assert.equal(await a.locator(".topbar .user-menu").isVisible(), false);
  assert.equal(await sidebar.isVisible(), false);
  await openMobileDrawer();
  assert.equal(await sidebar.locator(".nav-label").first().isVisible(), true);
  const drawerTargets = await sidebar.locator("button").evaluateAll((buttons) =>
    buttons
      .filter((button) => button.getClientRects().length)
      .map((button) => button.getBoundingClientRect().height),
  );
  assert.ok(drawerTargets.every((height) => height >= 44));
  await a.keyboard.press("Escape");
  await sidebar.waitFor({ state: "hidden" });
  await a.setViewportSize({ width: 1440, height: 950 });
  await checkSidebar();
  const adminStorage = await a.context().storageState();
  for (const width of [320, 390, 1440])
    await checkFeedback(width, adminStorage);
  const expiredAccess = await browser.newPage({
    viewport: { width: 320, height: 640 },
  });
  await expiredAccess.goto(BASE + "/projet?access=invalid");
  await expiredAccess
    .getByRole("heading", { name: "Accès au projet" })
    .waitFor();
  assert.equal(
    await expiredAccess.evaluate(() => document.documentElement.scrollWidth),
    320,
  );
  await expiredAccess.close();
  if (await a.locator(".sidebar .nav-btn[data-action=notifications]").count())
    throw Error("Menu Notifications toujours présent");
  await a.screenshot({
    path: (process.env.TEST_ARTIFACTS || "/tmp") + "/vali-dashboard.png",
  });
  await a.getByRole("button", { name: "Nouveau projet", exact: true }).click();
  await a.locator("dialog input[name=name]").fill("Projet navigateur");
  await a
    .locator("dialog input[name=email]")
    .fill("client-interface@example.com");
  await a.getByRole("button", { name: "Créer le projet", exact: true }).click();
  await a
    .getByRole("heading", { name: "Projet navigateur", exact: true })
    .waitFor();
  assert.equal(await a.locator(".page-head h1 + p").textContent(), "0 documents");
  const pdfContentWidth = await a.locator(".phase-grid").evaluate(
    (element) => element.getBoundingClientRect().width,
  );
  assert.ok(
    Math.abs(projectsContentWidth - pdfContentWidth) < 1,
    `La liste des projets doit avoir la largeur de la liste des PDF (${projectsContentWidth} contre ${pdfContentWidth})`,
  );
  const quickLinks = a.locator("#recentList button");
  await quickLinks.first().waitFor();
  assert.equal(
    await quickLinks.first().locator(".proj-art svg").count(),
    1,
  );
  // Aucun rappel d'accès dans l'accès rapide : le badge reste sur les lignes des projets.
  assert.equal(
    await quickLinks.first().locator(".access-badge").count(),
    0,
  );
  assert.equal(
    await quickLinks.first()
      .locator(".proj-art")
      .evaluate((element) => getComputedStyle(element).flexShrink),
    "0",
  );
  const quickArt = await quickLinks.first().locator(".proj-art svg").innerHTML();
  assert.equal(await quickLinks.first().getAttribute("aria-current"), "page");
  assert.equal(await quickLinks.first().textContent(), "Projet navigateur");
  const projectPath = new URL(a.url()).pathname.replace(
    "/projets/",
    "/api/projects/",
  );
  await a.locator('[data-action="project-edit"]').click();
  await a.getByRole("heading", { name: "Paramètres du projet" }).waitFor();
  await checkExport(
    a,
    "Exporter le projet",
    projectPath + "/export",
    ".zip",
    true,
  );
  await a.getByRole("button", { name: "Fermer", exact: true }).click();
  for (const width of narrowWidths) {
    await a.setViewportSize({ width, height: 900 });
    await checkNarrowLayout(a, width, "projet", [
      ".page-head",
      ".communication-bar",
      ".section-head",
    ]);
    if (width <= 560) {
      const actions = await a
        .locator(".page-head .btn, .page-head .access-badge")
        .evaluateAll((buttons) =>
          buttons.map((btn) => btn.getBoundingClientRect().toJSON()),
        );
      assert.ok(actions.every((action) => action.height >= 44));
      assert.ok(
        actions.every(
          (action, index) =>
            index === 0 || action.top >= actions[index - 1].top,
        ),
      );
    }
  }
  await a.setViewportSize({ width: 1440, height: 950 });
  if (await a.locator("dialog[open]").count())
    throw Error("Le lien s’affiche à la création du projet");
  // Illustrations : même visuel dans toutes les vues, dérivé de l'identifiant.
  const headArt = await a.locator(".proj-head-main .proj-art svg").innerHTML();
  assert.equal(
    headArt,
    await a
      .locator("#recentList button[aria-current='page'] .proj-art svg")
      .innerHTML(),
    "L'en-tête et l'accès rapide partagent la même illustration",
  );
  assert.deepEqual(
    await a
      .locator(".proj-head-main .proj-art")
      .evaluate((element) => {
        const box = element.getBoundingClientRect();
        return [box.width, box.height];
      }),
    [120, 90],
    "L'en-tête aligne une illustration agrandie sur le titre du projet",
  );
  // Choix de l'illustration dans les paramètres : sauvegardé dans le projet,
  // partagé par tous les administrateurs, invisible pour le client.
  await a.locator('[data-action="project-edit"]').click();
  await a.getByRole("heading", { name: "Paramètres du projet" }).waitFor();
  assert.equal(await a.locator(".art-picker .art-option").count(), 17);
  const checkedArt = await a.locator('.art-picker input[name="art"]:checked').getAttribute("value");
  const chosenIndex = checkedArt === "" ? 0 : (Number(checkedArt) + 1) % 16;
  await a.locator(".art-options .art-option").nth(chosenIndex).click();
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Projet mis à jour.", { exact: true }).waitFor();
  const chosenArt = await a
    .locator(".proj-head-main .proj-art svg")
    .innerHTML();
  assert.notEqual(chosenArt, headArt);
  const stored = await a.request
    .get(BASE + projectPath)
    .then((r) => r.json());
  assert.equal(stored.art, chosenIndex, "L'illustration est sauvegardée dans le projet");
  await a.reload();
  await a.locator(".proj-head-main .proj-art svg").waitFor();
  assert.equal(
    await a.locator(".proj-head-main .proj-art svg").innerHTML(),
    chosenArt,
    "Le choix d'illustration persiste après actualisation",
  );
  let quickChosen = "";
  for (let i = 0; i < 30 && quickChosen !== chosenArt; i++) {
    quickChosen = await a
      .locator("#recentList button[aria-current='page'] .proj-art svg")
      .innerHTML()
      .catch(() => "");
    if (quickChosen !== chosenArt) await a.waitForTimeout(100);
  }
  assert.equal(
    quickChosen,
    chosenArt,
    "L'accès rapide reprend l'illustration choisie",
  );
  await a.locator('[data-action="project-edit"]').click();
  await a.locator(".art-auto input").check();
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Projet mis à jour.", { exact: true }).waitFor();
  assert.equal(
    await a.locator(".proj-head-main .proj-art svg").innerHTML(),
    headArt,
    "Le mode automatique retrouve l'illustration dérivée de l'identifiant",
  );
  await a.getByRole("button", { name: "Accès actif", exact: true }).click();
  await a.getByRole("heading", { name: "Accès client" }).waitFor();
  const initialLink = await a.locator("#shareUrl").inputValue();
  assert.ok(await a.locator("#shareUrl").evaluate((input) => input.readOnly));
  if (!/\/r\/[A-Za-z0-9_-]{43}$/.test(initialLink))
    throw Error("Lien initial incorrect");
  await a.getByRole("button", { name: "Fermer", exact: true }).click();
  await a.evaluate(() =>
    Object.defineProperty(navigator, "clipboard", {
      value: {
        writeText: async (value) => {
          window.copiedURL = value;
        },
      },
    }),
  );
  await a.getByRole("button", { name: "Copier le lien" }).click();
  await a.getByRole("button", { name: "Lien copié" }).waitFor();
  assert.equal(await a.evaluate(() => window.copiedURL), initialLink);
  assert.equal(await a.locator("dialog[open]").count(), 0);
  if (await a.getByRole("heading", { name: "Réception", exact: true }).count())
    throw Error("Phase non sélectionnée créée");
  await a
    .getByRole("button", { name: "Ajouter une phase", exact: true })
    .click();
  await a.locator('dialog select[name="template"]').selectOption("Réception");
  await a
    .locator("dialog")
    .getByRole("button", { name: "Ajouter", exact: true })
    .click();
  await a.locator(".phase").first().waitFor();
  const reception = a.locator(".phase").filter({
    has: a.getByRole("heading", { name: "Réception", exact: true }),
  });
  await reception.getByRole("button", { name: "Modifier la phase" }).click();
  await a
    .getByRole("button", { name: "Supprimer la phase", exact: true })
    .click();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Supprimer définitivement", exact: true })
    .click();
  await reception.waitFor({ state: "detached" });
  await a
    .getByRole("button", { name: "Ajouter une phase", exact: true })
    .click();
  await a.locator('dialog select[name="template"]').selectOption("Réception");
  await a
    .locator("dialog")
    .getByRole("button", { name: "Ajouter", exact: true })
    .click();
  await reception.waitFor();
  await a
    .getByRole("button", { name: "Ajouter une phase", exact: true })
    .click();
  await a.locator('dialog select[name="template"]').selectOption("Esquisse");
  await a
    .locator("dialog")
    .getByRole("button", { name: "Ajouter", exact: true })
    .click();
  await a.getByRole("button", { name: "Accès actif", exact: true }).click();
  await a
    .getByRole("button", { name: "Régénérer le lien", exact: true })
    .click();
  await a.getByRole("heading", { name: "Régénérer le lien ?" }).waitFor();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Régénérer le lien", exact: true })
    .click();
  await a.getByRole("heading", { name: "Accès client" }).waitFor();
  const newLink = await a.locator("#shareUrl").inputValue();
  if (!/\/r\/[A-Za-z0-9_-]{43}$/.test(newLink) || newLink === initialLink)
    throw Error("Lien régénéré incorrect");
  await a.getByRole("button", { name: "Fermer", exact: true }).click();
  await a.getByRole("button", { name: "Accès actif" }).click();
  await a
    .getByRole("button", { name: "Couper l’accès", exact: true })
    .click();
  await a
    .getByRole("heading", { name: "Couper l’accès client" })
    .waitFor();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Annuler", exact: true })
    .click();
  await a.getByRole("button", { name: "Accès actif", exact: true }).waitFor();
  await a.getByRole("button", { name: "Accès actif" }).click();
  await a
    .getByRole("button", { name: "Couper l’accès", exact: true })
    .click();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Couper l’accès", exact: true })
    .click();
  await a.getByRole("button", { name: "Accès coupé", exact: true }).waitFor();
  await a.getByRole("button", { name: "Accès coupé" }).click();
  await a
    .locator("dialog")
    .getByText(/même lien/)
    .waitFor();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Rétablir l’accès", exact: true })
    .click();
  await a.getByRole("heading", { name: "Accès client" }).waitFor();
  if ((await a.locator("#shareUrl").inputValue()) !== newLink)
    throw Error("Le lien n’a pas été réutilisé après rétablissement");
  await a.getByRole("button", { name: "Fermer", exact: true }).click();
  await a
    .getByRole("button", { name: "Ajouter un PDF", exact: true })
    .first()
    .click();
  await a.locator("dialog input[name=title]").fill("Plan UI");
  const { samplePDF } = await import("./smoke.mjs");
  await a.locator("dialog input[name=file]").setInputFiles({
    name: "plan.pdf",
    mimeType: "application/pdf",
    buffer: samplePDF(),
  });
  await a
    .getByRole("button", { name: "Téléverser le PDF", exact: true })
    .click();
  const planUI = a.locator(".doc-row").filter({ hasText: "Plan UI" });
  await planUI.waitFor();
  assert.match(new URL(a.url()).pathname, /^\/projets\/\d+$/);
  assert.equal(await a.locator("canvas.page-canvas").count(), 0);
  await planUI.click();
  await a.locator("canvas.page-canvas").waitFor();
  await a
    .locator(".decision-box")
    .getByRole("button", { name: "Terminer", exact: true })
    .click();
  await a
    .getByRole("button", { name: "Envoyer et verrouiller", exact: true })
    .click();
  await a.locator("#commentBody").waitFor({ state: "hidden" });
  await a.setViewportSize({ width: 390, height: 700 });
  assert.equal(await a.locator(".compact-review").count(), 0);
  await a.setViewportSize({ width: 1440, height: 950 });
  // Dépôt individuel, aperçu client sans changement de session, prévisualisation d'e-mail.
  await a.locator(".viewer-breadcrumb-project").click();
  for (const name of ["Détail A", "Détail B"]) {
    await a
      .locator(".phase")
      .first()
      .getByRole("button", { name: "Ajouter un PDF" })
      .click();
    await a.locator("dialog input[name=title]").fill(name);
    await a.locator("dialog input[name=file]").setInputFiles({
      name: name + ".pdf",
      mimeType: "application/pdf",
      buffer: samplePDF(),
    });
    await a.getByRole("button", { name: "Téléverser le PDF" }).click();
    await a.locator(".doc-row").filter({ hasText: name }).waitFor();
  }
  await a.waitForURL(/\/projets\/\d+$/);
  const projectURL = a.url();
  assert.match(new URL(projectURL).pathname, /^\/projets\/\d+$/);
  assert.match(await a.title(), /^Projet navigateur — /);
  await a.setViewportSize({ width: 390, height: 700 });
  const detailA = a.locator(".doc-row").filter({ hasText: "Détail A" });
  const phaseToggle = reception.getByRole("button", {
    name: "Réception",
    exact: true,
  });
  await reception
    .getByRole("heading", { name: "Réception", exact: true })
    .click();
  await detailA.waitFor({ state: "hidden" });
  assert.equal(await phaseToggle.getAttribute("aria-expanded"), "false");
  await reception
    .getByText("3 documents · 2 à valider", { exact: true })
    .waitFor();
  assert.equal(
    await a
      .getByRole("button", { name: "Esquisse", exact: true })
      .getAttribute("aria-expanded"),
    "true",
  );
  await reception.getByRole("button", { name: "Ajouter un PDF" }).waitFor();
  await reception.getByRole("button", { name: "Modifier la phase" }).click();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Enregistrer", exact: true })
    .click();
  await a.getByText("Phase enregistrée.", { exact: true }).waitFor();
  assert.equal(await phaseToggle.getAttribute("aria-expanded"), "false");
  await a.reload();
  await phaseToggle.waitFor();
  assert.equal(await phaseToggle.getAttribute("aria-expanded"), "false");
  await detailA.waitFor({ state: "hidden" });
  await reception.locator(".phase-head").click({ position: { x: 3, y: 3 } });
  await detailA.waitFor();
  await phaseToggle.press("Enter");
  await detailA.waitFor({ state: "hidden" });
  await phaseToggle.press("Enter");
  await detailA.waitFor();
  await a.reload();
  await detailA.waitFor();
  assert.equal(await phaseToggle.getAttribute("aria-expanded"), "true");
  await checkReviewPill(
    detailA,
    "Attente retour client",
    reviewPillStyles.review,
  );
  await detailA.click();
  await a.locator("canvas.page-canvas").waitFor();
  const documentURL = a.url();
  assert.match(new URL(documentURL).pathname, /^\/documents\/\d+$/);
  assert.match(await a.title(), /^Détail A — /);
  assert.equal(await a.locator(".viewer-breadcrumb h3").textContent(), "Détail A");
  assert.equal(
    await a.locator(".viewer-breadcrumb [data-action=dashboard]").textContent(),
    "Projets",
  );
  assert.equal(await a.locator(".viewer-breadcrumb-project").count(), 1);
  assert.equal(await a.locator(".btn[data-action=back-project]").count(), 0);
  await checkChevronSize(a.locator(".viewer-breadcrumb > .icon"));
  const viewerMobileBar = await barPositions();
  await a.reload();
  await a.locator("canvas.page-canvas").waitFor();
  assert.equal(a.url(), documentURL);
  assert.deepEqual(await barPositions(), viewerMobileBar);
  assert.equal(
    await a.getByRole("button", { name: "Menu des projets" }).count(),
    0,
  );
  assert.equal(
    await a.locator(".viewer-documents-toggle").isVisible(),
    false,
    "Le bouton Documents ne doit plus apparaître dans l’en-tête mobile",
  );
  await openMobileDrawer();
  await a.locator(".comment-head").click({ position: { x: 380, y: 10 } });
  await sidebar.waitFor({ state: "hidden" });
  await openMobileDrawer();
  await a.keyboard.press("Escape");
  await sidebar.waitFor({ state: "hidden" });
  const commenter = a.getByRole("button", { name: "Commenter", exact: true });
  const draft = a.locator("#commentBody");
  const validate = a.getByRole("button", { name: "Terminer", exact: true });
  const annotatedPDF = a.getByRole("link", { name: "PDF annoté" });
  await draft.waitFor({ state: "hidden" });
  const [toggleBox, validateBox, pdfBox, listBox] = await Promise.all(
    [commenter, validate, annotatedPDF, a.locator(".comment-list")].map((el) =>
      el.boundingBox(),
    ),
  );
  assert.ok([toggleBox, validateBox, pdfBox].every((box) => box?.height >= 36));
  assert.equal(validateBox.y, pdfBox.y);
  assert.ok(validateBox.x + validateBox.width <= pdfBox.x);
  assert.ok(listBox.height > 100);
  console.log(
    `Discussion administrateur à 390 × 700 px : ${listBox.height} px`,
  );
  await a.setViewportSize({ width: 561, height: 700 });
  await draft.waitFor({ state: "visible" });
  assert.equal(await commenter.count(), 0);
  await draft.fill("Brouillon avant redimensionnement");
  await a.setViewportSize({ width: 390, height: 700 });
  assert.ok(await draft.isVisible());
  assert.equal(await draft.inputValue(), "Brouillon avant redimensionnement");
  await draft.fill("");
  await a.getByRole("button", { name: "Toutes", exact: true }).click();
  assert.ok(await draft.isVisible());
  await a.locator(".compose").getByRole("button", { name: "Annuler" }).click();
  await commenter.click();
  assert.ok(await draft.evaluate((el) => el === document.activeElement));
  assert.equal(
    await draft.evaluate((el) => getComputedStyle(el).fontSize),
    "16px",
  );
  await a.locator(".compose").getByRole("button", { name: "Annuler" }).click();
  await commenter.waitFor();
  await a.locator("canvas.page-canvas").click({ position: { x: 30, y: 30 } });
  await a.getByText("Remarque · page 1", { exact: true }).waitFor();
  await a.waitForFunction(() => document.activeElement?.id === "commentBody");
  await draft.fill("\nBrouillon mobile");
  await a.getByRole("button", { name: "Cette page" }).click();
  await a.locator('[data-action="next-page"]').click();
  await a.locator('.canvas-wrap[data-page="2"]').waitFor();
  await a.waitForResponse((response) =>
    response.url().endsWith("/api/reviews/pending"),
  );
  assert.ok(await draft.isVisible());
  assert.equal(await draft.inputValue(), "\nBrouillon mobile");
  const commentURL = `**/api${new URL(documentURL).pathname}/comments`;
  await a.route(commentURL, (route) =>
    route.fulfill({ status: 500, json: { error: "Échec d’envoi simulé." } }),
  );
  const sendComment = a.getByRole("button", { name: "Envoyer", exact: true });
  await sendComment.click();
  await a.getByText("Échec d’envoi simulé.", { exact: true }).waitFor();
  assert.equal(await draft.inputValue(), "\nBrouillon mobile");
  await a.unroute(commentURL);
  await sendComment.click();
  const mobileComment = a
    .locator(".comment-card")
    .filter({ hasText: "Brouillon mobile" });
  await mobileComment.waitFor();
  await commenter.waitFor();
  await mobileComment.getByRole("button", { name: "Modifier" }).click();
  assert.equal(await draft.inputValue(), "Brouillon mobile");
  assert.ok(await draft.evaluate((el) => el === document.activeElement));
  a.once("dialog", (dialog) => dialog.accept());
  await a.getByRole("button", { name: "Annuler la remarque" }).click();
  await commenter.waitFor();
  await commenter.click();
  await a.locator("#documentPicker").selectOption({ label: "Détail B" });
  await waitForDocument("Détail B");
  const nextDocumentURL = a.url();
  await draft.waitFor({ state: "hidden" });
  await commenter.click();
  await draft.fill("Brouillon de navigation");
  const cancelBack = a
    .waitForEvent("dialog", { timeout: 5000 })
    .then((dialog) => dialog.dismiss());
  await a.evaluate(() => history.back());
  await cancelBack;
  await a.waitForURL(nextDocumentURL);
  assert.equal(await draft.inputValue(), "Brouillon de navigation");
  await draft.fill("");
  await a.goBack();
  await waitForDocument("Détail A");
  assert.equal(a.url(), documentURL);
  await a.goBack();
  await a
    .getByRole("heading", { name: "Projet navigateur", exact: true })
    .waitFor();
  assert.equal(a.url(), projectURL);
  await a.goForward();
  await a.locator("canvas.page-canvas").waitFor();
  await a.goForward();
  await waitForDocument("Détail B");
  assert.equal(a.url(), nextDocumentURL);
  await a.locator("#documentPicker").selectOption({ label: "Détail A" });
  await waitForDocument("Détail A");
  await a.locator("canvas.page-canvas").waitFor();
  await a.locator(".viewer-breadcrumb-project").click();
  await a.setViewportSize({ width: 1440, height: 950 });
  await a.getByRole("button", { name: "Aperçu client", exact: true }).click();
  const previewDialog = a.locator("dialog.preview-dialog");
  await previewDialog.waitFor();
  assert.equal(await a.locator("dialog.preview-dialog iframe").count(), 1);
  const preview = a.frameLocator("dialog.preview-dialog iframe");
  await preview.getByRole("heading", { name: "Documents partagés" }).waitFor();
  assert.equal(
    await preview.getByRole("button", { name: "À propos" }).count(),
    0,
  );
  if (
    await preview
      .getByRole("heading", { name: "Esquisse", exact: true })
      .count()
  )
    throw Error("Phase vide visible");
  await a.setViewportSize({ width: 390, height: 700 });
  const previewBounds = await previewDialog.boundingBox();
  assert.ok(
    previewBounds &&
      previewBounds.width <= 390 &&
      previewBounds.height <= 700,
    "La modale d’aperçu doit rester responsive",
  );
  const previewDetail = preview.locator(".doc-row").filter({ hasText: "Détail A" });
  const previewPhase = preview.getByRole("button", {
    name: "Réception",
    exact: true,
  });
  await preview.locator(".phase-num").click();
  await previewDetail.waitFor({ state: "hidden" });
  assert.equal(await previewPhase.getAttribute("aria-expanded"), "false");
  const previewFrame = a
    .frames()
    .find((frame) => frame.url().includes("/projet?preview="));
  assert.ok(previewFrame, "L’iframe d’aperçu doit être chargée");
  await previewFrame.goto(previewFrame.url());
  await previewPhase.waitFor();
  assert.equal(await previewPhase.getAttribute("aria-expanded"), "false");
  await previewDetail.waitFor({ state: "hidden" });
  await previewPhase.click();
  await checkReviewPill(
    previewDetail,
    "À valider",
    reviewPillStyles.review,
  );
  await previewDetail.click();
  await preview.locator("canvas.page-canvas").waitFor();
  assert.equal(await preview.locator(".studio-sandwich").count(), 0);
  assert.equal(
    await preview
      .locator(".viewer-documents-toggle")
      .getByText("Documents", { exact: true })
      .count(),
    0,
  );
  if (
    (await preview.locator("#commentBody").count()) ||
    (await preview.locator(".compact-review").count()) ||
    (await preview
      .getByRole("button", { name: "Valider", exact: true })
      .count())
  )
    throw Error("L’aperçu permet de modifier la relecture");
  await a.setViewportSize({ width: 1440, height: 950 });
  await preview.getByRole("link", { name: "Retour à l’accueil" }).click();
  await preview.getByRole("heading", { name: "Documents partagés" }).waitFor();
  await preview.getByRole("button", { name: "Menu client", exact: true }).click();
  await preview
    .locator("#userActions")
    .getByRole("button", { name: "Quitter l’aperçu", exact: true })
    .click();
  await previewDialog.waitFor({ state: "hidden" });
  await a.locator(".doc-row").filter({ hasText: "Détail A" }).click();
  await a.locator("canvas.page-canvas").waitFor();
  if (await a.getByRole("button", { name: "E-mail", exact: true }).count())
    throw Error("Le lecteur contient encore un bouton E-mail");
  await checkSidebar();
  assert.equal(await a.locator("header .pill").count(), 0);
  assert.equal(await a.locator(".viewer-side").count(), 0);
  assert.equal(
    await a.locator(".sidebar-documents .viewer-doc.current").count(),
    1,
  );
  if ((await a.locator("#pageInput").inputValue()) !== "2")
    await a.locator('[data-action="next-page"]').click();
  await a.locator('.canvas-wrap[data-page="2"]').waitFor();
  await a.locator('[data-action="zoom-in"]').click();
  await a.locator("#zoomVal").filter({ hasText: "125" }).waitFor();
  await a
    .locator(".sidebar-documents .viewer-doc")
    .filter({ hasText: "Détail B" })
    .click();
  await waitForDocument("Détail B");
  await a
    .locator(".sidebar-documents .viewer-doc")
    .filter({ hasText: "Détail A" })
    .click();
  await waitForDocument("Détail A");
  // Cliquer le document déjà affiché ne recharge pas la visionneuse.
  const currentCanvas = await a.locator("canvas.page-canvas").elementHandle();
  await a.locator(".sidebar-documents .viewer-doc.current").click();
  assert.equal(
    await currentCanvas.evaluate((canvas) => canvas.isConnected),
    true,
  );
  await a.locator(".viewer-breadcrumb-project").click();
  await selectCommunicationDocument(a, "Envoyer un e-mail", "Détail A");
  await a
    .locator("#mailPreview strong")
    .filter({ hasText: "Nouveau document" })
    .waitFor();
  const send = a
    .locator("dialog")
    .getByRole("button", { name: "Envoyer", exact: true });
  assert.ok(await send.isDisabled());
  await a
    .getByText(
      "Configurez SMTP dans le menu E-mail avant d’envoyer un e-mail.",
      { exact: true },
    )
    .waitFor();
  await a.getByRole("button", { name: "Annuler", exact: true }).click();
  const trap = createServer((socket) => socket.destroy());
  trap.listen(0, "127.0.0.1");
  await once(trap, "listening");
  const smtp = {
    port: String(trap.address().port),
    mode: "tls",
    from: "studio@example.invalid",
  };
  const session = await a.request
    .get(BASE + "/api/session")
    .then((res) => res.json());
  const configureSMTP = async (host) => {
    const res = await a.request.patch(BASE + "/api/settings/smtp", {
      headers: { "X-CSRF-Token": session.csrf },
      data: { ...smtp, host },
    });
    assert.equal(res.status(), 200);
  };
  try {
    await configureSMTP("127.0.0.1");
    await selectCommunicationDocument(a, "Relancer", "Détail A");
    await a
      .locator("#mailPreview strong")
      .filter({ hasText: "Rappel Détail A" })
      .waitFor();
    await send.click();
    await a.getByText("E-mail mis en file d’envoi.", { exact: true }).waitFor();
  } finally {
    trap.close();
    await configureSMTP("");
  }
  await a.locator('[data-action="project-mail"]').click();
  await a.locator("dialog").getByText("Relance ·", { exact: false }).waitFor();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Fermer", exact: true })
    .click();
  await a.getByRole("link", { name: "Retour à l’accueil" }).click();
  await a.locator("#projectsList").waitFor();
  assert.equal(await a.locator("#projectFilter").count(), 0);
  const category = (key) => a.locator('[data-category="' + key + '"]');
  const projects = await a.request
    .get(BASE + "/api/projects")
    .then((r) => r.json());
  const pending = await a.request
    .get(BASE + "/api/reviews/pending")
    .then((r) => r.json());
  for (const [key, expected] of [
    ["all", projects],
    [
      "studio",
      projects.filter((project) =>
        pending.some((review) => review.project_id === project.id),
      ),
    ],
    ["client", projects.filter((project) => project.awaiting_client > 0)],
  ]) {
    await category(key).click();
    assert.deepEqual(
      await a
        .locator(".proj-row")
        .evaluateAll((items) => items.map((item) => Number(item.dataset.id))),
      expected.map((project) => project.id),
    );
    assert.equal(
      await category(key).locator("small").textContent(),
      String(expected.length),
    );
  }
  await category("all").click();
  const row = a.locator(".proj-row").filter({ hasText: "Projet navigateur" });
  assert.equal(await row.locator(".access-badge").count(), 1);
  assert.match(await row.locator(".proj-row-info").textContent(), /phase/);
  assert.equal(
    await row.locator(".proj-art svg").innerHTML(),
    quickArt,
    "La liste et l'accès rapide partagent la même illustration",
  );
  await row.click();
  await a.locator(".doc-row").filter({ hasText: "Plan UI" }).click();
  await a.locator("#commentBody").waitFor({ state: "hidden" });
  await a.goto(BASE);
  // Accès rapide : affichage alphabétique, indépendant de l'ordre de récence.
  const fixtureName = await a.request
    .get(BASE + "/api/projects/" + p.id)
    .then((r) => r.json())
    .then((project) => project.name);
  await a.evaluate(
    (ids) => localStorage.setItem("vali-recent-projects", JSON.stringify(ids)),
    [Number(projectPath.split("/").pop()), p.id],
  );
  await a.reload();
  await quickLinks.first().waitFor();
  assert.deepEqual(
    await quickLinks.allTextContents(),
    [fixtureName, "Projet navigateur"].sort((a, b) =>
      a.localeCompare(b, "fr"),
    ),
  );
  await quickLinks.filter({ hasText: "Projet navigateur" }).click();
  await a
    .getByRole("heading", { name: "Projet navigateur", exact: true })
    .waitFor();
  await category("all").click();
  await checkSidebar();
  await a.locator('.proj-row[data-id="' + p.id + '"]').click();
  await a.locator(".phase-grid").waitFor();
  await checkSidebar();
  await a.locator('#recentList [aria-current="page"]').waitFor();
  // Cliquer le projet déjà affiché dans l'accès rapide ne recharge pas la page.
  const projectTitle = await a.locator(".page-head h1").elementHandle();
  await a.locator('#recentList [aria-current="page"]').click();
  assert.equal(await projectTitle.evaluate((el) => el.isConnected), true);
  assert.deepEqual(
    await a.evaluate(() =>
      JSON.parse(localStorage.getItem("vali-recent-projects")),
    ),
    [p.id, Number(projectPath.split("/").pop())],
  );
  const sentIndicator = a.locator(
    '.doc-row[data-id="' + d.id + '"] .mail-sent',
  );
  await sentIndicator.waitFor();
  await a
    .locator('.doc-row[data-id="' + d.id + '"]')
    .getByText("Attente retour client", { exact: true })
    .waitFor();
  console.log("Dépôt individuel, aperçu et aperçu d’e-mail : OK");
  // Illustration définie sur le projet fixture : sauvegardée pour tous les
  // administrateurs mais jamais exposée au client.
  const adminSession = await a.request
    .get(BASE + "/api/session")
    .then((r) => r.json());
  const artPatch = await a.request.patch(BASE + "/api/projects/" + p.id, {
    headers: { "X-CSRF-Token": adminSession.csrf },
    data: { art: 4 },
  });
  assert.equal(artPatch.status(), 200);
  const ctx = await browser.newContext({
    deviceScaleFactor: 2,
    viewport: { width: 1440, height: 950 },
  });
  const c = await ctx.newPage();
  c.on("pageerror", (e) => console.error("Client UI erreur:", e.message));
  c.on("console", (m) => {
    if (m.type() === "error") console.error("Client UI console:", m.text());
  });
  await c.goto(clientLink + "?document=" + d.id);
  if (new URL(c.url()).pathname !== "/projet")
    throw Error("Lien client encore visible dans l’URL");
  await c
    .locator("canvas.page-canvas")
    .waitFor({ timeout: 10000 })
    .catch(async (e) => {
      console.error(await c.locator("body").innerText());
      await c.screenshot({
        path:
          (process.env.TEST_ARTIFACTS || "/tmp") + "/vali-browser-error.png",
      });
      throw e;
    });
  await c
    .getByRole("link", { name: "Retour à l’accueil", exact: true })
    .click();
  await c
    .getByRole("heading", { name: "Documents partagés", exact: true })
    .waitFor();
  assert.equal(
    await c.locator(".proj-head-main .proj-art").count(),
    0,
    "Le client ne doit pas voir l'illustration du projet",
  );
  const adminProject = await a.request
    .get(BASE + "/api/projects/" + p.id)
    .then((r) => r.json());
  assert.equal(
    adminProject.art,
    4,
    "L'illustration sauvegardée est partagée entre administrateurs",
  );
  const clientProject = await c.request
    .get(BASE + "/api/projects/" + p.id)
    .then((r) => r.json());
  assert.equal(
    "art" in clientProject,
    false,
    "L'API client ne doit pas exposer l'illustration du projet",
  );
  await c.getByText("2 documents · 1 à valider", { exact: true }).waitFor();
  if (new URL(c.url()).search)
    throw Error("Le retour à l’accueil conserve l’adresse du document");
  assert.equal(await c.locator(".studio-shell").count(), 1);
  assert.equal(await c.locator(".topbar .crumb .crumb-root").textContent(), "Projets");
  assert.equal(await c.locator(".topbar .crumb strong").count(), 1);
  await checkChevronSize(c.locator(".topbar .crumb > .icon"));
  assert.equal(
    await c.locator(".sidebar").count(),
    0,
    "Le client ne doit pas avoir de barre Espace de travail",
  );
  assert.equal(
    await c.locator(".topbar .studio-logo").count(),
    0,
    "L’en-tête client doit reprendre l’identité textuelle du studio",
  );
  const clientMenu = c.getByRole("button", { name: "Menu client", exact: true });
  await clientMenu.click();
  await c.locator("#userActions").getByText("Mon projet", { exact: true }).waitFor();
  await c
    .locator("#userActions .user-identity strong")
    .getByText("client@example.com", { exact: true })
    .waitFor();
  assert.equal(await c.locator("#userActions [data-action=identity]").count(), 0);
  await c.keyboard.press("Escape");
  for (const width of [390, 768]) {
    await c.setViewportSize({ width, height: 900 });
    await checkNarrowLayout(c, width, "client-projet", [".topbar", ".mainpad"]);
  }
  await c.setViewportSize({ width: 1440, height: 950 });
  let clientPopup = false;
  const trackClientPopup = () => {
    clientPopup = true;
  };
  c.on("page", trackClientPopup);
  await c.locator('.doc-row[data-id="' + d.id + '"]').click();
  c.off("page", trackClientPopup);
  assert.equal(clientPopup, false, "Le PDF doit s’ouvrir dans la fenêtre cliente");
  await c.locator("canvas.page-canvas").waitFor();
  assert.equal(await c.locator(".studio-shell.client-shell").count(), 1);
  assert.equal(await c.locator("#studioSidebar").count(), 0);
  assert.ok(await c.locator("header#viewerHead .brand-name").isVisible());
  assert.equal(await c.locator(".viewer-breadcrumb h3").textContent(), d.name);
  assert.equal(
    await c.locator(".viewer-breadcrumb .crumb-root").textContent(),
    "Projets",
  );
  assert.equal(await c.locator(".viewer-breadcrumb-project").count(), 1);
  assert.equal(
    await c.locator(".viewer-breadcrumb [data-action=dashboard]").count(),
    0,
  );
  assert.equal(
    await c.locator(".topbar .pill").count(),
    0,
    "La barre supérieure ne doit pas afficher de badge de statut",
  );
  assert.equal(await c.locator(".viewer-side").count(), 1);
  await c.locator("#canvasArea").evaluate((area) => {
    const observer = new MutationObserver(() => {
      const canvas = area.querySelector("canvas");
      if (!canvas) return;
      const pixel = canvas.getContext("2d").getImageData(0, 0, 1, 1);
      area.dataset.canvasPainted = String(pixel.data[3] === 255);
      observer.disconnect();
    });
    observer.observe(area, { childList: true });
  });
  await c.keyboard.press("ArrowRight");
  await c.locator('canvas[aria-label="Page 2 du document PDF"]').waitFor();
  assert.equal(
    await c.locator("#canvasArea").getAttribute("data-canvas-painted"),
    "true",
  );
  if (await c.getByRole("button", { name: "Options d’affichage" }).count())
    throw Error("Options d’affichage encore visibles");
  if (
    await c
      .getByRole("link", { name: "Télécharger le PDF", exact: true })
      .count()
  )
    throw Error("Le téléchargement de l’original est encore visible");
  await c
    .getByText("Touchez ou cliquez sur le PDF pour ajouter une remarque.", {
      exact: true,
    })
    .waitFor();
  if (await c.locator("#commentBody").count())
    throw Error("Commentaire client possible sans repère");
  const divider = c.getByRole("separator", {
    name: "Redimensionner la colonne de discussion",
  });
  async function checkViewerLayout() {
    const layout = await c.locator(".viewer-layout").boundingBox();
    const pdf = await c.locator(".viewer-center").boundingBox();
    const discussion = await c.locator(".comment-pane").boundingBox();
    const separator = await divider.boundingBox();
    const sidebar = await c.locator(".viewer-side").boundingBox();
    if (
      !separator ||
      Math.abs(pdf.x + pdf.width - separator.x) > 1 ||
      Math.abs(separator.x + separator.width - discussion.x) > 1 ||
      Math.abs(discussion.x + discussion.width - layout.x - layout.width) > 1 ||
      Math.abs(pdf.y - discussion.y) > 1 ||
      Math.abs(pdf.height - discussion.height) > 1 ||
      (sidebar && Math.abs(sidebar.x + sidebar.width - pdf.x) > 1)
    )
      throw Error(
        "La discussion doit rester à droite, sur la même ligne que le PDF",
      );
  }
  await checkViewerLayout();
  if (
    !(
      await c.locator('link[rel="stylesheet"]').first().getAttribute("href")
    ).match(/\/assets\/[^/]+-[\w-]+\.css$/)
  )
    throw Error("La feuille de style doit porter une empreinte de compilation");
  const dividerBox = await divider.boundingBox();
  await c.mouse.move(
    dividerBox.x + dividerBox.width / 2,
    dividerBox.y + dividerBox.height / 2,
  );
  await c.mouse.down();
  await c.mouse.move(
    dividerBox.x + dividerBox.width / 2 - 130,
    dividerBox.y + dividerBox.height / 2,
    { steps: 10 },
  );
  await c.mouse.up();
  await checkViewerLayout();
  if (
    (await c
      .locator(".comment-pane")
      .evaluate((el) => Math.round(el.getBoundingClientRect().width))) !== 470
  )
    throw Error("Largeur personnalisée incorrecte");
  await c.locator('canvas[aria-label="Page 2 du document PDF"]').waitFor();
  await c.waitForTimeout(500);
  await c.locator("canvas").click({ position: { x: 120, y: 140 } });
  await c
    .locator("#commentBody")
    .fill("Remarque créée depuis le navigateur sur la deuxième page.");
  const firstPosition = await c
    .locator(".pin.draft")
    .evaluate((el) => el.style.left);
  await c.locator("canvas").click({ position: { x: 200, y: 160 } });
  const secondPosition = await c
    .locator(".pin.draft")
    .evaluate((el) => el.style.left);
  if (firstPosition === secondPosition)
    throw Error("Le repère n’a pas été déplacé");
  if (
    (await c.locator("#commentBody").inputValue()) !==
    "Remarque créée depuis le navigateur sur la deuxième page."
  )
    throw Error("Le texte a été perdu lors du déplacement");
  const clientCommentURL = "**/api/documents/*/comments";
  const { promise: sendDelay, resolve: resumeSend } = Promise.withResolvers();
  await c.route(clientCommentURL, async (route) => {
    await sendDelay;
    await route.continue();
  });
  const clientSend = c.getByRole("button", { name: "Envoyer", exact: true });
  try {
    await Promise.all([c.waitForRequest(clientCommentURL), clientSend.click()]);
    assert.ok(await clientSend.isDisabled());
    await c.getByRole("button", { name: "Cette page" }).click();
    assert.ok(await clientSend.isDisabled());
    await c.locator('[data-action="prev-page"]').click();
    await c.locator('.canvas-wrap[data-page="1"]').waitFor();
    assert.ok(await clientSend.isDisabled());
  } finally {
    resumeSend();
  }
  await c
    .getByText("Remarque créée depuis le navigateur sur la deuxième page.", {
      exact: true,
    })
    .waitFor();
  await c.unroute(clientCommentURL);
  if (
    (await c
      .locator(".comment-card p")
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize)) !== "14px"
  )
    throw Error("Taille des remarques incorrecte");
  await c.setViewportSize({ width: 768, height: 1024 });
  await c.locator("#documentPicker").waitFor();
  await checkViewerLayout();
  for (const width of narrowWidths) {
    await c.setViewportSize({ width, height: 900 });
    await waitForFittedPDF(c);
    await checkNarrowLayout(c, width, "visionneuse", [
      ".toolbar",
      ".viewer-head",
      ".comment-head",
    ]);
    for (const button of await c.locator(".toolbar .btn").all()) {
      const box = await button.boundingBox();
      assert.ok(box.width >= 36);
      assert.equal(box.width, box.height);
    }
  }
  await c.setViewportSize({ width: 390, height: 844 });
  const pinchArea = c.locator("#canvasArea");
  await waitForFittedPDF(c);
  const pinch = await pinchArea.evaluate((area) => {
    const wrap = area.querySelector(".canvas-wrap");
    const bounds = wrap.getBoundingClientRect();
    const x = bounds.left + bounds.width * 0.45;
    const y = bounds.top + bounds.height * 0.3;
    const event = (type, distance = 0, dx = 0, dy = 0) => {
      const touches = distance
        ? [-distance / 2, distance / 2].map(
            (offset, identifier) =>
              new Touch({
                identifier,
                target: area,
                clientX: x + dx + offset,
                clientY: y + dy,
              }),
          )
        : [];
      area.dispatchEvent(new TouchEvent(type, { touches, cancelable: true }));
    };
    const zoom = () => document.querySelector("#zoomVal").textContent;
    event("touchstart", 40);
    event("touchmove", 180);
    const max = zoom();
    event("touchmove", 10);
    const min = zoom();
    event("touchcancel");
    const cancelled = !wrap.style.transform && zoom() === "100 %";
    event("touchstart", 40);
    event("touchend");
    const unchanged = !wrap.style.transform && zoom() === "100 %";
    event("touchstart", 40);
    event("touchmove", 80, 8, 7);
    const preview = wrap.getBoundingClientRect();
    const size = zoom();
    wrap.dataset.pinchPreview = "true";
    return {
      max,
      min,
      cancelled,
      unchanged,
      size,
      widthRatio: preview.width / bounds.width,
      x: x + 8,
      y: y + 7,
      previewX: preview.left + preview.width * 0.45,
      previewY: preview.top + preview.height * 0.3,
    };
  });
  assert.equal(pinch.max, "400 %");
  assert.equal(pinch.min, "50 %");
  assert.ok(pinch.cancelled && pinch.unchanged);
  assert.equal(pinch.size, "200 %");
  assert.equal(pinch.widthRatio, 2);
  assert.ok(Math.abs(pinch.x - pinch.previewX) < 1);
  assert.ok(Math.abs(pinch.y - pinch.previewY) < 1);
  if (process.env.VALI_LAYOUT_SCREENSHOTS)
    await c.screenshot({ path: `${process.env.TEST_ARTIFACTS}/pincement.png` });
  const keptPreview = await pinchArea.evaluate((area) => {
    const wrap = area.querySelector("[data-pinch-preview]");
    area.dispatchEvent(new TouchEvent("touchend", { touches: [] }));
    return wrap?.isConnected && !!wrap.style.transform;
  });
  assert.ok(keptPreview);
  await c.locator("[data-pinch-preview]").waitFor({ state: "detached" });
  const finalPage = await pinchArea.locator(".canvas-wrap").boundingBox();
  assert.ok(Math.abs(finalPage.x + finalPage.width * 0.45 - pinch.x) < 2);
  assert.ok(Math.abs(finalPage.y + finalPage.height * 0.3 - pinch.y) < 2);
  await c.getByRole("button", { name: "Ajuster à la largeur" }).click();
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "100 %",
  );
  const drawn = await c.locator("canvas.page-canvas").elementHandle();
  await c.setViewportSize({ width: 390, height: 740 });
  await c.waitForTimeout(300);
  assert.equal(await drawn.evaluate((canvas) => canvas.isConnected), true);
  await c.setViewportSize({ width: 768, height: 1024 });
  await c.setViewportSize({ width: 1024, height: 900 });
  await checkViewerLayout();
  await c.setViewportSize({ width: 768, height: 1024 });
  if (
    (await c
      .locator(".comment-pane")
      .evaluate((el) => el.getBoundingClientRect().width)) > 370
  )
    throw Error("La largeur des remarques ne s’adapte pas à la tablette");
  await c.setViewportSize({ width: 1024, height: 900 });
  const documentsToggle = c.locator(".viewer-documents-toggle");
  await documentsToggle.waitFor();
  assert.equal(
    await documentsToggle.getAttribute("aria-label"),
    "Afficher les documents",
  );
  assert.equal(await c.locator(".viewer-side").isVisible(), false);
  await documentsToggle.click();
  await c.locator(".viewer-side").waitFor({ state: "visible" });
  assert.equal(await documentsToggle.getAttribute("aria-expanded"), "true");
  await c.keyboard.press("Escape");
  await c.locator(".viewer-side").waitFor({ state: "hidden" });
  assert.equal(await documentsToggle.getAttribute("aria-expanded"), "false");
  await c.setViewportSize({ width: 390, height: 844 });
  await divider.waitFor({ state: "hidden" });
  if (
    (await c
      .locator(".comment-pane")
      .evaluate((el) => Math.round(el.getBoundingClientRect().width))) !== 390
  )
    throw Error("La colonne doit occuper la largeur disponible sur mobile");

  await c.setViewportSize({ width: 1440, height: 950 });
  await c.locator("canvas").click({ position: { x: 150, y: 120 } });
  await c.locator("#commentBody").fill("Avis sur le dossier");
  await c.getByRole("button", { name: "Envoyer", exact: true }).click();
  await c.getByText("Avis sur le dossier", { exact: true }).waitFor();
  const timeline = c.locator(".comment-list .comment-card p");
  if ((await timeline.last().innerText()) !== "Avis sur le dossier")
    throw Error("Remarque hors de la chronologie");
  await c.locator("#commentBody").waitFor({ state: "hidden" });
  await c.screenshot({
    path: (process.env.TEST_ARTIFACTS || "/tmp") + "/vali-viewer.png",
  });
  await c
    .getByRole("button", { name: "Valider", exact: true })
    .click();
  await c.locator("dialog textarea[name=note]").fill("Brouillon de validation");
  c.once("dialog", (confirmation) => confirmation.accept());
  await c.getByRole("button", { name: "Annuler", exact: true }).click();
  await c
    .locator("#canvasArea")
    .dispatchEvent("wheel", { ctrlKey: true, deltaY: -24, cancelable: true });
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "105 %",
  );
  await c
    .locator("#canvasArea")
    .dispatchEvent("wheel", { ctrlKey: true, deltaY: -96, cancelable: true });
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "125 %",
  );
  await c.reload();
  await c.locator('canvas[aria-label="Page 2 du document PDF"]').waitFor();
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "125 %",
  );
  if ((await c.locator("#pageInput").inputValue()) !== "2")
    throw Error("Page perdue au rechargement");
  await c
    .getByRole("button", { name: "Ajuster à la largeur", exact: true })
    .click();
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "100 %",
  );
  await c.locator("#canvasArea").evaluate((area) => {
    for (let step = 0; step < 12; step++) {
      area.dispatchEvent(
        new WheelEvent("wheel", {
          ctrlKey: true,
          deltaY: -120,
          cancelable: true,
        }),
      );
    }
  });
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "400 %",
  );
  const canvasSize = await c
    .locator("canvas.page-canvas")
    .evaluate((canvas) => ({
      width: canvas.width,
      height: canvas.height,
      displayWidth: canvas.getBoundingClientRect().width,
    }));
  assert.ok(canvasSize.width * canvasSize.height <= 16_000_000);
  assert.ok(Math.max(canvasSize.width, canvasSize.height) <= 4096);
  assert.ok(canvasSize.displayWidth > 2000);
  assert.ok(canvasSize.width < canvasSize.displayWidth * 2);
  const widePage = c.locator("#canvasArea");
  // Vérifier la réinitialisation avant tout défilement natif au clavier.
  assert.deepEqual(
    await widePage.evaluate((area) => {
      area.scrollTo(200, 200);
      return [area.scrollLeft, area.scrollTop];
    }),
    [200, 200],
    "La page zoomée doit pouvoir défiler sur les deux axes",
  );
  await c.getByRole("button", { name: "Page précédente" }).click();
  await c.locator('canvas[aria-label="Page 1 du document PDF"]').waitFor();
  assert.deepEqual(
    await widePage.evaluate((area) => [area.scrollLeft, area.scrollTop]),
    [0, 0],
    "Le changement de page doit réinitialiser les deux axes",
  );
  await c
    .locator(".comment-card")
    .filter({
      hasText: "Remarque créée depuis le navigateur sur la deuxième page.",
    })
    .click();
  await c.locator('canvas[aria-label="Page 2 du document PDF"]').waitFor();
  await c.waitForFunction(() => {
    const area = document.querySelector("#canvasArea").getBoundingClientRect();
    const pin = document.querySelector(".pin.active")?.getBoundingClientRect();
    return (
      pin &&
      pin.left >= area.left &&
      pin.right <= area.right &&
      pin.top >= area.top &&
      pin.bottom <= area.bottom
    );
  });
  await widePage.evaluate((area) => {
    area.scrollLeft = 100;
  });
  await widePage.press("ArrowLeft");
  await c.waitForFunction(
    () => document.querySelector("#canvasArea").scrollLeft < 100,
  );
  assert.equal(await c.locator("#pageInput").inputValue(), "2");
  await c.getByRole("button", { name: "Ajuster à la largeur" }).click();
  await c.waitForFunction(
    () => document.querySelector("#zoomVal")?.textContent === "100 %",
  );
  await c.locator(".comment-card").first().waitFor();
  if (
    (await c
      .locator(".comment-pane")
      .evaluate((el) => Math.round(el.getBoundingClientRect().width))) !== 470
  )
    throw Error("Largeur perdue au rechargement");
  if (
    (await c
      .locator(".comment-card p")
      .first()
      .evaluate((el) => getComputedStyle(el).fontSize)) !== "14px"
  )
    throw Error("Taille de commentaire incorrecte au rechargement");
  const remark = c
    .locator(".comment-card")
    .filter({ hasText: "Avis sur le dossier" });
  await remark.getByRole("button", { name: "Modifier" }).click();
  await c.locator("#commentBody").fill("Avis corrigé");
  await c.getByRole("button", { name: "Enregistrer" }).click();
  await c.getByText("Avis corrigé", { exact: true }).waitFor();
  await c.getByRole("button", { name: "Valider", exact: true }).click();
  const clientNote = c.locator("dialog textarea[name=note]");
  assert.equal(await clientNote.getAttribute("maxlength"), "4000");
  if ((await clientNote.inputValue()) !== "")
    throw Error("La validation annulée a conservé le brouillon");
  await clientNote.fill("Avis global lors de la validation.");
  await c.getByRole("button", { name: "Valider définitivement" }).click();
  await c
    .getByText("Avis global lors de la validation.", { exact: true })
    .waitFor();
  assert.equal(await c.locator(".topbar .pill").count(), 0);
  await checkReviewPill(
    c.locator(".conversation-decision"),
    "Validé par le client",
    reviewPillStyles.completed,
  );
  const reviewAlert = a.getByRole("button", {
    name: "1 retour client",
    exact: true,
  });
  await reviewAlert.waitFor();
  const adminViewport = a.viewportSize();
  for (const width of [1440, 1024]) {
    await a.setViewportSize({ width, height: adminViewport.height });
    const alertBox = await reviewAlert.boundingBox();
    const sidebarBox = await a.locator(".sidebar").boundingBox();
    const alertCenter = alertBox.x + alertBox.width / 2;
    const sidebarCenter = sidebarBox.x + sidebarBox.width / 2;
    assert.ok(Math.abs(alertCenter - sidebarCenter) < 1);
  }
  await a.setViewportSize(adminViewport);
  await reviewAlert.click();
  await a.getByRole("button", { name: "Ouvrir la relecture" }).click();
  await a.getByText("Avis corrigé", { exact: true }).waitFor();
  await a
    .getByText("Avis global lors de la validation.", { exact: true })
    .waitFor();
  assert.equal(await a.locator("header .pill").count(), 0);
  await checkReviewPill(
    a.locator(".conversation-decision"),
    "Retour client",
    reviewPillStyles.action,
  );
  const annotated = await checkExport(
    c,
    "PDF annoté",
    `/api/documents/${d.id}/annotated`,
    "-annote.pdf",
  );
  if (
    !annotated.suggestedFilename().endsWith("-annote.pdf") ||
    !(await fs.readFile(await annotated.path()))
      .subarray(0, 5)
      .equals(Buffer.from("%PDF-"))
  )
    throw Error("Téléchargement du PDF annoté incorrect");
  await c.reload();
  if (await c.getByRole("button", { name: "Valider", exact: true }).count())
    throw Error("Le client peut valider une deuxième fois");
  if (await c.locator("#commentBody").count())
    throw Error("Le client peut commenter après validation");
  await a
    .getByRole("button", { name: "1 retour client", exact: true })
    .waitFor();
  await a.goto(BASE);
  await a.locator('.proj-row[data-id="' + p.id + '"]').click();
  const target = a.locator(".doc-row").filter({ hasText: "Plans à réviser" });
  await checkReviewPill(target, "Retour client", reviewPillStyles.action);
  const submittedPhase = a.locator(".phase").filter({ has: target });
  await submittedPhase
    .getByText("2 documents", { exact: true })
    .waitFor();
  await a.getByRole("button", { name: "Aperçu client", exact: true }).click();
  const submittedPreview = a.frameLocator("dialog.preview-dialog iframe");
  const previewRow = submittedPreview.locator(`.doc-row[data-id="${d.id}"]`);
  await checkReviewPill(
    previewRow,
    "Validé par le client",
    reviewPillStyles.completed,
  );
  await submittedPreview
    .locator(".phase")
    .filter({ has: previewRow })
    .getByText("2 documents", { exact: true })
    .waitFor();
  await a
    .getByRole("button", { name: "Fermer l’aperçu", exact: true })
    .click();
  await target.click();
  await a.locator("canvas.page-canvas").waitFor();
  await a
    .locator(".comment-card")
    .filter({ hasText: "Avis corrigé" })
    .waitFor();
  if (await a.getByRole("button", { name: "E-mail", exact: true }).count())
    throw Error("Le lecteur contient encore un bouton E-mail");
  await a.locator(".viewer-breadcrumb-project").click();
  if (await a.locator('[data-action="notify-client"]').count())
    throw Error("Ancien bouton d’e-mail encore présent sur un PDF");
  await a.locator('[data-action="project-mail"]').click();
  await a
    .locator("dialog")
    .getByRole("heading", { name: "Historique des e-mails" })
    .waitFor();
  await a
    .locator("dialog")
    .getByText("Nouveau document · client@example.com", { exact: true })
    .waitFor();
  await a
    .locator("dialog")
    .getByRole("button", { name: "Fermer", exact: true })
    .click();
  await a.locator(".doc-row").filter({ hasText: "Plans à réviser" }).click();
  await a
    .locator(".decision-box")
    .getByRole("button", { name: "Terminer", exact: true })
    .click();
  await a
    .locator("dialog textarea[name=note]")
    .fill("Vos remarques sont prises en compte, nous préparons la V2.");
  await a.getByRole("button", { name: "Valider définitivement" }).click();
  await a.getByText("Retour client validé.", { exact: true }).waitFor();
  if (
    await a
      .getByRole("button", { name: "Terminer", exact: true })
      .count()
  )
    throw Error("Le retour client peut être validé deux fois");
  await a.locator("#reviewAlerts").waitFor({ state: "hidden" });
  await a.locator("#commentBody").waitFor({ state: "hidden" });
  await c
    .getByText("Vos remarques sont prises en compte, nous préparons la V2.", {
      exact: true,
    })
    .waitFor();
  const responseLabel = "Terminé";
  assert.equal(await a.locator("header .pill").count(), 0);
  assert.equal(await c.locator(".topbar .pill").count(), 0);
  await checkReviewPill(
    a.locator(".conversation-decision"),
    responseLabel,
    reviewPillStyles.completed,
  );
  if (await c.locator("#commentBody").count())
    throw Error("Le client peut encore commenter après verrouillage");
  if (await c.getByRole("button", { name: "Valider", exact: true }).count())
    throw Error("Le client peut valider après verrouillage");
  await a.locator(".viewer-breadcrumb-project").click();
  await checkCompletedDocument(a, d.id, responseLabel);
  const lockedClient = await c.context().newPage();
  await lockedClient.goto(BASE + "/projet");
  await checkCompletedDocument(lockedClient, d.id, responseLabel);
  await lockedClient.close();
  await a.getByRole("button", { name: "Aperçu client", exact: true }).click();
  const lockedPreview = a.frameLocator("dialog.preview-dialog iframe");
  await checkCompletedDocument(lockedPreview, d.id, responseLabel, a);
  await a
    .getByRole("button", { name: "Fermer l’aperçu", exact: true })
    .click();
  await target.getByRole("button", { name: "Modifier le document" }).click();
  if (
    await a.locator("dialog input[type=checkbox], dialog [role=switch]").count()
  )
    throw Error("Une option de déverrouillage reste accessible");
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Document mis à jour.", { exact: true }).waitFor();
  await target.click();
  await a.locator("canvas.page-canvas").waitFor();
  if (await a.locator("#commentBody").count())
    throw Error("L’administration peut encore commenter après validation");
  await c
    .getByText("Les commentaires sont verrouillés.", { exact: true })
    .waitFor();
  await a
    .getByRole("link", { name: "Retour à l’accueil", exact: true })
    .click();
  await a.getByRole("heading", { name: "Vos projets" }).waitFor();
  assert.equal(
    await a.locator(".sidebar .studio-logo, .sidebar .side-footer").count(),
    0,
  );
  assert.equal(
    await a.locator(".brand-sub").innerText(),
    "ESPACE DE VALIDATION",
  );
  const menu = a.getByRole("button", { name: "Menu administrateur" });
  const actions = a.locator("#userActions");
  const about = actions.locator('[data-action="about"]');
  await menu.click();
  await actions.getByText("Administrateur").waitFor();
  assert.equal(
    await actions.locator(".user-identity .avatar").textContent(),
    await menu.locator(".avatar").textContent(),
  );
  assert.equal(await actions.locator(".user-menu-separator").count(), 3);
  for (const name of [
    "Paramètres du portail",
    "Mot de passe",
    "E-mail",
    "À propos de Vali",
    "Se déconnecter",
  ]) {
    assert.equal(
      await actions.getByRole("button", { name, exact: true }).count(),
      1,
    );
  }
  await menu.click();
  assert.ok(await actions.isHidden());
  await menu.click();
  await a.locator("h1").click();
  assert.ok(await actions.isHidden());
  await menu.press("Enter");
  await a.keyboard.press("Tab");
  assert.ok(
    await actions
      .locator('[data-action="identity"]')
      .evaluate((el) => el === document.activeElement),
  );
  await a.keyboard.press("Escape");
  assert.ok(await actions.isHidden());
  assert.ok(await menu.evaluate((el) => el === document.activeElement));
  await menu.click();
  await about.click();
  const aboutDialog = a.locator("dialog[open]");
  await aboutDialog
    .getByRole("heading", { name: "À propos de Vali", exact: true })
    .waitFor();
  assert.equal(new URL(a.url()).pathname, "/");
  const versionCard = aboutDialog
    .locator(".details")
    .filter({ has: a.getByRole("heading", { name: "Version", exact: true }) });
  await versionCard.getByText("Schéma SQLite", { exact: true }).waitFor();
  const settings = await a.request
    .get(BASE + "/api/settings")
    .then((response) => response.json());
  await versionCard
    .getByText(String(settings.schema_version).padStart(2, "0"), {
      exact: true,
    })
    .waitFor();
  const storageCard = aboutDialog
    .locator(".details")
    .filter({ has: a.getByRole("heading", { name: "Stockage" }) });
  assert.ok(
    (await storageCard.boundingBox()).y > (await versionCard.boundingBox()).y,
  );
  assert.equal(
    (await storageCard.boundingBox()).width,
    (await versionCard.boundingBox()).width,
  );
  await a.getByRole("progressbar", { name: /Part du volume/ }).waitFor();
  await a.getByText(/Mo stockés/).waitFor();
  await a.getByText("Mise à jour disponible", { exact: true }).waitFor();
  await a
    .getByText("Dernière version stable · v0.9.4", { exact: true })
    .waitFor();
  await a.keyboard.press("Escape");
  await aboutDialog.waitFor({ state: "hidden" });
  // Fermeture protégée : Échap avec modifications non enregistrées.
  await menu.click();
  await actions
    .getByRole("button", { name: "Mot de passe", exact: true })
    .click();
  const passwordDialog = a.locator("dialog[open]");
  await passwordDialog.waitFor();
  await a.locator("dialog input[name=current_password]").fill("brouillon");
  a.once("dialog", (confirmation) => confirmation.dismiss());
  await a.keyboard.press("Escape");
  assert.equal(await a.locator("dialog[open]").count(), 1);
  a.once("dialog", (confirmation) => confirmation.accept());
  await a.keyboard.press("Escape");
  await passwordDialog.waitFor({ state: "hidden" });
  // Clic extérieur : ferme une fenêtre sans modification.
  await menu.click();
  await actions.getByRole("button", { name: "E-mail", exact: true }).click();
  const emailDialog = a.locator("dialog[open]");
  await emailDialog.waitFor();
  await a.mouse.click(8, 8);
  await emailDialog.waitFor({ state: "hidden" });
  await menu.click();
  await actions.getByRole("button", { name: "E-mail", exact: true }).click();
  await a.locator("dialog[open]").waitFor();
  await a.getByRole("button", { name: "Modèles d’e-mails" }).click();
  await a
    .locator("dialog[open]")
    .getByRole("heading", { name: "Modèles d’e-mails" })
    .waitFor();
  await a.locator(".dialog-foot").scrollIntoViewIfNeeded();
  for (const width of narrowWidths) {
    await a.setViewportSize({ width, height: 900 });
    await checkNarrowLayout(a, width, "dialogue", [
      "dialog",
      ".dialog-body",
      ".dialog-foot",
    ]);
    const buttons = await a
      .locator(".dialog-foot .btn")
      .evaluateAll((items) =>
        items.map((button) => button.getBoundingClientRect().toJSON()),
      );
    assert.ok(buttons.every((button) => button.width >= 120));
    if (width <= 560) {
      assert.ok(buttons.every((button) => button.height >= 44));
      assert.equal(buttons[0].top, buttons[1].top);
    }
  }
  await a.setViewportSize({ width: 1440, height: 950 });
  for (const name of ["document_body", "reminder_body"]) {
    assert.equal(
      await a
        .locator("dialog textarea[name=" + name + "]")
        .getAttribute("maxlength"),
      "6000",
    );
  }
  await a
    .locator("dialog input[name=reminder_subject]")
    .fill("Rappel navigateur {document}");
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Modèles enregistrés.", { exact: true }).waitFor();
  await menu.click();
  await actions.getByRole("button", { name: "E-mail", exact: true }).click();
  await a.locator("dialog input[name=host]").waitFor();
  await a.getByRole("button", { name: "Annuler", exact: true }).click();
  await menu.click();
  await actions
    .getByRole("button", { name: "Mot de passe", exact: true })
    .click();
  await a.locator("dialog input[name=current_password]").fill(adminPassword);
  const newAdmin = "Admin-Browser-Test-2026!";
  await a.locator("dialog input[name=password]").fill(newAdmin);
  await a.locator("dialog input[name=confirm_password]").fill(newAdmin);
  await a
    .getByRole("button", { name: "Modifier le mot de passe", exact: true })
    .click();
  await a
    .getByText("Mot de passe administrateur modifié. Reconnectez-vous.", {
      exact: true,
    })
    .waitFor();
  await a.locator("#loginForm input[name=password]").fill(newAdmin);
  await a.getByRole("button", { name: "Accéder" }).click();
  await a.getByRole("heading", { name: "Vos projets" }).waitFor();
  await menu.click();
  await actions
    .getByRole("button", { name: "Paramètres du portail", exact: true })
    .click();
  await a
    .locator("dialog[open]")
    .getByRole("heading", { name: "Paramètres du portail", exact: true })
    .waitFor();
  await a.screenshot({
    path: (process.env.TEST_ARTIFACTS || "/tmp") + "/vali-go-settings.png",
  });
  await a.getByRole("button", { name: "Annuler", exact: true }).click();
  const desktopViewport = a.viewportSize();
  await a.setViewportSize({ width: 320, height: 640 });
  const assertMobileWidth = async () => {
    if (
      await a.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("Débordement horizontal des paramètres sur smartphone");
    if (await a.locator("dialog[open]").count()) {
      if (
        await a
          .locator("dialog")
          .evaluate((el) => el.scrollWidth > el.clientWidth)
      )
        throw Error("Débordement horizontal de la fenêtre sur smartphone");
    }
  };
  await assertMobileWidth();
  await openMobileDrawer();
  await mobileAction("À propos de Vali").click();
  await a.getByRole("progressbar", { name: /Part du volume/ }).waitFor();
  assert.equal(await sidebar.isVisible(), false);
  await assertMobileWidth();
  assert.ok(
    (await storageCard.boundingBox()).y > (await versionCard.boundingBox()).y,
  );
  assert.equal(
    (await storageCard.boundingBox()).width,
    (await versionCard.boundingBox()).width,
  );
  await a.keyboard.press("Escape");
  await a.locator("dialog[open]").waitFor({ state: "hidden" });
  for (const name of ["Paramètres du portail", "Mot de passe", "E-mail"]) {
    await openMobileDrawer();
    await mobileAction(name).click();
    await a.locator("dialog[open]").waitFor();
    assert.equal(await sidebar.isVisible(), false);
    await assertMobileWidth();
    await a.getByRole("button", { name: "Annuler", exact: true }).click();
  }
  await openMobileDrawer();
  await mobileAction("Paramètres du portail").click();
  await a.locator("dialog input[name=portal_name]").waitFor();
  await assertMobileWidth();
  await a
    .locator("dialog input[name=portal_name]")
    .fill("Portail de relecture");
  await a
    .locator("dialog input[name=studio_name]")
    .fill("Organisation navigateur");
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Identité enregistrée.", { exact: true }).waitFor();
  if (desktopViewport) await a.setViewportSize(desktopViewport);
  if ((await a.title()) !== "Portail de relecture — Organisation navigateur")
    throw Error("Titre administrateur non personnalisé");
  await a
    .locator(".topbar .brand-name")
    .filter({ hasText: "Portail de relecture" })
    .waitFor();
  const headerBrand = await a.locator(".topbar .brand").boundingBox();
  assert.ok(
    headerBrand && headerBrand.x >= 14,
    "L’en-tête doit conserver un retrait gauche",
  );
  await c.reload();
  await c.locator("canvas.page-canvas").waitFor();
  if (
    (await c.title()) !==
    d.name + " — Portail de relecture — Organisation navigateur"
  )
    throw Error("Nom client non personnalisé");
  await category("all").click();
  await a.locator(".proj-row").filter({ hasText: "Projet navigateur" }).click();
  await a
    .locator(".doc-row")
    .filter({ hasText: "Plan UI" })
    .getByRole("button", { name: "Modifier le document" })
    .click();
  await a.getByRole("button", { name: "Supprimer le document" }).click();
  await a.locator("dialog input[name=confirmation]").fill("SUPPRIMER");
  await a.getByRole("button", { name: "Supprimer définitivement" }).click();
  await a.getByText("Suppression effectuée.", { exact: true }).waitFor();
  await a.locator('[data-action="project-edit"]').click();
  const projectEmail = a.locator("dialog input[name=email]");
  const initialEmail = await projectEmail.inputValue();
  await projectEmail.fill("nouvelle-adresse@example.com");
  a.once("dialog", async (confirmation) => {
    assert.match(confirmation.message(), /révoquera le lien/);
    await confirmation.dismiss();
  });
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await projectEmail.fill(initialEmail);
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a.getByText("Projet mis à jour.", { exact: true }).waitFor();
  await a.locator('[data-action="project-edit"]').click();
  await projectEmail.fill("nouvelle-adresse@example.com");
  a.once("dialog", (confirmation) => confirmation.accept());
  await a.getByRole("button", { name: "Enregistrer", exact: true }).click();
  await a
    .locator(".communication-client")
    .getByText("nouvelle-adresse@example.com")
    .waitFor();
  await a.getByRole("button", { name: "Accès coupé", exact: true }).waitFor();
  await a.locator('[data-action="project-edit"]').click();
  await a.getByRole("button", { name: "Supprimer le projet" }).click();
  await a.locator("dialog input[name=confirmation]").fill("SUPPRIMER");
  await a.getByRole("button", { name: "Supprimer définitivement" }).click();
  await a.getByRole("heading", { name: "Vos projets" }).waitFor();
  if (await a.locator(".proj-row").filter({ hasText: "Projet navigateur" }).count())
    throw Error("Le projet supprimé reste visible");
  await menu.click();
  assert.equal(
    await quickLinks.filter({ hasText: "Projet navigateur" }).count(),
    0,
  );
  await actions.getByRole("button", { name: "Se déconnecter" }).click();
  await a.locator("#loginForm").waitFor();
  console.log("Changement administrateur dans le navigateur : OK");
  console.log(
    "Tests navigateur : OK (connexion admin/client, création projet, régénération du lien, upload, verrouillage, PDF multipage, marqueur, confirmation unique et verrouillage définitif, masquage des phases traitées)",
  );
} finally {
  await browser.close();
}
