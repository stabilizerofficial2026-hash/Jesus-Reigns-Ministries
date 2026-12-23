/* Small client for the JRM backend (Supabase REST API).
 * Public visitors can read published devotions and submit forms.
 * Admin tools live in admin.html and use a separate, signed-in client.
 */
(function () {
  const cfg = window.JRM_CONFIG;
  if (!cfg) return;

  const base = cfg.supabaseUrl + '/rest/v1';
  const baseHeaders = {
    'apikey': cfg.supabaseKey,
    'Authorization': 'Bearer ' + cfg.supabaseKey
  };

  async function request(path, options, timeoutMs) {
    const opts = options || {};
    const ctrl = new AbortController();
    const timer = setTimeout(function () { ctrl.abort(); }, timeoutMs || 8000);
    try {
      const res = await fetch(base + path, {
        method: opts.method || 'GET',
        headers: Object.assign({}, baseHeaders, opts.headers || {}),
        body: opts.body,
        signal: ctrl.signal
      });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  // Published devotions, oldest first. Used by devotions.js with a static fallback.
  async function fetchDevotions() {
    const res = await request(
      '/devotions?select=title,verse_ref,verse_text,body_1,body_2,prayer&published=eq.true&order=id.asc'
    );
    return res.json();
  }

  // Insert one row. return=minimal means no SELECT is needed, which anonymous visitors cannot do.
  async function insert(table, row) {
    await request('/' + table, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Prefer': 'return=minimal' },
      body: JSON.stringify(row)
    }, 12000);
  }

  window.JRM_API = { fetchDevotions: fetchDevotions, insert: insert };
})();
