# tiktok-ads-loader

Envia os eventos da loja para o **Pixel do TikTok** (`ttq`), sem tags nem acionadores no GTM.

## Instalação

Tag HTML personalizado no GTM, acionador **Initialization - All Pages**:

```html
<script>
  window.cvtTiktokConfig = {
    pixelId: 'CXXXXXXXXXXXXXXXXXXX'
  };
</script>
<script src="https://allen-conv.github.io/repositorio/tiktok-ads-loader.min.js" async></script>
```

Sem `events`, usa o mapeamento padrão:

| Evento da loja | TikTok |
|---|---|
| (carregamento) | `page` |
| `view_item` | `ViewContent` |
| `add_to_cart` | `AddToCart` |
| `add_to_wishlist` | `AddToWishlist` |
| `initiate_checkout` | `InitiateCheckout` |
| `add_payment_info` | `AddPaymentInfo` (vale a reserva do dataLayer) |
| `purchase` | `Purchase` |
| `sign_up` | `CompleteRegistration` |
| `search` | `Search` (com `query`) |

Nomes atuais do TikTok: `Purchase` substitui `CompletePayment`, e `Lead` substitui `SubmitForm` (os antigos ainda funcionam). Qualquer nome fora da lista padrão vira **evento personalizado**: aparece nos relatórios e públicos, mas não otimiza campanhas. Para newsletter, use `Lead` (ex.: `visitorContactInfo: { name: 'Lead', items: false }`, confirmando o nome do evento na loja).

## O que ele faz

- Lê os eventos do **gtag** da plataforma e ignora a cópia do dataLayer. Evento configurado que chega **só** pelo dataLayer é enviado como reserva.
- `contents` no formato do TikTok: `content_id`, `content_type: 'product'`, `content_name`, `content_category`, `quantity`, `price`, `brand`. No topo: `value`, `currency`, `content_type`.
- `content_id` conforme o catálogo (`feedVariants`): com variações, carrinho/checkout/compra levam a variação e a página de produto leva o produto pai. Sem variações (`feedVariants: false`), sempre o pai.
- Envio **só para o pixel configurado** (`ttq.instance(pixelId)`), mesmo que a página tenha outro pixel do TikTok (ex.: o do app `tiktok` da plataforma).
- `Purchase` uma vez por pedido (F5 não reenvia), com `order_id` e `event_id: 'order_<pedido>'` para deduplicar com a Events API.
- `identify` com o e-mail, o telefone em E.164 (`+55…`) e o ID do cliente do **cvt-user-data**, já em SHA-256. Atualiza quando os dados mudam.
- `clicks`: cliques em botões viram eventos, como nos outros loaders.

## Opções (`window.cvtTiktokConfig`)

| Opção | Padrão | Para que serve |
|---|---|---|
| `pixelId` | obrigatório | ID do pixel (começa com C) |
| `events` | tabela acima | Evento da loja → evento do TikTok. Objeto: `{ name, items: true/false }` |
| `page` | `true` | `ttq.page()` ao carregar |
| `feedVariants` | `true` | Catálogo com um item por variação? |
| `identify` | `true` | E-mail, telefone e ID do cliente do cvt-user-data |
| `dataLayerFallback` | `true` | Reserva pelo dataLayer |
| `clicks` | `[]` | Eventos por clique (`{ selector, event, product, params }`) |
| `debug` | `false` | Log `[cvt-tiktok]` no console |

## Testar

Com a extensão **TikTok Pixel Helper**, navegue produto → carrinho → checkout. Cada evento aparece uma vez, com `content_id`. No Gerenciador de Eventos do TikTok, use "Testar eventos". Com `debug: true`, o console mostra `[cvt-tiktok] track …`.

## Cuidados

- **App `tiktok` da Convertr:** se ele já envia eventos para o **mesmo pixel**, desative um dos dois, senão conta em dobro. Com pixels diferentes, não há conflito.
- Pause as tags do TikTok no GTM antes de ativar.
- Se a loja usa a Events API com o mesmo pixel, a compra deduplica pelo `event_id` só se o servidor usar o mesmo valor (`order_<pedido>`).
- O loader não bloqueia por consentimento. Se a loja exigir, dispare a tag só após o aceite.
