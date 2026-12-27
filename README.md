# MarketVerse

A local research dashboard covering NSE and BSE equities, both SME platforms, a sample of US-listed shares and 17 stock indices, plus WTI crude and USD/INR. It includes daily adjusted candles and volume, a historical five-session direction model, a sector map, a globe, and comparisons for two to five shares.

## First run after cloning

Use Python 3.12, curl, Node 22.12+ and pnpm 11. Source and the original background videos are included. Generated market data stays outside Git. From PowerShell in the project folder, run the following once. The first full download and historical calculations can take a while.

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
pnpm install --frozen-lockfile
.\.venv\Scripts\python.exe -m pipeline
pnpm build
python serve.py
```

## Open the app

In the VS Code PowerShell terminal run `python serve.py` or double-click **Start MarketVerse.cmd** on Windows. The prebuilt app runs without pnpm. Keep its window open. The launcher uses Python to serve the existing production build on this computer. Closing the window stops it. When the build is missing, the launcher first tries `pnpm build`.

- Select the arrow beside **MarketVerse** in the dashboard to preview four logos. **Save logo** applies the choice to the home page, dashboard and browser icon for this browser and site address.
- Hover a candle for its share name and recent closes. Scroll to switch markets. Select **Enter Dashboard**, or use **Skip intro**.
- The two silent backgrounds play automatically. The dashboard keeps its video running across page changes. Device reduced-motion preferences stop ambient motion.
- In **Overview → Indices**, use **India**, **Global** or **View all**. Each card opens its own full-width page. Use **Full screen** for an expanded view. Search for an index by name or ticker, or add it to **Compare**. The Nifty 50 is in India and remains a reference for the historical models.
- Charts open as candles. Choose **Line** to switch. **Max** shows the entire saved history. **Full screen** expands the share chart or candle preview. **1D** uses the latest available session of five-minute records with exchange-local times. The Python server checks the feed every minute while the chart is visible. Quotes can be delayed. Intraday comparisons start at the open of the first shared interval. For different trading zones use 1W or longer. If intraday data is unavailable or you are replaying a past session, the chart labels the saved open and close or shows one daily candle.
- **Trend Radar** screens each exchange listing with 200 valid recorded closes through the snapshot date. It shows shares closing strictly above all four simple moving averages. The list groups exchange listings by ISIN and sorts by prediction, highest first. Click **Prediction** to reverse the order. Switching venues re-sorts using the selected price history. Select a venue to switch figures. The candle icon opens a chart without leaving the list. The four counts show exchange listings above each individual average. Use the optional ordering filter for 10 > 20 > 50 > 200. The screen covers India and the separate US-listed sample. A dash means no model prediction was available for the displayed date.
- On daily charts, purple represents 10 closes, yellow 20, green 50 and red 200. Line and candle views have separate toggles. The 1D intraday view uses five-minute bars and omits daily indicators. Existing installations need a full data build to populate the new fields.
- Star a listing on its chart or open **Watchlist** and choose **Add listing**. The list is saved in this browser for this site address. **Market movers** shows the largest changes from each listing’s previous close. Filter by exchange and SME status. The breadth bar counts all matching listings with comparable closes on the displayed date, including both listings of a dual-listed company.
- Choose **Search shares** or press **Ctrl K**. Search by symbol or name, including forms like `IRFC.NS`, `NSE:IDEA` `Suzlon Energy`, `BSE:RELIANCE`, `500325` and `DASRA-SM.NS`. Use the exchange and SME filters together. Use the range buttons, mouse wheel and drag gestures on the chart.
- **Analysis → Company** compares annual statements from Yahoo Finance in plain language. Profit, operating revenue, margins, operating cash flow and total debt use matching fiscal year ends. A multi-year trend requires consecutive reports. The Financial Services sector skips the debt and operating cash flow checks. These automated observations describe historical figures and can miss one-off events. **Price** shows a separate summary and is the fallback when comparable annual reports are unavailable.
- **Peers** compares up to 12 listings with the same sector, exchange and closing date, prioritizing the same size category.
- The current Python server retrieves statements on demand, caches successful responses under `.cache/statements` for the day in India and marks older results if the feed fails. Static hosting and replays use price history alone. After updating the server code, restart `python serve.py` to enable these views. The optional `MARKETVERSE_PORT` environment variable sets a preferred loopback port.
- On a share page, **Latest** and **Previous** show the last two recorded trading sessions. The quote above them can be newer and displays its own day high and low when available. Switch between **Candles** and **Line**, hover for prices and volume, and toggle the 10, 20, 50 and 200-session simple moving averages. All moving averages start off. Switch on only the periods you want. The chart settings do not change the Trend Radar filter.
- The 52-week bar locates the displayed close between the lowest low and highest high in the trailing 364 calendar days. Short histories show the available range. Under **Price**, the pros and cons summarize price changes over up to 20 close-to-close intervals and the gap from the 50-session average. They use only the prices revealed in a replay.
- Use **Compare** beside the chart to select a second listing. **1W** spans seven calendar days back from the newest selected close. Returns use the first and last shared dates in the selected period. Fewer than two shared dates produces a message instead of a misleading comparison.
- In **Time machine**, choose an earlier date. The chart ends on the selected session. **Play** reveals five closes. **Latest** returns to the newest session.
- On a share page, select **View track record** below the price range for calibration, misses and the baseline comparison. **Present** starts a guided tour. Escape exits.

## Open on your phone

Connect both devices to the same trusted home Wi-Fi. Double-click **Start MarketVerse on Phone.cmd** on Windows or run `python phone.py` in the VS Code terminal. Scan the QR code on the PC with the phone camera. Keep the PC awake and the launcher running. Closing the launcher stops access and the next launch creates a fresh link.

The phone link works over local HTTP. Keep the QR code private and avoid shared or public networks. The launcher does not modify the firewall or router. The ordinary PC launcher still listens only on this computer.

## Automatic updates

Index histories refresh hourly through the local server’s update checks. Run `python -m pipeline.benchmarks` to rebuild them separately. Daily index records may still be forming during market hours. Only the historical snapshots are available in static builds.

The local server queries Yahoo Finance for the selected Indian share when you open it and every minute while the tab is visible. The displayed timestamp is the feed timestamp in IST. Reopening the tab checks again. Public quotes can be delayed or unavailable. A quote is separate from the stored closing candle and never enters the model mid-session.

The server checks for newly closed sessions at startup and every 15 minutes. The Windows Task Scheduler entry **Orbit Market Close Refresh** on this PC also runs `.venv\\Scripts\\pythonw.exe -m pipeline.refresh` at 04:15, 16:30 and 19:30 IST. The account must be signed in, the computer available and the network connected. Checks require new published sessions before a full refresh, so they can also run on holidays. You can disable that task in Task Scheduler. Moving the project requires updating the task’s working directory and executable path.

India refreshes after 16:00 IST and after both trade files arrive. A full refresh needs time to download prices, reconstruct the historical test and publish the new scores. US data has its own closing cutoff. Open dashboards check for changed data every minute. See `.cache/refresh-state.json` for the last check and `.cache/updates.log` for local server update logs. Static hosting and Vite preview use saved data without the local server's quote service.

## History and Trend Radar

The full pipeline requests daily history from 1 January 2000 for the current roster. To extend an existing snapshot without rebuilding the other models, run the following from the project folder in the Python environment.

```powershell
python -m pipeline.history
python -m pipeline.radar
```

The local download cache is resumable. Yahoo Finance supplies earlier daily prices. The importer checks symbols, currency, positive prices, volumes, OHLC bounds, dates and the consistency of overlapping closes before adding earlier records. Earlier prices are scaled to the saved series at the join. Saved exchange data takes precedence. Where the SME feed lacks a listing, the importer checks the regular NSE ticker and requires overlapping prices. A BSE listing with no recent exchange file can display a historical-only chart when the vendor symbol and company name match and positive-volume records exist before July 2024. No prices are created before listing or interpolated over missing periods. Unavailable symbols are listed in `.cache/history/missing.json`, with per-chart dates, row counts and join status in `.cache/history/coverage-REGION.json`. The generated dataset stays outside Git.

**Prediction** is the average probability from logistic regression and LightGBM that the next trading session will close higher. The separate Indian and US models use 200 recorded closes, returns over 1, 5, 20 and 60 observations, four moving averages, volatility and elapsed calendar time. The target requires consecutive market sessions. The calendar uses dates with at least three recorded listings. For India, training samples are staggered every 16 calendar days by listing. The US sample retains every eligible pair. The latest 90 completed sessions are held out for comparison with a constant training-set probability using the Brier score. The final refit then uses known outcomes through the snapshot date. Thin trading, the current roster and corporate actions can bias estimates. Training and holdout statistics are available under **How Trend Radar works**. Next session and five-session research continue to use their own training windows.

## Predictions and coverage

**Next session** orders model estimates for the next trading close. The Indian table treats each venue as a separate listing. The international sample covers 50 US-listed stocks including ADRs, with eligibility based on available prices. It does not cover the entire world market. The model uses up to 420 exchange sessions, 61 consecutive valid sessions, positive volume and a 25% discontinuity filter. It uses a separate logistic fit for each region and a 90-session chronological test with one omitted anchor. Indian training observations are staggered every sixth session. The daily top-ten statistic covers all eligible listings in the region before filters. Data gaps and changes in current constituents may bias the results.

The NSE main board uses adjusted histories. BSE and NSE SME charts use unadjusted official daily records from July 2024 onward. A gap can reflect no trading, missing files, a listing change or unavailable history. The BSE directory uses [Upstox BSE instruments](https://assets.upstox.com/market-quote/instruments/exchange/BSE.json.gz) with numeric scrip codes and ISINs. The [NSE SME list](https://nsearchives.nseindia.com/emerge/corporates/content/SME_EQUITY_L.csv) is a separate file. Both use daily records from [BSE](https://www.bseindia.com/markets/MarketInfo/BhavCopy.aspx) and [NSE](https://www.nseindia.com/all-reports). For five-session scores, the dated NSE models are applied to these additional listings with a separate performance report. Corporate actions may distort unadjusted returns. The comparison chart can combine both kinds of prices.

In **Global pulse**, move the pointer over the globe, drag with a mouse or finger, or use the arrow keys. The globe resumes rotating after interaction. Select a market to center it.

## Rebuild from source

The two original silent loops and posters are in `public/media`. The launchers restore missing or updated copies in `dist/media` on startup. To regenerate the videos, install the optional build tools with `python -m pip install imageio-ffmpeg opencv-python-headless numpy`, then run `python tools/render_backgrounds.py --intro` and `python tools/render_backgrounds.py --dashboard`. Run `node tests/backgrounds.mjs` against the running local app to verify playback.

After the first setup, run `pnpm dev` for frontend development or `pnpm build` to refresh the production interface. Run this command after market close to update both the source data and any existing production build.

```powershell
.\.venv\Scripts\python.exe -m pipeline
```

- `--offline` rebuilds from local raw responses in `.cache`. Raw histories are cached for 30 minutes. The first online run needs access to NSE and Yahoo.
- The default pipeline includes EQ, BE and BZ from EQUITY_L.csv plus both SME directories and BSE equities. `--nifty-only` builds a smaller index. The skyline always uses the Nifty 50. Group filters use Nifty 100, Midcap 150, Smallcap 250 and Microcap 250 memberships. Other NSE contains shares outside those lists. The sector map only shows stocks with a close on the most recent Nifty date.
- The search directory includes shares even when pricing is missing. Missing charts are marked unavailable. Each share shows its own last close date. The model requires 61 consecutive valid sessions and valid market and volume inputs.
- The private GitHub Actions workflow in `.github/workflows/refresh.yml` supports manual runs. Set the Actions repository variable `DAILY_REFRESH` to `true` for weekday runs at 12:30 UTC (18:00 IST). This uses GitHub Actions minutes. Successful runs provide a one-day download of the data. Extract into `public/data` and rebuild to use it locally. The local server and Windows scheduled task work independently.
- A local refresh also writes batched prices and features under `.cache/parts/` and queries it with DuckDB. The frontend loads one file per selected share. Reload after refreshing.

## Model and checks

The five-session model estimates whether the close five Nifty sessions later exceeds the current close. Foreign features use the most recent earlier calendar date, with a seven-day staleness limit. Missing sessions, invalid OHLC, negative volume and suspicious price jumps exclude affected windows. A missing or invalid outcome stays unscored.

The full-universe build trains on every 16th exchange session for each symbol, staggered by roster position to limit memory and repeated observations. It evaluates every eligible test session. The smaller Nifty build trains on all eligible rows. Each January and July, an expanding training window ends six sessions before the first test session. The next five sessions are excluded as training anchors. Scaling and fitting use the training rows only. One pooled logistic model supplies the displayed probabilities and its three largest signed contributions. LightGBM, the training majority and the last five-day trend are evaluated alongside it. Daily risk uses the trailing 20-session standard deviation. It is a descriptive measure.

Use **View track record** on a share page for the current run. The report includes precision, ROC-AUC, Brier score and probability calibration.

Historical results are simulations from today's adjusted history and roster. Overlapping targets, later vendor corrections and missing delisted shares limit interpretation. Historical charts can contain revised absolute price levels. Each successful run saves its latest estimate separately in the share's archive. The first saved estimate for a date is preserved on refresh.

**For learning only, not investment advice.** The included market data is for personal research. Keep it private and obtain redistribution rights before publishing.

## Verification

```powershell
.\.venv\Scripts\python.exe -m unittest discover -s tests -v
pnpm build
node tests/smoke.mjs
node tests/search.mjs
node tests/price-history.mjs
node tests/trends.mjs
node tests/trend-ui.mjs
node tests/brand.mjs
node tests/chart-fullscreen.mjs
node tests/analysis.mjs
```

Run `node tests/indices.mjs` against the active server for intraday charts, full-screen navigation and mobile index pages. To test company analysis against the running server, run `node tests/company.mjs`. Set `BASE_URL` to the printed local address if the server uses another port. This test needs statement coverage for Reliance and Infosys.

Browser checks use installed Chrome, start a temporary loopback server and save screenshots under `.cache`. Set `BROWSER_CHANNEL` to `msedge` to use Edge. Tests cover date leakage, missing observations, saved metrics, the main dashboard flows, reduced motion, mobile layout and the fallback without WebGL.

## Sources

- [Nifty roster](https://nsearchives.nseindia.com/content/indices/ind_nifty50list.csv) and [NSE equity list](https://nsearchives.nseindia.com/content/equities/EQUITY_L.csv)
- [Yahoo Finance](https://finance.yahoo.com/) chart feed. The smaller Nifty build also supports a yfinance client fallback. Both rely on the same provider and can fail together.
- [TradingView Lightweight Charts](https://www.tradingview.com/lightweight-charts/) and [Natural Earth land outlines](https://www.naturalearthdata.com/)
- Local fonts from Fontsource, Manrope and Space Grotesk. Icons from Lucide.
