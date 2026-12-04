const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const file = process.argv[2] || __dirname + '/tiktok-ads-loader.js';
const code = fs.readFileSync(file, 'utf8');
const J = x => JSON.stringify(x);
const tick = ms => new Promise(r => setTimeout(r, ms || 5));
const PX = 'CABCDEFGHIJ1234567890';

function boot(cfg, before, url) {
  const dom = new JSDOM('<!doctype html><head><script></script></head><body><a class="btn-wpp"><span id="wppT">WhatsApp</span></a></body>', { url: url || 'https://loja.com.br/', runScripts: 'outside-only' });
  const w = dom.window;
  w.dataLayer = [];
  w.gtag = function () { w.dataLayer.push(arguments); };
  if (before) before(w);
  if (cfg) w.cvtTiktokConfig = cfg;
  w.eval(code);
  return w;
}
// com o snippet oficial, as chamadas da instância ficam na fila ttq._i[PIXEL]
const q = (w, px) => [].slice.call((w.ttq && w.ttq._i && w.ttq._i[px || PX]) || []).map(a => [].slice.call(a));
const tracks = (w, px) => q(w, px).filter(c => c[0] === 'track');
const last = w => tracks(w).slice(-1)[0];
const pdpItem = { item_id: 712277, item_name: 'Tênis', price: 359.9, quantity: 1, item_category: 'Calçados', variantion: [{ variant_id: 9001 }] };
const ckItems = [{ item_id: 55, product_id: 712277, variation_id: 9001, item_name: 'Tênis', price: '359,90', quantity: 2 }];

(async () => {
  /* 1. sem pixel não inicia */
  let w = boot({ pixelId: '123' });
  assert.ok(!w.ttq);

  /* 2. load + script + page + ViewContent com produto pai */
  w = boot({ pixelId: PX.toLowerCase() });
  assert.ok([...w.document.scripts].some(s => s.src.indexOf('analytics.tiktok.com/i18n/pixel/events.js?sdkid=' + PX) > -1), 'carrega o pixel');
  assert.strictEqual(J(q(w)[0]), J(['page']));
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  let t = last(w);
  assert.strictEqual(t[1], 'ViewContent');
  assert.strictEqual(J(t[2]), J({ currency: 'BRL', contents: [{ content_id: '712277', content_type: 'product', quantity: 1, content_name: 'Tênis', price: 359.9, content_category: 'Calçados' }], content_type: 'product', value: 359.9 }));

  /* 3. AddToCart com a variação; cópia no dataLayer não duplica */
  w.gtag('event', 'add_to_cart', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  w.dataLayer.push({ event: 'add_to_cart', items: [pdpItem] });
  await tick(1000);
  assert.strictEqual(tracks(w).filter(c => c[1] === 'AddToCart').length, 1);
  assert.strictEqual(last(w)[2].contents[0].content_id, '9001');

  /* 4. Purchase uma vez, com event_id e order_id */
  const pur = { transaction_id: 'SV-9', currency: 'BRL', value: 719.8, items: ckItems };
  w.gtag('event', 'purchase', pur);
  t = last(w);
  assert.strictEqual(t[1], 'Purchase'); assert.strictEqual(t[2].value, 719.8); assert.strictEqual(t[2].order_id, 'SV-9');
  assert.strictEqual(J(t[3]), J({ event_id: 'order_SV-9' }));
  assert.strictEqual(t[2].contents[0].content_id, '9001'); assert.strictEqual(t[2].contents[0].quantity, 2); assert.strictEqual(t[2].contents[0].price, 359.9);
  w = boot({ pixelId: PX }, w => w.localStorage.setItem('cvt_ttk_tx', J(['SV-9'])));
  w.gtag('event', 'purchase', pur);
  assert.strictEqual(tracks(w).length, 0, 'F5 não reenvia');

  /* 5. CompleteRegistration sem itens; Search com query; reserva add_payment_info */
  w = boot({ pixelId: PX });
  w.gtag('event', 'sign_up', { method: 'Default' });
  assert.strictEqual(J(last(w).slice(1)), J(['CompleteRegistration', { currency: 'BRL' }]));
  w.gtag('event', 'search', { search_term: 'jaqueta' });
  assert.strictEqual(last(w)[2].query, 'jaqueta');
  w.dataLayer.push({ event: 'add_payment_info', currency: 'BRL', value: 735.4, items: ckItems });
  await tick(1000);
  assert.strictEqual(last(w)[1], 'AddPaymentInfo'); assert.strictEqual(last(w)[2].value, 735.4);

  /* 6. identify: e-mail, telefone E.164 e ID (hash); atualização */
  w = boot({ pixelId: PX }, w => w.localStorage.setItem('cvt_ud', J({ hashed: { email: 'h_em', phone: 'h_ph', phone_e164: 'h_e164', customer_id: 'h_id' } })));
  assert.strictEqual(J(q(w)[0]), J(['identify', { email: 'h_em', phone_number: 'h_e164', external_id: 'h_id' }]));
  w.localStorage.setItem('cvt_ud', J({ hashed: { email: 'novo' } }));
  w.gtag('event', 'view_item', { items: [pdpItem] });
  assert.strictEqual(J(q(w).filter(c => c[0] === 'identify').slice(-1)[0]), J(['identify', { email: 'novo' }]));

  /* 7. só o pixel configurado: outro pixel do TikTok na página não recebe */
  w = boot({ pixelId: PX }, w => {
    w.eval("!function(w,d,t){w.TiktokAnalyticsObject=t;var ttq=w[t]=w[t]||[];ttq.methods=['page','track','identify'];ttq.setAndDefer=function(t,e){t[e]=function(){t.push([e].concat([].slice.call(arguments)))}};for(var i=0;i<ttq.methods.length;i++)ttq.setAndDefer(ttq,ttq.methods[i]);ttq.instance=function(t){for(var e=ttq._i[t]||[],n=0;n<ttq.methods.length;n++)ttq.setAndDefer(e,ttq.methods[n]);return e};ttq.load=function(e){ttq._i=ttq._i||{};ttq._i[e]=[]};ttq.load('COUTROPIXEL1234567890')}(window,document,'ttq');");
  });
  w.gtag('event', 'add_to_cart', { value: 1, items: [pdpItem] });
  assert.strictEqual(tracks(w).length, 1);
  assert.strictEqual(tracks(w, 'COUTROPIXEL1234567890').length, 0, 'não vai para o outro pixel');

  /* 8. feedVariants: false; cliques; send_to ignorado; page: false */
  w = boot({ pixelId: PX, feedVariants: false });
  w.gtag('event', 'purchase', { transaction_id: 'X1', value: 10, items: ckItems });
  assert.strictEqual(last(w)[2].contents[0].content_id, '712277');
  w = boot({ pixelId: PX, page: false, events: { whatsapp: 'Contact' }, clicks: [{ selector: 'a.btn-wpp', event: 'whatsapp', product: true }] }, null, 'https://loja.com.br/tenis/p');
  assert.ok(!q(w).some(c => c[0] === 'page'));
  w.gtag('event', 'view_item', { send_to: 'G-X', items: [pdpItem] });
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  assert.strictEqual(tracks(w).length, 0);
  w.document.getElementById('wppT').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  t = last(w);
  assert.strictEqual(t[1], 'Contact'); assert.strictEqual(t[2].value, 359.9); assert.strictEqual(t[2].contents, undefined, 'Contact sem itens por padrão');

  console.log('ALL TESTS PASSED:', file.split('/').pop());
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
