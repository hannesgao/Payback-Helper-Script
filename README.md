# Payback Helper Script

A userscript for [Tampermonkey](https://www.tampermonkey.net/) that activates all of your not-yet-activated eCoupons in the [PAYBACK](https://www.payback.de/) coupon center with a single click.

Instead of clicking "Jetzt aktivieren" on dozens of coupons one by one, you get a floating button that works through all of them for you.

## Features

- **One-click activation**: a floating button in the bottom-right corner activates every open coupon on the page.
- **Gift card list**: a collapsible panel lists every coupon related to gift cards ("Geschenkkarten"), both open and activated. Click an entry to jump to that coupon.
- **Back to top**: a round arrow button next to the activation button appears once you scroll down and takes you back to the top of the page.
- **Live counter**: the button shows how many coupons are still waiting to be activated and updates as the page re-renders.
- **Progress display**: shows `n/total` while it runs.
- **Stop anytime**: click the button again to stop after the current coupon.
- **Gentle on the site**: activates coupons one at a time and waits for each response, with a short pause in between.
- **No permissions**: runs with `@grant none` and only on `https://www.payback.de/coupons*`.

## Installation

1. Install a userscript manager:
   - [Tampermonkey](https://www.tampermonkey.net/) (Chrome, Edge, Firefox, Safari, Opera)
   - [Violentmonkey](https://violentmonkey.github.io/) also works
2. Click the link below. Your userscript manager will open an install dialog:

   **[Install payback-helper.user.js](https://raw.githubusercontent.com/hannesgao/Payback-Helper-Script/main/payback-helper.user.js)**

3. Confirm the installation.

The script includes `@updateURL` and `@downloadURL`, so your userscript manager picks up new versions from this repository automatically.

> **Chrome / Edge users:** recent versions require you to enable **Developer mode** on `chrome://extensions` (or **Allow User Scripts** in the Tampermonkey extension details) before userscripts can run.

## Usage

1. Log in to your PAYBACK account and open the [coupon center](https://www.payback.de/coupons).
2. A blue button labeled **"Alle N Coupons aktivieren"** appears in the bottom-right corner.
3. Click it. The script scrolls to and activates each open coupon in turn, showing its progress on the button.
4. Click the button again at any time to stop.

A **"Geschenkkarten-Coupons (N)"** panel appears above the button, even if there are no matching coupons (N = 0). Click its title to collapse or expand it. The panel adapts to the window height and switches to a compact layout when space is tight. It starts collapsed on small screens.

When it finishes, the button shows how many coupons were activated and returns to its normal state after a few seconds.

> **Seeing two scripts or an outdated button?** The script was renamed in an earlier version, so your userscript manager may still list an old copy ("PAYBACK – Alle Coupons aktivieren"). Remove it and keep only "Payback Helper".

## How it works

PAYBACK renders each coupon with a button whose `data-testid` follows the pattern `coupon-button-<id>-not_activated` until it is activated. The script:

1. Finds the next such button it has not tried yet.
2. Clicks it and waits until the button disappears, changes state, or leaves its loading state (up to 6 seconds).
3. Repeats until no open coupons remain or you stop it.

For the gift card list, a coupon counts as a match if its partner only sells gift cards (EveryWish, Wunschgutschein, PAYBACK Gutscheine, IKEA Gutscheine), or if its headline, description or visible restriction mentions "Gutschein", "Geschenkkarte" or similar. Voucher codes and texts that exclude gift cards (e.g. "nicht auf Gutscheine") are skipped. General Prämienshop coupons ("auf eine Prämienbestellung") are listed last and marked "Evtl.", because their terms decide whether gift cards qualify.

The list is sorted by estimated value, highest first. The estimate assumes 1 °P = 1 cent and a base rate of 1 °P per €2, so "10FACH" counts as 5 %. Fixed amounts are converted to a percentage if the coupon states a minimum spend; otherwise they follow after the percentage-based coupons. The real base rate differs between partners, so treat the order as a guide.

A `MutationObserver` keeps the counter and the list in sync because the coupon list is rendered dynamically by React.

You can adjust the timing constants at the top of the script:

| Constant       | Default | Meaning                                         |
| -------------- | ------- | ----------------------------------------------- |
| `MIN_DELAY_MS` | `250`   | Minimum pause between two activations (ms)      |
| `TIMEOUT_MS`   | `6000`  | Maximum wait for a single activation (ms)       |

## Partner list

[`data/partners.json`](data/partners.json) lists PAYBACK's online partners and the gift cards sold in its Prämienshop. A GitHub Action rebuilds it every day from PAYBACK's public sitemap and opens a pull request when something changes. It contains no coupons or user data.

The userscript does not download this file. It helps maintainers spot new gift card partners.

## Limitations

- Only supports the German PAYBACK site (`www.payback.de`).
- The gift card list only covers coupons currently shown on the page, so an active partner filter also applies to it. Terms that appear only in a coupon's detail dialog are not detected.
- Relies on PAYBACK's current page markup. If PAYBACK changes its coupon center, the script may stop finding coupons until it is updated. Please [open an issue](https://github.com/hannesgao/Payback-Helper-Script/issues) if that happens.

## Disclaimer

This project is not affiliated with, endorsed by, or connected to PAYBACK GmbH. It only automates clicks you could make yourself in your own logged-in browser session. Use it at your own risk.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for the branch, commit and pull request conventions.

## License

[MIT](LICENSE) © Hannes Gao
