# MarketVerse

A local research dashboard covering NSE and BSE equities, both SME platforms, a sample of US-listed shares and 17 stock indices, plus WTI crude and USD/INR. It includes daily adjusted candles and volume, a historical five-session direction model, a sector map, a globe, and comparisons for two to five shares.

[Open MarketVerse](https://marketverse-daily-2087.onrender.com/#dashboard) · [Forecast Tracker](https://marketverse-daily-2087.onrender.com/#tracker) · [Daily refresh status](https://github.com/sourabh2087gupta/MarketVerse/actions/workflows/refresh.yml)

## Branches and releases

Edit source on `main`. Render serves the web app and installed PWA from `marketverse-phone`. The scheduled workflow writes completed sessions and forecasts to `marketverse-daily`. Both publishing branches have independent histories. GitHub may offer a comparison after a release. Leave the branches separate.

## Forecast Tracker

The tracker compares each listing’s open and close on the two latest completed benchmark dates. An absent trade stays blank. Each model version’s first snapshot is archived separately. The tracker uses the newest version recorded before the next regular open. Intraday scenarios cannot replace it. All estimates compares the most likely of Up, Flat or Down to the actual outcome. Older forecasts supplied only Up probabilities, so they use a 50% cutoff for Up versus flat or lower. The separate 55% view grades only stronger directional calls. One session is too short to establish reliability.

### Trend Radar results

Select **Trend Radar → Forecast Tracker** to compare the previous screen with the next close. Both screens require close > SMA 10 > SMA 20 > SMA 50 > SMA 200. They group dual listings by ISIN, using the first qualifying listing for scoring. The current matches are pending. Completed results preserve earlier membership even if a stock falls out of the screen. The Radar model estimates the chance of a higher close. The tracker classifies 50% or more as Up and the rest as Flat or lower. A missing price or forecast is ungraded.

### Named watchlists

The **+** beside Watchlist creates a list. Switch lists with the dropdown. **Add share** searches for a stock to save in the active list. The navigation count shows the number of lists. Open **Forecast Tracker** inside Watchlist for every saved share’s next estimate, earlier forecast, closes and result. The star on a chart or market mover changes membership in the active list. Suggested names start empty. Saved lists stay in the current browser on this device, and earlier stars carry over into My watchlist.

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

## Public releases

Build the same source for both hosts. Run `node tools/phone-ui.mjs <phone-bundle>` for the quote service and `node tools/static-ui.mjs <daily-checkout>` for the marketverse-daily branch. Keep its public RELIANCE baseline in `reliance-base.gz` and the generated assets in `web/`. The public build script combines these with completed daily sessions at deploy time. Publish only the generated site directory. Keep live API responses out of the service worker cache.

The intro checks candle prices every minute and prioritizes a selected share every 15 seconds. The tooltip identifies saved closes and timestamps received quotes in IST. Provider quotes may be delayed. The Indian next-session evaluation compares nine existing models with two additional candidates. One learns from twice the usual sampling frequency and measures each listing’s moves relative to the market. The other averages those probabilities with the diversified ensemble. On two earlier 40-session windows, a challenger must improve Up/Flat/Down accuracy without worsening Up probability error or precision on Up calls of at least 55%. It must retain at least 90% of the original Up call count and make at least 100 calls. The last 90 sessions are reserved for evaluation. The chosen model then refits on completed outcomes. US and intraday scenario models keep the original comparison. Run `python -m tools.evaluate_forecasts <daily-branch-directory> india` for the full comparison.

## Open the app

In the VS Code PowerShell terminal run `python serve.py` or double-click **Start MarketVerse.cmd** on Windows. The prebuilt app runs without pnpm. Keep its window open. The launcher uses Python to serve the existing production build on this computer. Closing the window stops it. When the build is missing, the launcher first tries `pnpm build`.

- Select the arrow beside **MarketVerse** in the dashboard to preview four logos. **Save logo** applies the choice to the home page, dashboard and browser icon for this browser and site address.
- Hover a candle for its share name and recent closes. Scroll to switch markets. Select **Enter Dashboard**. Use the sun or moon in the dashboard header to switch themes and **Present** for a guided tour of all eight tabs.
- The two silent backgrounds play automatically. The dashboard keeps its video running across page changes. Device reduced-motion preferences stop ambient motion.
- In **Overview → Indices**, use **India**, **Global** or **View all**. Each card opens its own full-width page. Use **Full screen** for an expanded view. Search for an index by name or ticker, or add it to **Compare**. The Nifty 50 is in India and remains a reference for the historical models.
- Share and index charts open on 1D candles by default. Choose **Line** to switch. **Max** shows the entire saved history. **Full screen** expands the share chart or candle preview. **1D** uses the latest available session of five-minute records with exchange-local times. The Python server checks the feed every minute while the chart is visible. Quotes can be delayed. Intraday comparisons start at the open of the first shared interval. For different trading zones use 1W or longer. If intraday data is unavailable, the chart labels the saved open and close or shows one daily candle.
- **Trend Radar** screens each exchange listing with 200 valid recorded closes through the snapshot date. It shows shares closing strictly above all four simple moving averages. The list groups exchange listings by ISIN and sorts by prediction, highest first. Click **Prediction** to reverse the order. Switching venues re-sorts using the selected price history. Select a venue to switch figures. The candle icon opens a chart without leaving the list. Only strictly ordered averages qualify. The screen covers India and the separate US-listed sample. A dash means no model prediction was available for the displayed date.
- On daily charts, purple represents 10 closes, yellow 20, green 50 and red 200. Line and candle views have separate toggles. The 1D intraday view uses five-minute bars and omits daily indicators. Existing installations need a full data build to populate the new fields.
- Star a listing on its chart or open **Watchlist** and choose **Add share**. The list is saved in this browser for this site address. **Market movers** shows the largest changes from each listing’s previous close. Filter by exchange and SME status. The breadth bar counts all matching listings with comparable closes on the displayed date, including both listings of a dual-listed company.
- Choose **Search shares** or press **Ctrl K**. Search by symbol or name, including forms like `IRFC.NS`, `NSE:IDEA` `Suzlon Energy`, `BSE:RELIANCE`, `500325` and `DASRA-SM.NS`. Use the exchange and SME filters together. Use the range buttons, mouse wheel and drag gestures on the chart.
- **Analysis → Company** compares annual statements from Yahoo Finance in plain language. Profit, operating revenue, margins, operating cash flow and total debt use matching fiscal year ends. A multi-year trend requires consecutive reports. The Financial Services sector skips the debt and operating cash flow checks. These automated observations describe historical figures and can miss one-off events. **Price** shows a separate summary and is the fallback when comparable annual reports are unavailable.
- The current Python server retrieves statements on demand, caches successful responses under `.cache/statements` for the day in India and marks older results if the feed fails. Without the quote service, analysis uses price history alone. After updating the server code, restart `python serve.py` to enable these views. The optional `MARKETVERSE_PORT` environment variable sets a preferred loopback port.
- On a share page, **Latest** and **Previous** show the last two recorded trading sessions. The quote above them can be newer and displays its own day high and low when available. Switch between **Candles** and **Line**, hover for prices and volume, and toggle the 10, 20, 50 and 200-session simple moving averages. All moving averages start off. Switch on only the periods you want. The chart settings do not change the Trend Radar filter.
- The 52-week bar locates the displayed close between the lowest low and highest high in the trailing 364 calendar days. Short histories show the available range. Under **Price**, the pros and cons summarize price changes over up to 20 close-to-close intervals and the gap from the 50-session average.
- Use **Compare** beside the chart to select a second listing. **1W** spans seven calendar days back from the newest selected close. Returns use the first and last shared dates in the selected period. Fewer than two shared dates produces a message instead of a misleading comparison.
- **Present** starts a guided tour. Escape exits.

## Open on your phone

### Public web app

Open [MarketVerse](https://marketverse-daily-2087.onrender.com/) directly without signing in. Select **Install app** for Android and desktop installation options. On iPhone or iPad, use **Share → Add to Home Screen** in Safari. The standalone app opens the dashboard. It needs internet access for data. Watchlists and logo choices stay in the current browser or app. The hosted version runs independently of the PC. The new static address serves the app, daily summaries, default chart and both trackers independently of the quote service. Quotes, other full histories and intraday charts can take longer to connect. The [original address](https://marketverse-phone.onrender.com/) still works and keeps its own watchlists. For fast launches on a new phone, install from the static address. Existing watchlists stay with the browser and origin that created them. Open a share to see the latest available quote in IST, daily range and percentage change from the provider’s previous close when available. Select **1D** for five-minute bars. Both check once a minute while visible and can be delayed or unavailable. Daily charts, rankings and estimates are dated snapshots. A new quote does not retrain the model.

The deployment uses a separate branch with encrypted files. Keep `SNAPSHOT_KEY` outside Git. It protects the archive in the repository. The deployed charts, prices and estimates are available to any visitor. The build runs `pip install -r requirements.txt && python phone_release.py unpack`. Start with `gunicorn --chdir app --workers 1 --threads 6 --timeout 60 --bind 0.0.0.0:$PORT 'hosted:create_app()'`. The health check path is `/health`.

To prepare an updated snapshot, first refresh the local data and production build. Install Flask and cryptography in the local Python environment. Run `python phone_bundle.py`, then `python tests/phone_host.py <bundle-directory>` and `python phone_release.py seal <bundle-directory>`. The last step creates a new snapshot key. Only the resulting **release** subdirectory belongs on the deployment branch. Update the host snapshot key together with the new release. For a UI-only update, run `node tools/phone-ui.mjs <release-directory>/public-app` and commit the updated public-app directory on the deployment branch. Never expose the development server, raw data folder, or Vite preview online.

### Local Wi-Fi version

Connect both devices to the same trusted home Wi-Fi. Double-click **Start MarketVerse on Phone.cmd** on Windows or run `python phone.py` in the VS Code terminal. Scan the QR code on the PC with the phone camera. Keep the PC awake and the launcher running. Closing the launcher stops access and the next launch creates a fresh link.

The phone link works over local HTTP. Keep the QR code private and avoid shared or public networks. The launcher does not modify the firewall or router. The ordinary PC launcher still listens only on this computer.

## Automatic updates

Index histories refresh hourly through the local server’s update checks. Run `python -m pipeline.benchmarks` to rebuild them separately. Daily index records may still be forming during market hours. Only the historical snapshots are available in static builds.

The session table displays a provisional row when the current quote is newer than the saved history. It shows the daily opening price when available, labels the latest trade separately and replaces that row with the confirmed daily bar on publication.

The website and installed app check Yahoo Finance every 15 seconds while a share page or Trend Radar preview is visible. The headline shows the latest available quote with its timestamp in IST and change against the provider's previous close. An unavailable or older feed falls back to a labelled saved close. The 1D chart checks for five-minute candles every 30 seconds. Feed timestamps can lag, particularly for infrequently traded shares. Only completed daily observations enter the models.

The server checks for newly closed sessions at startup and every 15 minutes. The Windows Task Scheduler entry **Orbit Market Close Refresh** on this PC also runs `.venv\\Scripts\\pythonw.exe -m pipeline.refresh` at 04:15, 16:30 and 19:30 IST. The account must be signed in, the computer available and the network connected. Checks require new published sessions before a full refresh, so they can also run on holidays. You can disable that task in Task Scheduler. Moving the project requires updating the task’s working directory and executable path.

India refreshes after 16:00 IST and after both trade files arrive. If the NSE full report is late, the pipeline also checks the official NSE capital-market bhavcopy for the same session. Only completed prices and volumes enter the tracker. A full refresh needs time to download prices, reconstruct the historical test and publish the new scores. US data has its own closing cutoff. Open dashboards check for changed data every minute. See `.cache/refresh-state.json` for the last check and `.cache/updates.log` for local server update logs. Static hosting and Vite preview use saved data without the local server's quote service.

## History and Trend Radar

The full pipeline requests daily history from 1 January 2000 for the current roster. To extend an existing snapshot without rebuilding the other models, run the following from the project folder in the Python environment.

```powershell
python -m pipeline.history
python -m pipeline.radar
```

The local download cache is resumable. Yahoo Finance supplies earlier daily prices. The importer checks symbols, currency, positive prices, volumes, OHLC bounds, dates and the consistency of overlapping closes before adding earlier records. Earlier prices are scaled to the saved series at the join. Saved exchange data takes precedence. Where the SME feed lacks a listing, the importer checks the regular NSE ticker and requires overlapping prices. A BSE listing with no recent exchange file can display a historical-only chart when the vendor symbol and company name match and positive-volume records exist before July 2024. No prices are created before listing or interpolated over missing periods. Unavailable symbols are listed in `.cache/history/missing.json`, with per-chart dates, row counts and join status in `.cache/history/coverage-REGION.json`. The generated dataset stays outside Git.

**Prediction** is the average probability from logistic regression and LightGBM that the next trading session will close higher. The separate Indian and US models use 200 recorded closes, returns over 1, 5, 20 and 60 observations, four moving averages, volatility and elapsed calendar time. The target requires consecutive market sessions. The calendar uses dates with at least three recorded listings. For India, training samples are staggered every 16 calendar days by listing. The US sample retains every eligible pair. The latest 90 completed sessions are held out for comparison with a constant training-set probability using the Brier score. The final refit then uses known outcomes through the snapshot date. Thin trading, the current roster and corporate actions can bias estimates. Training and holdout statistics are available under **How Trend Radar works**. Next session and five-session research continue to use their own training windows.

## Predictions and coverage

**Next session** starts with large-cap Indian shares. Filter by size or exchange and sort by either probability or name. At 55% or above the forecast reads Up or Down. Below that cutoff the larger directional probability determines Slightly bullish or Slightly bearish. Confidence is the estimated probability of the indicated direction. Equal Up and Down probabilities are Balanced. The remaining probability represents a flat close. Repeated 5% moves, low turnover, frequent unchanged closes and large moves can trigger caution flags. Each page of ten listings checks quotes every 30 seconds. Select a direction to filter forecasts, or hide listings with warning flags. The provisional estimate assumes the latest price becomes today's closing price and uses a second model trained on daily returns, interpolated over a grid of possible moves. It is not trained on tick histories. Quotes older than 20 minutes and mismatched previous closes are excluded from the scenario. The Indian table treats each venue as a separate listing. The international sample covers 50 US-listed stocks including ADRs, with eligibility based on available prices. It does not cover the entire world market. The model uses up to 420 sessions. At least 21 consecutive sessions must have positive volume and absolute daily returns below 25%. When the full 61-session window is unavailable, the shorter inputs are flagged. Future moves remain in the test even when large. Seven candidates include logistic regression, boosted trees, a candle model, randomized trees, a price pressure model and two blends. Two earlier 40-session windows rank Up, Flat and Down accuracy among models whose Up probability Brier error is no worse than the reference. A one-session gap separates validation and the final 90 sessions. The final period measures the chosen model without changing the choice. Reproduce the comparison with `python -m tools.evaluate_forecasts <daily-checkout>`. Reports go to `.cache/forecast-audit`. Indian training observations are staggered every sixth session. The daily top-ten statistic covers all eligible listings in the region before filters. Data gaps and changes in current constituents may bias the results.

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
- The search directory includes shares even when pricing is missing. Missing charts are marked unavailable. Each share shows its own last close date. The next-session model needs at least 21 consecutive valid sessions.
- The [public web app](https://marketverse-daily-2087.onrender.com/) and its installed PWA use the same frontend. The original address also caches the app shell and dated snapshots after an online visit. [GitHub Actions](https://github.com/sourabh2087gupta/MarketVerse/actions/workflows/refresh.yml) checks on weekdays at 11:17, 12:37, 13:33, 15:47 and 22:37 UTC, with a 02:17 UTC follow-up Tuesday through Saturday. The schedule and manual runs work independently of the PC. Timing depends on runner availability, provider access and included plan quotas.
- The `marketverse-daily` branch contains a fixed roster and compact histories from `python -m pipeline.cloud_seed <bundle>/dist/data <daily-checkout>`. New Indian sessions require both exchange reports. New Indian prices use unadjusted trade files, so corporate actions can cause discontinuities. US bars and benchmarks come from Yahoo Finance. For each new session the job retrains the next-session and radar models. Indian five-session probabilities use logistic regression on a subsample of completed observations from the latest 420 sessions. Trading gaps and missing data can exclude a listing.
- Render builds only the public changes with `tools/build_feed.py`. The website verifies each archive before applying chart updates. Check `/api/status` for the last successful dates, source retries and feed errors. The free web service can sleep. The next visit loads the latest available release. Refreshing the website also updates the installed PWA. For interface changes, run `node tools/phone-ui.mjs <phone-checkout>/public-app` and deploy the updated `marketverse-phone` branch. Never commit local keys or login files.
- A local refresh also writes batched prices and features under `.cache/parts/` and queries it with DuckDB. The frontend loads one file per selected share. Reload after refreshing.

## Model and checks

The five-session model estimates whether the close five Nifty sessions later exceeds the current close. Foreign features use the most recent earlier calendar date, with a seven-day staleness limit. Missing sessions, invalid OHLC, negative volume and suspicious price jumps exclude affected windows. A missing or invalid outcome stays unscored.

The full-universe build trains on every 16th exchange session for each symbol, staggered by roster position to limit memory and repeated observations. It evaluates every eligible test session. The smaller Nifty build trains on all eligible rows. Each January and July, an expanding training window ends six sessions before the first test session. The next five sessions are excluded as training anchors. Scaling and fitting use the training rows only. One pooled logistic model supplies the displayed probabilities and its three largest signed contributions. LightGBM, the training majority and the last five-day trend are evaluated alongside it. Daily risk uses the trailing 20-session standard deviation. It is a descriptive measure.


Historical results are simulations from today's adjusted history and roster. Overlapping targets, later vendor corrections and missing delisted shares limit interpretation. Historical charts can contain revised absolute price levels. Each successful run saves its latest estimate separately in the share's archive. The first saved estimate for a date is preserved on refresh.

**For learning only, not investment advice.** Check redistribution rights with the provider before sharing market data. Keep raw research files and evaluation results private.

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
