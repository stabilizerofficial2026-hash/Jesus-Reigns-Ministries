# Jesus Reigns Ministries: Official Website

Static website for Jesus Reigns Ministries (JRM), Malate, Manila. No build step.

## Structure

```
index.html                 All pages (sections, switched by the URL hash)
assets/
  css/site.css             Site styles (hand-written, no Tailwind)
  js/devotions.js          Daily devotion list and daily picker
  js/site.js               Navigation, copy buttons, livestream popup, Facebook loader
  images/                  Photos used on the site
  brand/                   Logos (jrm-logo.png is used in the header, footer, and favicon)
```

Pages are chosen by the URL hash: `#home`, `#about`, `#mission-vision`, `#devotion`, `#feeds`, `#giving`.

## Running locally

Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

Then visit http://localhost:8000.

## Deploying

Deploy the folder as a static site (Cloudflare Pages: build command empty, output directory `/`).

## Updating content

- **Daily devotions:** edit the `DEVOTIONS` list in `assets/js/devotions.js`. One entry is shown per day, chosen by the date in Manila time.
- **Giving details:** the BDO account number (012806007247) appears in the giving page and the footer callout. Change all of them together. The InstaPay QR is `assets/images/qr-instapay.jpg`.
- **Service times:** shown on the home page, in the footer, and in the livestream popup.
- **Anniversary details:** the date and venue appear on the home page and the Feeds page.
- **Photos:** add new gallery photos as `assets/images/gallery-NN.jpg`, then add them to both sets in the gallery marquee in `index.html`.
- **Social links:** YouTube, Instagram, and Facebook links are in the Feeds page and the footer.

## Planned

- Backend for prayer requests, event sign-ups, and admin editing (not yet built).
- Giving is not stored on the site; donations go directly to the bank or GCash account.
