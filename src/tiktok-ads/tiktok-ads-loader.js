/*!
 * tiktok-ads-loader v1.0.0 — Convertr / Performance
 * Envia os eventos da loja para o Pixel do TikTok (ttq).
 *
 *   - lê os eventos que a plataforma dispara via gtag('event', ...); a cópia em dataLayer.push
 *     é ignorada. Evento configurado que chega SÓ pelo dataLayer é usado como reserva
 *   - eventos padrão do TikTok (ViewContent, AddToCart, InitiateCheckout, AddPaymentInfo, Purchase,
 *     CompleteRegistration, Lead, Search...) ou personalizados; envio só para o pixel configurado
 *     (ttq.instance), mesmo que a página tenha outros pixels do TikTok
 *   - contents no formato do TikTok, com content_id conforme o catálogo (feedVariants)
 *   - identify com e-mail, telefone (E.164) e ID do cliente do cvt-user-data-loader (SHA-256)
 *   - Purchase uma vez por pedido (F5 não reenvia), com event_id = pedido
 *   - cliques em botões (clicks), como nos outros loaders
 *
 * Configuração ANTES do script (window.cvtTiktokConfig):
 *   pixelId: 'CXXXXXXXXXXXXXXXXXXX', // obrigatório
 *   events: {                        // evento da loja: evento do TikTok
 *     view_item: 'ViewContent', add_to_cart: 'AddToCart', initiate_checkout: 'InitiateCheckout',
 *     add_payment_info: 'AddPaymentInfo', purchase: 'Purchase', sign_up: 'CompleteRegistration',
 *     search: 'Search', add_to_wishlist: 'AddToWishlist'
 *   },                               // sem events: usa o mapeamento acima
 *   page: true,                      // ttq.page() ao carregar
 *   feedVariants: true,              // o catálogo tem um item por variação? (false = um item por produto)
 *   identify: true,                  // dados do usuário (cvt_ud)
 *   dataLayerFallback: true, clicks: [], currency: 'BRL', debug: false
 */
(function (w, d) {
  'use strict';
  if (!w || w.__cvtTiktokLoaded) return;

  var CFG = w.cvtTiktokConfig || {};
  var PIXEL = String(CFG.pixelId || '').trim().toUpperCase();
  var DEBUG = !!CFG.debug;
  function log() { if (DEBUG && w.console) console.log.apply(console, ['[cvt-tiktok]'].concat([].slice.call(arguments))); }
  if (!/^[A-Z0-9]{10,30}$/.test(PIXEL)) { if (w.console) console.warn('[cvt-tiktok] cvtTiktokConfig.pixelId ausente ou inválido. Loader não iniciado.'); return; }
  w.__cvtTiktokLoaded = true;

  var DL_NAME = CFG.dataLayerName || 'dataLayer';
  var CURRENCY = CFG.currency || 'BRL';
  var IDENTIFY = CFG.identify !== false;
  var FALLBACK = CFG.dataLayerFallback !== false;
  var TX_KEY = 'cvt_ttk_tx';

  var FEED_VARIANTS = CFG.feedVariants !== false;
  var VARIANT_EVENTS = { add_to_cart: 1, remove_from_cart: 1, view_cart: 1, begin_checkout: 1, initiate_checkout: 1,
    add_shipping_info: 1, add_payment_info: 1, purchase: 1, refund: 1 };
  var NO_ITEMS = { CompleteRegistration: 1, Lead: 1, SubmitForm: 1, Contact: 1, Subscribe: 1, Search: 1, Download: 1, FindLocation: 1, Schedule: 1 };
  var PURCHASE = { Purchase: 1, CompletePayment: 1, PlaceAnOrder: 1 };
  var DEFAULT_EVENTS = {
    view_item: 'ViewContent', add_to_cart: 'AddToCart', initiate_checkout: 'InitiateCheckout', add_payment_info: 'AddPaymentInfo',
    purchase: 'Purchase', sign_up: 'CompleteRegistration', search: 'Search', add_to_wishlist: 'AddToWishlist'
  };

  var EVENTS = {}, src = CFG.events && typeof CFG.events === 'object' ? CFG.events : DEFAULT_EVENTS;
  for (var k in src) {
    if (!src.hasOwnProperty(k)) continue;
    var e = typeof src[k] === 'string' ? { name: src[k] } : (src[k] || {});
    if (!e.name) continue;
    var nm = String(e.name);
    if (!/^[A-Za-z][A-Za-z0-9_ -]*[A-Za-z0-9_-]$|^[A-Za-z]$/.test(nm)) { if (w.console) console.warn('[cvt-tiktok] nome de evento inválido: ' + nm); continue; }
    EVENTS[k] = { name: nm, items: 'items' in e ? e.items !== false : !NO_ITEMS[nm], variant: FEED_VARIANTS && !!VARIANT_EVENTS[k] };
  }

  /* ---------------- pixel base (snippet oficial do TikTok) ---------------- */
  if (!w.ttq || !w.ttq.load) {
    !function (w2, d2, t) {
      w2.TiktokAnalyticsObject = t; var ttq = w2[t] = w2[t] || [];
      ttq.methods = ['page', 'track', 'identify', 'instances', 'debug', 'on', 'off', 'once', 'ready', 'alias', 'group', 'enableCookie', 'disableCookie', 'holdConsent', 'revokeConsent', 'grantConsent'];
      ttq.setAndDefer = function (t2, e2) { t2[e2] = function () { t2.push([e2].concat(Array.prototype.slice.call(arguments, 0))); }; };
      for (var i = 0; i < ttq.methods.length; i++) ttq.setAndDefer(ttq, ttq.methods[i]);
      ttq.instance = function (t2) { for (var e2 = ttq._i[t2] || [], n = 0; n < ttq.methods.length; n++) ttq.setAndDefer(e2, ttq.methods[n]); return e2; };
      ttq.load = function (e2, n) {
        var r = 'https://analytics.tiktok.com/i18n/pixel/events.js';
        ttq._i = ttq._i || {}; ttq._i[e2] = []; ttq._i[e2]._u = r; ttq._t = ttq._t || {}; ttq._t[e2] = +new Date; ttq._o = ttq._o || {}; ttq._o[e2] = n || {};
        var s = d2.createElement('script'); s.type = 'text/javascript'; s.async = !0; s.src = r + '?sdkid=' + e2 + '&lib=' + t;
        var f = d2.getElementsByTagName('script')[0];
        if (f && f.parentNode) f.parentNode.insertBefore(s, f); else (d2.head || d2.documentElement).appendChild(s);
      };
    }(w, d, 'ttq');
  }
  var ttq = w.ttq;
  function inst() { return (ttq.instance && ttq._i && ttq._i[PIXEL]) ? ttq.instance(PIXEL) : ttq; } // só este pixel

  /* ---------------- identify (cvt_ud) ---------------- */
  var lastId = '';
  function idData() {
    if (!IDENTIFY) return {};
    var ud = null;
    try { ud = JSON.parse(w.localStorage.getItem('cvt_ud') || w.sessionStorage.getItem('cvt_ud') || 'null'); } catch (e3) {}
    var h = (ud && ud.hashed) || {}, o = {};
    if (h.email) o.email = h.email;                    // SHA-256 do e-mail normalizado
    if (h.phone_e164) o.phone_number = h.phone_e164;   // SHA-256 do telefone em E.164 (+55...)
    if (h.customer_id) o.external_id = h.customer_id;
    return o;
  }
  function refreshIdentify() {
    var m = idData(), key = JSON.stringify(m);
    if (key === lastId || !Object.keys(m).length) return;
    lastId = key;
    inst().identify(m);
    log('identify', Object.keys(m));
  }

  /* ---------------- itens ---------------- */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v !== 'string') return 0;
    var s = v.trim(); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s.replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0;
  }
  function str(v) { return v == null || v === '' || v === 0 || v === '0' ? null : String(v); }
  // Convertr — PDP/carrinho: item_id = pai, variantion[0].variant_id = variação; checkout/compra: product_id = pai, variation_id = variação
  function parentId(i) { return str(i.product_id) || str(i.item_id) || str(i.id); }
  function variantId(i) {
    var v = (Array.isArray(i.variantion) && i.variantion[0] && i.variantion[0].variant_id) || i.variation_id || i.variant_id;
    return str(v);
  }
  function itemsOf(p) { return [].slice.call((p && (p.items || (p.eventModel && p.eventModel.items) || (p.ecommerce && p.ecommerce.items))) || []); }
  function contentsOf(items, useVariant) {
    var out = [];
    items.forEach(function (i) {
      var id = useVariant ? (variantId(i) || parentId(i)) : parentId(i);
      if (!id) return;
      var c = { content_id: id, content_type: 'product', quantity: parseInt(i.quantity, 10) || 1 };
      var name = i.item_name || i.name; if (name) c.content_name = String(name);
      var price = i.price != null ? i.price : i.item_price; if (price != null) c.price = num(price);
      var cat = i.item_category || i.category; if (cat) c.content_category = String(cat);
      if (i.item_brand) c.brand = String(i.item_brand);
      out.push(c);
    });
    return out;
  }

  /* ---------------- envio ---------------- */
  function txSent(tx) { try { return JSON.parse(w.localStorage.getItem(TX_KEY) || '[]').indexOf(tx) > -1; } catch (e4) { return false; } }
  function markTx(tx) { try { var l = JSON.parse(w.localStorage.getItem(TX_KEY) || '[]'); l.push(tx); w.localStorage.setItem(TX_KEY, JSON.stringify(l.slice(-50))); } catch (e5) {} }

  function handle(storeEvent, p) {
    var cfg = EVENTS[storeEvent]; if (!cfg) return;
    p = p || {};
    var em = p.eventModel && typeof p.eventModel === 'object' ? p.eventModel : {};
    var tx = '';
    if (storeEvent === 'purchase' || PURCHASE[cfg.name]) {
      tx = str(p.transaction_id || em.transaction_id) || '';
      if (tx && txSent(tx)) { log(cfg.name, tx, 'já enviado — ignorado'); return; }
    }
    var data = { currency: String(p.currency || em.currency || CURRENCY).toUpperCase() };
    var value = p.value != null ? p.value : em.value;
    if (cfg.items) {
      var c = contentsOf(itemsOf(p), cfg.variant);
      if (c.length) {
        data.contents = c;
        data.content_type = 'product';
        if (value == null) value = c.reduce(function (s, x) { return s + (x.price || 0) * x.quantity; }, 0);
      }
    }
    if (value != null) data.value = Math.round(num(value) * 100) / 100;
    var term = p.search_term || em.search_term; if (term) data.query = String(term);
    if (tx) data.order_id = tx;

    var eid = tx ? 'order_' + tx : str(p.event_id || em.event_id || p.eventId || em.eventId);
    refreshIdentify();
    if (eid) inst().track(cfg.name, data, { event_id: eid }); else inst().track(cfg.name, data);
    log('track', cfg.name, data, eid ? { event_id: eid } : '(sem event_id)');
    if (tx) markTx(tx);
  }

  /* ---------------- escuta do dataLayer ---------------- */
  // gtag('event') é a fonte principal; dataLayer.push({event}) configurado é reserva se o mesmo
  // evento não vier pelo gtag em até 2 s (antes ou depois)
  function isArgs(e6) { return e6 && typeof e6 === 'object' && typeof e6.length === 'number' && typeof e6[0] === 'string'; }
  var lastGtag = {}, FB_DELAY = 800, FB_WINDOW = 2000;
  function objPayload(e7) {
    var p = {}, x;
    if (e7.ecommerce && typeof e7.ecommerce === 'object') for (x in e7.ecommerce) if (e7.ecommerce.hasOwnProperty(x)) p[x] = e7.ecommerce[x];
    for (x in e7) if (e7.hasOwnProperty(x) && x !== 'event' && x !== 'ecommerce' && x.indexOf('gtm.') !== 0) p[x] = e7[x];
    return p;
  }
  function onEntry(e8, backlogGtag) {
    try {
      if (isArgs(e8)) {
        if (e8[0] !== 'event' || typeof e8[1] !== 'string') return;
        var p = e8[2] && typeof e8[2] === 'object' ? e8[2] : {};
        if (p.send_to) return; // direcionado a outra ferramenta
        lastGtag[e8[1]] = Date.now();
        handle(e8[1], p);
        return;
      }
      if (!FALLBACK || !e8 || typeof e8 !== 'object' || typeof e8.event !== 'string' || !EVENTS[e8.event]) return;
      var name = e8.event, t = Date.now(), payload = objPayload(e8);
      if (backlogGtag) { if (!backlogGtag[name]) handle(name, payload); return; }
      setTimeout(function () {
        var g = lastGtag[name];
        if (g && Math.abs(g - t) < FB_WINDOW) return;
        log(name, '— só no dataLayer (reserva)');
        handle(name, payload);
      }, FB_DELAY);
    } catch (err) { log('erro', err); }
  }

  if (!(ttq._i && ttq._i[PIXEL])) ttq.load(PIXEL);
  var m0 = idData(); lastId = JSON.stringify(m0);
  if (Object.keys(m0).length) inst().identify(m0);
  if (CFG.page !== false) inst().page();
  log('load', PIXEL, '| identify:', Object.keys(m0), '| eventos:', Object.keys(EVENTS).map(function (x) { return x + '→' + EVENTS[x].name; }));

  var dl = w[DL_NAME] = w[DL_NAME] || [];
  var bg = {};
  for (var i0 = 0; i0 < dl.length; i0++) { var x0 = dl[i0]; if (isArgs(x0) && x0[0] === 'event' && typeof x0[1] === 'string' && !(x0[2] && x0[2].send_to)) bg[x0[1]] = 1; }
  for (var i = 0; i < dl.length; i++) onEntry(dl[i], bg);
  var orig = dl.push;
  dl.push = function () {
    for (var j = 0; j < arguments.length; j++) onEntry(arguments[j]);
    return orig.apply(dl, arguments);
  };

  function hookUD() { if (w.cvtUserData && w.cvtUserData.onChange) { w.cvtUserData.onChange(refreshIdentify); return true; } return false; }
  if (IDENTIFY && !hookUD()) { var tt = 0, iv = setInterval(function () { if (hookUD() || ++tt > 20) clearInterval(iv); }, 500); }

  /* ---------------- cliques (clicks) ---------------- */
  // clicks: [{ selector: 'a.btn-wpp', event: 'whatsapp_pedido', product: true, params: {...} }]
  // Cada clique vira um evento da loja com esse nome, tratado como os demais (configure-o em events).
  (function () {
    var CL = CFG.clicks || []; if (!CL.length || !d) return;
    var PDP = CFG.productPath ? new RegExp(CFG.productPath) : /\/p\/?$/;
    function pdpPayload() {
      if (!PDP.test(w.location.pathname)) return {};
      for (var n = dl.length - 1; n >= 0; n--) {
        var e9 = dl[n];
        if (isArgs(e9) && e9[0] === 'event' && e9[1] === 'view_item' && e9[2] && !e9[2].send_to) {
          var p = e9[2]; return { currency: p.currency, value: p.value, items: itemsOf(p) };
        }
      }
      return {};
    }
    d.addEventListener('click', function (ev) {
      CL.forEach(function (c) {
        var t2 = ev.target;
        while (t2 && t2 !== d) {
          var ok = false; try { ok = !!(t2.matches && c.selector && t2.matches(c.selector)); } catch (er) {}
          if (ok) {
            var p = c.product ? pdpPayload() : {};
            if (c.params) for (var kk in c.params) if (c.params.hasOwnProperty(kk)) p[kk] = c.params[kk];
            log('clique', c.event, p);
            try { handle(c.event, p); } catch (er2) { log('erro', er2); }
            break;
          }
          t2 = t2.parentElement;
        }
      });
    }, true);
  })();

  w.cvtTiktok = { version: '1.0.0', send: handle, events: EVENTS, refreshIdentify: refreshIdentify };
})(typeof window !== 'undefined' ? window : null, typeof document !== 'undefined' ? document : null);
