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
      var ops = w.options || []; var op = null; for (var q = 0; q < ops.length; q++) if (ops[q].name === 'צבע') op = ops[q]; if (!op) op = ops[0];
      if (op && op.choicesSettings && op.choicesSettings.choices) p.colors = op.choicesSettings.choices.filter(function (c) { return c.visible !== false; }).map(function (c) { return { n: c.name, c: c.colorCode || '#CFC6BE' }; });
    });
  }
  window.loadWix = function (P) {
    if (!(window.SIX_CONFIG || {}).wixClientId) return Promise.resolve();
    var cached = null;
    try { cached = JSON.parse(sessionStorage.getItem('six_wix2') || 'null'); } catch (e) {}
    if (cached && Date.now() - cached.t < 600000) { apply(P, cached.d); return Promise.resolve(); }
    var work = auth().then(fetchAll).then(function (list) {
      var slim = list.map(function (w) { return { id: w.id, name: w.name, actualPriceRange: w.actualPriceRange, media: { main: { image: w.media && w.media.main && w.media.main.image } }, options: (w.options || []).map(function (o) { return { name: o.name, choicesSettings: { choices: ((o.choicesSettings && o.choicesSettings.choices) || []).map(function (c) { return { name: c.name, colorCode: c.colorCode, visible: c.visible }; }) } }; }) }; });
      try { sessionStorage.setItem('six_wix2', JSON.stringify({ t: Date.now(), d: slim })); } catch (e) {}
      apply(P, slim);
    });
    var timeout = new Promise(function (res) { setTimeout(res, 5000); });
    return Promise.race([work, timeout]).catch(function () {});
  };
  var PREF = ['שחור', 'לבן', 'אדום'];
  function getVariants(id) {
    return fetch(API + '/stores/v3/products/' + id + '?fields=VARIANT_OPTION_CHOICE_NAMES', { headers: { authorization: tok } })
      .then(function (r) { return r.json(); })
      .then(function (j) { return (j.product && j.product.variantsInfo && j.product.variantsInfo.variants) || []; })
      .catch(function () { return []; });
  }
  function pickVariant(vs, want) {
    var names = vs.map(function (v) { var c = v.choices && v.choices[0]; return c && c.optionChoiceNames && c.optionChoiceNames.choiceName; });
    var order = (want ? [want] : []).concat(PREF);
    for (var k = 0; k < order.length; k++) { var ix = names.indexOf(order[k]); if (ix >= 0) return vs[ix].id; }
    return vs.length ? vs[0].id : null;
  }
  window.wixCheckout = function (items, coupon) {
    return auth().then(function () {
      return Promise.all(items.map(function (x) {
        return getVariants(x.id).then(function (vs) {
          var ref = { appId: APP, catalogItemId: x.id };
          if (vs.length > 1 || (vs.length === 1 && vs[0].choices && vs[0].choices.length)) { var vid = pickVariant(vs, x.color); if (vid) ref.options = { variantId: vid }; }
          return { catalogReference: ref, quantity: x.q };
        });
      }));
    }).then(function (lineItems) {
      var body = { channelType: 'WEB', checkoutInfo: {}, lineItems: lineItems };
      if (coupon) body.couponCode = coupon;
      return post('/ecom/v1/checkouts', body);
    }).then(function (c) {
      var here = location.origin + '/';
      return post('/_api/redirects-api/v1/redirect-session', { ecomCheckout: { checkoutId: c.checkout.id }, callbacks: { postFlowUrl: here, thankYouPageUrl: here } });
    }).then(function (r) { var u = r.redirectSession.fullUrl; return new Promise(function (ok) { setTimeout(function () { ok(u); }, 1800); }); });
  };
  try { var h = new URL(window.SIX_CONFIG && window.SIX_CONFIG.wixSiteUrl || 'https://bubuassaf.wixstudio.com').origin; var l = document.createElement('link'); l.rel = 'preconnect'; l.href = h; document.head.appendChild(l); setTimeout(function () { fetch(h + '/', { mode: 'no-cors' }).catch(function () {}); }, 2500); } catch (e) {}
})();
