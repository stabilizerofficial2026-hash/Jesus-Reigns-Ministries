# Jesus Reigns Ministries: Official Website

Static single-page website for Jesus Reigns Ministries (JRM), Malate, Manila.

## Structure

```
index.html              The whole site (HTML, styles, and script in one file)
assets/
  images/               Photos used on the site
    hero-anniversary.jpg          Home page banner (40th anniversary)
    anniversary-1986-2026.png     40th anniversary graphic
    leader-*.jpg                  Leadership portraits
    gallery-01..08.jpg            "JRM in Action" photo strip
    qr-instapay.jpg               InstaPay QR code for giving
  brand/
    jrm-logo.png                  Logo (header, footer, favicon)
    logo-alt.png                  Alternate logo, not currently used
```

## Running locally

Open `index.html` in a browser, or serve the folder:

    python3 -m http.server 8000

Then visit http://localhost:8000.

## Deploying

No build step. Deploy the folder as a static site (for example Cloudflare Pages,
build command empty, output directory `/`).

## Items to keep up to date

- **Daily devotion** (`#page-devotion`): the date and text are hard-coded for
  one day. Update them each day or move devotions to a list.
- **Giving details** (`#page-giving`): the BDO account number and the InstaPay
  QR code appear in several places. Change all of them together.
- **Service times**: listed in the home page, footer, and livestream modal.
- **Facebook**: the timeline embed uses `facebook.com/jrmcentral`; the footer
  link uses a different `facebook.com/share/...` URL. Confirm both point to the
  official page.
- **Photo gallery**: `gallery-*.jpg` files are inserted twice to make a seamless
  loop. Add new photos to both sets.

## Known limitations

- Tailwind is loaded from the Play CDN (`cdn.tailwindcss.com`), which Tailwind
  documents as a development tool. For production, compile the CSS once and
  ship it as a static file.
- The "Community Worship" image on the About page is a stock photo from
  Unsplash, not a photo of JRM. Replace it with a church photo.
