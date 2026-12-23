# Jesus Reigns Ministries: Official Website

Static website for Jesus Reigns Ministries (JRM), Malate, Manila. No build step.

## Structure

```
index.html                 All pages (sections, switched by the URL hash)
admin.html                 Private admin page (noindex; sign-in required)
assets/
  css/site.css             Site styles (hand-written, no Tailwind)
  js/devotions.js          Daily devotion list (fallback) and daily picker
  js/config.js             Public backend settings (Supabase URL and publishable key)
  js/backend.js            Small client for the Supabase REST API
  js/forms.js              Prayer request and event sign-up forms
  js/admin.js              Admin page logic (sign-in, lists, devotion editor)
  css/forms.css            Form styles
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

## Backend (Supabase)

Project `jrm-website`. The browser uses only the publishable key in `assets/js/config.js`; it is safe to publish. Row-level security decides what it can do:

- Anyone can submit prayer requests and event sign-ups (insert only).
- Anyone can read devotions marked published.
- Only accounts listed in `public.admins` can read, change, or delete prayer requests, sign-ups, and devotions.

### Adding an administrator

1. In the Supabase dashboard, create the user under Authentication > Users (or let them sign up, then turn sign-ups off).
2. Run once in the SQL editor:

       insert into public.admins (user_id)
       select id from auth.users where email = 'admin@example.org';

3. The administrator signs in at `/admin.html`.

Recommended: turn off public sign-ups under Authentication > Providers > Email.

### Giving

Giving is not stored on the site; donations go directly to the bank or GCash account.
