/*!
 * openai-ads-loader v1.0.0 — Convertr / Performance
 * Envia os eventos da loja para o Pixel do OpenAI Ads (anúncios do ChatGPT, oaiq).
 *
 *   - lê os eventos que a plataforma dispara via gtag('event', ...); a cópia em dataLayer.push
 *     é ignorada. Evento configurado que chega SÓ pelo dataLayer é usado como reserva
 *   - eventos padrão da OpenAI (page_viewed, contents_viewed, items_added, checkout_started,
 *     order_created, lead_created, registration_completed...) ou personalizados (custom)
 *   - valores em centavos (amount inteiro, como a OpenAI exige) e itens com o ID do catálogo
 *   - dados do usuário do cvt-user-data-loader (cvt_ud): e-mail, telefone, nome e ID em SHA-256;
 *     país, cidade, UF e CEP como texto
 *   - order_created uma vez por pedido (F5 na página de obrigado não reenvia), com event_id = pedido
 *   - cliques em botões (clicks), como nos outros loaders
 *
 * Configuração ANTES do script (window.cvtOpenAIConfig):
 *   pixelId: 'xxxx',                 // obrigatório
 *   events: {                        // evento da loja: nome na OpenAI (padrão ou personalizado)
 *     view_item: 'contents_viewed',
 *     add_to_cart: 'items_added',
 *     initiate_checkout: 'checkout_started',
 *     add_shipping_info: 'add_shipping_info',   // nome que não é padrão = evento personalizado
 *     add_payment_info: 'add_payment_info',
 *     purchase: 'order_created',
 *     sign_up: { name: 'registration_completed' }
 *   },                               // sem events: usa o mapeamento acima
 *   pageView: true,                  // page_viewed ao carregar
 *   feedVariants: true,              // o catálogo tem um item por variação? (false = um item por produto)
 *   userData: true,                  // dados do usuário (cvt_ud)
 *   dataLayerFallback: true, clicks: [], currency: 'BRL', debug: false
 */
(function (w, d) {
  'use strict';
  if (!w || w.__cvtOpenAILoaded) return;

  var CFG = w.cvtOpenAIConfig || {};
  var PIXEL = String(CFG.pixelId || '').trim();
  var DEBUG = !!CFG.debug;
  function log() { if (DEBUG && w.console) console.log.apply(console, ['[cvt-openai]'].concat([].slice.call(arguments))); }
  if (!/^[A-Za-z0-9_-]{4,}$/.test(PIXEL)) { if (w.console) console.warn('[cvt-openai] cvtOpenAIConfig.pixelId ausente ou inválido. Loader não iniciado.'); return; }
  w.__cvtOpenAILoaded = true;

  var DL_NAME = CFG.dataLayerName || 'dataLayer';
  var CURRENCY = CFG.currency || 'BRL';
  var USER = CFG.userData !== false;
  var FALLBACK = CFG.dataLayerFallback !== false;
  var TX_KEY = 'cvt_oai_tx';

  // eventos padrão e o tipo de dado de cada um
  var STANDARD = {
    page_viewed: 'contents', contents_viewed: 'contents', items_added: 'contents', checkout_started: 'contents', order_created: 'contents',
    lead_created: 'customer_action', registration_completed: 'customer_action', appointment_scheduled: 'customer_action',
    subscription_created: 'plan_enrollment', trial_started: 'plan_enrollment'
  };
  var FEED_VARIANTS = CFG.feedVariants !== false;
  var VARIANT_EVENTS = { add_to_cart: 1, remove_from_cart: 1, view_cart: 1, begin_checkout: 1, initiate_checkout: 1,
    add_shipping_info: 1, add_payment_info: 1, purchase: 1, refund: 1 };
  var DEFAULT_EVENTS = {
    view_item: 'contents_viewed', add_to_cart: 'items_added', initiate_checkout: 'checkout_started',
    add_shipping_info: 'add_shipping_info', add_payment_info: 'add_payment_info', purchase: 'order_created'
  };

  var EVENTS = {}, src = CFG.events && typeof CFG.events === 'object' ? CFG.events : DEFAULT_EVENTS;
  for (var k in src) {
    if (!src.hasOwnProperty(k)) continue;
    var e = typeof src[k] === 'string' ? { name: src[k] } : (src[k] || {});
    if (!e.name) continue;
    var nm = String(e.name).toLowerCase(), type = STANDARD[nm];
    if (!type && !/^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$/.test(nm)) { if (w.console) console.warn('[cvt-openai] nome de evento inválido: ' + e.name); continue; }
    EVENTS[k] = {
      name: nm,
      type: type || 'custom',                       // custom = evento personalizado
      items: 'items' in e ? e.items !== false : (type ? type === 'contents' : true),
      variant: FEED_VARIANTS && !!VARIANT_EVENTS[k]
    };
  }

  /* ---------------- pixel (snippet oficial) ---------------- */
  (function (w2, d2, s, u) {
    if (w2.oaiq) return;
    var q = function () { q.q.push(arguments); };
    q.q = []; w2.oaiq = q;
    var js = d2.createElement(s); js.async = true; js.src = u;
    var f = d2.getElementsByTagName(s)[0];
    if (f && f.parentNode) f.parentNode.insertBefore(js, f); else (d2.head || d2.documentElement).appendChild(js);
  })(w, d, 'script', 'https://bzrcdn.openai.com/sdk/oaiq.min.js');
  function oaiq() { w.oaiq.apply(w, arguments); }

  /* ---------------- dados do usuário (cvt_ud) ---------------- */
  var lastUser = '';
  function userData() {
    if (!USER) return null;
    var ud = null;
    try { ud = JSON.parse(w.localStorage.getItem('cvt_ud') || w.sessionStorage.getItem('cvt_ud') || 'null'); } catch (e) {}
    if (!ud) return null;
    var h = ud.hashed || {}, r = ud.data || {}, o = {};
    if (h.email) o.email_sha256 = h.email;
    if (h.phone) o.phone_number_sha256 = h.phone;
    if (h.first_name) o.first_name_sha256 = h.first_name;
    if (h.last_name) o.last_name_sha256 = h.last_name;
    if (h.customer_id) o.external_id_sha256 = h.customer_id;
    if (r.country) o.country = String(r.country).toUpperCase();
    if (r.city) o.city = r.city;
    if (r.region) o.region = r.region;
    if (r.postal_code) o.zip_code = r.postal_code;
    return Object.keys(o).length ? o : null;
  }
  function refreshUser() {
    var u = userData(), key = JSON.stringify(u || {});
    if (!u || key === lastUser) return;
    lastUser = key;
    oaiq('init', { user: u }); // atualização: sem pixelId, com o objeto user completo
    log('dados do usuário atualizados', Object.keys(u));
  }

  /* ---------------- itens ---------------- */
  function num(v) {
    if (typeof v === 'number') return isFinite(v) ? v : 0;
    if (typeof v !== 'string') return 0;
    var s = v.trim(); if (/,\d{1,2}$/.test(s)) s = s.replace(/\./g, '').replace(',', '.');
    var n = parseFloat(s.replace(/[^\d.-]/g, '')); return isFinite(n) ? n : 0;
  }
  function cents(v) { return Math.round(num(v) * 100); }
  function str(v) { return v == null || v === '' || v === 0 || v === '0' ? null : String(v); }
  // Convertr — PDP/carrinho: item_id = pai, variantion[0].variant_id = variação; checkout/compra: product_id = pai, variation_id = variação
  function parentId(i) { return str(i.product_id) || str(i.item_id) || str(i.id); }
  function variantId(i) {
    var v = (Array.isArray(i.variantion) && i.variantion[0] && i.variantion[0].variant_id) || i.variation_id || i.variant_id;
    return str(v);
  }
  function itemsOf(p) { return [].slice.call((p && (p.items || (p.eventModel && p.eventModel.items) || (p.ecommerce && p.ecommerce.items))) || []); }
  function contentsOf(items, useVariant, cur) {
    var out = [];
    items.forEach(function (i) {
      var id = useVariant ? (variantId(i) || parentId(i)) : parentId(i);
      if (!id) return;
      var q = parseInt(i.quantity, 10) || 1, c = { id: id, content_type: 'product', quantity: q };
      var name = i.item_name || i.name; if (name) c.name = String(name);
      var price = i.price != null ? i.price : i.item_price;
      if (price != null) { c.amount = cents(price); c.currency = cur; }
      out.push(c);
    });
    return out;
  }

  /* ---------------- envio ---------------- */
  function txSent(tx) { try { return JSON.parse(w.localStorage.getItem(TX_KEY) || '[]').indexOf(tx) > -1; } catch (e) { return false; } }
  function markTx(tx) { try { var l = JSON.parse(w.localStorage.getItem(TX_KEY) || '[]'); l.push(tx); w.localStorage.setItem(TX_KEY, JSON.stringify(l.slice(-50))); } catch (e) {} }

  function handle(storeEvent, p) {
    var cfg = EVENTS[storeEvent]; if (!cfg) return;
    p = p || {};
    var em = p.eventModel && typeof p.eventModel === 'object' ? p.eventModel : {};
    var tx = '';
    if (storeEvent === 'purchase' || cfg.name === 'order_created') {
      tx = str(p.transaction_id || em.transaction_id) || '';
      if (tx && txSent(tx)) { log('order_created', tx, 'já enviado — ignorado'); return; }
    }
    var cur = String(p.currency || em.currency || CURRENCY).toUpperCase();
    var data = { type: cfg.type };
    var value = p.value != null ? p.value : em.value;

    if (cfg.type === 'contents' || (cfg.type === 'custom' && cfg.items)) {
      var items = cfg.items ? itemsOf(p) : [];
      var contents = items.length ? contentsOf(items, cfg.variant, cur) : [];
      if (contents.length) {
        data.contents = contents;
        if (value == null) value = contents.reduce(function (s, c) { return s + (c.amount || 0) * c.quantity; }, 0) / 100;
      }
    }
    if (value != null && num(value) > 0) { data.amount = cents(value); data.currency = cur; }

    var opts = {};
    if (cfg.type === 'custom') opts.custom_event_name = cfg.name;
    var eid = tx ? 'order_' + tx : str(p.event_id || em.event_id || p.eventId || em.eventId);
    if (eid) opts.event_id = eid;

    refreshUser();
    var evName = cfg.type === 'custom' ? 'custom' : cfg.name;
    oaiq('measure', evName, data, opts);
    log('measure', evName, data, opts);
    if (tx) markTx(tx);
  }

  /* ---------------- escuta do dataLayer ---------------- */
  // gtag('event') é a fonte principal; dataLayer.push({event}) configurado é reserva se o mesmo
  // evento não vier pelo gtag em até 2 s (antes ou depois)
  function isArgs(e) { return e && typeof e === 'object' && typeof e.length === 'number' && typeof e[0] === 'string'; }
  var lastGtag = {}, FB_DELAY = 800, FB_WINDOW = 2000;
  function objPayload(e) {
    var p = {}, x;
    if (e.ecommerce && typeof e.ecommerce === 'object') for (x in e.ecommerce) if (e.ecommerce.hasOwnProperty(x)) p[x] = e.ecommerce[x];
    for (x in e) if (e.hasOwnProperty(x) && x !== 'event' && x !== 'ecommerce' && x.indexOf('gtm.') !== 0) p[x] = e[x];
    return p;
  }
  function onEntry(e, backlogGtag) {
    try {
      if (isArgs(e)) {
        if (e[0] !== 'event' || typeof e[1] !== 'string') return;
        var p = e[2] && typeof e[2] === 'object' ? e[2] : {};
        if (p.send_to) return; // direcionado a outra ferramenta
        lastGtag[e[1]] = Date.now();
        handle(e[1], p);
        return;
      }
      if (!FALLBACK || !e || typeof e !== 'object' || typeof e.event !== 'string' || !EVENTS[e.event]) return;
      var name = e.event, t = Date.now(), payload = objPayload(e);
      if (backlogGtag) { if (!backlogGtag[name]) handle(name, payload); return; }
      setTimeout(function () {
        var g = lastGtag[name];
        if (g && Math.abs(g - t) < FB_WINDOW) return;
        log(name, '— só no dataLayer (reserva)');
        handle(name, payload);
      }, FB_DELAY);
    } catch (err) { log('erro', err); }
  }

  var u0 = userData(); lastUser = JSON.stringify(u0 || {});
  var initOpts = { pixelId: PIXEL }; if (u0) initOpts.user = u0;
  oaiq('init', initOpts);
  log('init', PIXEL, '| usuário:', u0 ? Object.keys(u0) : '—', '| eventos:', Object.keys(EVENTS).map(function (x) { return x + '→' + EVENTS[x].name + (EVENTS[x].type === 'custom' ? ' (custom)' : ''); }));
  if (CFG.pageView !== false) { oaiq('measure', 'page_viewed', { type: 'contents' }); log('measure page_viewed'); }

  var dl = w[DL_NAME] = w[DL_NAME] || [];
  var bg = {};
  for (var i0 = 0; i0 < dl.length; i0++) { var x0 = dl[i0]; if (isArgs(x0) && x0[0] === 'event' && typeof x0[1] === 'string' && !(x0[2] && x0[2].send_to)) bg[x0[1]] = 1; }
  for (var i = 0; i < dl.length; i++) onEntry(dl[i], bg);
  var orig = dl.push;
  dl.push = function () {
    for (var j = 0; j < arguments.length; j++) onEntry(arguments[j]);
    return orig.apply(dl, arguments);
  };

  // dados do usuário: quando o cvt_ud mudar
  function hookUD() { if (w.cvtUserData && w.cvtUserData.onChange) { w.cvtUserData.onChange(refreshUser); return true; } return false; }
  if (USER && !hookUD()) { var tt = 0, iv = setInterval(function () { if (hookUD() || ++tt > 20) clearInterval(iv); }, 500); }

  /* ---------------- cliques (clicks) ---------------- */
  // clicks: [{ selector: 'a.btn-wpp', event: 'whatsapp_pedido', product: true, params: {...} }]
  // Cada clique vira um evento da loja com esse nome, tratado como os demais (configure-o em events).
  (function () {
    var CL = CFG.clicks || []; if (!CL.length || !d) return;
    var PDP = CFG.productPath ? new RegExp(CFG.productPath) : /\/p\/?$/;
    function pdpPayload() {
      if (!PDP.test(w.location.pathname)) return {};
      for (var n = dl.length - 1; n >= 0; n--) {
        var e = dl[n];
        if (isArgs(e) && e[0] === 'event' && e[1] === 'view_item' && e[2] && !e[2].send_to) {
          var p = e[2]; return { currency: p.currency, value: p.value, items: itemsOf(p) };
        }
      }
      return {};
    }
    d.addEventListener('click', function (ev) {
      CL.forEach(function (c) {
        var t = ev.target;
        while (t && t !== d) {
          var ok = false; try { ok = !!(t.matches && c.selector && t.matches(c.selector)); } catch (er) {}
          if (ok) {
            var p = c.product ? pdpPayload() : {};
            if (c.params) for (var kk in c.params) if (c.params.hasOwnProperty(kk)) p[kk] = c.params[kk];
            log('clique', c.event, p);
            try { handle(c.event, p); } catch (er2) { log('erro', er2); }
            break;
          }
          t = t.parentElement;
        }
      });
    }, true);
  })();

  w.cvtOpenAI = { version: '1.0.0', send: handle, events: EVENTS, refreshUser: refreshUser };
})(typeof window !== 'undefined' ? window : null, typeof document !== 'undefined' ? document : null);
