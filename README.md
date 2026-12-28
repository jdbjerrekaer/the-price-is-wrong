# The Price Is Wrong

A price-guessing party game. The big screen shows a real Facebook Marketplace listing with its price hidden. Everyone bids on their phone, then the price is revealed and the closest bids score.

![The big screen counts down after the last bid, the hammer strikes and the price rolls in, then the bids are ranked and players on a streak have their rows catch fire and golden hammers pay out](docs/reveal.gif)

<a href="https://jdbjerrekaer.github.io/the-price-is-wrong/play/"><img src="docs/play-game.png" height="60" alt="Play your own game"></a> &nbsp; <a href="https://jdbjerrekaer.github.io/the-price-is-wrong/"><img src="docs/try-demo.png" height="60" alt="Try the demo"></a>

Nothing to install. Your friends join by scanning a QR code.

## Play your own game

<table>
<tr>
<td width="33%" valign="top"><a href="https://jdbjerrekaer.github.io/the-price-is-wrong/play/"><img src="docs/play-1-list.jpg" alt="The list page: photos, a name and a price"></a><br><b>1. Make a list</b><br>Open <a href="https://jdbjerrekaer.github.io/the-price-is-wrong/play/"><b>the game page</b></a> on the computer connected to the TV. Add photos, names and prices before your guests arrive, since prices show while you type. Or pick a <code>.quiz</code> file you <a href="#items">saved earlier</a>.</td>
<td width="33%" valign="top"><a href="https://jdbjerrekaer.github.io/the-price-is-wrong/play/"><img src="docs/play-2-qr.jpg" alt="The big screen with the QR code"></a><br><b>2. Show the QR code</b><br>Phones scan it to join. Use the same Wi-Fi, and turn off any VPN.</td>
<td width="33%" valign="top"><a href="https://jdbjerrekaer.github.io/the-price-is-wrong/play/"><img src="docs/play-3-bid.jpg" alt="Phones: the bid keypad, and the result with the price revealed"></a><br><b>3. Everyone bids</b><br>The closest bids score. Keep the tab open: closing it ends the game.</td>
</tr>
</table>

<details>
<summary><b>Where your list and photos go</b></summary>

The game runs in that browser tab, on the host's own computer. GitHub Pages and unpkg only deliver the code. The list stays in the tab and is never uploaded. Phones get each item's text and photos straight from the tab, encrypted, and a price only once it is revealed.

Two free public services help the phones find the tab: [PeerJS](https://peerjs.com) sees the room code and IP addresses, and Google's address lookup sees IP addresses.

Adding listings from Facebook with one click needs [the version on your own computer](#start-it-on-your-own-computer), because a web page may not fetch those photos.

</details>

## Try the demo

No friends or list needed. You start with only the phone: type a name, pick a face and try the hammer game. Then the big screen slides in, five mock players join, and you play three items against their fixed bids.

[![The demo's start: a name and a face on the phone, a try at the hammer game, then the phone moves aside for the big screen and five friends pop in one by one](docs/demo.gif)](https://jdbjerrekaer.github.io/the-price-is-wrong/)

## Screens

| Lobby | Bidding |
|---|---|
| ![Lobby with the QR code and the players who joined](docs/host-lobby.jpg) | ![An item on the big screen with its photos, description and who has bid](docs/host-item.jpg) |

![The final screen: the quiz podium, with the Hammerslag record beside it](docs/host-podium.jpg)

On the phone: join with a first name, bid on the keypad, play the hammer mini game while waiting, then see how close you were.

![Phone screens: join, bid, waiting with the mini game and a golden hammer, result with the streak and golden hammer bonuses](docs/phone-flow.jpg)

The screenshots use one real listing with the seller left out, and made-up players.

It has no dependencies and no build step: one Node server, plain HTML pages, and live updates over server-sent events.

## Start it on your own computer

```bash
node server.js
```

It listens on port 3000; set `PORT` to change that (`PORT=3123 node server.js`). The server prints two addresses:

- **Big screen:** `http://localhost:PORT/host?key=...`. Open this on the computer connected to the TV.
- **Players:** `http://<your LAN IP>:PORT/`. The big screen also shows this as a QR code.

Phones must be on the same network as the computer. The first start creates a `quiz/` folder with an empty item list, so add listings before you play (see [Items](#items)).

## The pages

| Page | Address | Who uses it |
|---|---|---|
| Big screen | `/host?key=KEY` | The host, on the TV. Space, Enter or the right arrow moves the game on. Left and right step through photos. Click a player for their profile, where you can remove their photo or remove the player. |
| Phone | `/` | Players. They join with a name, pick an avatar or take a photo, then bid with a number keypad. It can be added to the home screen. |
| Items | `/varer?key=KEY` | The host. Add listings, drag to reorder, shuffle, remove items not yet shown, set the time per item, and export or import the whole list. |

The host key is created on first start and kept in `quiz/.hostkey`. Without the key, the host pages and host API refuse.

## How a round works

1. The host starts the item. The round runs for the set time, 2 minutes by default.
2. Players bid. A bid can be changed for 10 seconds after placing it.
3. When everyone has bid, the price shows 5 seconds after the last bid. Otherwise it shows when time runs out, or when the host moves on.
4. After the last item, the big screen shows the podium.

While waiting, players can play a mini game: slam the hammer while the needle is in the gold band. Each hit narrows the band and speeds up the needle. A round without points, including a missed bid, resets that player's own record, and their phone and the standings say so. Their longest streak of the whole game is never reset. The big screen shows who holds the record. Five hits in a row earn a golden hammer, which pays a bonus if the player's bid scores (see below).

Every hit in a row also lands harder on the phone: a ripple through the screen on the first, shaking from the 2nd, sparks from the 3rd, lightning from the 5th and a cracked screen from the 8th, growing until the 15th. Phones set to reduce motion skip the effect.

<img src="docs/hammer.gif" width="300" alt="The phone at 1, 3, 5, 8, 11 and 15 hits in a row: the hammer strike grows from a small ripple to lightning and a cracked screen">

## Scoring

| Part | Points |
|---|---|
| Closeness | Up to 1000, falling steeply: 10% off gives 810, 25% off 563, 50% off 250, 100% or more off 0 |
| Closest bid | +250 for the closest bid, and for every bid within 5% of the price |
| Speed | Up to +100, in proportion to the time left when the bid was placed. Only bids that already score closeness points get it, and a changed bid counts from when it was changed. |
| In a row | Closest or within 5% on several items in a row: +50 for the 2nd, +100 for the 3rd, +150 from the 4th on. Any other result, or no bid, starts over. |
| Golden hammer | 5 hits in a row in the mini game: +50 if the bid scores, and +10 for every extra hit, up to +150. A miss or a round without points loses it. It pays once, then takes 5 new hits. Hits carry over from item to item, so a player who bids late can still get there. |

The logic is in `score()`, `timeBonus()`, `streakBonus()` and `goldBonus()` in `server.js`. Run `node server.js --test` to check the scoring and price masking.

## Items

Each item is a Facebook Marketplace listing: title, price, photos, description, details and seller. Sellers often write the price in the description. The server hides it there until the reveal, including near amounts and shorthand like "40k" or "1,4 mio".

To add a listing:

1. Open the Items page and drag the **Tilføj til quiz** button to Chrome's bookmarks bar.
2. Open a Marketplace listing in Chrome while logged in to Facebook.
3. Click the bookmark. The listing goes back to the Items page, and the server downloads its photos into `quiz/`.

The server only downloads photos from Facebook's image hosts (`fbcdn.net`). Items already shown in a running game cannot be moved or removed.

**Export and import:** the Items page can save the whole list as one `.quiz` file, with texts, prices and photos, and load it again on any machine. If there are items not shown yet, you choose between adding to the list and replacing them. Listings already in the list are skipped. The file is gzipped JSON with the photos inside, so opening it does not show the prices.

`import.js` holds the import code the server uses. Run on its own (`node import.js`), it listens on `127.0.0.1:3999` for the same listing data.

## Files

| Path | What it is |
|---|---|
| `server.js` | Game state, scoring, the API and the static file server |
| `import.js` | Turns a scraped listing into an item and downloads its photos. Packs and unpacks the list file |
| `public/host.html`, `player.html`, `varer.html` | The three pages |
| `public/shared.js`, `base.css` | Shared helpers, avatars, colours and type |
| `public/icons.js` | Animated icons, with shapes and motion from Animate UI (Lucide geometry) |
| `public/vendor/` | Bottom drawer, animated numbers and the keep-awake script |
| `index.html`, `demo/` | The browser demo on GitHub Pages: runs `server.js` in the page, with mock players and three items |
| `play/` | The website version: runs `server.js` in the host's tab and connects phones over WebRTC |
| `public/manifest.webmanifest`, `sw.js`, `icon-*.png` | Home screen app setup |
| `icons/` | Source for the custom hammer icon |
| `quiz/` | Not in git. Items, photos, host key and settings. |

## Notes

- Player photos are held in memory only and disappear when the server stops. So do players and scores: a restart starts a new game.
- On phones, the screen is kept awake: through the Wake Lock API where available, otherwise with a tiny looping silent video, because Wake Lock needs https and players join over plain http.
- The font is Open Runde.
