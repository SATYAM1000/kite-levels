# Kite Levels

A small Chrome extension that draws key price levels on [Kite](https://kite.zerodha.com) charts, so you don't have to mark them by hand.

## Levels

| Label | Meaning |
|---|---|
| PDH / PDL | Previous day high / low |
| PD last | Close of the previous day's last candle (can differ from the official close) |
| LWH / LWL | Last week high / low |
| 1H×4 | Zone where the 1-hour chart turned 4 times (3 or more are needed) |
| 30m high / low | High / low of the first 30 minutes |
| 5m×3 | Zone where the 5-minute chart turned 3 times (2 or more are needed) |

- Click **Levels** to choose what to show. Drag the button to move it.
- A level fades and is marked "(broken)" once a finished candle closes beyond it.
- After the close, the levels switch to the next trading day.
- Works on NSE and BSE stocks, indices and F&O, on charts of 1 hour or less. MCX and currency charts are not supported.
- If a level is missing, hover over the button to see why.

## Install

1. Download or clone this repository.
2. Open `chrome://extensions` and turn on **Developer mode**.
3. Click **Load unpacked** and choose this folder.
4. Refresh Kite.

## Privacy

It reads candles from the chart only. It never touches orders and sends nothing anywhere. Your settings and recent hourly candles are stored in your browser.

## Tests

```
node test.js
```

## Disclaimer

Not affiliated with or endorsed by Zerodha. The levels are for reference only and are not trading advice.
