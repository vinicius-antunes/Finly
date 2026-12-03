---
name: finly-safe-migration
description: Use ao alterar migração, importação de backup, schema ou persistência; não para UI sem efeito nos dados.
---

# finly-safe-migration

- Leia docs/MIGRATION_v1_to_v2.md e os contratos vigentes do motor v2 e backups.
- Preserve saldoclaro-v1 e finly-v2; ofereça backup, prévia, validação e confirmação explícita antes de substituir dados.
- Compare IDs, quantidades, totais, competências, vínculos e estados. Não invente registros ou parcelas ausentes.
- Verifique idempotência e recuperação em falha; não grave estado parcial antes da validação integral.
- Use fixtures sintéticas; verifique metadados e binários de comprovantes quando afetados. Registre critérios de abortar e testes de conservação.
