import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { test } from "node:test";
import assert from "node:assert/strict";

test("all six admin views use the same compact page heading", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const css = await readFile(new URL("../admin.css", import.meta.url), "utf8");

  assert.equal((html.match(/class="[^"]*\bconsole-page-heading\b/g) || []).length, 6);
  assert.match(html, /data-view="admins"[\s\S]*?PENGURUSAN AKAUN ADMIN[\s\S]*?<h1 class="view-heading">Akaun Admin<\/h1>/);
  assert.match(css, /console-page-heading \.view-label[\s\S]*?font: 800 22px/);
  assert.match(css, /console-page-heading \.view-heading[\s\S]*?font: 700 28px/);
  assert.match(css, /\[data-view="master-list"\] \.console-page-heading \.view-label[\s\S]*?font: 800 22px/);
  assert.match(css, /\[data-view="master-list"\] \.console-page-heading \.view-heading[\s\S]*?font: 700 28px/);
});

test("a successful invitation clears the form and reports success", async () => {
  const handlers = {};
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        hidden: true,
        value: "",
        textContent: "",
        classList: { toggle() {} },
        addEventListener(type, handler) { handlers[`${id}:${type}`] = handler; },
        querySelector() { return { disabled: false }; },
        replaceChildren() {},
        reset() { this.resetCalled = true; }
      });
    }
    return elements.get(id);
  }
  const client = {
    auth: {
      getSession: async () => ({ data: { session: { user: { id: "master" } } }, error: null }),
      onAuthStateChange() {}
    },
    from: () => ({ select: () => ({ eq: () => ({
      maybeSingle: async () => ({ data: { name: "Master", role: "master_admin" }, error: null })
    }) }) }),
    functions: {
      invoke: async (_name, { body }) => ({
        data: body.action === "list" ? { admins: [] } : body.action === "capabilities" ? { roles: true } : {},
        error: null
      })
    }
  };
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: element,
    querySelectorAll: () => [],
    querySelector: () => ({ hidden: true })
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document,
    window: { supabase: { createClient: () => client } },
    location: { hash: "" },
    sessionStorage: { getItem: () => null, removeItem() {} },
    URLSearchParams,
    setTimeout
  });
  element("invite-name").value = "Admin";
  element("invite-email").value = "admin@example.test";
  element("invite-role").value = "data_admin";
  await new Promise((resolve) => setImmediate(resolve));
  const event = { currentTarget: element("invite-form"), preventDefault() {} };
  const submitted = handlers["invite-form:submit"](event);
  event.currentTarget = null;
  await submitted;

  assert.equal(element("invite-form").resetCalled, true);
  assert.match(element("message").textContent, /Jemputan dihantar/);
});
test("catalog navigation switches between plan and reward groups and their subpanels", async () => {
  function tab(name, group) {
    return {
      dataset: { catalogTab: name, tabGroup: group },
      classList: { toggle(_name, active) { this.active = active; } },
      setAttribute(_name, value) { this.pressed = value; },
      addEventListener(_type, handler) { this.click = handler; }
    };
  }
  const tabs = [tab("catalog", "plan"), tab("preview", "plan"), tab("settings", "plan"),
    tab("campaign", "reward"), tab("reward-preview", "reward"), tab("settings", "reward")];
  const groups = ["plan", "reward"].map((name) => ({
    dataset: { catalogGroup: name },
    classList: { toggle(_name, active) { this.active = active; } },
    setAttribute(_name, value) { this.pressed = value; },
    addEventListener(_type, handler) { this.click = handler; },
  }));
  const groupPanels = ["plan", "reward"].map((name) => ({
    dataset: { catalogGroupPanel: name }, hidden: name !== "plan",
  }));
  const subtabs = ["plan", "reward"].map((name) => ({
    dataset: { catalogSubtabs: name }, hidden: name !== "plan",
  }));
  const panels = [
    { dataset: { catalogPanel: "catalog" }, hidden: false },
    { dataset: { catalogPanel: "preview" }, hidden: true },
    { dataset: { catalogPanel: "settings" }, hidden: true },
    { dataset: { catalogPanel: "campaign" }, hidden: true },
    { dataset: { catalogPanel: "reward-preview" }, hidden: true },
  ];
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: () => ({ addEventListener() {}, textContent: "" }),
    querySelectorAll: (selector) => selector === "[data-catalog-tab]" ? tabs :
      selector === "[data-catalog-panel]" ? panels :
      selector === "[data-catalog-group]" ? groups :
      selector === "[data-catalog-group-panel]" ? groupPanels :
      selector === "[data-catalog-subtabs]" ? subtabs : []
  };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
    document, window: {}
  });

  tabs[1].click();
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, false);
  assert.equal(panels[2].hidden, true);
  assert.equal(tabs[0].pressed, "false");
  assert.equal(tabs[1].pressed, "true");

  groups[1].click();
  assert.equal(groupPanels[0].hidden, true);
  assert.equal(groupPanels[1].hidden, false);
  assert.equal(groups[1].pressed, "true");
  assert.equal(subtabs[0].hidden, true);
  assert.equal(subtabs[1].hidden, false);
  assert.equal(panels[3].hidden, false);
  tabs[4].click();
  assert.equal(panels[3].hidden, true);
  assert.equal(panels[4].hidden, false);
  tabs[5].click();
  assert.equal(panels[2].hidden, false);
  assert.equal(tabs[2].pressed, "false");
  assert.equal(tabs[5].pressed, "true");
  groups[0].click();
  assert.equal(groupPanels[0].hidden, false);
  assert.equal(subtabs[0].hidden, false);
  assert.equal(subtabs[1].hidden, true);
  assert.equal(panels[0].hidden, false);
  tabs[2].click();
  assert.equal(panels[0].hidden, true);
  assert.equal(panels[1].hidden, true);
  assert.equal(panels[2].hidden, false);
  assert.equal(tabs[2].pressed, "true");
});

test("catalog shows two primary groups and tags rewards to a plan", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  const primaryTabs = html.match(/<div class="catalog-tabs"[\s\S]*?<\/div>/)?.[0] || "";
  assert.equal((primaryTabs.match(/data-catalog-group=/g) || []).length, 2);
  assert.match(html, /data-catalog-subtabs="plan"[\s\S]*?Tambah Plan Baru[\s\S]*?Katalog Plan[\s\S]*?Pembayar/);
  assert.match(html, /data-catalog-subtabs="reward"[\s\S]*?Tambah Reward Baru[\s\S]*?Katalog Reward[\s\S]*?Pembayar/);
  assert.match(html, /Tag Katalog Plan \(wajib\)<select id="reward-plan-catalogs" multiple required/);
  assert.match(html, /id="catalog-plan-code"[^>]*pattern="\[A-Za-z0-9\]\+-\[0-9\]\{2,\}"/);
  assert.match(html, /<th>PEMBAYAR<\/th><th>KOD PLAN<\/th><th>NAMA PLAN<\/th>/);
});

test("catalog preview renders saved tiers and respects delete permission", async () => {
  class Element {
    constructor(tagName = "div") {
      this.tagName = tagName.toUpperCase();
      this.children = [];
      this.attributes = {};
      this._text = "";
    }
    set textContent(value) { this._text = value; this.children = []; }
    get textContent() { return this._text + this.children.map((child) => child.textContent).join(""); }
    append(...children) { this.children.push(...children); }
    replaceChildren(...children) { this._text = ""; this.children = children; }
    setAttribute(name, value) { this.attributes[name] = value; }
    addEventListener(type, handler) { this[type] = handler; }
  }
  const elements = new Map();
  const element = (id) => {
    if (!elements.has(id)) elements.set(id, new Element());
    return elements.get(id);
  };
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: element,
    createElement: (tag) => new Element(tag),
    querySelectorAll: () => [],
  };
  const context = { document, window: {} };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), context);
  const plan = {
    id: "p1", name: "RBO SI", payer_id: "c1", starts_on: "2026-10-01",
    ends_on: null, is_active: true,
    tier_config: {
      columns: [{ id: "modal", label: "Modal" }, { id: "reward", label: "Imbuhan" }],
      modalColumnId: "modal",
      tiers: [
        { amounts: { modal: "50", reward: "8,300,000" }, payoutTotal: "8,300,000", additionalReward: "Hadiah" },
        { amounts: { modal: "100", reward: "9,000,000" }, payoutTotal: "9,000,000", additionalReward: "" },
      ],
    },
  };
  const options = {
    plans: [plan], payers: [{ id: "c1", name: "BILLION" }], selectedId: null,
    today: "2026-10-01", canEdit: true, canDelete: false, onSelect() {}, onEdit() {}, onDelete() {},
  };
  assert.equal(context.renderCatalogPreview(options), "p1");
  const findClass = (node, name) => node.className === name
    ? node : node.children.map((child) => findClass(child, name)).find(Boolean);
  const chart = findClass(element("catalog-preview-detail"), "catalog-chart");
  assert.equal(findClass(chart, "catalog-chart-title").textContent, "RBO SI");
  assert.match(findClass(chart, "catalog-chart-dates").textContent, /Tarikh buka: 01\/10\/2026/);
  assert.match(findClass(chart, "catalog-chart-dates").textContent, /Tarikh tutup: Tidak ditetapkan/);
  const table = findClass(chart, "catalog-preview-table");
  assert.equal(table.attributes["aria-label"], "Jadual tier RBO SI");
  assert.equal(table.children[0].children[0].children[1].textContent, "Modal (RM)");
  assert.equal(table.children[1].children.length, 2);
  assert.match(table.textContent, /8,300,000/);
  assert.match(table.textContent, /9,000,000/);
  assert.match(element("catalog-preview-detail").textContent, /8,300,000/);
  assert.match(element("catalog-preview-detail").textContent, /Hadiah/);
  assert.match(element("catalog-preview-detail").textContent, /Tidak ditetapkan/);
  assert.match(element("catalog-preview-detail").textContent, /Pembayar: BILLION/);
  assert.match(element("catalog-preview-detail").textContent, /BUKA/);
  assert.match(element("catalog-preview-detail").textContent, /Edit Plan/);
  assert.doesNotMatch(element("catalog-preview-detail").textContent, /Salin Plan/);
  assert.doesNotMatch(element("catalog-preview-detail").textContent, /Padam Plan/);
  context.renderCatalogPreview({ ...options, canDelete: true });
  assert.match(element("catalog-preview-detail").textContent, /Padam Plan/);
  context.renderCatalogPreview({ ...options, plans: [] });
  assert.match(element("catalog-preview-detail").textContent, /Tiada plan/);
  const reward = { ...plan, id: "r1", name: "Reward A", is_active: false, catalog_plan_ids: ["p1"] };
  context.renderCatalogPreview({
    ...options, kind: "reward", plans: [reward], linkedPlans: [plan], canDelete: false,
  });
  assert.match(element("reward-preview-detail").textContent, /Reward A/);
  assert.match(element("reward-preview-detail").textContent, /Plan ditag: RBO SI/);
  assert.match(element("reward-preview-detail").textContent, /8,300,000/);
  assert.match(element("reward-preview-detail").textContent, /Edit Reward/);
  assert.match(element("reward-preview-detail").textContent, /TUTUP MANUAL/);
  assert.equal(findClass(element("reward-preview-detail"), "catalog-chart-title").textContent, "Reward A");
  assert.equal(findClass(element("reward-preview-detail"), "catalog-preview-table").attributes["aria-label"], "Jadual tier Reward A");
  assert.equal(findClass(element("reward-preview-detail"), "catalog-preview-table").children[0].children[0].children[1].textContent, "Modal (RM)");
  assert.doesNotMatch(element("reward-preview-detail").textContent, /Padam Reward/);
  assert.doesNotMatch(element("reward-preview-detail").textContent, /TIDAK AKTIF|Salin Plan/);
  let deletedReward;
  context.renderCatalogPreview({
    ...options, kind: "reward", plans: [reward], linkedPlans: [plan], canDelete: true,
    onDelete: (selected) => { deletedReward = selected; },
  });
  const findButton = (node) => node.textContent === "Padam Reward" && node.tagName === "BUTTON"
    ? node : node.children.map(findButton).find(Boolean);
  const deleteButton = findButton(element("reward-preview-detail"));
  assert.ok(deleteButton);
  deleteButton.click();
  assert.equal(deletedReward.id, "r1");
  context.renderCatalogPreview({ ...options, kind: "reward", plans: [] });
  assert.match(element("reward-preview-detail").textContent, /Tiada Reward/);
});

test("dashboard uses the top navigation and member controls", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  assert.match(html, /<span>MASTER<br \/>LIST<\/span>/);
  assert.match(html, /<span>KATALOG<br \/>PLAN<\/span>/);
  assert.match(html, /<span>AKSES<br \/>AHLI<\/span>/);
  assert.match(html, /<span>TONG<br \/>SAMPAH<\/span>/);
  assert.match(html, /<span>AKAUN<br \/>ADMIN<\/span>/);
  assert.match(html, /<span>LOG<br \/>AKTIVITI<\/span>/);
  assert.match(html, /class="dashboard-heading console-page-heading"/);
  assert.doesNotMatch(html, /BLT Cloud CRM/);
  assert.match(html, /id="master-list-title">PENGURUSAN PEMBELIAN AHLI<\/div>/);
  assert.match(html, /PENGURUSAN PEMBELIAN AHLI[\s\S]*?<h1 class="view-heading">Masterlist Ahli<\/h1>/);
  assert.match(html, /class="dashboard-heading console-page-heading"[\s\S]*?class="display-row"/);
  assert.match(html, /class="display-row"[\s\S]*?id="display-settings-toggle"/);
  assert.match(html, /id="member-purchase"/);
  assert.match(html, /<\/div>\s*<div class="member-actions">/);
  assert.doesNotMatch(html, /Sandaran Penuh/);
  assert.doesNotMatch(html, /<div class="member-actions">[\s\S]*?Sandaran Penuh/);
  assert.match(html, /class="dashboard-heading console-page-heading"/);
});

test("plan and reward forms identify payers as Pembayar", async () => {
  const html = await readFile(new URL("../admin.html", import.meta.url), "utf8");
  assert.match(html, /data-catalog-tab="settings"[^>]*>Pembayar<\/button>/);
  assert.match(html, /<h2 id="payer-title">PEMBAYAR<\/h2>/);
  assert.match(html, /<label>Pembayar\s*<select id="catalog-plan-payer"/);
  assert.match(html, /<label>Pembayar<select id="reward-plan-payer"/);
});

test("catalog remains hidden until the server confirms automatic status and deletion support", async () => {
    for (const [capabilities, visible, importEnabled] of [
      [{ catalog: true }, false, false],
      [{ catalog: true, tierTotals: true }, false, false],
      [{ catalog: true, tierTotals: true, masterOnlyDelete: true }, false, false],
      [{ catalog: true, tierTotals: true, masterOnlyDelete: true, autoStatus: true }, true, false],
      [{ catalog: true, tierTotals: true, masterOnlyDelete: true, autoStatus: true, catalogImports: true }, true, true],
      [{ catalog: true, tierTotals: true, catalogDeleteRoles: true, autoStatus: true, catalogImports: true }, true, true],
    ]) {
      const elements = new Map();
      const element = (id) => {
        if (!elements.has(id)) elements.set(id, {
          hidden: true, value: "", textContent: "",
          classList: { toggle() {} },
          addEventListener() {},
          querySelector() { return { disabled: false }; },
          replaceChildren() {},
        });

        return elements.get(id);
      };
      const client = {
        auth: {
          getSession: async () => ({ data: { session: { user: { id: "master" } } }, error: null }),
          onAuthStateChange() {},
        },
        from: () => ({ select: () => ({ eq: () => ({
          maybeSingle: async () => ({ data: { name: "Master", role: "master_admin" }, error: null }),
        }) }) }),
        functions: {
          invoke: async (name, { body }) => ({
            data: name === "manage-catalog" ? capabilities :
              body.action === "list" ? { admins: [] } : { roles: true },
            error: null,
          }),
        },
      };
      const document = {
        body: { classList: { toggle() {} } },
        getElementById: element,
        querySelectorAll: () => [],
        querySelector: () => ({ hidden: true }),
      };
      runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), {
        document, window: { supabase: { createClient: () => client } },
        location: { hash: "" }, sessionStorage: { getItem: () => null, removeItem() {} },
        URLSearchParams, setTimeout,
      });

      await new Promise((resolve) => setImmediate(resolve));
      assert.equal(element("catalog-content").hidden, !visible);
      assert.equal(element("catalog-import").disabled, !importEnabled);
      assert.equal(element("campaign-import").disabled, !importEnabled);
    }
  });

test("automatic status follows inclusive Malaysia dates and manual closure", async () => {
  const document = {
    body: { classList: { toggle() {} } },
    getElementById: () => ({ addEventListener() {}, textContent: "" }),
    querySelectorAll: () => [],
  };
  const context = { document, window: {} };
  runInNewContext(await readFile(new URL("../admin.js", import.meta.url), "utf8"), context);
  const record = { is_active: true, starts_on: "2027-01-02", ends_on: "2027-01-03" };
  assert.equal(context.malaysiaDate(new Date("2027-01-01T15:59:59Z")), "2027-01-01");
  assert.equal(context.malaysiaDate(new Date("2027-01-01T16:00:00Z")), "2027-01-02");
  assert.equal(context.catalogStatus(record, "2027-01-01").text, "BELUM BUKA");
  assert.equal(context.catalogStatus(record, "2027-01-02").text, "BUKA");
  assert.equal(context.catalogStatus(record, "2027-01-03").text, "BUKA");
  assert.equal(context.catalogStatus(record, "2027-01-04").text, "TUTUP");
  assert.equal(context.catalogStatus({ ...record, is_active: false }, "2027-01-02").text, "TUTUP MANUAL");
  assert.equal(context.catalogStatus({ is_active: true, starts_on: null, ends_on: null }, "2027-01-02").text, "BUKA");
});
