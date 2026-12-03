---
name: finly-browser-qa
description: Use para mudanças de interface React, TypeScript, CSS ou fluxos de exportação e importação; não para infraestrutura sem impacto na interface.
---

# finly-browser-qa

- Leia apenas o diff e os fluxos afetados. Use Node.js 24, npm ci quando necessário e npm run dev ou build/preview. O HTML legado em public/legacy/ é independente.
- Use perfil descartável e dados sintéticos; nunca limpe localStorage de um perfil existente.
- Teste teclado, foco, rótulos, feedback, temas e larguras relevantes; confira persistência e exportação/importação quando afetadas.
- Execute testes direcionados primeiro e a suíte ampla conforme o risco. Registre erros e cenários não executados.
- Não publique capturas privadas. Se Playwright estiver indisponível, registre o bloqueio, sem alegar execução.
