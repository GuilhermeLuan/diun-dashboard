# Notes, security mark, rollback and remote host screens

**Verifier**: independent sub-agent (author != verifier)
**Round**: 2
**HEAD**: d533d24

| Screen | Compared with | Verdict | Finding |
| --- | --- | --- | --- |
| `captures/notes-panel.running.png` | `captures/notes-panel.png` | matches | round 1 rows now same |
| `captures/security-mark.running.png` | `captures/security-mark.png` | matches | round 1 rows now same |
| `captures/history-rollback.running.png` | `captures/history-rollback.png` | matches | |
| `captures/rollback-dialog.running.png` | `captures/rollback-dialog.png` | matches | |
| `captures/rollback-states.running.png` | `captures/rollback-states.png` | matches | round 1 rows now same |
| `captures/remote-host.running.png` | `captures/remote-host.png` | matches | round 1 rows now same |

Type size: in every picture the labels the capture also draws (`Atualizar`, row names, table cells) read at the capture's size; no `resized` row.

### `captures/notes-panel.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Gluetun row: closed chevron, name, `gluetun · vpn-stack`, versions, `Seguro` chip, verdict text, blue `Atualizar`, `Já atualizei`, `Ignorar versão` | same | sample text differs (data) |
| Immich row: open chevron, `Breaking change` chip, orange `Revisar e atualizar` | same | row text is the clamped analysis summary, not a short reason (sample data) |
| Immich panel: grey card with `Resumo da análise` and summary text | same | |
| Immich panel right column: `Releases lidas` chips, `Notas completas` link with arrow | same | |
| Immich breaking box: orange bar, "Trecho de v1.119.0 · release notes", monospace quote (approved departure matches) | same | |
| Sonarr row: open chevron, `Inconclusivo` chip, white outlined `Atualizar` | same | fixed in round 2: row is cut off at the bottom of the picture: chip and button barely visible |
| Sonarr panel with no summary: reason text, `Releases lidas` "nenhuma", `Notas completas` link | same | fixed in round 2: cut off: the panel is not in the picture (render) |
| Rows separated by lines, panel nested under its row, inside one rounded card | same | |

### `captures/security-mark.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Gluetun row: `Seguro` chip plus purple `Segurança` chip with shield, to its right | same | |
| Gluetun panel: summary, `Releases lidas`, `Notas completas`, purple box "Correção de segurança · v3.41.1 · release notes" with quote | same | |
| Immich row: `Breaking change` chip plus `Segurança` chip, `Revisar e atualizar` | same | |
| Immich panel: summary, purple "Correção de segurança" box and the orange breaking box stacked | same | fixed in round 2: cut off at the picture's bottom: only the summary start and `Releases lidas` chips show; neither box is visible (render) |
| Sonarr row: `Seguro` chip with no mark, `Atualizar` (the "no mark" contrast) | same | fixed in round 2: not in the picture (cut off) |
| Row verdict text under the chips | same | shows the long clamped summary with an ellipsis instead of a short line (sample data) |

### `captures/history-rollback.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Table header: Quando, Serviço, Versão, Resultado, Pedido por, Detalhe, Ação on grey band | same | |
| Row 1: `Atualizado` chip, enabled `Rollback` button with return icon | same | |
| Row 2: disabled (faded) `Rollback` with note "Imagem antiga removida do host" | same | |
| Row 3: `Atualizado`, Ação `—` | same | |
| Row 4: red `Rollback feito` chip, detail text, `—` | same | |
| One rounded card, row separators | same | |

### `captures/rollback-dialog.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Backdrop: dimmed (capture: flat grey, picture: dimmed real page, as briefed) | same | |
| White rounded dialog, centred, same width | same | |
| Orange `Rollback` chip, title "Voltar Bookorbit de v3.12.0 para v3.11.0?" | same | |
| Explanatory paragraph in grey | same | |
| Orange-bar box "Atenção · dados" with its text | same | |
| Four label/value rows: Imagem anterior, Backup antes do update (monospace), Se falhar, Depois | same | |
| Checkbox "Entendi que os dados não serão restaurados", unchecked | same | |
| `Cancelar` outlined and faded orange `Voltar para v3.11.0` (disabled), right-aligned | same | |

### `captures/rollback-states.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Revertendo row: blue `Revertendo` chip, text "Revertendo: recriando o serviço e esperando o health check...", only `Já atualizei` and `Ignorar versão`, no main button | same | |
| History after: `Revertido` blue chip row on top, `Atualizado` row below with `—` | same | |
| History: `Revertido` Detalhe text | same | fixed in round 2: detail is truncated with an ellipsis ("backup bookorbit-app-20261206-…") instead of wrapping in full as the capture draws |
| History: Streamystats row | same | sample data differs: 5 rows, Streamystats shows the disabled `Rollback` as the history-rollback capture does |
| Dashboard after: `Seguro` chip, offered v3.11.0 → v3.12.0, blue `Atualizar` | same | button right edge sits closer to the card edge than in the capture (spacing note) |
| Three cards stacked in this order | same | |

### `captures/remote-host.running.png`

| Element | Result | Picture draws |
| --- | --- | --- |
| Online card: name, blue `pc-console` tag beside the container name, versions with `-cuda`, `Seguro`, blue `Atualizar` | same | name reads "Immich" (sample data) |
| Offline card: grey `Offline` chip, text "pc-console não respondeu desde 11:42. Mostrando o último estado conhecido." | same | |
| Offline card: disabled `Atualizar` with "Indisponível: host offline" under it | same | |
| Offline card: `Já atualizei` and `Ignorar versão` faded as disabled | same | fixed in round 2: drawn in the same dark grey as the online row, not faded |
| Two cards stacked, tag on one line | same | |
