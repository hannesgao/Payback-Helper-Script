// ==UserScript==
// @name            Payback Helper
// @namespace       https://github.com/hannesgao
// @version         0.6.0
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

  const TOP_BUTTON_AFTER_PX = 400; // "Nach oben" erst nach dieser Scrollstrecke zeigen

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
    updateTopButton();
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
    updateTopButton();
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

  // "2.000" -> 2000, "34,99" -> 34.99
  const parseNumber = (t) => parseFloat(t.replace(/\.(?=\d{3})/g, '').replace(',', '.'));
  const firstNumber = (text, re) => {
    const m = text.match(re);
    return m ? parseNumber(m[1]) : 0;
  };

  // Geschätzter Vorteil. Annahmen: 1 °P = 1 Cent, einfache Punkte = 1 °P je 2 € (0,5 %).
  // Feste Beträge werden nur mit Mindestumsatz ("ab 50 €") in Prozent umgerechnet.
  function couponValue(c) {
    const text = `${c.label} ${c.description}`;
    const percent =
      firstNumber(text, /(\d[\d.,]*)\s*-?fach/i) * 0.5 + firstNumber(text, /(\d[\d.,]*)\s*%/);
    const euros =
      firstNumber(text, /(\d[\d.,]*)\s*(?:extra\s*)?(?:°\s*P|Punkte)/i) / 100 +
      firstNumber(text, /(\d[\d.,]*)\s*(?:€|Euro)\s*(?:Rabatt|Cashback|sparen)/i);
    const minimum = firstNumber(text, /\bab\s+(\d[\d.,]*)\s*(?:€|Euro)/i);
    return minimum ? { percent: percent + (euros / minimum) * 100, euros: 0 } : { percent, euros };
  }

  // Größter Vorteil zuerst; unsichere Treffer immer am Ende
  function sortByValue(coupons) {
    const rated = coupons.map((c) => ({ c, maybe: c.match === 'maybe', ...couponValue(c) }));
    rated.sort((a, b) => a.maybe - b.maybe || b.percent - a.percent || b.euros - a.euros);
    return rated.map(({ c }) => c);
  }

  function giftCardCoupons() {
    const byId = new Map(); // die Seite rendert Coupons anfangs teils doppelt
    for (const card of document.querySelectorAll(CARD_SELECTOR)) {
      const coupon = readCoupon(card);
      if (byId.has(coupon.id)) continue;
      const match = giftCardMatch(coupon);
      if (match) byId.set(coupon.id, { ...coupon, match });
    }
    return sortByValue([...byId.values()]);
  }

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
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

  // Eigenes Stylesheet im Shadow DOM: Seite und Panel beeinflussen sich nicht gegenseitig
  const PANEL_CSS = `
    :host {
      position: fixed; right: 20px; bottom: 76px; z-index: 2147483647;
      width: 344px; max-width: calc(100vw - 40px);
      font: 13px/1.35 system-ui, sans-serif; color: #1f2733;
    }
    * { box-sizing: border-box; }
    details {
      background: #fff; border-radius: 16px; overflow: hidden;
      box-shadow: 0 8px 28px rgba(0, 32, 91, .22), 0 0 0 1px rgba(0, 32, 91, .08);
    }
    summary {
      display: flex; align-items: center; gap: 8px; height: 48px; padding: 0 16px;
      background: #0046aa; color: #fff; font-size: 14px; font-weight: 600;
      cursor: pointer; list-style: none; user-select: none;
    }
    summary::-webkit-details-marker { display: none; }
    summary::after {
      content: ''; width: 8px; height: 8px; margin: 4px 2px 0 auto; flex: none;
      border: solid #fff; border-width: 2px 0 0 2px; transform: rotate(45deg); transition: transform .15s;
    }
    details[open] summary::after { margin-top: -4px; transform: rotate(225deg); }
    .badge { padding: 1px 8px; border-radius: 10px; background: #fff; color: #0046aa; font-size: 12px; }
    .badge.maybe { background: rgba(255, 255, 255, .2); color: #fff; font-weight: 500; }
    .list {
      max-height: calc(100vh - 140px); padding: 6px;
      overflow: hidden auto; overscroll-behavior: contain; scrollbar-width: none;
    }
    .list::-webkit-scrollbar { display: none; }
    .list.more { -webkit-mask-image: linear-gradient(#000 calc(100% - 36px), transparent); mask-image: linear-gradient(#000 calc(100% - 36px), transparent); }
    .row {
      display: flex; align-items: center; gap: 10px; width: 100%; margin: 0; padding: 8px 10px;
      border: 0; border-radius: 10px; background: none; color: inherit; font: inherit; text-align: left; cursor: pointer;
    }
    .row:hover { background: #eef3fb; }
    .row:focus-visible, summary:focus-visible { outline: 2px solid #4c8dff; outline-offset: -2px; }
    .logo {
      flex: none; display: grid; place-items: center; width: 52px; height: 40px; padding: 4px;
      border: 1px solid #e4e9f1; border-radius: 8px; background: #fff;
    }
    .logo img { display: block; width: 100%; height: 100%; min-height: 0; object-fit: contain; }
    .info { flex: 1; min-width: 0; }
    .head { display: flex; align-items: baseline; gap: 6px; }
    .offer { flex: none; color: #0046aa; font-size: 15px; font-weight: 700; }
    .partner { min-width: 0; color: #5d6878; font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .text, .note { display: block; overflow-wrap: anywhere; }
    .note { color: #96540a; font-size: 12px; }
    .side { flex: none; text-align: right; font-size: 11px; color: #5d6878; white-space: nowrap; }
    .status { display: block; margin-bottom: 2px; font-weight: 600; color: #1b7a2f; }
    .status.open { color: #a15c00; }
    .empty { padding: 14px 10px; color: #5d6878; text-align: center; }
    .compact .row { gap: 10px; padding: 4px 8px; }
    .compact .logo { width: 42px; height: 30px; padding: 3px; }
    .compact .offer { font-size: 14px; }
    .compact .text, .compact .note { font-size: 12px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `;

  function giftCardRow(c) {
    const row = el('button', 'row');
    row.type = 'button';
    row.title = [c.partner, c.description, c.validity, 'Klick: zum Coupon springen'].filter(Boolean).join('\n');

    const logo = el('span', 'logo');
    if (c.logo) {
      const img = el('img');
      img.alt = '';
      img.src = c.logo;
      logo.append(img);
    }

    const head = el('span', 'head');
    head.append(el('span', 'offer', c.label), el('span', 'partner', c.partner));
    const info = el('span', 'info');
    info.append(head, el('span', 'text', c.description.replace(/!?\*$/, '')));
    // "Gültig bis 10.01.2027 | Zusatzinfo"
    const [date, ...extra] = c.validity.split(' | ');
    for (const text of [c.restriction, extra.join(' | ')]) if (text) info.append(el('span', 'text', text));
    if (c.match === 'maybe') info.append(el('span', 'note', 'Evtl. auch für Gutscheine, Bedingungen prüfen'));

    const side = el('span', 'side');
    side.append(
      el('span', c.open ? 'status open' : 'status', c.open ? 'Offen' : '✓ Aktiv'),
      // Kurzform ohne Jahr, vollständig im Tooltip der Zeile
      el('span', '', date.replace(/^Gültig\s+/i, '').replace(/(\d{2}\.\d{2}\.)\d{4}/g, '$1'))
    );

    row.append(logo, info, side);
    row.addEventListener('click', () => showCoupon(c.id));
    return row;
  }

  let giftPanel; // { details, summary, list }
  let giftSignature = '';

  // Weichen Übergang am unteren Rand zeigen, solange noch Einträge folgen
  function updateFade() {
    const { list } = giftPanel;
    list.classList.toggle('more', list.scrollHeight - list.scrollTop - list.clientHeight > 1);
  }

  // Das Panel nutzt die Fensterhöhe; reicht sie nicht, wird enger gesetzt
  function fitGiftPanel() {
    const { list } = giftPanel;
    list.classList.remove('compact');
    if (list.scrollHeight > list.clientHeight + 1) list.classList.add('compact');
    updateFade();
  }

  function updateGiftCards() {
    if (!giftPanel) return;
    const coupons = giftCardCoupons();
    const signature = JSON.stringify(coupons);
    if (signature === giftSignature) return;
    giftSignature = signature;
    const maybe = coupons.filter((c) => c.match === 'maybe').length;
    giftPanel.summary.replaceChildren(
      el('span', '', 'Geschenkkarten-Coupons'),
      el('span', 'badge', String(coupons.length - maybe)),
      ...(maybe ? [el('span', 'badge maybe', `+${maybe} evtl.`)] : [])
    );
    giftPanel.list.replaceChildren(
      ...(coupons.length ? coupons.map(giftCardRow) : [el('div', 'empty', 'Keine Geschenkkarten-Coupons gefunden')])
    );
    fitGiftPanel();
  }

  function addGiftCardPanel() {
    if (document.getElementById('pb-gift-cards')) return;
    const host = el('div');
    host.id = 'pb-gift-cards';
    const root = host.attachShadow({ mode: 'open' });
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(PANEL_CSS);
    root.adoptedStyleSheets = [sheet];

    giftPanel = { details: el('details'), summary: el('summary'), list: el('div', 'list') };
    giftPanel.details.open = window.innerWidth >= 900; // auf kleinen Displays eingeklappt starten
    giftPanel.details.append(giftPanel.summary, giftPanel.list);
    root.append(giftPanel.details);
    document.body.appendChild(host);

    giftPanel.details.addEventListener('toggle', fitGiftPanel);
    giftPanel.list.addEventListener('scroll', updateFade, { passive: true });
    window.addEventListener('resize', fitGiftPanel);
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

  let topButton;

  // Während der Aktivierung ausgeblendet: Die Seite scrollt dann selbst, und
  // der breitere Fortschrittstext braucht den Platz.
  function updateTopButton() {
    if (!topButton) return;
    topButton.style.display = !running && window.scrollY > TOP_BUTTON_AFTER_PX ? 'block' : 'none';
  }

  function addTopButton() {
    if (document.getElementById('pb-back-to-top')) return;
    const top = el('button', '', '↑');
    top.id = 'pb-back-to-top';
    top.type = 'button';
    top.title = 'Nach oben';
    top.setAttribute('aria-label', 'Nach oben');
    Object.assign(top.style, {
      position: 'fixed',
      // Bündig mit der linken Kante des Panels, neben dem Aktivieren-Button
      right: 'min(320px, calc(100vw - 64px))',
      bottom: '20px',
      zIndex: 2147483647,
      boxSizing: 'border-box',
      width: '44px',
      height: '44px',
      padding: '0',
      background: '#fff',
      color: '#0046aa',
      border: '1px solid #c9d6ea',
      borderRadius: '50%',
      font: '700 20px/1 system-ui, sans-serif',
      boxShadow: '0 4px 12px rgba(0,0,0,.25)',
      cursor: 'pointer',
    });
    top.addEventListener('click', () => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
    });
    window.addEventListener('scroll', updateTopButton, { passive: true });
    document.body.appendChild(top);
    topButton = top;
    updateTopButton();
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
  addTopButton();
  observePage();
})();