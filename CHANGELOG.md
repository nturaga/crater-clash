# Changelog

All notable changes to Crater Clash are listed here, newest first. Versions follow major.minor: new features bump the minor number (1.1, 1.2), and big reworks bump the major number.

## Unreleased

- **Hurt tanks keep at least 40 power** (from adamaraju10's pull request #7): top power still equals health, but never drops below 40, so a badly hurt tank can still reach someone. Sudden death is still full power for everyone.
- **Host handover works when the host's game goes quiet:** a host whose phone locks, who switches apps or who loses the network could keep the connection open without sending anything, so the room never heard they had left and the game froze. Now the other players notice the silence after about 6 seconds and the next one takes over at about 10 seconds; a host who closes the game is replaced in about 4 seconds (was 12). A player whose own phone slept or lost the network reconnects instead of taking over. The rooms Worker lets a player with the room key replace a host that went quiet, with a new key, so the old host comes back as a player in their seat.
- **Steadier wind:** the wind (or a calm spell) now holds until every tank still standing has had two turns in it, then changes by a clear amount (at least a third of the setting's top strength), with a notice on screen. It used to shift a little every turn.
- **Out of range:** when no tank can reach any other, everyone gets one last turn, then the round is a draw and the $150 win bonus is split between the tanks still standing.
- **Turn timer for online games** (from adamaraju10's pull request #9): 1 minute a turn, shown to everyone, with a big countdown for the last 10. Out of time, the turn is skipped; after 2 skips in a row a bot plays that tank until its player taps I'm back.
- **Fast shells don't skip through thin ground or tanks** (from adamaraju10's pull request #8): the whole path of every step is checked, in real shots, bot aiming, the aim lines and an online player's view. Shells now blow up right where they touch.
- **Wind on the moon** (from adamaraju10's pull request #6): under moon gravity the wind pushes shells more gently, so a shot drifts about as far as under normal gravity (a full-power shot in wild wind drifted 3.5 screen widths before, 0.7 now). Normal and heavy gravity are unchanged.
- **Bigger battlefield on phones:** held sideways, a phone now drops the strip under the battlefield during a round (its angle, power and weapon were already in the side panels, and the power limit now shows there too), so the battlefield is drawn about 11% bigger each way. The side buttons are narrower, with their labels on two lines, and tanks are drawn 40% bigger on phones. Hit areas and damage are unchanged.
- **FIRE reacts at once online:** for a player in someone else's room, FIRE shows as pressed (**Firing...**) the moment it's tapped, until the shot appears. It clears by itself if the shot never comes or the connection drops.
- **Turning the phone:** the game now checks the screen size before drawing, so it fits again even when a phone changes size without telling the page.
- **Starting kit:** every round now starts with unlimited Light Shells, 3 Heavy Shells and a Dirt Mound. The Mini Nuke, Cluster Bomb and Dirt Digger are no longer free; anything you buy still carries over.
- **Aim Sight:** a new shop item ($100) that shows your whole shot path, wind, gravity and wall bounces included, with a ring where it lands, for the whole next round. Only its buyer sees it, and it doesn't use up the 2 free Aim helps per game.
- **Reactions:** tap the smiley at the top right of the battlefield and pick one of six emojis; it floats up by your tank for everyone in the room. On one device you pick who is reacting. A light limit stops anyone flooding the screen.
- **Full screen on Android:** the Full screen button now works. Android only allows full screen while a finger lifts off the screen, and the game used to ask as soon as the finger touched, so the phone said no. Where a browser can't go full screen at all, such as some in-app browsers, the button now says what to do instead.
- **Health strip:** each player's health now sits right after their name, with more space between players, so it's clear whose number is whose.
- **Smoother shells online:** on a joining player's screen, a shell that bounced off a wall or the ceiling could slip out through the wall for a moment and come back with a bent, flat stretch in its trail. The guess of where the shell is between updates now bounces off walls and the ceiling like the real shell, and the trail follows the real path even when updates arrive late. Play on one device and where shells land are unchanged.
- **Button symbols:** menu buttons now show a small drawn symbol beside their name, such as a gear for Settings, a play arrow for Play and Start, a speaker for Sound and a question mark for Help. The **Sound** button moved to the top left of the start screen, where it is easier to spot.
- **Match counter:** the game now counts matches started and finished (on one device or online, and how many people and bots), with no names or anything else about players. Totals are at https://crater-clash.nitesh-turaga.workers.dev/stats. If the counter can't be reached, the game carries on as normal.
- **Sound switch:** a **Sound** button on the start screen and in the Menu turns all game sounds on or off, and the game remembers the choice next time. M still works on a keyboard.
- **Cheaper shop:** everything in the shop, weapons, armor, shields and parachutes, costs 30% less, so players can buy more from the second round on.
- **Keep the game going:** if the host leaves through the menu, the next player becomes the host and the match carries on with everyone's tanks, cash and weapons. If the host's connection drops and doesn't come back within about 12 seconds, the next player takes over the same way. The host can still end the match for everyone.
- **Rejoin:** after leaving a room by accident, the start screen offers **Rejoin room** and puts you back in your own tank (the old host too). **Join a game** stays on the screen beside it, so you can still join a different room.
- **Full screen:** if the phone drops you out of full screen mid-game, a Full screen button appears at the top, and the next tap also brings it back. Only one such button shows during play, and between rounds it sits clear of your cash.
- **Power equals health:** a tank's top power now equals its health, one to one, so 50 health means 50 power. At normal gravity a 75-health tank still reaches past the whole screen, a half-health tank about 46% of it, a quarter-health tank about a tenth, and a tank under 10 health barely clears its own barrel. Hurt bots aim at a tank they can reach. Sudden death still gives everyone full power, and weapon damage is unchanged. (This replaces the earlier gentler rules tried on Dec 21 and Dec 25.)
- **Starting kit every round:** each round you get back at least 3 Heavy Shells, a Mini Nuke, a Cluster Bomb, a Dirt Mound and a Dirt Digger; anything you buy comes on top.
- **Triple Nuke ($320):** splits into three nuclear warheads at the top of its arc, which spread out as they fall. Each is a little smaller than a Mini Nuke. A Deflector counts it as one shot.
- **Suggestion box:** in the help panel (now **Help & feedback** on the start screen). Notes become GitHub issues through the online rooms Worker once its `GITHUB_TOKEN` secret is set (steps in the README).
- **Bot levels:** a new Bots row in Settings picks Easy, Normal or Hard (Normal by default, remembered on each device; online, the host's choice applies). Easy and Normal bots miss like people do: their first shots are well off and improve over a few turns, they misjudge the wind, they don't always pick the best weapon, they steer Pilot Rockets less and buy fewer nukes. Hard bots aim as before. In test games, a simulated new player won about 4 rounds in 5 against Easy bots, about half against Normal, and rarely against Hard.
- On the big side buttons, the weapon info ? moved from the top-right corner, where a phone's rounded screen corner could cut it off, to the inner side of the weapon name, and it's bigger. The whole weapon name area opens the details.
- On phones with a notch or a home bar (recent iPhones, many Androids), the game now stays inside the safe area, so no button sits under the notch.
- On narrow side pads, the weapon name and ammo line shrink to fit instead of being cut off. The setup screen's arsenal line counts the new armor.
- **How to play** button on the start screen opens a short panel on the game: how to play on one device or online, controls, weapons, settings, armor and tips, the Ko-fi link and the copyright line. Link previews (WhatsApp, Slack and the like) now show a title, a description and a picture of the game.
- **Aim help:** a dotted line along the first half of your shot, with wind and gravity. Each player can use it twice per game; then the button greys out until the next game. Online, the host keeps count and only you see your line. Bots never use it.
- **Pilot Rocket ($200):** after you fire it, hold Aim left or Aim right (Steer left / Steer right on phones, or the arrow keys) to push it sideways for about 2.5 seconds, shown by a fuel bar. Bots fly it too. Online, only the shooter can steer.
- **New armor:** Blast Plating ($150) cuts blast damage by a third until it has saved 45; Heat Coat ($90) blocks fire, acid and lightning for a round; Rebound Spring ($200) sends the first direct hit back toward the shooter. Letters next to each tank show what's left (P, H, R, beside S and D). Bots buy them too.
- **Trading:** in the shop, offer cash or one item to another player for cash, one of their items, or nothing (a gift). They accept or decline; on one screen the game asks to pass the device. Online, the host checks both sides before anything changes hands.
- **Clip last shot:** each device records its own screen from FIRE until the shot settles. Tap Clip last shot to share the video (phones) or save it (laptops). Nothing is uploaded.
- **Sudden death:** if nobody is hurt for a few turns, the power limit lifts for everyone, so two badly hurt tanks far apart can still finish the round. A round past 90 turns ends with the healthiest tank winning.
- The shop cards are a little shorter so all 27 items fit.
- The README opens with a short gameplay GIF (docs/gameplay.gif), a big Play now link and three steps on how to play.
- A small "Tip the maker" button in the bottom-right corner of the start screen opens Nitesh's Ko-fi page (https://ko-fi.com/nturaga) in a new tab. It never shows during a match. The README has a short "Support the game" section with the same link.
- Damage now follows the blast in a straight line: full damage on a direct hit or within a tank's width of the centre, half damage halfway to the edge, nothing at the edge. Before, a hidden curve and a 3-point minimum made glancing blasts hurt more than they looked.
- The health bar shows each hit: the part just lost turns pale and drains away, matching the number that pops up over the tank.
- A Shield now shows how much it soaked up ("shield -48"), and each tank shows its Shield points left (S) and Deflector charges left (D) next to its health.
- The Deflector uses exactly one charge per enemy shot it turns aside. A Cluster Bomb and its bomblets count as one shot, a shell moving away from the tank uses nothing, and the popup says how many charges are left.
- Aiming check: shells leave the barrel tip at exactly the angle and power shown, wind and gravity are applied the same way every step, and a shot lands where the game's own path calculation says. The power cap is worked out from the health number on screen, so every device agrees on it.
- Online, joiners now draw the shell with gravity and wind between updates, so its path no longer wobbles slightly on their screens.

- The shop is now a real cart: tap items to add them, change amounts with + and -, or remove them. The cart shows the total, your cash and what's left, and nothing is paid until Checkout. You can't check out over budget. Online, each player has their own cart and the host charges it at checkout.
- The screen stays awake while the game is open, on browsers that allow it.
- Commentary: a big line pops up for a couple of seconds on direct hits, knockouts, hitting yourself, multi-kills, nuke kills, near misses, shells off the screen, falls, three hits in a row, Deflector saves and the round winner (with a special line for winning on a scratch of health). Lines use the real player names, and every device in an online game sees the same line. The lines live in one block at the top of game.js, so more are easy to add.
- Up to 10 players, on one device or online, with two new tanks (Sand and Slate). The health strip uses two rows when there are more than 6 tanks.
- New shop item, the Deflector: a force field that bends enemy shells away so they land off to the side. It wears out after 3 shells, and Big Nukes and Doomsday Shells partly punch through.
- Player names are back, done simply: type your name once on the start screen before hosting or joining. Everyone sees it in the lobby, above your tank and in the health strip. No renaming mid-game.
- Slow motion: when a shell is about to land near a tank, or a nuke comes down, the game slows for a moment with cinema bars so everyone feels it coming. Every device sees it at the same time.
- Four more new weapons: Vortex, Storm Rod, Quake and Time Bomb.
- Direct hits pay: $75 when your shell touches an enemy tank, and $100 more if that hit knocks it out, with a big callout on screen.
- Weapon details: tap the ? on any shop item, or tap the current weapon's name (I on a keyboard), to see what it does, its damage and its price.
- Hurt tanks fire with less power: top power is 40 plus 60% of health. The power meter greys out the part that's out of reach, and bots follow the same rule.
- Full screen on phones: the game goes full screen when you tap Play, Host or Join, and a Full screen button sits next to Menu. It can be added to the home screen to open full screen and sideways like an app. Very wide screens now use the extra width for bigger side controls.
- Six new weapons in the shop: Seeker, Skipper, Drill Bomb, Acid Rain, Shockwave and Sky Strike. Bots buy and use them too.
- With Screen edges on Bounce, shells now bounce off the ceiling as well as the side walls, and the ceiling is drawn like the walls.
- In Open and Wrap, a shell above the screen shows as a marker on the top edge that follows it, with an arrow and how high it is, so you can follow every shot. The height readout was Abhishek's idea (GitHub: adamaraju12).
- Online rooms now run through a free Cloudflare Worker instead of direct PeerJS links, so cousins in other cities and on mobile data can join. The `worker/` folder and `wrangler.toml` hold it.
- Online rooms survive a dropped connection: if the host or a player switches apps (for example to share the invite) or loses signal, the game reconnects for up to 2 minutes, and a returning player gets their tank back from the bot.
- Online games send about 8 times less data: the host sends only what changed, and almost nothing while someone is aiming.
- New start screen with two choices: Play on this device, or Play online (Host a game, Join a game).
- Online lobby for the host: a big room code, a Share invite button (the phone's share sheet, or copy the link), and a live list of who has joined with their tank colors. Joiners see the same list while they wait.
- Online seats are handled automatically: the host plays seat 1 and each person who joins takes the next seat, so no extra seats are played on the host's device. A Bots option fills empty seats when the host starts, and anyone joining after the start takes over a bot.
- Each tank's health bar and number now sit under the tank, with its name above.
- Sideways phones have one FIRE button and one Menu button; the strip at the bottom of the battlefield shows angle, power and weapon instead of a second set of buttons.
- Added Cloudflare Web Analytics to count visits (no cookies). It loads after the game, so it never slows it down.
- Removed player renaming, which was briefly added after 1.0. Seats use their standard names again, and hosting or joining a room no longer asks for a name.
- A Menu button is always on screen during a match (top left, and on the left side on sideways phones). It opens a menu to resume, quit to setup (or leave an online room), and exit full screen. Esc opens it on a keyboard.
- Every tank's health now shows at all times: a bigger bar with the number above each tank, plus a health strip for all players under the top bar.

## 1.0 (December 20, 2026)

The first release.

- Turn-based tank artillery for 2 to 8 players, with bots for any seat
- Play on one shared screen, or online: the host opens a room and others join from their own laptops and phones with a room code or link
- 11 weapons, the same for every tank: Light Shell, Heavy Shell, Mini Nuke, Big Nuke, Doomsday Shell, Cluster Bomb, Bouncer, Roller, Fire Bomb, Dirt Mound and Dirt Digger
- Shields and Parachutes for defense
- Cash after every round and a shop to restock between rounds
- Destructible terrain, falling tanks and wind that shifts each turn
- Match settings: rounds, wind, gravity, hills and screen edges, each with a Random choice that rerolls every round
- Shells bounce off the side walls by default
- Keyboard, mouse and touch controls; sideways phones get big buttons down both sides, and iPads and laptops fit the screen
- Copyright (c) 2026 Nitesh Turaga. All rights reserved.
