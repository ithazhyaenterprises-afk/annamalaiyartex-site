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

## Orders page (owner only)
`/orders/` lists paid orders, read live from Razorpay by `functions/api/orders.js`, plus WhatsApp orders added by hand. Status, courier and tracking number are kept in KV (`ord:<order>`); the password is kept only as a salted hash (`adm:pw`).
Customers see the status in My Orders and Track order (`/api/pay`, action `track`), which never returns a name or address.
Password forgotten: make a new one-time code, put its SHA-256 in `SETUP` in `functions/api/orders.js`, then open `/orders/#setup=<code>`.
Run `python3 tools/make_price.py` after any product or price change; it also writes `data/items.json`, used by the Orders page.

Also on the Orders page: Sales, Low stock (2 or fewer, only rows with a Stock number), Packing list, bills, Excel file, courier links (`data/couriers.json`, used for the shop and the customer).
Phone alerts: `functions/_lib/push.js` + `orders/sw.js`. iPhone gives alerts only when Orders is opened from its Home Screen icon (iOS 16.4 or newer), so the page shows those steps in a normal iPhone tab (`iosSteps`) and the button only inside the icon. The sending key (`adm:vapid`) and the devices (`adm:push`) are in KV. An alert goes out when a payment is confirmed; if the customer closed the browser, the next site visit (3 minutes at most) sends it.
New orders keep the price of each line in the Razorpay note `rates`, so the bill can show it.

Products section of the Orders page: reads the Google Sheet directly, and saves stock, price, discount and names through `/api/orders` (action `sheet`) and the Apps Script. The change is signed with the owner's key; the script asks `/api/pay` (action `check`) before it writes. After changing `tools/stock_script.gs`, paste it in the Apps Script editor and deploy a NEW VERSION of the same deployment (the link must stay the same).
Vesti shirts get a row in Sheet1 the first time their stock, price or discount is saved.

## One design, many colours
`FAMS` in `index.html` lists the codes that are the same design in other colours (`[design, codes, search words]`). The shop shows one card per design with its colours under the main photo; the product page shows all colours, and the same saree as a couple combo when there is one. Vesti shirts are grouped by style, Pattu Paavadai by age, Kids Dhoti Shirt as one card (age is chosen on its page).
Small colour photos are in `img/t/` (132 x 132, same file name as in `img/`). A new product needs one too, and its number added to its design in `FAMS`.

## Easy shopping
- Photo buttons (`#quick`, pictures in `img/q/`) and the sarees come first; on phones the big banner is moved below them.
- `COLR` in `index.html` holds the colours of every product, in code order: R red, M maroon, P pink, O orange, Y yellow, G green, B blue, V purple, N brown, K black/grey, W white. A new product needs its letter added at the end of its list (Kids Dhoti: one entry per 16 photos).
- `smart()` understands colours, kinds ("combo", "vesti", "wedding") and "under 1000" in English, Tamil and other languages; voice search uses it too.
- Buy Now on a card goes straight to the address or payment when it is the only item in the cart.

## Same colour for the whole family
Page `#page=family-G` (letters R M P O Y G B V): sarees, vesti shirts, kids dhoti, pattu paavadai and couple combos in one colour, taken from `COLR`; the main colour comes first. Products without a price or stock are left out. The product page shows one match of each kind.

## Customer reviews
- Only someone whose order has the product can write one: `functions/api/reviews.js` checks the order (order id kept on the phone, or Order ID + mobile number). It opens when the order is marked delivered, was shipped 2 days ago, or is 5 days old. One review for each product of an order.
- Nothing shows until the owner presses "Show on website" in Reviews on the Orders page (`/api/orders`, action `review`). There the owner can also hide, reply or delete.
- KV: `rv:<order>:<code>` (review), `rvp:<id>` (photo, made small on the phone), `rvpub` (what the website shows, without order number or phone).
- Link for customers: `/#review=AT1234567`. "WhatsApp customer" on a delivered order sends it.

## Saree details
Told by the owner on 30 Dec 2026: saree 5.5 m plus a 0.8 m blouse piece (`sareeLength`, `blouseLength`), zari work (ordinary zari, not real silver or gold: the page says only "Zari", never write pure or real zari), semi silk (silk collections) or silk cotton (Kollam, Poontamil, Digital Print, Ruthratcham, Kalamkari). Narayana Cotton and Kids Dhoti Shirt are cotton, Pattu Paavadai is semi silk. A combo takes the fabric of the saree inside it.
In `index.html`: `FABS` = fabric per collection, `DSG` = design words and border per design, seen on the photos (also used by the search). A new collection needs its fabric in `FABS`; a new design needs a line in `DSG`.

## Points
`CFG.points` in `index.html`: 2 points for every ₹100 paid online, 1 point = ₹1, at most 20% of a bill, valid 365 days after the last order. `functions/_lib/points.js` keeps them in KV (`pts:<scrambled mobile number>`). They are given when a payment is confirmed (or when the customer looks them up), and used only with proof of an earlier order: the order id kept on the phone, or Order ID + mobile number. Points in an unpaid order are free again after 20 minutes. If online payment is down, the order goes on without points.

## Gift pack
`CFG.gift` (₹30 for one order). The message for the card is in the Razorpay note `gift_msg` and shows on the Orders page. After changing points or gift run `python3 tools/make_price.py`.

## Sent the same day
`CFG.sendBy` = 20: orders paid before 8 pm India time are promised for the same day, not on Sunday. Use the same number in `SENDBY` in `orders/index.html` (colours "Ship today", "Late").

## Search by photo
`photo.js` compares the customer's photo with `data/photo.bin` on the phone itself; nothing is uploaded. First "is it one of our photos" (also screenshots, forwarded and cut photos), then the nearest colours; the customer can tap the saree to choose the colour. After adding product photos run `python3 tools/make_photo.py`.

## Similar
The "Similar" button on every photo (`simBtn`, page `similar`) shows other designs in the same colour, nearest first: `near()` in `photo.js` compares the main and second colour in `data/photo.bin`, products with the same kind of design come a little earlier. Only the same kind of product, in stock, one per design. Not on Kids Dhoti Shirt (all are one design). A new product needs `python3 tools/make_photo.py`; without it the letters in `COLR` are used.

## Saree guide
Pages for Google in `guide/` (English) and `guide/ta/` (Tamil). The words are in `tools/guide_text.py`; `python3 tools/make_guide.py` makes the pages, the "Saree guide" row of `index.html` and `sitemap.xml`. Do not edit the pages by hand. The gift pack price (₹30), 5.5 m + 0.8 m and the 2 days for damage are written in the text: change them there too. Links such as `/#c=softsilk` open a collection of the shop.
Owner said no (30 Dec 2026): how to wear a saree, how to tie a vesti.

## WhatsApp to the customer
On the Orders page, Mark packed, Mark shipped (also a changed tracking number) and Mark delivered open WhatsApp with the message ready; the owner presses Send. Words: `waText` in `orders/index.html`, with a Tamil line for Tamil Nadu pincodes. "Customer not told yet" / "WhatsApp opened" comes from `w` in the order's KV metadata (action `told`; p, s, d). We cannot see whether Send was really pressed. Fully automatic sending needs the paid WhatsApp Cloud API of Meta.

## Product pages, Google free listing, Meta catalogue
- Every product has its own address `/p/AT-SFS-01` (`functions/p/[code].js`): the shop page with this product's name, photo, price and schema.org data at the top. Old links with `#p=` still work. `index.html` has `<base href="/">`; use `pUrl(p)` / `pLink(p)` for links.
- Someone who comes straight to a product sees the product first and the offer poster after closing it. Google does not accept a pop-up that covers the product.
- `/products.txt` (`functions/products.txt.js`) is the product list for Google Merchant Center and Meta: price and stock from the Google Sheet each time, same rule as payments (`rate()` in `functions/api/pay.js`). Products without a price are left out.
- Pinterest account: the tag `p:domain_verify` in `index.html` proves that the website is ours; do not remove it.
- `/pinterest.tsv` is the same list for Pinterest ("in stock" with a space, `free_shipping_label`, links with `?utm_source=pinterest`).
- `/gimg/...` is the same photo with the IPTC mark "made with AI" that Google asks for (not on Digital Print, those are real photos).
- Words, colours and sizes: `data/feed.json`, made by `python3 tools/make_feed.py` together with `sitemap-products.xml`. Run it after adding or changing products (after `make_price.py`).

`/returns/` is the return policy as its own page for Google Merchant Center (made by `tools/make_guide.py`); keep its words the same as `PAGES.returns` in `index.html` and as the policy typed in Merchant Center.

## Contact for complaints
The name is in `CFG.officer`. The direct phone number is typed on the Orders page (bottom of the order list) and kept in KV (`adm:help`); `/api/pay` action `track` gives it only together with a real order. Never write it in this repository.

## Meta Pixel (which ads bring orders)

`CFG.pixel` in `index.html` holds the dataset number "Annamalaiyaar Tex" (it is public, not a secret). Set it to `''` to turn the tracking off.
Sent: page opened, product viewed, added to cart, checkout started, paid (only after Razorpay confirms), WhatsApp button pressed. Product codes are the same as in `/products.txt`, so they match the Meta catalogue.
Never sent: name, mobile, address, order links (`#page=track`, `#page=orders`, `#review`). Automatic collection is off (`autoConfig` false). A visitor can turn it off on the Privacy policy page.
Test on a local copy with `?pxtest=1`.

## Microsoft Clarity (where visitors tap, scroll and leave)

`CFG.clarity` in `index.html` holds the project number "Annamalaiyaar Tex" (public, not a secret). Set it to `''` to turn it off. Reports: clarity.microsoft.com.
Loaded for the same visitors as the Pixel, with the same switch on the Privacy policy page. Events sent: ViewContent, AddToCart, InitiateCheckout, Purchase, Contact (names only).
Hidden from it: everything inside an element with `data-clarity-mask="true"`: the cart drawer (cart, address, payment, order done), the track, orders, points, review and wholesale pages, and the pincode answer. **Any new screen that shows a customer's details must carry this attribute.**

## Google Analytics (from where visitors come, what they buy)

`CFG.ga` in `index.html` holds the measurement number (public, not a secret). Set it to `''` to turn it off. Reports: analytics.google.com, account "Annamalaiyaar Tex".
Same visitors and same switch as the Pixel. Events: page_view, view_item, add_to_cart, begin_checkout, purchase (only after Razorpay confirms), whatsapp_click. The page address is sent without its `#` part.
**Keep "Enhanced measurement" OFF in the web stream.** Its outbound-click tracking would send the full WhatsApp link, and that link holds the customer's name, mobile and address.
Google signals and ad personalisation are off.

## Visitors from an Instagram or Facebook ad
They (fbclid, igsh, utm_source, the Instagram / Facebook app or their link) see no logo animation, so the offer poster opens about 2 seconds earlier. Everyone else still sees the animation. "Shop the offer" and the gold offer bar go to the product cards with prices (`#grid`), not to the collection tiles.
The poster still opens on every visit, but closes by itself after `CFG.offer.auto` seconds (5; 0 = never) and the product cards come up. A touch on the poster starts the count again. When a customer comes back after 10 minutes it closes without moving the page. Reason: a visitor from Instagram looked at it for 29 seconds without tapping and left (Clarity, 31 Dec 2026). Clarity events: PosterAuto, PosterClose, PosterShop.
Robots (Googlebot, Storebot and others) are left out of the Pixel, Clarity and Analytics.

## Not paid (customers who pressed PAY and stopped)
Orders page, tab "Not paid": the last 7 days, one row for each mobile number, the latest try, 20 minutes after it (`LEFT_MS`). `unpaid()` in `functions/api/orders.js` reads it from Razorpay each time, so nothing about the customer is stored again; the address is not sent to the page. Someone who bought later is left out. KV `lft:<Razorpay order id>` holds only a mark for 10 days: t = WhatsApp opened, x = removed.
The message (`leftText` in `orders/index.html`) carries `/#cart=AT-SFS-01.1_AT-KDS-01.1.5` (code.quantity.size): `cartFromLink()` in `index.html` fills the cart on any phone, because the Instagram browser and Chrome do not share a cart. The privacy policy says that we may send one such message.

## Messages on customers' phones
Free (Web Push), only for people who press a button on the website: "Send me order messages" (after paying and in My Orders) and "Send me offers" (below the products they looked at, and at the bottom of the page). The browser asks for permission only after that press.
- `functions/api/push.js` saves the phone, `functions/_lib/customers.js` writes and sends the messages (6 languages), `sw.js` shows them. The text is locked for that phone (RFC 8291). KV: `cp:<id>` the phone, `cpo:<order id>` which phones follow an order (90 days), `adm:offer` the last offer.
- Marking an order packed, shipped or delivered on the Orders page sends the message by itself ("Phone message sent"); WhatsApp then does not open for that customer. Other customers still get the WhatsApp message.
- Orders page, Offers: one message to everyone who asked for offers, 40 phones at a time. Ideas in `IDEAS`, pages in `PAGES` (a new collection needs a line there).
- iPhone: works only when the customer added the website to the Home Screen, so the buttons are hidden in a normal iPhone tab. The Instagram and Facebook in-app browsers have no such messages either.

## "Your cart is waiting"
Someone who left products in the cart and comes back 30 minutes later or more sees one bar with the photo, the total and "See cart" (`cartOld` in `index.html`). It goes away when they open the cart, add something or press ✕, and comes at most once in a visit. An unfinished order ("Continue order") always comes first. Clarity event: `CartBack`.

## Bing and IndexNow
Bing Webmaster Tools is open since 31 Dec 2026 (owner's Google login). `BingSiteAuth.xml` and the `msvalidate.01` tag in `index.html` must stay. Both sitemaps are there. `llms.txt` is a short summary of the shop for AI search; keep it true when prices, delivery or policies change.
`/api/orders`, action `indexnow` (owner login needed) sends every page of both sitemaps to IndexNow, which passes them to Bing and others. The key is public by design: the file `<key>.txt` in this folder must stay. Run it after adding products: log in to the Orders page and send `{action:'indexnow'}`.

## AI helper ("Ask AI")
Cloudflare Workers AI, binding `AI` in the Pages settings (added 31 Dec 2026). Free plan: 10,000 units a day, about 400 questions; then it stops until 5:30 am and never costs money while the account stays on the free plan.
- `functions/api/ask.js`: the rules and the shop's facts (`rules`). Change the facts there when delivery, sizes, fabric, policy or contact change. The AI never writes prices: `tidy` removes any sentence with an amount that is not the customer's own, and the product list comes from our own data (`askFind` in `index.html`).
- If it does not answer, the chat uses the normal search and shows the WhatsApp button. Questions are not stored; Clarity does not see the chat (events `AskOpen`, `AskSent` only).
- It is on the home page (left button), on every product page and when a search finds nothing.

## Sales told to Meta by our server (Conversions API)
`functions/_lib/meta.js`. The Pixel misses a sale when the customer pays and closes the page; the server then tells Meta (at once, or with the next visitor). Same event id as the Pixel (order number), so a sale counts once. Sent: products, amount, IP address, browser type and Meta's own cookie ids. Never sent: name, mobile number, address; nothing at all when the customer turned the Pixel off (privacy page).
Needs the secret `META_TOKEN` in Cloudflare, Settings, Variables and secrets. Without it nothing is sent. Check: logged in on the Orders page, POST `{action:'meta-test', code:'TEST...'}` to `/api/orders`; the code is in Events Manager, Test events.

## Pongal Special (till 15 January 2027)
- Page `#page=pongal`; green band on the home page (`#pgb`), the announcement bar and Ask AI open it. The band hides itself when Pongal starts (`PGL`).
- Last order dates come from the usual delivery days (`DAYS`, Sundays not counted) and the 8 pm rule: `pgLast`. Computed for 2027: Tamil Nadu 9 January, up to 900 km 7, up to 1,600 km 6, farther 5, North East, J&K and islands 2.
- Ask AI names only the Tamil Nadu date; for other places it mixed up the dates, so it sends the customer to the pincode check.
- After Pongal: remove the line in `functions/api/ask.js`, and `#page=pongal` in `PAGES`/`IDEAS` of the Orders page. Next year: change `PGL`, `PONGAL` and the words `pg_left`.

## UptimeRobot (tells the owner when the site is down)
Free plan, checks every 5 minutes: the home page, `/api/pay` (must hold `"on":true`) and `/products.txt` (must hold `in_stock`). If one of these addresses or words changes, change it there too, or false alerts come.
The check of `/api/pay` also starts `sweep()`, so a payment from a closed page is found within about 5 minutes even when nobody is on the site.

## Speed (what loads first)
- `python3 tools/make_small.py` after adding or changing photos: small WebP copies in `img/m/` (product cards, 480 px) and `img/w/` (logo, poster, family photos). A card without a small copy shows the big photo (`sm()`), so nothing breaks, it is only slower. The product page, Google and WhatsApp still use the big photos.
- Visitors from Instagram or Facebook see the offer poster before the main script is there (small script after `#ofw`). **A new offer needs its dates and words in three places: `CFG.offer`, `OFT` at the top of the page, and the words inside `#ofw`.** After the offer ends the poster and its photo are not loaded.
- Fonts are in `fonts/` (Open Font License), no call to Google Fonts from the shop page. The QR library loads only when the UPI QR is shown.
- `_headers`: photos are kept by the phone for a day, fonts for a year. A photo changed under the same name can show the old one for up to a day.
- Measured on a slow phone (4x slower, 3.2 Mbit): largest picture of an Instagram visitor 3.2 s before, 1.1 s after (31 Dec 2026).

## A second photo for a saree
A third photo is `<name>-3.jpg`, added in the same `EXTRA` line. Model photos can leave out the border: compare the blouse print and colour too before adding a saree as new (AT-KMK-05 and 08 were the same sarees as AT-KMK-02 and 01, joined on 31 Dec 2026; those two numbers stay unused).

1. Save the opened-saree photo as `img/hq/<name>-2.jpg` (big) and `img/<name>-2.jpg` (800 x 800).
2. Add the product id to `EXTRA` in `index.html`.
3. Run `python3 tools/make_small.py`, `python3 tools/make_photo.py` and `python3 tools/make_feed.py` (the price lists then get both photos).

## A new saree in a collection
1. Photos `img/`, `img/hq/`, `img/t/` with the next number; add the `hq` name to `HQ`.
2. In `index.html`: `n` (and `prices`, when the price is different) in `CATS`, the colour letters at the end of its list in `COLR`, its design in `FAMS` and `DSG`. The fabric of a collection is in `FABS`; Fancy Saree is not there yet (the page says ask us). A new collection also needs its code letters and photo name in the formula in G2 of the Google Sheet (`;"FNC","fancy"`), and a line in `CATS`, `CODE`, `OCC`, `COL` in `functions/api/ask.js` and `PAGES` in `orders/index.html`.
3. Run `make_price.py`, `make_small.py`, `make_photo.py`, `make_feed.py`.
4. Add a row in the Google Sheet (code, collection, name, price). Without a row the saree stays hidden. Go to the first empty row with the cell name box (top left), never by clicking on the screen: the Sheet can scroll and an old row gets overwritten (happened on 31 Dec 2026, put back from Version history). Never type in the Photo column: one formula fills the whole column, and anything typed there hides all photos in the Sheet.

## A pack of 2 sarees
Put the numbers in `two:[...]` of the collection in `CATS`. No product uses it now (AT-FNC-40 to 49 were packs for one hour on 31 Dec 2026, then sold as single sarees with new codes; `skip:[...]` leaves those numbers out for good). The card then shows "2 sarees" and the product page "In this pack: 2 sarees (both in the photo)". One price and one Stock number for the pack.
