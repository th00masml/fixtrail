# Knowledge map

**Open it: <https://th00masml.github.io/knowledge-map/>**

See what each thing rests on and what it feeds. Try a sample map, or paste a table of your own.

[![A map of a bike-sharing product with one card traced](preview.png)](https://th00masml.github.io/knowledge-map/)

The three sets of data are invented. They show where such a map could be used:

| Sample data | What it answers |
|---|---|
| Product team | Which feature rests on which interviews, and which goal it serves |
| Online shop | Which reports and decisions break when one data source changes |
| Learning plan | What to learn first to reach a given skill |

## Use your own data

No code and no account. Press **Use your own data** on the page, then paste cells from a spreadsheet or open a CSV file. One row is one card:

| Name | Kind | Area | Stands on | Description |
|---|---|---|---|---|
| Support emails | Sources | Service | | Last three months |
| Delivery times | Sources | Shipping | | From the courier's report |
| Late parcels cause refunds | Findings | Shipping | Support emails; Delivery times | Two out of three refunds |

Only **Name** is needed. Kinds run from left to right in the order they first appear, and the last one is highlighted. If something is wrong, the page says which row to fix. The table stays in your browser and is never uploaded.

## What it does

- **Traces a card.** Click one to see everything it stands on and everything it feeds.
- **Groups by area, kind or number of links.** The number of links shows what everything else rests on.
- **Finds** words in names and descriptions. Enter opens the best match.
- **Links to one card** of a sample map. Copy the address after clicking it.
- Works with a keyboard, on a phone, offline after the first visit, and with reduced motion.

## Publish your own copy

Put a CSV file in `data/` and add its name to [data/maps.json](data/maps.json). That is the only list. The first map in it opens first. Everything in a published copy is public.

The samples are JSON files, which can also describe each kind and area. [data/shop.json](data/shop.json) shows the shape.

## How it is built

Plain HTML, CSS and JavaScript, with no dependencies and no build step. [app.js](app.js) works out where each card belongs, tries every number of frames per row and keeps the one with the largest text, then moves the cards there. [table.js](table.js) reads the tables.

```
python -m http.server 8000
node --test
```
