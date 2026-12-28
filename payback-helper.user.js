// ==UserScript==
// @name            Payback Helper
// @namespace       https://github.com/hannesgao
// @version         0.4.0
// @description     Aktiviert alle noch nicht aktivierten eCoupons im PAYBACK Coupon-Center mit einem Klick und listet Geschenkkarten-Coupons separat auf
// @description:en  Activates all not-yet-activated eCoupons in the PAYBACK coupon center with one click and lists gift card coupons separately
// @author          Hannes Gao
// @license         MIT
// @homepageURL     https://github.com/hannesgao/Payback-Helper-Script
// @supportURL      https://github.com/hannesgao/Payback-Helper-Script/issues
// @updateURL       https://raw.githubusercontent.com/hannesgao/Payback-Helper-Script/main/payback-helper.user.js
// @downloadURL     https://raw.githubusercontent.com/hannesgao/Payback-Helper-Script/main/payback-helper.user.js
// @match           https://www.payback.de/coupons*
// @icon            https://www.google.com/s2/favicons?sz=64&domain=payback.de
// @run-at          document-idle
// @grant           none
// ==/UserScript==

(function () {
  'use strict';

  // Jeder nicht aktivierte Coupon hat genau einen Button
  // data-testid="coupon-button-<id>-not_activated"
  // ("Jetzt aktivieren", vereinzelt "JETZT TEILNEHMEN" – gleicher Aktivierungs-Flow).
  const SELECTOR = 'button[data-testid^="coupon-button-"][data-testid$="-not_activated"]';
  const MIN_DELAY_MS = 250;    // Mindestpause zwischen zwei Aktivierungen
  const TIMEOUT_MS = 6000;     // max. Wartezeit auf die Antwort einer Aktivierung

  const attempted = new Set();
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const couponId = (b) => b.dataset.testid.replace(/^coupon-button-|-not_activated$/g, '');

  const nextButton = () =>
    [...document.querySelectorAll(SELECTOR)].find(
      (b) => !attempted.has(couponId(b)) && !b.disabled && !b.classList.contains('Mui-disabled')
    );

  const pendingCount = () =>
    [...document.querySelectorAll(SELECTOR)].filter((b) => !attempted.has(couponId(b))).length;

  // Nach dem Klick zeigt MUI einen Ladezustand; danach verschwindet der Button
  // bzw. wird durch "Vor Ort / Online einlösen" ersetzt.
  async function waitForActivation(btn) {
    const start = Date.now();
    await sleep(MIN_DELAY_MS);
    while (Date.now() - start < TIMEOUT_MS) {
      const done =
        !btn.isConnected ||
        !btn.matches(SELECTOR) ||
        (!btn.classList.contains('MuiButton-loading') && !btn.disabled && Date.now() - start > 800);
      if (done) return;
      await sleep(150);
    }
  }

  let running = false;

  async function activateAll(ui) {
    if (running) {
      running = false; // zweiter Klick = abbrechen
      return;
    }
    running = true;
    const total = pendingCount();
    let done = 0;

    let btn;
    while (running && (btn = nextButton())) {
      attempted.add(couponId(btn));
      btn.scrollIntoView({ block: 'center', behavior: 'instant' });
      btn.click();
      await waitForActivation(btn);
      done++;
      ui.textContent = `Aktiviere… ${done}/${total}  (Klick = Stopp)`;
    }

    const stopped = !running;
    running = false;
    ui.textContent = stopped ? `Gestoppt nach ${done}` : done ? `✓ ${done} Coupons aktiviert` : 'Keine offenen Coupons';
    setTimeout(updateLabel, 5000);
  }

  let ui;
  function updateLabel() {
    if (!ui || running) return;
    const n = document.querySelectorAll(SELECTOR).length;
    const label = n ? `Alle ${n} Coupons aktivieren` : 'Alle Coupons aktivieren';
    // Nur bei Änderung schreiben, sonst löst der MutationObserver sich selbst aus
    if (ui.textContent !== label) ui.textContent = label;
  }

  // --- Geschenkkarten-Liste -------------------------------------------------

  const CARD_SELECTOR = '[data-testid^="coupon-"][coupon-id^="coupon-"]';
  // PAYBACK schreibt meist nur "Gutscheine"; Rabatt-/Gutscheincodes sind nicht gemeint
  const GIFT_CARD = '(?:geschenk[-\\s]?karte|gutschein(?![-\\s]?code)|gift\\s?-?card)';
  const GIFT_CARD_RE = new RegExp(GIFT_CARD, 'i');
  // "nicht auf Geschenkkarten", "Geschenkkarten ausgenommen" usw. sind keine Treffer
  const EXCLUDED_RE = new RegExp(
    `(?:\\bnicht\\b|\\bkeine?n?\\b|\\bohne\\b|\\baußer\\b|\\bausgenommen\\b|\\bausgeschlossen\\b)[^.!;:]*${GIFT_CARD}` +
    `|${GIFT_CARD}\\S*\\s+(?:sind\\s+)?(?:ausgenommen|ausgeschlossen|nicht)`,
    'i'
  );

  // Partner, die ausschließlich Gutscheine verkaufen (EveryWish, Wunschgutschein, PAYBACK/IKEA Gutscheine)
  const GIFT_CARD_PARTNER_RE = /everywish|gutschein/i;
  // Allgemeine Prämienshop-Coupons gelten evtl. auch für Gutscheine
  const MAYBE_RE = /prämienbestellung/i;

  // Der Partnername steht nicht im DOM, nur in den React-Props der Karte.
  // Fehlt er (z. B. nach einem React-Update), greift weiterhin die Textsuche.
  function partnerName(card) {
    const key = Object.keys(card).find((k) => k.startsWith('__reactFiber$'));
    let fiber = key && card[key];
    for (let i = 0; fiber && i < 15; i++, fiber = fiber.return) {
      const coupon = fiber.memoizedProps?.coupon;
      if (coupon) return String(coupon.partnerName || coupon.partnerDisplayName || '');
    }
    return '';
  }

  const cleanText = (el) => (el ? el.textContent.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim() : '');

  function readCoupon(card) {
    const id = card.getAttribute('coupon-id').replace(/^coupon-/, '');
    const part = (name) => card.querySelector(`[data-testid="coupon-${name}-${CSS.escape(id)}"]`);
    const description = cleanText(part('headline-description'));
    const headline = part('headline');
    return {
      id,
      partner: partnerName(card),
      label: cleanText(headline && headline.firstElementChild),
      description,
      restriction: cleanText(part('frontside-restriction')),
      validity: cleanText(part('validity')),
      logo: part('partner-logo')?.querySelector('img')?.getAttribute('src') || '',
      open: !!card.querySelector(SELECTOR),
    };
  }

  // 'sure' | 'maybe' | null
  function giftCardMatch(c) {
    const texts = [`${c.label} ${c.description}`, c.restriction];
    if (GIFT_CARD_PARTNER_RE.test(c.partner)) return 'sure';
    if (texts.some((t) => GIFT_CARD_RE.test(t) && !EXCLUDED_RE.test(t))) return 'sure';
    if (texts.some((t) => EXCLUDED_RE.test(t))) return null;
    return MAYBE_RE.test(texts[0]) ? 'maybe' : null;
  }

  function giftCardCoupons() {
    const byId = new Map(); // die Seite rendert Coupons anfangs teils doppelt
    for (const card of document.querySelectorAll(CARD_SELECTOR)) {
      const coupon = readCoupon(card);
      if (byId.has(coupon.id)) continue;
      const match = giftCardMatch(coupon);
      if (match) byId.set(coupon.id, { ...coupon, match });
    }
    const all = [...byId.values()];
    return [...all.filter((c) => c.match === 'sure'), ...all.filter((c) => c.match === 'maybe')];
  }

  function el(tag, style, text) {
    const node = document.createElement(tag);
    Object.assign(node.style, style);
    if (text) node.textContent = text;
    return node;
  }

  function showCoupon(id) {
    const card = [...document.querySelectorAll(`[coupon-id="coupon-${CSS.escape(id)}"]`)]
      .find((c) => c.getClientRects().length);
    if (!card) return;
    card.scrollIntoView({ block: 'center', behavior: 'smooth' });
    card.animate(
      [{ boxShadow: '0 0 0 4px #ffb300' }, { boxShadow: '0 0 0 4px #ffb300', offset: 0.8 }, { boxShadow: '0 0 0 4px transparent' }],
      { duration: 2500 }
    );
  }

  function giftCardRow(c) {
    const row = el('button', {
      display: 'flex', gap: '10px', alignItems: 'center', width: '100%', padding: '10px 14px',
      background: 'none', border: 'none', borderTop: '1px solid #e3e6ea', color: 'inherit',
      font: 'inherit', textAlign: 'left', cursor: 'pointer',
    });
    row.type = 'button';
    row.title = 'Zum Coupon springen';

    const logo = el('img', { width: '56px', height: '28px', objectFit: 'contain', flex: 'none' });
    logo.alt = '';
    if (c.logo) logo.src = c.logo;
    else logo.style.visibility = 'hidden';

    const info = el('span', { flex: '1', minWidth: '0', overflowWrap: 'anywhere' });
    if (c.partner) info.append(el('span', { display: 'block', fontSize: '12px', fontWeight: '600' }, c.partner));
    info.append(el('span', { display: 'block', fontWeight: '600', color: '#0046aa' }, c.label));
    for (const text of [c.description, c.restriction, c.validity]) {
      if (text) info.append(el('span', { display: 'block', fontSize: '12px' }, text));
    }

    if (c.match === 'maybe') {
      info.append(el('span', { display: 'block', fontSize: '12px', color: '#a15c00' }, 'Evtl. auch für Gutscheine – Bedingungen prüfen'));
    }

    const status = el('span', {
      flex: 'none', fontSize: '11px', fontWeight: '600', color: c.open ? '#a15c00' : '#1b7a2f',
    }, c.open ? 'Offen' : '✓ Aktiviert');

    row.append(logo, info, status);
    row.addEventListener('click', () => showCoupon(c.id));
    return row;
  }

  let giftPanel;
  let giftSignature = '';

  function updateGiftCards() {
    if (!giftPanel) return;
    const coupons = giftCardCoupons();
    const signature = JSON.stringify(coupons);
    if (signature === giftSignature) return;
    giftSignature = signature;
    const maybe = coupons.filter((c) => c.match === 'maybe').length;
    giftPanel.querySelector('summary').textContent =
      `Geschenkkarten-Coupons (${coupons.length - maybe}${maybe ? ` + ${maybe} evtl.` : ''})`;
    giftPanel.lastElementChild.replaceChildren(
      ...(coupons.length
        ? coupons.map(giftCardRow)
        : [el('div', { padding: '10px 14px', borderTop: '1px solid #e3e6ea' }, 'Keine Geschenkkarten-Coupons gefunden')])
    );
  }

  function addGiftCardPanel() {
    if (document.getElementById('pb-gift-cards')) return;
    giftPanel = el('details', {
      position: 'fixed', right: '20px', bottom: '76px', zIndex: 2147483647,
      width: '340px', maxWidth: 'calc(100vw - 40px)', background: '#fff', color: '#1c1c1c',
      borderRadius: '12px', overflow: 'hidden', font: '14px/1.35 system-ui, sans-serif',
      boxShadow: '0 4px 16px rgba(0,0,0,.3)',
    });
    giftPanel.id = 'pb-gift-cards';
    giftPanel.open = window.innerWidth >= 900; // auf kleinen Displays eingeklappt starten
    giftPanel.append(
      el('summary', { padding: '12px 14px', fontWeight: '600', cursor: 'pointer' }),
      el('div', { maxHeight: '50vh', overflowY: 'auto', overscrollBehavior: 'contain' })
    );
    document.body.appendChild(giftPanel);
    updateGiftCards();
  }

  function addButton() {
    if (document.getElementById('pb-activate-all')) return;
    ui = document.createElement('button');
    ui.id = 'pb-activate-all';
    Object.assign(ui.style, {
      position: 'fixed',
      right: '20px',
      bottom: '20px',
      zIndex: 2147483647,
      padding: '12px 18px',
      background: '#0046aa',
      color: '#fff',
      border: 'none',
      borderRadius: '24px',
      font: '600 15px/1.2 system-ui, sans-serif',
      boxShadow: '0 4px 12px rgba(0,0,0,.25)',
      cursor: 'pointer',
    });
    ui.addEventListener('click', () => activateAll(ui));
    document.body.appendChild(ui);
    updateLabel();
  }

  function observePage() {
    // Liste wird per React nachgerendert – Zähler aktuell halten
    let scheduled = false;
    new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      setTimeout(() => { scheduled = false; updateLabel(); updateGiftCards(); }, 500);
    }).observe(document.body, { childList: true, subtree: true });
  }

  // Unabhängig voneinander: Der Button kann schon von einer älteren,
  // parallel installierten Skriptversion stammen.
  addButton();
  addGiftCardPanel();
  observePage();
})();