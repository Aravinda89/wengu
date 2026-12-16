# 温故 Wengu

**Review the old, learn the new.** Chinese flashcards for anything you learn from: a book, a class, a podcast, a film, an article or a song. Each one gets its own deck.

- **Word list:** every word with pinyin, its meaning and an example sentence. Play buttons speak it in Chinese, at normal or slow speed.
- **Pictures:** each card can have a photo or an emoji. Tap the picture button on a card to search free-licence photos on Wikimedia Commons and Openverse, or take your own; the photographer is credited on the card.
- **Exercises:** made from your own cards: fill in the blank in the example sentence, listening, tones, and building the sentence from its words. Drill one kind in the Exercises tab, or let Review mix them in for words you already know.
- **Sync:** turn on "Sync this device" in Settings on your phone and your computer, and both keep the same progress. It goes to `progress.json` on a separate `progress` branch of your repo, using the same GitHub token as Save to GitHub. If the repo is public, so is that file.
- **Review:** spaced repetition, as in Anki. Each day brings the cards that are due plus a few new ones. Grade each card *Again*, *Hard*, *Good* or *Easy*, and it comes back just before you would forget it: in a minute, a day, a week, months.
- **Flashcards:** Chinese → English, English → Chinese, listening, or picture → Chinese. *Practise* runs free rounds through every card: tap *Again* or *Got it*, and cards you miss come back a few cards later.
- **All decks together:** *Study all decks together* on the home page mixes the cards of every deck in one Review, Practise or Exercises session. Tap the deck chips to choose which decks to mix. Each card's progress stays with its own deck.
- **Record yourself:** say the word and play it back next to the voice. Recordings stay on your device.
- **New decks:** paste the words you learned and tap *Fill in pinyin*, or type tone numbers (`huo3guo1` → `huǒguō`). Then *Save to GitHub*, and the site rebuilds with your deck in about a minute.

## Run it
```
npm install
npm run dev
npm test
```

## Decks
Each deck is one file in [`decks/`](decks). See [CLAUDE.md](CLAUDE.md) for the format.

## Save to GitHub from the app
In the app, open **Settings** and add a fine-grained GitHub token that has access only to this repository, with **Contents: Read and write**. The token stays in your browser.

## License
[MIT](LICENSE)
