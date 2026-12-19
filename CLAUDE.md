# 温故 Wengu · review the old, learn the new

## What this is
A personal Chinese flashcard site. The user learns from any source in Chinese (a book, a class, a podcast, a film, an article, a song, a trip) and makes one **deck** for it, then practises with the word list and flashcards. Decks are not tied to films: `source` is optional free text saying where the words came from. Keep the app's wording general in the same way.

- **Name:** from 温故而知新, "review the old and you learn the new" (Analects).
- **Deploy:** GitHub Pages through GitHub Actions (`.github/workflows/deploy.yml`). Vite `base` is `/wengu/`, so the site lives at `<username>.github.io/wengu`.
- **Stack:** Vite + plain JavaScript (ES modules), no framework. One dependency, `pinyin-pro`, which is lazy-loaded in the editor only.
- **Tests:** Vitest (`npm test`). CI runs them before every deploy.

## Where data lives
- **Decks:** `decks/<id>.json`, one file per deck, bundled at build time with `import.meta.glob` (`src/store.js`). The file name is the deck id.
- **Decks made in the app:** kept in localStorage (`wengu.local`) until they reach the repo; "Save to GitHub" commits `decks/<id>.json` through the GitHub contents API with the user's fine-grained token (`src/github.js`, `src/sync.js`). Pictures added in the app are kept in localStorage (`wengu.pic.<id>`, the card says `local:<id>`) and uploaded to `public/pics/<deck>/` just before the deck file. The local copy is dropped once the rebuilt site carries the same content.
- **Browser only:** progress (`wengu.progress`, learned cards by their Chinese; `wengu.marks`, when each was last marked or unmarked), the review schedule (`wengu.srs`, deck id → card Chinese → state with `at`, when it was last graded, and `wengu.newday`, new cards started today per deck), preferences (`wengu.prefs`, including `mixOff`, the decks left out of the mixed page), the GitHub token (`wengu.github`), editor drafts (`wengu.draft.*`), and voice recordings (IndexedDB `wengu`). Progress is the exception when sync is on (below).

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
          "note": "Optional small note",
          "pic": "pics/loong-restaurant/head-chef.jpg",
          "credit": "Augapfel · CC BY 2.0 · https://www.flickr.com/photos/47038415@N00/2128424940" }
      ]
    }
  ]
}
```
- Only `id`, `title` and each card's `zh` are required. `ex`, `ex2` (a second sentence), `lit`, `deep`, `note`, `pic` and `credit` are optional.
- Idiom cards (`decks/idioms.json`) also have `lit`, the literal meaning character by character, with each character's pinyin as said in the idiom (`"对 duì to · 牛 niú cow · 弹 tán play (strings) · 琴 qín zither → “playing the zither to a cow”"`), and `deep`, the deeper meaning: the picture or old story behind it, and how and when it is used. Cards show both under the meaning, labelled Literally and Deeper meaning (`meanHTML` in `src/views/deck.js`); the text format writes them as `lit:` and `deep:` fields.
- `pic` is an emoji (`"🍲"`) or a picture file in `public/pics/<deck>/` (served at `pics/<deck>/…`). A file picture needs `credit`: `author · licence · source page link`. The card shows it in small print, with the link.
- Keep a card's `zh` unique within a deck: progress, the review schedule and recordings are keyed by it.

## Adding a deck for the user ("through me")
When the user gives a subject and a list of words:
1. Write `decks/<id>.json` in the format above. Use a short kebab-case id from the English title.
2. Give every card pinyin with tone marks (words joined, e.g. `zhǔchú`; four-character words as two pairs, e.g. `dàtáng jīnglǐ`, but idioms one syllable per character, e.g. `qī shàng bā xià`, to match their Literally line), a short plain English meaning, and an example sentence with its pinyin and translation where it helps. Use full-width Chinese punctuation (，。？！) in Chinese text.
3. Write example sentences for practice. Never present invented lines as quotes from the source; real quotes get a `note` saying where they are from (a chapter, an episode, a scene).
4. Pictures, if the user wants them: free-licence only (CC0, public domain, CC BY, CC BY-SA, CC BY-NC(-SA); never NoDerivatives, never photos from Google Images or stock sites). Search Wikimedia Commons (also by the Chinese word, which can find the exact dish) and Openverse, look at the candidates, and pick ones that show the meaning; for abstract words, a picture of the example sentence's scene or a clear metaphor works (蒸蒸日上 → sunrise). Prefer historical or neutral photos for war words, never graphic ones. Shrink to at most 720 px wide, about 50–80 KB, 4:3 crop for tall pictures, into `public/pics/<id>/<english-slug>.jpg`, and set `credit`.
5. Set `added` to today's date, then run `npm test` (it checks every picture file exists) and commit.

## The paste format (editor)
One card per line; fields split by `|`, tab, or commas (a comma between two Chinese characters doesn't split). Fields are recognised by content: Chinese, pinyin (tone marks or tone numbers like `zhu3chu2`), or English. `# Topic` starts a topic, `> text` adds its hint, `note: …` adds a card note, `pic: 🍲` an emoji picture, `credit: …` a picture credit. See `src/format.js` and `tests/format.test.js`.

## Security
- **Content-Security-Policy:** added to the build by a plugin in `vite.config.js` (GitHub Pages can't send headers). Scripts only from the site; network only to `api.github.com` and, for **Find a picture** (`src/picker.js`), Wikimedia Commons (`commons`, `upload`, `thumb`.wikimedia.org) and `api.openverse.org`. The picker accepts picture URLs only from those hosts, fetches without cookies or referrer, and redraws every picture on a canvas (`shrink` in `src/pics.js`), which also drops hidden photo data such as GPS. A card's `pic` is checked by `cleanPic` (`src/format.js`): emoji, `pics/<deck>/<file>.jpg|png|webp`, or `local:<id>` only, never a URL. Never add inline scripts or `style=""` attributes: set styles through `el.style`.
- **Escaping:** all deck text goes through `esc()` before it reaches `innerHTML`.
- **Deck ids:** checked with `validId` (lowercase letters, digits, dashes) before they become a repo path, and looked up with `Object.hasOwn`, so ids like `toString` find nothing.
- **Token:** fine-grained, one repo, Contents only. Kept in localStorage, never written back into the page, sent only to `api.github.com`.
- **Frames:** the app refuses to run inside another site's frame.

## Spaced repetition
- `src/srs.js`, pure and tested: a simple SM-2 as in Anki. A card's state is `{ due, ivl, ease, reps, lapses }`; grades are 1 Again, 2 Hard, 3 Good, 4 Easy.
- A new or forgotten card is learning (`ivl` 0): Again → 1 min, Hard → 6 min, Good → 1 day, Easy → 4 days. A graduated card grows by its ease (2.5 to start, never below 1.3), with Hard < Good < Easy always, credit for days it waited late, and ±5% spread on longer intervals. Again on a graduated card lowers its ease and sends it back to learning.
- Graduated cards fall due at local midnight, so a day's reviews can be done any time that day.
- **Flashcards** has two ways to study (`prefs.study`): **Review** (due cards, then up to `prefs.newPerDay` new cards a day per deck, set in Settings; a card due again within 20 minutes comes back in the same session) and **Practise** (free rounds; they don't touch the schedule). `#/d/<id>/review` opens Review.
- Home tiles and the deck header show how many cards are waiting (`reviewCounts` in `store.js`). One schedule per card, shared by all four card fronts.
- **Mixed page** (`#/mix`, `#/mix/review`; `mixView` in `src/views/deck.js`): the same flashcards, Review, Practise and Exercises with the cards of several decks. Deck chips pick the decks; `prefs.mixOff` lists the ones left out, so a new deck joins by itself. Both pages run on one engine (`studyView`): every card carries `did`, its deck's id, and reads and writes progress, the schedule and new-card counts under its own deck, so the same word in two decks stays two records. Each deck keeps its own daily limit of new cards, and their new cards take turns (`planReview` in `src/plan.js`, tested). An exercise draws its wrong answers from its card's own deck. The home page shows the way in when there are two decks or more.

## Progress sync
- Opt-in per device in Settings ("Sync this device", `wengu.cloud` = `{on, last, error}`), using the same token as Save to GitHub.
- One file, `progress.json`, on an orphan branch `progress` of the deck repo (made with the git data API on the first sync). The site builds only from `main`, so syncing never deploys.
- `src/merge.js` (pure, tested) holds the document format and the merge: card by card, the later `at` wins (then more reps); learned marks by their time (a later unmark wins); today's new-card counts take the larger of the two devices.
- `src/cloud.js`: pull, merge with progress as it is at that moment (so a grade made during the download is kept), push only if GitHub's copy differs; on a clash (409/422) read again and retry. It syncs on opening the app, on coming back to it after a minute, 15 s after the last change, and when the app goes online. On leaving the app it pushes in one keepalive request from the last known copy.
- `store.js` tells `cloud.js` about every change (`onProgress`); `exportProgress`/`importProgress` turn localStorage into the document and back. Arriving progress redraws the home page and word lists; a flashcard round or an edit in progress is left alone.
- If the repo is public (GitHub Pages on a free account), the file is public too. Settings says so.

## Exercises
- `src/exercises.js`, pure and tested, makes them from the deck's own cards with no extra writing: **blank** (the example sentence with the word left out; pick from 4), **listen** (hear the sentence, pick the word), **tones** (the right pinyin among versions with the tones changed; words of up to 4 characters; a play button reads the word, and Auto-play reads it as the question appears), **order** (tap the sentence's 3–8 word tiles back into order; split with `Intl.Segmenter`, punctuation and particles stay with the word before, the card's word is always one tile).
- Blank, listen and order need the word to appear in its own example sentence. Wrong choices come from the same topic first and are never words that appear in the sentence.
- **Exercises tab** (`prefs.study` `'drill'`, type in `prefs.drill`, 'mixed' by default): rounds of 10; a miss comes back once later in the round; it doesn't touch the review schedule.
- **In Review**, a due card with an interval of 3 days or more comes back as a random exercise about half the time. The answer grades it: right = Good, wrong or "Show me" = Again (and it returns as a flashcard). Listening is left out when there is no Chinese voice.

## Mobile
- Touch first: flashcards flip on tap and take a swipe once revealed (right = Got it / Good, left = Again); the grade buttons stick to the bottom on phones.
- Installable: `public/manifest.webmanifest` with `icon-192.png`, `icon-512.png` and `apple-touch-icon.png` (gold KaiTi 温 on red).

## Working agreements
- Keep dependencies minimal and explain any new one first.
- Run `npm test` and check the site in the browser before committing.
- Commit with a clear message after each working change.
