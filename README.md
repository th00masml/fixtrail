# Knowledge map

**Open it: <https://th00masml.github.io/knowledge-map/>**

A canvas that files the same items in several ways and shows what each one stands on. No fixed folders: you change a setting, and every card moves to its new place.

The three sets of data are invented. They show where such a map could be used:

| Sample data | What it answers |
|---|---|
| Product team | Which feature rests on which interviews, and which goal it serves |
| Online shop | Which reports and decisions break when one data source changes |
| Learning plan | What to learn first to reach a given skill |

## What it does

- **Files by area, kind or number of links.** The number of links shows what everything else rests on.
- **Traces a card.** Click one to see everything it stands on and everything it feeds.
- **Filters and searches** names and descriptions.
- **Links to one card.** Copy the address after clicking it.
- Works with a keyboard, on a phone, offline after the first visit, and with reduced motion.

## Use your own data

Add a file to `data/`, then add its name to `EXAMPLES` in `app.js`, to the list in `index.html` and to `FILES` in `sw.js`. An item names what it stands on in `from`:

```json
{
  "name": "Online shop",
  "about": "One sentence shown under the title.",
  "kinds": [{"name": "Sources", "about": "Where the data is born"}, {"name": "Tables", "about": "Cleaned and joined"}],
  "areas": [{"name": "Orders", "about": "From basket to doorstep"}],
  "items": [
    {"id": "s1", "kind": 0, "area": 0, "name": "Shop checkout", "text": "Every order at the moment of payment.", "from": []},
    {"id": "t1", "kind": 1, "area": 0, "name": "Orders", "text": "One row per order.", "from": ["s1"]}
  ]
}
```

`kind` and `area` are positions in the two lists, counted from 0. Kinds go from left to right, up to four, and the last one is highlighted.

## How it is built

Plain HTML, CSS and JavaScript, with no dependencies and no build step. [app.js](app.js) works out where each card belongs, tries every number of frames per row and keeps the one with the largest text, then moves the cards there.

```
python -m http.server 8000
```
