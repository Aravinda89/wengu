# 温故 Wengu · review the old, learn the new

## What this is
A personal Chinese flashcard site. The user learns from any source in Chinese (a book, a class, a podcast, a film, an article, a song, a trip) and makes one **deck** for it, then practises with the word list and flashcards. Decks are not tied to films: `source` is optional free text saying where the words came from. Keep the app's wording general in the same way.

- **Name:** from 温故而知新, "review the old and you learn the new" (Analects).
- **Deploy:** GitHub Pages through GitHub Actions (`.github/workflows/deploy.yml`). Vite `base` is `/wengu/`, so the site lives at `<username>.github.io/wengu`.
- **Stack:** Vite + plain JavaScript (ES modules), no framework. One dependency, `pinyin-pro`, which is lazy-loaded in the editor only.
- **Tests:** Vitest (`npm test`). CI runs them before every deploy.

## Where data lives
- **Decks:** `decks/<id>.json`, one file per deck, bundled at build time with `import.meta.glob` (`src/store.js`). The file name is the deck id.
- **Decks made in the app:** kept in localStorage (`wengu.local`) until they reach the repo; "Save to GitHub" commits `decks/<id>.json` through the GitHub contents API with the user's fine-grained token (`src/github.js`, `src/sync.js`). The local copy is dropped once the rebuilt site carries the same content.
- **Browser only:** progress (`wengu.progress`, learned cards by their Chinese), preferences (`wengu.prefs`), the GitHub token (`wengu.github`), editor drafts (`wengu.draft.*`), and voice recordings (IndexedDB `wengu`).

## Deck format
```json
{
  "id": "loong-restaurant",
  "title": "欢迎来龙餐馆",
  "pinyin": "Huānyíng lái Lóng Cānguǎn",
  "english": "Welcome to Loong Restaurant",
  "source": "Once Upon a Time in the Middle East (2026)",   // optional: any book, class, podcast, film…
  "about": "One line on the deck.",
  "added": "2026-12-01",
  "topics": [
    {
      "name": "Food",
      "hint": "Optional note under the topic.",
      "cards": [
        { "zh": "主厨", "py": "zhǔchú", "en": "head chef",
          "ex": { "zh": "徐福是主厨，每天都很忙。", "py": "Xú Fú shì zhǔchú, měitiān dōu hěn máng.", "en": "Xu Fu is the head chef and is busy every day." },
          "note": "Optional small note" }
      ]
    }
  ]
}
```
- Only `id`, `title` and each card's `zh` are required. `ex` and `note` are optional.
- Keep a card's `zh` unique within a deck: progress and recordings are keyed by it.

## Adding a deck for the user ("through me")
When the user gives a subject and a list of words:
1. Write `decks/<id>.json` in the format above. Use a short kebab-case id from the English title.
2. Give every card pinyin with tone marks (words joined, e.g. `zhǔchú`; four-character words as two pairs, e.g. `dàtáng jīnglǐ`), a short plain English meaning, and an example sentence with its pinyin and translation where it helps. Use full-width Chinese punctuation (，。？！) in Chinese text.
3. Write example sentences for practice. Never present invented lines as quotes from the source; real quotes get a `note` saying where they are from (a chapter, an episode, a scene).
4. Set `added` to today's date, then run `npm test` and commit.

## The paste format (editor)
One card per line; fields split by `|`, tab, or commas (a comma between two Chinese characters doesn't split). Fields are recognised by content: Chinese, pinyin (tone marks or tone numbers like `zhu3chu2`), or English. `# Topic` starts a topic, `> text` adds its hint, `note: …` adds a card note. See `src/format.js` and `tests/format.test.js`.

## Security
- **Content-Security-Policy:** added to the build by a plugin in `vite.config.js` (GitHub Pages can't send headers). Scripts only from the site; network only to `api.github.com`. Never add inline scripts or `style=""` attributes: set styles through `el.style`.
- **Escaping:** all deck text goes through `esc()` before it reaches `innerHTML`.
- **Deck ids:** checked with `validId` (lowercase letters, digits, dashes) before they become a repo path, and looked up with `Object.hasOwn`, so ids like `toString` find nothing.
- **Token:** fine-grained, one repo, Contents only. Kept in localStorage, never written back into the page, sent only to `api.github.com`.
- **Frames:** the app refuses to run inside another site's frame.

## Mobile
- Touch first: flashcards flip on tap and take a swipe (right = Got it, left = Again) once revealed; Again / Got it stick to the bottom on phones.
- Installable: `public/manifest.webmanifest` with `icon-192.png`, `icon-512.png` and `apple-touch-icon.png` (gold KaiTi 温 on red).

## Working agreements
- Keep dependencies minimal and explain any new one first.
- Run `npm test` and check the site in the browser before committing.
- Commit with a clear message after each working change.
