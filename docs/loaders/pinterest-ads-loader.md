# pinterest-ads-loader

Envia os eventos da loja para a **Tag do Pinterest** (`pintrk`), sem tags nem acionadores no GTM.

## Instalação

Tag HTML personalizado no GTM, acionador **Initialization - All Pages**:

```html
<script>
  window.cvtPinterestConfig = {
    tagId: '2612345678901'
  };
</script>
<script src="https://allen-conv.github.io/repositorio/pinterest-ads-loader.min.js" async></script>
```

Sem `events`, usa o mapeamento padrão:

| Evento da loja | Pinterest |
|---|---|
| (carregamento) | `pintrk('page')` |
| `view_item` | `pagevisit` (com o produto: exigido para o remarketing dinâmico) |
| `view_item_list` | `viewcategory` |
| `search` | `search` (com `search_query`) |
| `add_to_cart` | `addtocart` |
| `initiate_checkout` | `InitiateCheckout` |
| `add_payment_info` | `AddPaymentInfo` (vale a reserva do dataLayer) |
| `purchase` | `checkout` |
| `sign_up` | `signup` |

Para newsletter, use `lead` (ex.: `visitorContactInfo: { name: 'lead', items: false }`, confirmando o nome do evento na loja).

## O que ele faz

- Lê os eventos do **gtag** da plataforma e ignora a cópia do dataLayer. Evento configurado que chega **só** pelo dataLayer é enviado como reserva.
- `line_items` no formato do Pinterest: `product_id`, `product_name`, `product_price`, `product_quantity`, `product_category`, `product_brand`, `product_variant_id`, `product_variant`. No topo: `value`, `currency`, `order_quantity`.
- `product_id` conforme o catálogo (`feedVariants`): com variações, carrinho/checkout/compra levam a variação e a página de produto leva o produto pai. Sem variações (`feedVariants: false`), sempre o pai.
- `checkout` uma vez por pedido (F5 não reenvia), com `order_id` e `event_id: 'order_<pedido>'` (deduplicação com a API de Conversões, se usada).
- **Enhanced Match** com o e-mail (`em`, SHA-256) e o ID do cliente (`external_id`, SHA-256) do **cvt-user-data**. Atualiza com `pintrk('set', …)` quando os dados mudam.
- `clicks`: cliques em botões viram eventos, como nos outros loaders.

## Opções (`window.cvtPinterestConfig`)

| Opção | Padrão | Para que serve |
|---|---|---|
| `tagId` | obrigatório | ID da Tag do Pinterest (só números) |
| `events` | tabela acima | Evento da loja → evento do Pinterest. Objeto: `{ name, items: true/false }` |
| `page` | `true` | `pintrk('page')` ao carregar |
| `feedVariants` | `true` | Catálogo com um item por variação? |
| `enhancedMatch` | `true` | E-mail e ID do cliente do cvt-user-data |
| `dataLayerFallback` | `true` | Reserva pelo dataLayer |
| `clicks` | `[]` | Eventos por clique (`{ selector, event, product, params }`) |
| `debug` | `false` | Log `[cvt-pin]` no console |

## Testar

Com a extensão **Pinterest Tag Helper**, navegue produto → carrinho → checkout. Cada evento aparece uma vez, com `product_id`. Com `debug: true`, o console mostra `[cvt-pin] track …`.

## Cuidados

- Pause as tags do Pinterest do GTM e o app/pixel nativo, se houver, senão conta em dobro.
- O `product_id` precisa ser igual ao ID do catálogo do Pinterest.
- O loader não bloqueia por consentimento. Se a loja exigir, dispare a tag só após o aceite.
