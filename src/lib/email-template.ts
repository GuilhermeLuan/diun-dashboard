import type { EmailMode } from "./email-settings";

export type EmailContent = { subject: string; html: string; text: string };
export type EmailAnalysis = {
  verdict: string;
  summary: string | null;
  excerpt: string | null;
  security?: boolean | null;
  securityExcerpt?: string | null;
};
export type EmailUpdate = {
  title: string;
  from: string;
  to: string;
  mode: EmailMode;
  analysis: EmailAnalysis | null;
  dashboardUrl?: string;
};

const MODE: Record<EmailMode, { tag: string; heading: (title: string) => string; subject: (title: string, from: string, to: string) => string; accent: string; tint: string; pill: string }> = {
  all: {
    tag: "Nova atualização",
    heading: (title) => `Nova atualização em ${title}`,
    subject: (title, from, to) => `Nova atualização: ${title} (${from} → ${to})`,
    accent: "#141a21",
    tint: "#f5f7f8",
    pill: "#e3e7eb",
  },
  security: {
    tag: "Correção de segurança",
    heading: (title) => `Correção de segurança em ${title}`,
    subject: (title, from, to) => `Correção de segurança em ${title} (${from} → ${to})`,
    accent: "#6733c4",
    tint: "#6733c41a",
    pill: "#6733c41a",
  },
  breaking: {
    tag: "Breaking change",
    heading: (title) => `Breaking change em ${title}`,
    subject: (title, from, to) => `Breaking change em ${title} (${from} → ${to})`,
    accent: "#ad4609",
    tint: "#fcebdc",
    pill: "#fcebdc",
  },
};

const FOOTER = "Você recebe este e-mail porque seu endereço está em Configurações › E-mail no Diun Dashboard. Os avisos seguem o filtro escolhido nessa tela.";

const clean = (value: string, max = 200): string => value.replace(/\s+/g, " ").trim().slice(0, max);

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** The dashboard root link the e-mail points to, or "" when neither env URL is set. */
export function dashboardUrl(): string {
  const explicit = (process.env.BETTER_AUTH_URL ?? "").trim();
  const host = (process.env.DASHBOARD_HOST ?? "").trim();
  const valid = (raw: string) => {
    try {
      const url = new URL(raw);
      return url.protocol === "http:" || url.protocol === "https:" ? url.href : "";
    } catch {
      return "";
    }
  };
  return valid(explicit) || (host ? valid(/^https?:\/\//i.test(host) ? host : `https://${host}`) : "");
}

/** The app icon at `/apple-icon.png`; the blue square is only a fallback when no dashboard URL is configured. */
function brandIcon(dashboard: string): string {
  const url = dashboard.replace(/\/+$/, "");
  if (url) {
    const src = escapeHtml(`${url}/apple-icon.png`);
    return `<img src="${src}" width="18" height="18" alt="" style="display:inline-block;width:18px;height:18px;border:0;vertical-align:-4px;margin-right:8px;">`;
  }
  return `<span style="display:inline-block;width:12px;height:12px;border-radius:3px;background:#3b82f6;vertical-align:-1px;margin-right:8px;"></span>`;
}

function shell(config: { tag: string; accent: string; pill: string; title: string; body: string; cta: string; preheader: string; dashboard: string }): string {
  const brand = `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td align="left" style="padding:0 0 20px 0;font-size:14px;line-height:20px;font-weight:600;color:#141a21;">${brandIcon(config.dashboard)}Diun Dashboard</td><td align="right" style="padding:0 0 20px 0;"><span style="display:inline-block;padding:4px 10px;border-radius:999px;background:${config.pill};color:${config.accent};font-size:12px;line-height:18px;font-weight:600;white-space:nowrap;">${escapeHtml(config.tag)}</span></td></tr></table>`;
  return `<!doctype html>
<html lang="pt-BR">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${escapeHtml(config.title)}</title></head>
<body style="margin:0;padding:32px 16px;background:#eceff2;color:#141a21;font-family:'Schibsted Grotesk',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;">
<div style="display:none;font-size:1px;line-height:1px;color:#eceff2;max-height:0;max-width:0;opacity:0;overflow:hidden;">${escapeHtml(config.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;"><tr><td align="center">
<div style="width:100%;max-width:600px;box-sizing:border-box;background:#ffffff;border:1px solid #dce1e6;border-radius:8px;padding:32px;text-align:left;">
${brand}
<h1 style="margin:0 0 8px 0;font-size:22px;line-height:28px;font-weight:600;letter-spacing:-0.2px;color:#141a21;">${escapeHtml(config.title)}</h1>
${config.body}
${config.cta}
<hr style="border:0;border-top:1px solid #dce1e6;margin:24px 0 16px 0;">
<p style="margin:0 0 4px 0;font-size:12px;line-height:18px;color:#56606b;">${escapeHtml(FOOTER)}</p>
<p style="margin:0;font-size:12px;line-height:18px;font-weight:500;color:#56606b;">Diun Dashboard</p>
</div>
</td></tr></table>
</body>
</html>`;
}

function cta(dashboard: string, label: string): string {
  if (!dashboard) return "";
  const href = escapeHtml(dashboard);
  return `<p style="margin:20px 0 0 0;"><a href="${href}" style="display:inline-block;background:#141a21;color:#ffffff;text-decoration:none;font-size:14px;line-height:20px;font-weight:500;padding:10px 18px;border-radius:8px;">${escapeHtml(label)} →</a></p>
<p style="margin:8px 0 0 0;font-size:12px;line-height:18px;color:#56606b;">${escapeHtml(dashboard.replace(/^https?:\/\//, "").replace(/\/$/, ""))}</p>`;
}

/** The notice built for one update and one recipient. HTML is escaped; versions and title are collapsed to one line. */
export function buildNotificationEmail(update: EmailUpdate, dashboard: string = update.dashboardUrl ?? dashboardUrl()): EmailContent {
  const mode = MODE[update.mode];
  const title = clean(update.title, 100) || "Atualização";
  const from = clean(update.from, 80);
  const to = clean(update.to, 80);
  const analysis = update.analysis;
  const subject = clean(mode.subject(title, from, to), 200) || "Atualização disponível";

  const excerpt = update.mode === "security"
    ? (analysis?.security && analysis.securityExcerpt ? analysis.securityExcerpt.trim() : "")
    : update.mode === "breaking" && analysis?.verdict === "breaking"
      ? (analysis.excerpt ?? "").trim()
      : "";
  const highlightTitle = update.mode === "security" ? "Correção de segurança nas notas" : "Breaking change nas notas";
  const summary = analysis?.summary?.trim()
    || (update.mode === "all"
      ? (analysis ? "A análise desta atualização não trouxe resumo. Abra o dashboard para ver as notas." : "A análise das release notes ainda está em andamento. O resumo aparece no dashboard assim que ficar pronto.")
      : update.mode === "security"
        ? "A análise encontrou uma correção de segurança nas release notes."
        : "A análise marcou esta atualização como breaking change.");

  const highlight = excerpt
    ? `<div style="margin:20px 0 0 0;padding:14px 16px;border-radius:8px;background:${mode.tint};">
<p style="margin:0 0 6px 0;font-size:13px;line-height:18px;font-weight:600;color:${mode.accent};">${escapeHtml(highlightTitle)}</p>
<p style="margin:0;font-size:13px;line-height:20px;color:#141a21;">${escapeHtml(excerpt).replace(/\n/g, "<br>")}</p>
</div>`
    : "";
  const body = `<p style="margin:0 0 16px 0;font-family:'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;line-height:20px;color:#141a21;"><span style="color:#56606b;">${escapeHtml(from)}</span> → ${escapeHtml(to)}</p>
${highlight}
<p style="margin:20px 0 0 0;font-size:14px;line-height:22px;color:#141a21;">${escapeHtml(summary)}</p>`;
  const urlLine = dashboard ? `\n\nVer atualização no dashboard: ${dashboard}` : "";
  const textParts = [
    mode.heading(title),
    `${from} → ${to}`,
    excerpt ? `${highlightTitle}:\n${excerpt}` : "",
    summary,
  ].filter(Boolean);
  const text = `${textParts.join("\n\n")}${urlLine}\n\n${FOOTER}\nDiun Dashboard\n`;
  return {
    subject,
    html: shell({ tag: mode.tag, accent: mode.accent, pill: mode.pill, title: mode.heading(title), body, cta: cta(dashboard, "Ver atualização no dashboard"), preheader: summary, dashboard }),
    text,
  };
}

export function buildTestEmail(input: { senderName?: string; dashboardUrl?: string } = {}): EmailContent {
  const dashboard = input.dashboardUrl ?? dashboardUrl();
  const body = `<p style="margin:0 0 16px 0;font-size:14px;line-height:22px;color:#141a21;">Se você recebeu este e-mail, o SMTP configurado em Configurações › E-mail no Diun Dashboard está funcionando.</p>
<p style="margin:0;font-size:14px;line-height:22px;color:#56606b;">Este é um envio manual de teste; nenhum aviso de atualização foi disparado.</p>`;
  const text = `Teste de envio\n\nSe você recebeu este e-mail, o SMTP configurado em Configurações › E-mail no Diun Dashboard está funcionando.\n\nEste é um envio manual de teste; nenhum aviso de atualização foi disparado.${dashboard ? `\n\nAbrir o dashboard: ${dashboard}` : ""}\n\nDiun Dashboard\n`;
  return {
    subject: "Teste de envio · Diun Dashboard",
    html: shell({ tag: "Teste de envio", accent: "#141a21", pill: "#e3e7eb", title: "Teste de envio", body, cta: cta(dashboard, "Abrir o dashboard"), preheader: "O SMTP configurado está funcionando.", dashboard }),
    text,
  };
}
