# openai-ads-loader

Envia os eventos da loja para o **Pixel do OpenAI Ads** (anúncios do ChatGPT, SDK `oaiq`), sem tags nem acionadores no GTM. Substitui as tags "OpenAI Ads - …" do GTM (`init`, `page_viewed`, `contents_viewed`, `items_added`, `checkout_started`, `order_created`, `custom_add_shipping_info`, `custom_add_payment_info`).

## Instalação

Tag HTML personalizado no GTM, acionador **Initialization - All Pages**:

```html
<script>
  window.cvtOpenAIConfig = {
    pixelId: 'SEU_PIXEL_ID'
  };
</script>
<script src="https://allen-conv.github.io/repositorio/openai-ads-loader.min.js" async></script>
```

Sem `events`, usa o mapeamento padrão:

| Evento da loja | OpenAI | Tipo |
|---|---|---|
| (carregamento) | `page_viewed` | padrão |
| `view_item` | `contents_viewed` | padrão |
| `add_to_cart` | `items_added` | padrão |
| `initiate_checkout` | `checkout_started` | padrão |
| `add_shipping_info` | `add_shipping_info` | personalizado |
| `add_payment_info` | `add_payment_info` | personalizado (vale a reserva do dataLayer) |
| `purchase` | `order_created` | padrão |

Eventos padrão da OpenAI: `page_viewed`, `contents_viewed`, `items_added`, `checkout_started`, `order_created`, `lead_created`, `registration_completed`, `appointment_scheduled`, `subscription_created`, `trial_started`. Qualquer outro nome vira evento **personalizado** (`custom`, com `custom_event_name`). Só os padrão podem ser meta de otimização das campanhas.

## O que ele faz

- Lê os eventos do **gtag** da plataforma e ignora a cópia do dataLayer. Evento configurado que chega **só** pelo dataLayer (ex.: `add_payment_info` em alguns checkouts) é enviado como reserva.
- Formato da OpenAI: `type` (`contents`, `customer_action`, `plan_enrollment` ou `custom`), `amount` **em centavos** (inteiro) e `currency`. Itens em `contents` com `id`, `name`, `content_type: 'product'`, `quantity` e `amount`.
- ID do produto conforme o catálogo (`feedVariants`): com variações, carrinho/checkout/compra levam a variação; página de produto leva o produto pai. Sem variações (`feedVariants: false`), sempre o pai.
- `order_created` uma vez por pedido (F5 não reenvia), com `event_id: 'order_<pedido>'` para deduplicar com a API de Conversões, se um dia for usada.
- Dados do usuário do **cvt-user-data**: `email_sha256`, `phone_number_sha256`, `first_name_sha256`, `last_name_sha256`, `external_id_sha256` (hash SHA-256) e `country`, `city`, `region`, `zip_code` (texto). Quando os dados mudam, atualiza com `oaiq('init', { user })`.
- `clicks`: cliques em botões viram eventos, como nos outros loaders.

## Opções (`window.cvtOpenAIConfig`)

| Opção | Padrão | Para que serve |
|---|---|---|
| `pixelId` | obrigatório | ID do pixel no OpenAI Ads |
| `events` | tabela acima | Evento da loja → nome na OpenAI. Objeto: `{ name, items: true/false }` |
| `pageView` | `true` | Envia `page_viewed` ao carregar |
| `feedVariants` | `true` | Catálogo com um item por variação? |
| `userData` | `true` | Dados do usuário do cvt-user-data |
| `dataLayerFallback` | `true` | Reserva pelo dataLayer |
| `clicks` | `[]` | Eventos por clique (`{ selector, event, product }`) |
| `debug` | `false` | Log `[cvt-openai]` no console |

## Testar

Com `debug: true`, navegue (produto → carrinho → checkout) e veja no console `[cvt-openai] measure …`. Na aba Network, filtre por `openai.com`. No OpenAI Ads Manager, os eventos aparecem na fonte de dados do pixel.

## Cuidados

- Pause as tags "OpenAI Ads - …" do GTM antes de ativar, senão conta em dobro.
- Não sabemos a normalização de telefone que a OpenAI espera antes do hash. O loader usa o mesmo hash do Meta (dígitos com DDI 55, sem `+`). Se a correspondência de telefone vier baixa, revisar.
- Consentimento: o loader não bloqueia por consentimento. Se a loja exigir, carregue a tag só após o aceite.
