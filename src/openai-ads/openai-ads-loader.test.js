const { JSDOM } = require('jsdom');
const fs = require('fs');
const assert = require('assert');
const file = process.argv[2] || __dirname + '/openai-ads-loader.js';
const code = fs.readFileSync(file, 'utf8');
const J = x => JSON.stringify(x);
const tick = ms => new Promise(r => setTimeout(r, ms || 5));

function boot(cfg, before, url) {
  const dom = new JSDOM('<!doctype html><head><script></script></head><body><a class="btn-wpp"><span id="wppT">WhatsApp</span></a></body>', { url: url || 'https://loja.com.br/', runScripts: 'outside-only' });
  const w = dom.window;
  w.dataLayer = [];
  w.gtag = function () { w.dataLayer.push(arguments); };
  w.calls = [];
  w.oaiq = function () { w.calls.push([].slice.call(arguments)); }; // simula o SDK já carregado
  if (before) before(w);
  if (cfg) w.cvtOpenAIConfig = cfg;
  w.eval(code);
  return w;
}
const measures = w => w.calls.filter(c => c[0] === 'measure' && c[1] !== 'page_viewed');
const last = w => measures(w).slice(-1)[0];

const pdpItem = { item_id: 712277, item_name: 'Tênis', price: 359.9, quantity: 1, variantion: [{ variant_id: 9001 }] };
const ckItems = [{ item_id: 55, product_id: 712277, variation_id: 9001, item_name: 'Tênis', price: '359,90', quantity: 2 }];

(async () => {
  /* 1. sem pixel não inicia */
  let w = boot({});
  assert.strictEqual(w.calls.length, 0);

  /* 2. init + page_viewed + mapeamento padrão */
  w = boot({ pixelId: 'px_123abc' });
  assert.strictEqual(J(w.calls[0]), J(['init', { pixelId: 'px_123abc' }]));
  assert.strictEqual(J(w.calls[1]), J(['measure', 'page_viewed', { type: 'contents' }]));
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  let m = last(w);
  assert.strictEqual(m[1], 'contents_viewed');
  assert.strictEqual(J(m[2]), J({ type: 'contents', contents: [{ id: '712277', content_type: 'product', quantity: 1, name: 'Tênis', amount: 35990, currency: 'BRL' }], amount: 35990, currency: 'BRL' }));

  /* 3. carrinho com ID da variação; cópia no dataLayer não duplica */
  w.gtag('event', 'add_to_cart', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  w.dataLayer.push({ event: 'add_to_cart', ecommerce: { items: [pdpItem] } });
  await tick(1000);
  assert.strictEqual(measures(w).filter(c => c[1] === 'items_added').length, 1);
  assert.strictEqual(last(w)[2].contents[0].id, '9001');

  /* 4. compra: order_created uma vez, event_id do pedido, valor em centavos */
  const pur = { transaction_id: 'SV-9', currency: 'BRL', value: 719.8, items: ckItems };
  w.gtag('event', 'purchase', pur);
  m = last(w);
  assert.strictEqual(m[1], 'order_created'); assert.strictEqual(m[2].amount, 71980);
  assert.strictEqual(J(m[3]), J({ event_id: 'order_SV-9' }));
  assert.strictEqual(m[2].contents[0].id, '9001'); assert.strictEqual(m[2].contents[0].quantity, 2); assert.strictEqual(m[2].contents[0].amount, 35990);
  w = boot({ pixelId: 'px_123abc' }, w => w.localStorage.setItem('cvt_oai_tx', J(['SV-9'])));
  w.gtag('event', 'purchase', pur);
  assert.strictEqual(measures(w).length, 0, 'F5 não reenvia');

  /* 5. personalizados: nome fora da lista vira custom com custom_event_name */
  w = boot({ pixelId: 'px_123abc', events: { add_shipping_info: 'add_shipping_info', sign_up: 'registration_completed', login: { name: 'Login_Cliente', items: false } } });
  w.gtag('event', 'add_shipping_info', { currency: 'BRL', value: 719.8, items: ckItems });
  m = last(w);
  assert.strictEqual(m[1], 'custom'); assert.strictEqual(m[2].type, 'custom'); assert.strictEqual(m[3].custom_event_name, 'add_shipping_info');
  assert.ok(m[2].contents.length === 1);
  w.gtag('event', 'sign_up', { method: 'Default' });
  m = last(w); assert.strictEqual(J([m[1], m[2]]), J(['registration_completed', { type: 'customer_action' }]));
  w.gtag('event', 'login', {});
  m = last(w); assert.strictEqual(m[3].custom_event_name, 'login_cliente'); assert.strictEqual(m[2].contents, undefined);

  /* 6. reserva: evento só no dataLayer (add_payment_info) */
  w = boot({ pixelId: 'px_123abc' });
  w.dataLayer.push({ event: 'add_payment_info', currency: 'BRL', value: 735.4, items: ckItems });
  await tick(1000);
  m = last(w); assert.strictEqual(m[3].custom_event_name, 'add_payment_info'); assert.strictEqual(m[2].amount, 73540);

  /* 7. dados do usuário do cvt_ud (hash + texto), com atualização */
  w = boot({ pixelId: 'px_123abc' }, w => w.localStorage.setItem('cvt_ud', J({ data: { country: 'br', city: 'Curitiba', region: 'PR', postal_code: '80000000' }, hashed: { email: 'h_em', phone: 'h_ph', customer_id: 'h_id' } })));
  assert.strictEqual(J(w.calls[0]), J(['init', { pixelId: 'px_123abc', user: { email_sha256: 'h_em', phone_number_sha256: 'h_ph', external_id_sha256: 'h_id', country: 'BR', city: 'Curitiba', region: 'PR', zip_code: '80000000' } }]));
  w.localStorage.setItem('cvt_ud', J({ data: {}, hashed: { email: 'novo' } }));
  w.gtag('event', 'view_item', { items: [pdpItem] });
  const ups = w.calls.filter(c => c[0] === 'init' && !c[1].pixelId);
  assert.strictEqual(J(ups), J([['init', { user: { email_sha256: 'novo' } }]]), 'atualiza sem pixelId');

  /* 8. feedVariants: false -> ID do produto pai */
  w = boot({ pixelId: 'px_123abc', feedVariants: false });
  w.gtag('event', 'purchase', { transaction_id: 'X1', value: 10, items: ckItems });
  assert.strictEqual(last(w)[2].contents[0].id, '712277');

  /* 9. cliques com produto da PDP */
  w = boot({ pixelId: 'px_123abc', events: { whatsapp: 'clique_whatsapp' }, clicks: [{ selector: 'a.btn-wpp', event: 'whatsapp', product: true }] }, null, 'https://loja.com.br/tenis/p');
  w.gtag('event', 'view_item', { currency: 'BRL', value: 359.9, items: [pdpItem] });
  w.document.getElementById('wppT').dispatchEvent(new w.MouseEvent('click', { bubbles: true }));
  m = last(w);
  assert.strictEqual(m[1], 'custom'); assert.strictEqual(m[3].custom_event_name, 'clique_whatsapp'); assert.strictEqual(m[2].amount, 35990);
  assert.strictEqual(m[2].contents[0].id, '712277');

  /* 10. eventos de outros loaders (send_to) são ignorados; pageView: false */
  w = boot({ pixelId: 'px_123abc', pageView: false });
  assert.ok(!w.calls.some(c => c[1] === 'page_viewed'));
  w.gtag('event', 'view_item', { send_to: 'G-X', items: [pdpItem] });
  assert.strictEqual(measures(w).length, 0);

  console.log('ALL TESTS PASSED:', file.split('/').pop());
  process.exit(0);
})().catch(e => { console.error('FAIL', e.message); process.exit(1); });
