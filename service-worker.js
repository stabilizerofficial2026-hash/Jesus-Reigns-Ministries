/* JRM PWA shell cache — bump the version whenever shell assets change. */
const CACHE_NAME='jrm-shell-v47';
const APP_SHELL=[
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/assets/brand/jrm-logo.png',
  '/assets/images/jrm-christmas-new-year-2027.webp',
  '/assets/images/bible-stories/creation.webp',
  '/assets/images/bible-stories/noah.webp',
  '/assets/images/bible-stories/david.webp',
  '/assets/images/bible-stories/esther.webp',
  '/assets/images/bible-stories/good-samaritan.webp',
  '/assets/images/bible-stories/prodigal.webp',
  '/assets/images/bible-stories/calms-storm.webp',
  '/assets/images/bible-stories/resurrection.webp',
  '/assets/css/site.css?v=20261225b',
  '/assets/css/forms.css?v=20261224d',
  '/assets/css/premium.css?v=20261227b',
  '/assets/js/config.js?v=20261224d',
  '/assets/js/backend.js?v=20261224d',
  '/assets/js/devotions.js?v=20261224d',
  '/assets/js/bible.js?v=20261225c',
  '/assets/js/bible-stories.js?v=20261225b',
  '/assets/js/forms.js?v=20261224d',
  '/assets/js/journal.js?v=20261224b',
  '/assets/js/account.js?v=20261224g',
  '/assets/js/site.js?v=20261224l',
  '/assets/js/donations.js?v=20261224d',
  '/assets/js/store.js?v=20261224d',
  '/assets/js/community.js?v=20261227b',
  '/assets/css/theme-player.css?v=20261226a',
  '/assets/js/theme-player.js?v=20261227a',
  '/assets/js/community-social.js?v=20261225b',
  '/assets/js/giving-statements.js?v=20261225c'
];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(CACHE_NAME).then(cache=>cache.addAll(APP_SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE_NAME).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const req=event.request;
  if(req.method!=='GET'||new URL(req.url).origin!==self.location.origin)return;
  if(req.headers.has('range')||/\.mp3$/i.test(new URL(req.url).pathname)){event.respondWith(fetch(req));return;}
  event.respondWith(
    fetch(req).then(response=>{
      if(response&&response.status===200&&response.type==='basic'){const copy=response.clone();caches.open(CACHE_NAME).then(cache=>cache.put(req,copy));}
      return response;
    }).catch(()=>caches.match(req).then(cached=>cached || (req.mode==='navigate' ? caches.match('/index.html') : Response.error())))
  );
});
