const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const file = process.argv[2] || __dirname + '/pinterest-ads-loader.js';
const code = fs.readFileSync(file, 'utf8');
const J = x => JSON.stringify(x);
const tick = ms => new Promise(r => setTimeout(r, ms || 5));

function boot(cfg, before, url) {
  const dom = new JSDOM('<!doctype html><head><script></script></head><body><a class="btn-wpp"><span id="wppT">WhatsApp</span></a></body>', { url: url || 'https://loja.com.br/', runScripts: 'outside-only' });
  const w = dom.window;
  w.dataLayer = [];
  w.gtag = function () { w.dataLayer.push(arguments); };
  w.calls = [];
  w.pintrk = function () { w.calls.push([].slice.call(arguments)); }; // simula a tag já carregada
  if (before) before(w);
  if (cfg) w.cvtPinterestConfig = cfg;
  w.eval(code);
  return w;
}
const tracks = w => w.calls.filter(c => c[0] === 'track');
const last = w => tracks(w).slice(-1)[0];
const pdpItem = { item_id: 712277, item_name: 'Tênis', price: 359.9, quantity: 1, item_category: 'Calçados', variantion: [{ variant_id: 9001 }] };
const ckItems = [{ item_id: 55, product_id: 712277, variation_id: 9001, item_name: 'Tênis', price: '359,90', quantity: 2, item_variant: '40' }];

(async () => {
  /* 1. sem tag não inicia */
  let w = boot({ tagId: 'abc' });
  assert.strictEqual(w.calls.length, 0);

  /* 2. load + page + pagevisit com produto pai */
  w = boot({ tagId: '2612345678901' });
  assert.strictEqual(J(w.calls.slice(0, 2)), J([['load', '2612345678901', {}], ['page']]));
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  let t = last(w);
  assert.strictEqual(t[1], 'pagevisit');
  assert.strictEqual(J(t[2]), J({ currency: 'BRL', line_items: [{ product_id: '712277', product_quantity: 1, product_name: 'Tênis', product_price: 359.9, product_category: 'Calçados', product_variant_id: '9001' }], order_quantity: 1, value: 359.9 }));

  /* 3. addtocart com a variação; cópia no dataLayer não duplica */
  w.gtag('event', 'add_to_cart', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  w.dataLayer.push({ event: 'add_to_cart', items: [pdpItem] });
  await tick(1000);
  assert.strictEqual(tracks(w).filter(c => c[1] === 'addtocart').length, 1);
  assert.strictEqual(last(w)[2].line_items[0].product_id, '9001');

  /* 4. compra: checkout uma vez, order_id e event_id */
  const pur = { transaction_id: 'SV-9', currency: 'BRL', value: 719.8, items: ckItems };
  w.gtag('event', 'purchase', pur);
  t = last(w);
  assert.strictEqual(t[1], 'checkout'); assert.strictEqual(t[2].order_id, 'SV-9'); assert.strictEqual(t[2].event_id, 'order_SV-9');
  assert.strictEqual(t[2].value, 719.8); assert.strictEqual(t[2].order_quantity, 2);
  assert.strictEqual(t[2].line_items[0].product_id, '9001'); assert.strictEqual(t[2].line_items[0].product_price, 359.9); assert.strictEqual(t[2].line_items[0].product_variant, '40');
  w = boot({ tagId: '2612345678901' }, w => w.localStorage.setItem('cvt_pin_tx', J(['SV-9'])));
  w.gtag('event', 'purchase', pur);
  assert.strictEqual(tracks(w).length, 0, 'F5 não reenvia');

  /* 5. signup sem itens; search com search_query; reserva add_payment_info só no dataLayer */
  w = boot({ tagId: '2612345678901' });
  w.gtag('event', 'sign_up', { method: 'Default' });
  assert.strictEqual(J(last(w).slice(1)), J(['signup', { currency: 'BRL' }]));
  w.gtag('event', 'search', { search_term: 'jaqueta' });
  assert.strictEqual(last(w)[2].search_query, 'jaqueta');
  w.dataLayer.push({ event: 'add_payment_info', currency: 'BRL', value: 735.4, items: ckItems });
  await tick(1000);
  assert.strictEqual(last(w)[1], 'AddPaymentInfo'); assert.strictEqual(last(w)[2].value, 735.4);

  /* 6. Enhanced Match: e-mail e ID do cliente no load, atualização com set */
  w = boot({ tagId: '2612345678901' }, w => w.localStorage.setItem('cvt_ud', J({ hashed: { email: 'h_em', customer_id: 'h_id', phone: 'x' } })));
  assert.strictEqual(J(w.calls[0]), J(['load', '2612345678901', { em: 'h_em', external_id: 'h_id' }]));
  w.localStorage.setItem('cvt_ud', J({ hashed: { email: 'novo' } }));
  w.gtag('event', 'view_item', { items: [pdpItem] });
  assert.strictEqual(J(w.calls.filter(c => c[0] === 'set')), J([['set', { em: 'novo' }]]));

  /* 7. feedVariants: false -> produto pai, sem product_variant_id */
  w = boot({ tagId: '2612345678901', feedVariants: false });
  w.gtag('event', 'purchase', { transaction_id: 'X1', value: 10, items: ckItems });
  assert.strictEqual(last(w)[2].line_items[0].product_id, '712277'); assert.strictEqual(last(w)[2].line_items[0].product_variant_id, undefined);

  /* 8. cliques com produto da PDP; eventos com send_to ignorados; page: false */
  w = boot({ tagId: '2612345678901', page: false, events: { whatsapp: 'lead' }, clicks: [{ selector: 'a.btn-wpp', event: 'whatsapp', product: true, params: { lead_type: 'whatsapp' } }] }, null, 'https://loja.com.br/tenis/p');
  assert.ok(!w.calls.some(c => c[0] === 'page'));
  w.gtag('event', 'view_item', { send_to: 'G-X', items: [pdpItem] });
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] }); // não configurado aqui
  assert.strictEqual(tracks(w).length, 0);
  w.document.getElementById('wppT').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  t = last(w);
  assert.strictEqual(t[1], 'lead'); assert.strictEqual(t[2].lead_type, 'whatsapp'); assert.strictEqual(t[2].value, 359.9);
  assert.strictEqual(t[2].line_items, undefined, 'lead sem itens por padrão');

  console.log('ALL TESTS PASSED:', file.split('/').pop());
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
