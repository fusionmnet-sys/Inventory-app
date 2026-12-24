# Kitchen Stock & Food Cost

A simple phone app for a small kitchen: stock counts, a low-stock shopping list, and what each dish costs.

- No login, no server, no cost. Your data stays on your phone.
- Make a backup once a week: **More → Make a backup**.
- Add it to your Home Screen first, then type your stock in there. On iPhone the Home Screen app keeps its own data.

## For whoever changes the code

Plain HTML, CSS and JavaScript. No build step.

- `npm test` checks the math, units and saving
- `npm run test:e2e` drives the app in a phone-size browser (needs Playwright)
- `npm run stamp` after any change to app files, or phones will not get the update
