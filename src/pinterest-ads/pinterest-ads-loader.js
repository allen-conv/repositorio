/*!
 * pinterest-ads-loader v1.0.0 — Convertr / Performance
 * Envia os eventos da loja para a Tag do Pinterest (pintrk).
 *
 *   - lê os eventos que a plataforma dispara via gtag('event', ...); a cópia em dataLayer.push
 *     é ignorada. Evento configurado que chega SÓ pelo dataLayer é usado como reserva
 *   - eventos do Pinterest (pagevisit, viewcategory, search, addtocart, InitiateCheckout,
 *     AddPaymentInfo, checkout, signup, lead...) com line_items no formato do Pinterest
 *   - product_id conforme o catálogo (feedVariants) e product_variant_id quando houver
 *   - Enhanced Match com o e-mail e o ID do cliente do cvt-user-data-loader (SHA-256)
 *   - checkout uma vez por pedido (F5 não reenvia), com order_id e event_id = pedido
 *   - cliques em botões (clicks), como nos outros loaders
 *
 * Configuração ANTES do script (window.cvtPinterestConfig):
 *   tagId: '2612345678901',          // obrigatório
 *   events: {                        // evento da loja: evento do Pinterest
 *     view_item: 'pagevisit', view_item_list: 'viewcategory', search: 'search',
 *     add_to_cart: 'addtocart', initiate_checkout: 'InitiateCheckout',
 *     add_payment_info: 'AddPaymentInfo', purchase: 'checkout', sign_up: 'signup'
 *   },                               // sem events: usa o mapeamento acima
 *   page: true,                      // pintrk('page') ao carregar
 *   feedVariants: true,              // o catálogo tem um item por variação? (false = um item por produto)
 *   enhancedMatch: true,             // e-mail e ID do cliente (cvt_ud)
 *   dataLayerFallback: true, clicks: [], currency: 'BRL', debug: false
 */
(function (w, d) {
  'use strict';
  if (!w || w.__cvtPinterestLoaded) return;

  var CFG = w.cvtPinterestConfig || {};
  var TAG = String(CFG.tagId || '').replace(/\D/g, '');
  var DEBUG = !!CFG.debug;
  function log() { if (DEBUG && w.console) console.log.apply(console, ['[cvt-pin]'].concat([].slice.call(arguments))); }
  if (!/^\d{6,20}$/.test(TAG)) { if (w.console) console.warn('[cvt-pin] cvtPinterestConfig.tagId ausente ou inválido. Loader não iniciado.'); return; }
  w.__cvtPinterestLoaded = true;

  var DL_NAME = CFG.dataLayerName || 'dataLayer';
  var CURRENCY = CFG.currency || 'BRL';
  var EM = CFG.enhancedMatch !== false;
  var FALLBACK = CFG.dataLayerFallback !== false;
  var TX_KEY = 'cvt_pin_tx';

  var FEED_VARIANTS = CFG.feedVariants !== false;
  var VARIANT_EVENTS = { add_to_cart: 1, remove_from_cart: 1, view_cart: 1, begin_checkout: 1, initiate_checkout: 1,
    add_shipping_info: 1, add_payment_info: 1, purchase: 1, refund: 1 };
  var NO_ITEMS = { signup: 1, lead: 1, search: 1, watchvideo: 1 };
  var DEFAULT_EVENTS = {
    view_item: 'pagevisit', view_item_list: 'viewcategory', search: 'search', add_to_cart: 'addtocart',
    initiate_checkout: 'InitiateCheckout', add_payment_info: 'AddPaymentInfo', purchase: 'checkout', sign_up: 'signup'
  };

  var EVENTS = {}, src = CFG.events && typeof CFG.events === 'object' ? CFG.events : DEFAULT_EVENTS;
  for (var k in src) {
    if (!src.hasOwnProperty(k)) continue;
    var e = typeof src[k] === 'string' ? { name: src[k] } : (src[k] || {});
    if (!e.name) continue;
    EVENTS[k] = {
      name: String(e.name),
      items: 'items' in e ? e.items !== false : !NO_ITEMS[String(e.name).toLowerCase()],
      variant: FEED_VARIANTS && !!VARIANT_EVENTS[k]
    };
  }

  /* ---------------- tag base (snippet oficial) ---------------- */
  if (!w.pintrk) {
    !function (e2) {
      if (!w.pintrk) {
        w.pintrk = function () { w.pintrk.queue.push(Array.prototype.slice.call(arguments)); };
        var n = w.pintrk; n.queue = []; n.version = '3.0';
        var t = d.createElement('script'); t.async = !0; t.src = e2;
        var r = d.getElementsByTagName('script')[0];
        if (r && r.parentNode) r.parentNode.insertBefore(t, r); else (d.head || d.documentElement).appendChild(t);
      }
    }('https://s.pinimg.com/ct/core.js');
  }
  function pintrk() { w.pintrk.apply(w, arguments); }

  /* ---------------- Enhanced Match (cvt_ud) ---------------- */
  var lastEM = '';
  function matchData() {
    if (!EM) return {};
    var ud = null;
    try { ud = JSON.parse(w.localStorage.getItem('cvt_ud') || w.sessionStorage.getItem('cvt_ud') || 'null'); } catch (e3) {}
    var h = (ud && ud.hashed) || {}, o = {};
    if (h.email) o.em = h.email;                 // SHA-256 do e-mail normalizado
    if (h.customer_id) o.external_id = h.customer_id;
    return o;
  }
  function refreshMatch() {
    var m = matchData(), key = JSON.stringify(m);
    if (key === lastEM || !Object.keys(m).length) return;
    lastEM = key;
    pintrk('set', m);
    log('enhanced match atualizado', Object.keys(m));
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
  function lineItems(items, useVariant) {
    var out = [];
    items.forEach(function (i) {
      var pid = parentId(i), vid = variantId(i);
      var id = useVariant ? (vid || pid) : pid;
      if (!id) return;
      var li = { product_id: id, product_quantity: parseInt(i.quantity, 10) || 1 };
      var name = i.item_name || i.name; if (name) li.product_name = String(name);
      var price = i.price != null ? i.price : i.item_price; if (price != null) li.product_price = num(price);
      var cat = i.item_category || i.category; if (cat) li.product_category = String(cat);
      if (i.item_brand) li.product_brand = String(i.item_brand);
      if (vid && FEED_VARIANTS) li.product_variant_id = vid;
      if (i.item_variant) li.product_variant = String(i.item_variant);
      out.push(li);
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
    if (storeEvent === 'purchase' || cfg.name.toLowerCase() === 'checkout') {
      tx = str(p.transaction_id || em.transaction_id) || '';
      if (tx && txSent(tx)) { log('checkout', tx, 'já enviado — ignorado'); return; }
    }
    var data = { currency: String(p.currency || em.currency || CURRENCY).toUpperCase() };
    var value = p.value != null ? p.value : em.value;

    if (cfg.items) {
      var li = lineItems(itemsOf(p), cfg.variant);
      if (li.length) {
        data.line_items = li;
        data.order_quantity = li.reduce(function (s, x) { return s + x.product_quantity; }, 0);
        if (value == null) value = li.reduce(function (s, x) { return s + (x.product_price || 0) * x.product_quantity; }, 0);
      }
    }
    if (value != null) data.value = Math.round(num(value) * 100) / 100;
    var term = p.search_term || em.search_term; if (term) data.search_query = String(term);
    if (tx) data.order_id = tx;
    var eid = tx ? 'order_' + tx : str(p.event_id || em.event_id || p.eventId || em.eventId);
    if (eid) data.event_id = eid;
    if (p.lead_type) data.lead_type = p.lead_type;

    refreshMatch();
    pintrk('track', cfg.name, data);
    log('track', cfg.name, data);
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

  var m0 = matchData(); lastEM = JSON.stringify(m0);
  pintrk('load', TAG, m0);
  if (CFG.page !== false) pintrk('page');
  log('load', TAG, '| enhanced match:', Object.keys(m0), '| eventos:', Object.keys(EVENTS).map(function (x) { return x + '→' + EVENTS[x].name; }));

  var dl = w[DL_NAME] = w[DL_NAME] || [];
  var bg = {};
  for (var i0 = 0; i0 < dl.length; i0++) { var x0 = dl[i0]; if (isArgs(x0) && x0[0] === 'event' && typeof x0[1] === 'string' && !(x0[2] && x0[2].send_to)) bg[x0[1]] = 1; }
  for (var i = 0; i < dl.length; i++) onEntry(dl[i], bg);
  var orig = dl.push;
  dl.push = function () {
    for (var j = 0; j < arguments.length; j++) onEntry(arguments[j]);
    return orig.apply(dl, arguments);
  };

  function hookUD() { if (w.cvtUserData && w.cvtUserData.onChange) { w.cvtUserData.onChange(refreshMatch); return true; } return false; }
  if (EM && !hookUD()) { var tt = 0, iv = setInterval(function () { if (hookUD() || ++tt > 20) clearInterval(iv); }, 500); }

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

  w.cvtPinterest = { version: '1.0.0', send: handle, events: EVENTS, refreshMatch: refreshMatch };
})(typeof window !== 'undefined' ? window : null, typeof document !== 'undefined' ? document : null);
