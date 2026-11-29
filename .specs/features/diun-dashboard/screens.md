# Diun Dashboard screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 1
**HEAD**: 5629980

`## Differences from the source` in plan.md lists none, so every row is held to the capture.

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/login.running.png` | `captures/login.png` | matches | 0 rows differ |
| `captures/dashboard.running.png` | `captures/dashboard.png` | diverges | 12 rows differ |
| `captures/confirm-breaking.running.png` | `captures/confirm-breaking.png` | diverges | 4 rows differ |
| `captures/history.running.png` | `captures/history.png` | diverges | 9 rows differ |

### `captures/login.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| page: light grey background, one white card centred in the window | same | Note: the card is ~14px taller (looser line height), so it starts slightly higher |
| card: rounded corners, thin border | same | |
| blue cube icon at the top left of the card | same | |
| title `Entrar no Diun Dashboard` | same | |
| grey helper text `Acesso de uma conta só. Quem entra aqui pode recriar containers no init01.` on two lines | same | |
| label `E-mail` above a full-width input with placeholder `voce@exemplo.com` | same | Note: input a few px taller |
| label `Senha` above a full-width input showing masked dots | same | |
| `Entrar` button: filled blue, full width, under the fields | same | |
| render: text size matches the capture, nothing cut off | same | |

### `captures/dashboard.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: blue cube, `Diun Dashboard`, mono `init01` on the left | same | |
| top bar right: `Inventário atualizado há 12 min · 3 de 10 atualizações hoje`, avatar circle `G` | same | |
| heading `Atualizações` with subtitle `O DeepSeek lê as release notes entre a versão instalada e a nova. Ele só marca: quem decide é você.` | same | |
| segmented tabs on the right: `Pendentes · 8` selected (white), `Histórico` | same | |
| four counter cards in one row under the heading | same | Note: cards ~10px taller |
| card `Pendentes` / `8` / `7 atualizáveis agora` | same | |
| card `Breaking change` / orange `1` / `Immich` | same | |
| card `Mais atrasado` / `22 dias` / `gluetun` | same | |
| card `Precisa de atenção` / red `1` / `qBittorrent voltou à versão anterior` | same | |
| panel header `Pendentes` + grey `ordenado por dias de atraso` | same | |
| row layout: name over grey containers, mono `from → to`, status chip over note, action at the right, rows split by lines | same | Note: every row is ~10-25px taller |
| row order: Immich, Gluetun, Sonarr, Traefik, Radarr, Uptime Kuma, Streamystats, qBittorrent | differs | Gluetun first, Immich second |
| Immich row: `immich_server, immich_machine_learning`, `v3.4.2 → v3.5.0`, orange `Breaking change` chip, note `As variáveis DB_* foram renomeadas...`, filled orange `Revisar e atualizar` | differs | containers read `immich_machine_learning, immich_server` (rest same) |
| Gluetun row: `gluetun, qbittorrent`, `e524bca → latest`, grey `Inconclusivo` chip, note `Versão instalada desconhecida (só o commit)...`, outlined `Atualizar` | differs | containers read `gluetun · qbittorrent` (rest same) |
| Sonarr row: `sonarr · arr-stack`, `4.0.15 → 4.0.16`, green `Seguro`, note `Correções em indexadores...`, filled blue `Atualizar` | differs | version reads `4.0.15 → latest` |
| Traefik row: `traefik`, `3.6.1 → 3.6.2`, green `Seguro`, note `Correção de segurança no roteamento HTTP/3.`, filled blue `Atualizar` | differs | containers read `traefik · Traefik`; version `3.6.1 → latest` |
| Radarr row: `radarr · arr-stack`, `5.26.2 → 5.27.0`, green `Seguro`, note `Novo filtro de idioma e correções de UI.`, filled blue `Atualizar` | differs | version reads `5.26.2 → latest` |
| Uptime Kuma row: `uptime-kuma`, `2.0.1 → 2.0.2`, blue `Analisando...` chip, note `Lendo 1 release...`, outlined `Atualizar` | differs | containers `uptime-kuma · uptime-kuma`; version `2.0.1 → 2`; note `Analisando as release notes...` |
| Streamystats row: `nextjs-app, job-server`, `2.9.0 → 2.10.0`, blue `Atualizando` chip, note `Atualizando: backup feito, aguardando health check (40 s)...`, grey text `Atualizando...` in place of a button | differs | containers `streamystats-nextjs-app-1 · streamystats`; version `2.9.0 → latest`; note `Atualizando: backup, recriação e health check em andamento...` |
| qBittorrent row: `qbittorrent`, `5.1.2 → 5.1.3`, red `Rollback feito` chip, note `A nova imagem falhou no health check...Backup: qbittorrent-20261129-1432.tar.gz`, outlined `Tentar de novo` | differs | containers `qbittorrent · qbittorrent`; version `5.1.2 → latest` |
| `Só aviso` panel under the list: header `Só aviso` + grey `banco de dados ou build local — sem botão` | same | |
| Só aviso row: `Postgres` / `planilha-db, estudo-livre-db-1`, `f9cf3e1 → novo digest`, grey `Inconclusivo` chip, note `Imagem de banco: atualize pelo procedimento de dump/restore.`, no button | differs | `Planilha Db` / `planilha-db · rea-planilha-do-breno`, `f9cf3e1 → 17-alpine`, blue `Analisando...` chip |
| render: whole page, including the bottom of the `Só aviso` panel, in the 1440x1206 window | differs | the `Só aviso` row is cut off at the bottom edge (its second line and the panel's bottom border are out of the window), because the taller rows push it down |

### `captures/confirm-breaking.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| backdrop: the dashboard dimmed grey behind the dialog | same | |
| dashboard behind the dialog, as in `dashboard.png` | differs | the same divergences as `dashboard.running.png`: Gluetun above Immich, `latest` versions, `Planilha Db` row cut off at the bottom |
| dialog: white rounded card, ~560px wide, horizontally centred, top edge at ~200px (upper part of the window) | differs | dialog vertically centred in the window, top edge at ~348px |
| orange `Breaking change` chip at the top left of the dialog | same | |
| title `Atualizar Immich de v3.4.2 para v3.5.0?` | same | |
| grey text `O DeepSeek encontrou uma breaking change nas release notes. Leia o trecho abaixo antes de continuar.` | same | |
| excerpt box: pale orange fill, orange left bar, label `Trecho de v3.5.0 · release notes`, mono quote `"BREAKING: DB_HOSTNAME, ... before upgrading."` on three lines | same | |
| detail list, labels left / values right: `Releases lidas` `v3.4.3 · v3.4.4 · v3.5.0`; `Antes de atualizar` `backup de volumes (máx. 2 GB)`; `Se falhar` `volta para v3.4.2 e restaura o compose`; `Notas completas` blue link `github.com/immich-app/immich/releases ↗` | same | Note: rows spaced a little wider |
| checkbox `Li o trecho e já ajustei o que for preciso`, checked (filled orange with tick) | differs | checkbox unchecked (empty white box) |
| buttons at the bottom right: outlined `Cancelar`, filled orange `Atualizar mesmo assim` (enabled) | differs | `Atualizar mesmo assim` drawn faded/disabled (pale orange) |

### `captures/history.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| top bar: cube, `Diun Dashboard`, `init01`; right `Inventário atualizado há 12 min · 3 de 10 atualizações hoje`, avatar `G` | same | |
| heading `Atualizações` and subtitle | same | |
| segmented tabs: `Pendentes · 8`, `Histórico` selected (white) | same | |
| table card: rounded, bordered, grey header row | same | |
| header columns `Quando`, `Serviço`, `Versão`, `Resultado`, `Pedido por`, `Detalhe` | same | |
| row arrangement: time, bold service, mono versions, chip, grey requester, grey detail wrapping to two lines | same | |
| version arrow: short `→` between mono versions | differs | long arrow `⟶` |
| number of rows: 6 | differs | 5 rows |
| row 1: `hoje 14:32`, `qBittorrent`, `5.1.2 → 5.1.3`, red `Rollback feito`, `Guilherme`, `Health check falhou; versão anterior rodando.` | differs | `hoje 14:35`, `Streamystats`, `2.9.0 ⟶ latest`, blue `Atualizando` chip, `Guilherme`, empty detail |
| row 2: `hoje 11:05`, `Sonarr`, `4.0.14 → 4.0.15`, green `Atualizado`, `Guilherme`, `Backup sonarr-20261129-1105.tar.gz` | differs | `hoje 13:36`, `qBittorrent`, `5.1.2 ⟶ latest`, red `Rollback feito`, detail `A nova imagem falhou no health check; a versão anterior está rodando. Backup: qbittorrent-20261129-1432.tar.gz` on four lines |
| row 3: `hoje 09:40`, `Bookorbit`, `1.8.0 → 1.9.0`, green `Atualizado`, requester `agente`, `Pedido pelo agente: "atualizar bookorbit"` | differs | `hoje 10:36`, `Sonarr`, `4.0.14 ⟶ latest`, green `Atualizado`, `Guilherme`, `Backup sonarr-20261129-110500.tar.gz`; no row requested by `agente` anywhere |
| row 4: `ontem 22:10`, `Uptime Kuma`, `2.0.0 → 2.0.1`, grey `Recusado`, `Guilherme`, `Limite diário de atualizações atingido.` | differs | `ontem 13:36`, `Radarr`, `5.26.1 ⟶ latest`, grey `Sem novidade`, `O pull não trouxe imagem nova.` |
| row 5: `ontem 18:02`, `Prowlarr`, `1.37 → 1.38`, grey `Sem novidade`, `Guilherme`, `O pull não trouxe imagem nova.` | differs | `ontem 12:36`, `Uptime Kuma`, `2.0.0 ⟶ 2`, grey `Recusado`, `Limite diário de atualizações atingido.` |
| row 6: `27/11 08:15`, `Papra`, `0.9.1 → 0.9.2`, red `Backup falhou`, `Guilherme`, `Backup de 2.4 GB passa do limite de 2 GB; nada mudou.` | differs | no sixth row; the red `Backup falhou` chip appears nowhere |
| render: whole table in the 1440x612 window, nothing cut off | same | |
