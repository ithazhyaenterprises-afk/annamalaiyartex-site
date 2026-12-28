# annamalaiyartex-site
## Used-UTR check
`functions/api/utr.js` keeps a list of used UTR numbers (UTR, Order ID, time) in the Cloudflare KV namespace `used-utr-list`, bound to the Pages project as `UTR_KV`.

## Delivery dates
`data/pin/*.json` gives place and distance zone for each pincode, made from the All India Pincode Directory (Department of Posts, Government of India, data.gov.in, GODL-India) via the npm packages india-post-pincode (MIT) and @devzoy/indian-pincode-geo. Days per zone are in `DAYS` in index.html.

## Online payment (Razorpay)
`functions/api/pay.js` makes the Razorpay order, checks the payment and works out the amount from `data/price.json` + the Google Sheet.
It is off until the secrets `RZP_KEY_ID` and `RZP_KEY_SECRET` are added in Cloudflare (Pages project > Settings > Variables and secrets) and the site is redeployed. Never put the keys in this repository.
Test keys (`rzp_test_...`) work only when the address has `?rzptest=1`.
After changing a price, product or offer in `index.html`, run `python3 tools/make_price.py` and commit `data/price.json`.

## Automatic stock
Sheet1 > Stock is the base number. After an online order is paid, `functions/api/pay.js` calls the Apps Script web app (`tools/stock_script.gs`, bound to the Sheet, owner ithazhyaenterprises), which lowers the number and writes a line in the "Stock log" tab. An empty Stock cell means no limit. The script only accepts an order number and asks the site whether it is paid.
