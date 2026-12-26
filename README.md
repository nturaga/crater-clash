# Crater Clash

### [▶ Play now: nturaga.github.io/crater-clash](https://nturaga.github.io/crater-clash/)

Free, in your browser, on a laptop, tablet or phone. No download, no sign-up.

![A Crater Clash match: four tanks on rolling hills trade shots, a heavy shell lands a direct hit, a cluster bomb rains down, and a Mini Nuke knocks out a tank in slow motion](docs/gameplay.gif)

**How to play**
1. Open the link, type your name and tap **Play on this device**, or **Host a game** and send your friends the invite.
2. On your turn, drag (or use the arrows) to set the angle and power, pick a weapon, and tap **FIRE**. Watch the wind.
3. Hit the other tanks, spend your winnings in the shop between rounds, and be the last tank standing.

**Version 1.0** (see [CHANGELOG.md](CHANGELOG.md)). An original turn-based tank artillery game for 2 to 10 players. Play on one shared screen, or online with friends on their own laptops and phones. Bots can take any seat.

## Quick start

The start screen has two choices.

**Play on this device:** tap a seat (or press 1 to 9, and 0 for the tenth) to make it a player, a bot or empty, then press **START**. You need at least 2 tanks. Players take turns on the one screen.

**Play online:** everyone plays on their own phone or laptop.

1. Everyone types their name in the **Your name** box on the start screen. It's remembered for next time.
2. One person taps **Host a game**. The lobby shows a big room code.
3. They tap **Share invite** (the phone's share sheet) or **Copy link** and send it to everyone.
4. Everyone else opens the link, or taps **Join a game** and types the code. The host plays seat 1 and each person who joins takes the next seat. The lobby lists everyone by name with their tank color, and names show above the tanks and in the health strip.
5. The host picks how many **Bots** fill the empty seats, checks **Settings**, and taps **START**.

The host's browser runs the game. Anyone who joins after the start takes over a bot (or joins at the next round). If someone leaves, a bot takes over their tank, and when they open the game again the start screen offers **Rejoin room** to get their own tank back. If the host leaves through the menu (**Leave, game keeps going**), the next player becomes the host and the match carries on; if the host closes the game, about 4 seconds later the next player takes over the same way. If the host's game goes quiet without closing (the phone locks, they switch to another app, or they lose the network), the other players notice after about 6 seconds and the next one takes over at about 10 seconds. In the lobby they wait longer (about 20 to 25 seconds), since the host is often sharing the invite in another app. A host who comes back after someone took over carries on as a player in their own seat. **End match for everyone** or **Close room** still ends it for all. Online play goes through a small free Cloudflare Worker (in the `worker` folder), so it works across cities and on mobile data.

On every turn you aim, set the power, pick a weapon and fire. A hurt tank can't fire at full power: the more damage it takes, the shorter its shots get. Top power equals health, one to one, so 50 health means 50 power and a half-health tank reaches under half the screen. It never drops below 40, though, so a badly hurt tank can still reach tanks nearly a third of the screen away (on flat ground, normal gravity) and fight back. The grey part of the power meter shows what's out of reach. When a shell is about to land near a tank, the game slows down for a moment so everyone sees it coming. Each tank's health bar and number sit just under it, and the strip under the top bar lists everyone's health. The last tank standing wins the round, and the player with the most round wins takes the match.

## Controls

**Keyboard (on your turn)**

- **Aim:** Left/Right or A/D (hold Shift for small moves)
- **Power:** Up/Down or W/S
- **Change weapon:** Q/E or Tab
- **Fire:** Space
- **Aim help:** G (twice per game)
- **Steer a Pilot Rocket in flight:** Left/Right
- **Trade (in the shop):** T
- **Weapon details:** I, or tap the weapon's name
- **Menu (pause, quit, leave a room, exit full screen):** Esc, or the Menu button at the top left
- **Sound on or off:** M, or the **Sound** button at the top left of the start screen or in the Menu. The game remembers your choice.

**Phone or tablet:** hold it sideways. The game fills the screen with big **Aim left**, **Aim right**, **Power +** and **Power -** buttons on the left, and **Prev weapon**, **Next weapon** and one big **FIRE** button on the right. On a phone the battlefield fills the full height during a round and the tanks are drawn bigger, so they are easier to see (only the drawing grows: what counts as a hit is the same on every screen). When you've joined someone else's room, **FIRE** turns dark and reads **Firing...** the moment you tap it, until your shot appears. You can also drag from your tank to aim. **Aim help** sits above the controls, and while your Pilot Rocket flies, the aim buttons become **Steer left** and **Steer right**. The **Menu** button at the top left lets you quit the match, leave an online room or exit full screen. Tap the weapon's name for what it does. On Android, the game goes full screen when you tap Play, Host or Join, and a **Full screen** button sits next to **Menu** if you leave it. Held upright, the game asks you to turn the phone sideways.

**Full screen:** tap **Full screen** on the start screen. Some in-app browsers (for example when you open the link inside a chat app) can't go full screen; the game then says so, and opening the link in Chrome or adding it to your home screen works instead.

**Add it to your home screen** so it opens like an app, full screen and sideways. Android Chrome: open the game, tap the three-dot menu, then **Add to Home screen** (or **Install app**). iPhone Safari: tap the Share button, then **Add to Home Screen**.

**Mouse:** drag from your tank to aim, or use the buttons along the bottom.

**Keys on the menus:** Enter plays on this device, H hosts, J joins. In the one-device setup, 1 to 9 and 0 change seats, S opens settings, R changes the number of rounds and Esc goes back. In the online lobby, B changes the number of bots and Enter starts.

## Match settings

Press **Settings (S)** on the setup screen. Open it from the one-device setup or the online lobby. Choices are remembered on each device, and in an online room the host's settings apply to everyone.

- **Rounds:** 1, 3, 5, 7 or 10 (default 3)
- **Wind:** off, calm, normal or wild (default Random). The wind holds steady (or stays calm) until every tank still standing has had two turns in it, then changes by a clear amount, with a notice on screen. The top of the screen shows its strength and direction. Under moon gravity shells stay in the air much longer, so the wind pushes them more gently there, and a shot drifts about as far as it would under normal gravity.
- **Gravity:** moon, normal or heavy (default Random)
- **Hills:** flat, rolling or mountains (default Random)
- **Screen edges:** bounce, open or wrap (default **Bounce**, so shells rebound off the side walls and the ceiling, which are drawn in yellow and grey). Open lets shells fly off the screen. Wrap sends them out one side and back in the other. In Open and Wrap, a shell that flies above the screen shows as a marker on the top edge with an arrow (up or coming down) and how high it is.
- **Bots:** Easy, Normal or Hard (default Normal). Easy and Normal bots miss like people, misread the wind and don't always pick the best weapon; Hard bots aim close to perfectly.

**Random** lets the game pick a new choice every round. The round banner and the top bar show what it picked. **Randomize all** sets every setting to Random, and **Defaults** goes back to the starting setup.

## Arsenal (the same for every tank)

| Weapon | What it does | Shop price | You start with |
|---|---|---|---|
| Light Shell | Basic shot | free | unlimited |
| Heavy Shell | A bigger, harder hit | $28 | 3 |
| Mini Nuke | Wide blast | $84 | 0 |
| Big Nuke | Huge blast | $175 | 0 |
| Doomsday Shell | The big one | $350 | 0 |
| Cluster Bomb | Splits into 6 at the top of its arc | $70 | 0 |
| Bouncer | Bounces 3 times, then blows | $42 | 0 |
| Roller | Rolls downhill into dips | $42 | 0 |
| Fire Bomb | Sets the ground on fire | $63 | 0 |
| Dirt Mound | Piles up a hill of dirt | $28 | 1 |
| Dirt Digger | Scoops out a big hole | $28 | 0 |
| Seeker | Curves toward the nearest tank as it falls | $105 | 0 |
| Skipper | Skims along the ground and blows on the third hop | $49 | 0 |
| Drill Bomb | Burrows through the dirt and erupts under a tank | $98 | 0 |
| Acid Rain | A cloud that drips damage below it now and for the next two turns | $112 | 0 |
| Shockwave | Small blast that shoves nearby tanks sideways, maybe off a ledge | $56 | 0 |
| Sky Strike | Marks a spot; three shells drop on it before the next player aims | $154 | 0 |
| Vortex | Pulls nearby tanks toward where it lands, then pops in the middle of them | $77 | 0 |
| Storm Rod | Lightning jumps to the three nearest tanks within reach | $91 | 0 |
| Quake | Shakes a wide area so the ground drops away and tanks fall | $126 | 0 |
| Pilot Rocket | You steer it left and right (hold Aim left or Aim right, or the arrow keys) for about 2.5 seconds until its fuel runs out | $140 | 0 |
| Triple Nuke | Splits into three nuclear warheads at the top of its arc, which spread out as they fall | $224 | 0 |
| Time Bomb | Lands, or sticks to a tank it hits, and goes off before the next player aims | $84 | 0 |
| Shield | Soaks up 50 damage, switches on at the start of the next round; the S badge by the tank shows the points left | $84 | 0 |
| Parachute | Opens by itself and stops damage from one fall | $42 | 0 |
| Deflector | A force field from the next round that pushes enemy shells away so they land off to the side; uses one charge per enemy shot it turns (a Cluster Bomb counts as one), wears out after 3, and Big Nukes and Doomsday Shells partly punch through; the D badge shows the charges left | $126 | 0 |
| Blast Plating | From the next round, every blast that reaches your tank does a third less damage, until the plating has saved 45; the P badge shows what's left | $105 | 0 |
| Heat Coat | For the next round, fire, Acid Rain and Storm Rod lightning do no damage; the H badge shows it's on | $63 | 0 |
| Rebound Spring | From the next round, the first enemy shell that hits your tank directly flies back toward the shooter; the R badge shows it's ready | $140 | 0 |
| Aim Sight | For the whole next round, a dotted line shows where each of your shots will go, all the way to where it lands, with wind, gravity and wall bounces counted. Only you see it, and it does not use up your free Aim helps | $100 | 0 |

## Cash and the shop

Every round starts with at least the starting kit: 3 Heavy Shells and a Dirt Mound (plus unlimited Light Shells). Anything you buy or saved comes on top of that.

Damage is simple: a direct hit, or a blast within a tank's width, does the weapon's full damage, and it falls in a straight line to nothing at the edge of the blast. The health bar shows the part just lost before it drains away.

After each round, every tank earns cash: $50 for taking part, $1 per point of damage dealt (up to $250), $100 per knockout and $150 for winning the round. A **direct hit** (your shell touches an enemy tank) earns $75 more, and a direct hit that knocks the tank out earns another $100. Tap the **?** on any shop item for what it does and how much damage it deals. Between rounds each player shops on their own device (or in turn on a shared screen). Tap items to add them to your cart, use + and - or Remove to change your mind, and tap **Checkout** to pay for everything at once. The cart shows what's left of your cash, so you can't go over budget. On a keyboard, arrows pick, Space adds, - takes one out and Enter checks out. Anything you don't use carries over to later rounds. Bots shop for themselves.

**Trading:** while players are shopping, tap **Trade with a player** (or press T). Pick who to trade with, what you give (cash or one item) and what you want back (cash, one of their items, or nothing for a gift), then tap **Send offer**. They see the offer and tap **Accept** or **Decline**; on one shared screen the game asks you to pass the device to them. Online, the host checks that both players still have what they're trading.

## Commentary

The game cheers big moments with a line on screen: direct hits, knockouts, hitting yourself, multi-kills, nuke kills, near misses, shells off the screen, falls, three hits in a row, Deflector saves and the round winner. The lines are in the COMMENTARY block at the top of `game.js`; add a line to any list and it joins the mix.

## Tips

- Tanks fall when the ground under them is blown away. A long fall hurts unless you have a parachute.
- With Bounce on, a shot that misses can come back off a wall or the ceiling, toward you as well as your enemies.
- Ramp up with Heavy Shells and save the nukes for when tanks are bunched together.
- **Aim help:** tap **Aim help** (or press G) on your turn to see a dotted line along the first half of your shot, wind and gravity included. Each player gets 2 uses per game, then the button greys out until the next game. For more, buy an **Aim Sight** in the shop ($100): it shows your whole shot path, landing spot included, for the whole next round. Bots never use either.
- **Reactions:** tap the smiley at the top right of the battlefield and pick an emoji. It floats up by your tank for everyone to see, online too. On one device, pick who is reacting under the emojis. On a keyboard, 1 to 6 send them.
- **Sudden death:** if nobody gets hurt for a few turns (hurt tanks can't fire far), everyone can fire at full power. A round that runs past 90 turns ends, and the tank with the most health wins it.
- **Out of range:** if no tank can reach any other (even counting every angle, the strongest wind, wall bounces and blasts, with hills ignored because they can be blown away), the game says so and everyone gets one last turn. If that's still true after it, the round is a draw: nobody wins it, and the $150 win bonus is split evenly between the tanks still standing. Damage and knockout money stays, and the match goes on. Out of range comes before sudden death; sudden death is for tanks that can reach each other but keep missing.
- **Turn timer (online):** in an online game each turn has 1 minute. Everyone sees the time left next to whose turn it is, and the last 10 seconds count down in big red numbers. Out of time, the turn is skipped. After 2 skipped turns in a row, a bot plays that tank until its player taps **I'm back**. Games on one device have no timer.
- **Clip last shot:** after a shot lands, tap **Clip last shot** for a short video of it, slow motion included. On phones it opens the share sheet (for example, to send it on WhatsApp), and on laptops it saves the video to your downloads. Each device records its own screen, and nothing is uploaded.

## Built with

Plain modern JavaScript, HTML5 canvas and Web Audio: no frameworks, no build step and no downloaded art or sound. Online rooms use WebSockets through a small Cloudflare Worker with one Durable Object per room (see `worker/`).

## Screen stays awake

While the game is open, it asks the browser to keep the screen on, so phones don't lock between turns. This works in current Chrome on Android and laptops, and in Safari on recent iPhones; where a browser doesn't allow it, the game carries on as normal.

## Privacy

The page uses Cloudflare Web Analytics to count visits. It's privacy-friendly: it sets no cookies and doesn't track players across sites. The game also counts matches: when a match starts or finishes, the host's page (or the one device) tells the rooms Worker, with only whether it's online and how many people and bots are playing. No names or anything else about players is sent. The totals are public at https://crater-clash.nitesh-turaga.workers.dev/stats. Settings stay on each device.

## Suggestion box

**Help & feedback** on the start screen opens the help panel, which starts with a Suggestion box. Each note becomes an issue on this repo, filed by the online rooms Worker, so no GitHub token is in the page. To switch it on, the Worker needs a secret named `GITHUB_TOKEN`:

1. On GitHub, go to Settings > Developer settings > Personal access tokens > Fine-grained tokens and create a token for **only** the `crater-clash` repository, with **Issues: Read and write** and nothing else.
2. In Cloudflare, open Workers & Pages > crater-clash > Settings > Variables and Secrets, add a **Secret** named `GITHUB_TOKEN` with that token, and deploy.

Until then the box says it isn't switched on yet. Each device can send up to 5 notes an hour.

## Support the game

Crater Clash is free to play, with no ads and no sign-up. If you enjoy it, you can [leave a tip on Ko-fi](https://ko-fi.com/nturaga). Tips are optional and don't unlock anything.

## License

Copyright (c) 2026 Nitesh Turaga. All rights reserved.
