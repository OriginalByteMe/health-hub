# Health Hub

A personal health app you run yourself. Take a photo of your food, or describe how you cooked it, and get the ingredients, the portions and an honest calorie range.

## What works today

- **Log from photos and text.** Claude reads photos of food, packets and nutrition labels, together with your own description.
- **Real nutrition numbers.** Calories come from the label or from a built-in list of 8,257 USDA foods. The AI's own estimate is used only when neither has the food, and the app says so.
- **A range, not false precision.** Each ingredient shows how its amount is known. The app points out the one worth weighing.
- **Recipes.** Save a meal once, then log servings of it.
- **Daily goals.** See what is left for the day, and how that compares with what you burn.

Logging by hand from the food list works without any AI key.

## Planned

Weight trend, a Claude connector, workout plans with calendar, an Android app with sleep data through Health Connect, and local AI models.

## Run it

You need [Node.js](https://nodejs.org) 22.18 or newer.

```bash
npm install
cp .env.example .env   # add your ANTHROPIC_API_KEY for photo and text logging
npm run build
npm start
```

Then open http://localhost:8787. For development, `npm run dev` reloads as you edit, on http://localhost:5173.

### Using it from your phone

The app only answers the computer it runs on until you set a password. In `.env`, set `APP_PASSWORD` and `HOST=0.0.0.0`. Put it behind HTTPS before you open it to the internet.

## Your data

- Meals, recipes and goals are stored in `data/health.db` on your own machine. Git ignores that folder.
- Photos and descriptions go to the Claude API when you ask it to read a meal. The app shrinks photos first, which removes their location data. The server does not store them.
- Calorie figures are estimates, not medical advice.

## Development

```bash
npm test        # tests, with a stand-in for the Claude API
npm run check   # types
```

`shared/` holds the sums, `server/` the API and storage, `web/` the site. To support another AI, write a `Reader` (see `server/analyze.ts`). To use another database, write a `Store` (see `server/db.ts`). `scripts/build-foods.mjs` rebuilds the food list from the USDA files.

## Licence and credit

Created by [OriginalByteMe](https://github.com/OriginalByteMe). Licensed under the [Apache License 2.0](LICENSE).

You may use, change and share this project, commercially too. If you pass on a copy or a modified version, you must include the licence, keep the [NOTICE](NOTICE) file that credits the author, and state which files you changed. If you use it in something public, a visible link back is appreciated.
