# TicTacGo Remote Play Extension

A JavaScript browser extension that lets two people on different PCs play tic-tac-toe together directly inside the browser action popup by exchanging connection codes.

## What changed

The game now opens inside the extension popup instead of opening a separate browser tab.

## Features

- Open the game directly from the extension popup.
- Create an invite code as the host.
- Paste a host invite code as the guest and generate an answer code.
- Finish the connection by pasting the guest answer code back on the host side.
- Play synchronized tic-tac-toe in real time after the connection is established.
- Start new rounds without reconnecting.

## How it works

This extension uses the browser's native WebRTC data channel support for the live game connection.

Because there is no backend server in this project, the two players manually exchange setup codes:

1. The host clicks **Create invite code** and sends that code to the guest.
2. The guest pastes the host code and clicks **Generate answer code**.
3. The guest sends the new answer code back to the host.
4. The host pastes the answer code and clicks **Connect answer code**.
5. Once connected, the host plays as **X** and the guest plays as **O**.

> Important: the extension popup must stay open while playing. If the popup closes, the live WebRTC connection ends and you must reconnect.

## Install locally

1. Open your Chromium-based browser.
2. Go to `chrome://extensions`.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select this project folder: `tictacgo`.
6. Click the extension icon to open the popup game.

## Project files

- `manifest.json` - extension manifest with the popup entry.
- `game.html` - popup UI.
- `styles.css` - popup styling for the compact extension layout.
- `game.js` - WebRTC setup flow, multiplayer logic, and tic-tac-toe rules.
