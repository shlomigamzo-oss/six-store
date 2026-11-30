/* Wix Headless (Stores Catalog V3 + eCommerce) loader for the SIX storefront.
   Design stays as-is; this only swaps in live price/image/id from Wix and handles checkout. */
(function () {
  var APP = '215238eb-22a5-4c36-9e7b-e7c08025e04e';
  var API = 'https://www.wixapis.com';
  var tok = null;
  function norm(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function post(path, body) {
    return fetch(API + path, { method: 'POST', headers: { 'content-type': 'application/json', authorization: tok }, body: JSON.stringify(body) })
      .then(function (r) { return r.json().then(function (j) { if (!r.ok) throw new Error(j.message || r.status); return j; }); });
  }
  function auth() {
    if (tok) return Promise.resolve(tok);
    var id = (window.SIX_CONFIG || {}).wixClientId;
    return fetch(API + '/oauth2/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ clientId: id, grantType: 'anonymous' }) })
      .then(function (r) { return r.json(); }).then(function (j) { tok = j.access_token; return tok; });
  }
  function img(u, w) {
    if (!u) return '';
    var url = u.url || u;
    if (typeof url !== 'string') return '';
    if (url.indexOf('static.wixstatic.com/media/') < 0) return url;
    return url + '/v1/fill/w_' + w + ',h_' + w + ',al_c,q_85,enc_auto/p.jpg';
  }
  function fetchAll() {
    var all = [];
    function page(cursor) {
      return post('/stores/v3/products/query', { query: { cursorPaging: cursor ? { limit: 100, cursor: cursor } : { limit: 100 } } }).then(function (j) {
        all = all.concat(j.products || []);
        var next = j.pagingMetadata && j.pagingMetadata.cursors && j.pagingMetadata.cursors.next;
        return next ? page(next) : all;
      });
    }
    return page(null);
  }
  function apply(P, list) {
    var m = {};
    list.forEach(function (w) { m[norm(w.name)] = w; });
    P.forEach(function (p) {
      var w = m[norm(p.name)];
      if (!w) return;
      p.wixId = w.id;
      var pr = Number(w.actualPriceRange && w.actualPriceRange.minValue && w.actualPriceRange.minValue.amount);
      if (pr > 0) p.price = pr;
      var im = img(w.media && w.media.main && w.media.main.image, 640);
      if (im && !p.img) { p.img = im; p.bg = '#E6DED7'; }
    });
  }
  window.loadWix = function (P) {
    if (!(window.SIX_CONFIG || {}).wixClientId) return Promise.resolve();
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('six_wix') || 'null'); } catch (e) {}
    if (cached && Date.now() - cached.t < 600000) { apply(P, cached.d); return Promise.resolve(); }
    var work = auth().then(fetchAll).then(function (list) {
      var slim = list.map(function (w) { return { id: w.id, name: w.name, actualPriceRange: w.actualPriceRange, media: { main: { image: w.media && w.media.main && w.media.main.image } } }; });
      try { sessionStorage.setItem('six_wix', JSON.stringify({ t: Date.now(), d: slim })); } catch (e) {}
      apply(P, slim);
    });
    var timeout = new Promise(function (res) { setTimeout(res, 5000); });
    return Promise.race([work, timeout]).catch(function () {});
  };
  window.wixCheckout = function (items) {
    return auth().then(function () {
      return post('/ecom/v1/checkouts', {
        channelType: 'WEB', checkoutInfo: {},
        lineItems: items.map(function (x) { return { catalogReference: { appId: APP, catalogItemId: x.id }, quantity: x.q }; })
      });
    }).then(function (c) {
      var here = location.origin + '/';
      return post('/_api/redirects-api/v1/redirect-session', { ecomCheckout: { checkoutId: c.checkout.id }, callbacks: { postFlowUrl: here, thankYouPageUrl: here } });
    }).then(function (r) { return r.redirectSession.fullUrl; });
  };
})();

/* Main image: show the black version of multi-colour products (site palette) */
(function () {
  var BLACK = [4, 33, 39, 50, 56, 92, 111, 120, 144, 173, 180, 181];
  var BURG = [1, 2, 16, 30, 34, 47, 54, 55, 57, 58, 59, 61, 64, 65, 66, 72, 74, 76, 114, 117, 165, 189, 192];
  function recolor(url, burg) {
    return new Promise(function (res) {
      var im = new Image(); im.crossOrigin = 'anonymous';
      im.onerror = function () { res(null); };
      im.onload = function () {
        try {
          var W = 560, H = Math.round(im.naturalHeight * W / im.naturalWidth) || W;
          var c = document.createElement('canvas'); c.width = W; c.height = H;
          var x = c.getContext('2d'); x.drawImage(im, 0, 0, W, H);
          var id = x.getImageData(0, 0, W, H), d = id.data;
          function ss(a, b, t) { t = (t - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
          for (var i = 0; i < d.length; i += 4) {
            var r = d[i], g = d[i + 1], b = d[i + 2];
            var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
            var s = mx ? (mx - mn) / mx : 0;
            var w = ss(0.2, 0.42, s) * ss(0.12, 0.3, mx / 255);
            if (w <= 0) continue;
            var lum = (0.3 * r + 0.59 * g + 0.11 * b) / 255, o0, o1, o2;
            if (burg) { var f = 0.3 + 0.95 * lum; o0 = Math.min(255, 112 * f); o1 = Math.min(255, 34 * f); o2 = Math.min(255, 58 * f); }
            else { o0 = o1 = o2 = 16 + lum * 87; }
            d[i] = r * (1 - w) + o0 * w; d[i + 1] = g * (1 - w) + o1 * w; d[i + 2] = b * (1 - w) + o2 * w;
          }
          x.putImageData(id, 0, 0);
          res(c.toDataURL('image/jpeg', 0.82));
        } catch (e) { res(null); }
      };
      im.src = url;
    });
  }
  var orig = window.loadWix;
  window.loadWix = function (P) {
    return orig(P).then(function () {
      var jobs = BLACK.concat(BURG).map(function (i) {
        var p = P[i]; if (!p || !p.img || p.img.indexOf('static.wixstatic.com') < 0) return null;
        return recolor(p.img, BURG.indexOf(i) >= 0).then(function (u) { if (u) p.img = u; });
      }).filter(Boolean);
      return Promise.race([Promise.all(jobs), new Promise(function (r) { setTimeout(r, 4000); })]);
    }).catch(function () {});
  };
})();
