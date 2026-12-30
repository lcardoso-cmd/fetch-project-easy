# Cobrança do JurisMind

A configuração é exclusiva do servidor. A ausência de ASAAS_ENV mantém a seleção anterior do checkout Stripe. O Asaas permanece inativo. Configuração parcial do Asaas bloqueia o checkout em vez de emitir cobranças em outro provedor.

## Homologação

1. Confirmar a migração Drizzle 0003, os privilégios da função apply_asaas_payment e a ausência de divergências entre organização, fatura e pagamento antes de validar a chave estrangeira billing_same_org.
2. No cofre de homologação definir ASAAS_ENV=sandbox, ASAAS_SANDBOX_ORG_ID com o ID de um escritório fictício, ASAAS_SANDBOX_API_KEY e ASAAS_SANDBOX_WEBHOOK_TOKEN. Gerar um token aleatório independente com ao menos 32 caracteres. Usar somente dados fictícios, inclusive e-mail e CPF/CNPJ. Nunca usar prefixo VITE para essas variáveis.
3. Configurar a URL HTTPS do ambiente seguida de /api/public/payments/webhook?provider=asaas. Habilitar eventos de cobrança em ordem sequencial. Registrar o mesmo token de webhook no painel do Asaas. Não colocar credenciais na URL.
4. Conferir cliente, assinatura mensal e anual, fatura hospedada, valores em centavos e opções de pagamento disponíveis. Testar notificação duplicada, confirmação, recebimento, atraso, estorno, reentrega após indisponibilidade e cancelamento. O sandbox grava eventos separados e não concede acesso comercial. Validar o efeito financeiro em uma cópia isolada de PostgreSQL.
5. Em caso de resposta perdida após um POST, reconciliar o pedido utilizando o campo externalReference do Asaas. Conferir cliente, valor, recorrência e identidade antes de completar o vínculo. Não repetir a emissão sem confirmar a ausência de assinatura. O checkout mantém a reserva até a conciliação.
6. Conferir no provedor o status INACTIVE após interromper a renovação. Conferir faturas já emitidas. Reativação, troca de plano e exceções como estorno parcial exigem análise financeira.
7. Configurar um alerta para entregas com resposta 503 e eventos ignorados. Comparar periodicamente os recebimentos no provedor com as faturas e os lançamentos locais.

## Produção

Somente após homologação e decisão comercial, configurar em cofre separado ASAAS_ENV=live, ASAAS_LIVE_API_KEY, ASAAS_LIVE_WEBHOOK_TOKEN e ASAAS_ENABLE_LIVE=true. Cadastrar o webhook da produção. Revisar valores, vencimento inicial no dia da contratação e métodos de pagamento autorizados. Não desabilitar a recepção de eventos de assinaturas antigas durante a transição de provedor.

## Verificação local

Executar bun install --frozen-lockfile, bun run test, bun x tsc --noEmit e bun run build. Executar node tests/smoke-production.mjs após o build. O teste tests/asaas-postgres.mjs usa @electric-sql/pglite em ambiente de desenvolvimento isolado e cria um banco temporário com as definições financeiras das migrações históricas. Não conectar esse teste ao banco da aplicação.
