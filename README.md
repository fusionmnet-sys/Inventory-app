# Kitchen Stock & Food Cost

A simple phone app for a small kitchen: stock counts, a low-stock shopping list, and what each dish costs.

- No login, no server, no cost. Your data stays on your phone.
- Make a backup once a week: **More → Make a backup**.
- Add it to your Home Screen first, then type your stock in there. On iPhone the Home Screen app keeps its own data.

## Version 2

The `v2/` folder is a second, newer app. It adds suppliers and truck days, run-out dates, order lists, deliveries, backup stores, waste, sales and use-by dates. It lives at the same web address with `v2/` on the end, and it can copy your stock over from version 1.

Its font is Manrope (SIL Open Font License, see `v2/fonts/LICENSE.txt`).

## Line dashboard

The `dashboard/` folder is a web page for the salad bar or line. Scales under each pan and each storage bin tell it how much is left. It says what to refill, what to order, and about how long each pan will last.

**Try it:** open the same web address with `dashboard/` on the end. With no hub it shows sample data.

**Run it for real:** on a computer that stays on in the restaurant (Node 22 or newer):

    HOST=0.0.0.0 npm run hub

Then open `http://<that computer>:8080/dashboard/`. Leave out `HOST=0.0.0.0` to allow this computer only. Data and the device key are saved in `data/`.

**What a scale sends:** its total weight in grams, container included, about every 10 to 30 seconds.

    curl -X POST http://<that computer>:8080/api/readings \
      -H "Authorization: Bearer <key from data/device-key.txt>" \
      -H "Content-Type: application/json" \
      -d '{"sensor":"line-1","grams":2350}'

A list of readings works too. Any scale that has reported can be picked when you add an item. After 10 minutes of silence the dashboard says "No signal".

**Keep it on a private network.** Scales need the key, but the dashboard has no login: anyone on the same Wi-Fi can see and change it. Do not use guest Wi-Fi or open it to the internet.

The dashboard does not share stock with the phone apps yet.

## For whoever changes the code

Plain HTML, CSS and JavaScript. No build step.

- `npm test` checks the math, units and saving
- `npm run test:e2e` drives the app in a phone-size browser (needs Playwright)
- `npm run stamp` after any change to app files, or phones will not get the update
