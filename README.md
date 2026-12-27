# annamalaiyartex-site
## Used-UTR check
`functions/api/utr.js` keeps a list of used UTR numbers (UTR, Order ID, time) in the Cloudflare KV namespace `used-utr-list`, bound to the Pages project as `UTR_KV`.

## Delivery dates
`data/pin/*.json` gives place and distance zone for each pincode, made from the All India Pincode Directory (Department of Posts, Government of India, data.gov.in, GODL-India) via the npm packages india-post-pincode (MIT) and @devzoy/indian-pincode-geo. Days per zone are in `DAYS` in index.html.
