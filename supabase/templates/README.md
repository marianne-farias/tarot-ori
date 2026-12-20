# Template de confirmação do Tarot Ori

- **Template:** Confirm signup / Confirmar cadastro
- **Assunto:** Confirme seu e-mail para acessar o Tarot Ori
- **Corpo HTML:** `confirm-signup.html`

O template inclui `{{ .ConfirmationURL }}` para confirmar o e-mail e concluir automaticamente o primeiro acesso. O código não é exibido neste e-mail; códigos são usados no fluxo de acessos seguintes.

Para atualizar a configuração de produção, abra o projeto Tarot Ori no Supabase e vá a **Authentication → Email Templates → Confirm signup**. Substitua o assunto e o corpo HTML pelo conteúdo acima e salve. Essa configuração fica no painel do Supabase; este arquivo mantém a versão aprovada no repositório.
