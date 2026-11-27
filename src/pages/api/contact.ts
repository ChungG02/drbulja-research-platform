import type { APIRoute } from "astro";
import { env } from "cloudflare:workers";

export const prerender = false;

const MAX_BODY_BYTES = 16_384;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface ContactPayload {
  name: string;
  phone: string;
  email: string;
  message: string;
  notifications: boolean;
  website: string;
}

function json(data: object, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function stringField(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parsePayload(value: unknown): ContactPayload | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;

  const input = value as Record<string, unknown>;
  return {
    name: stringField(input.name),
    phone: stringField(input.phone),
    email: stringField(input.email).toLowerCase(),
    message: stringField(input.message),
    notifications: input.notifications === true,
    website: stringField(input.website),
  };
}

function validationError(payload: ContactPayload): string | null {
  if (!payload.name || payload.name.length > 100) return "Please enter your name.";
  if (
    !payload.email ||
    payload.email.length > 150 ||
    !EMAIL_PATTERN.test(payload.email)
  ) {
    return "Please enter a valid email address.";
  }
  if (payload.phone.length > 40) return "The phone number is too long.";
  if (payload.message.length < 8 || payload.message.length > 5000) {
    return "Please enter a message between 8 and 5000 characters.";
  }
  return null;
}

function escapeHtml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (character) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[character] ?? character,
  );
}

function safeSourceUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function createContactEmail(
  payload: ContactPayload,
  source: string,
): { subject: string; text: string; html: string } {
  const reference = crypto.randomUUID().split("-")[0].toUpperCase();
  const receivedAt = `${new Date().toLocaleString("en-GB", {
    timeZone: "UTC",
    dateStyle: "medium",
    timeStyle: "short",
  })} UTC`;
  const subjectName = payload.name.replace(/[\r\n]+/g, " ");
  const subject = `Research enquiry — ${subjectName}`;
  const sourceUrl = safeSourceUrl(source);
  const sourceText = escapeHtml(sourceUrl ?? source);
  const sourceHtml = sourceUrl
    ? `<a href="${escapeHtml(sourceUrl)}" style="color:#f9b163;text-decoration:underline;">${sourceText}</a>`
    : sourceText;
  const messageHtml = escapeHtml(payload.message).replace(/\r?\n/g, "<br>");
  const followUp = payload.notifications ? "Approved" : "Not requested";

  const text = [
    "DR BULJA — RESEARCH ENQUIRY",
    `Reference: ${reference}`,
    `Received: ${receivedAt}`,
    "",
    `Name: ${payload.name}`,
    `Email: ${payload.email}`,
    `Phone: ${payload.phone || "Not provided"}`,
    `Email follow-up: ${followUp}`,
    `Source: ${source}`,
    "",
    "RESEARCH QUESTION / PROJECT BRIEF",
    payload.message,
    "",
    `Reply directly to: ${payload.email}`,
  ].join("\n");

  const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="dark only">
    <title>${escapeHtml(subject)}</title>
    <style>
      @media only screen and (max-width: 680px) {
        .email-shell { width: 100% !important; }
        .email-pad { padding-left: 24px !important; padding-right: 24px !important; }
        .meta-column { display: block !important; width: 100% !important; padding: 0 0 18px !important; }
        .brand-title { font-size: 28px !important; }
      }
    </style>
  </head>
  <body style="margin:0;padding:0;background:#0d0d0f;color:#f5f2ed;font-family:'Times New Roman',Times,serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      New research enquiry from ${escapeHtml(payload.name)} — reference ${reference}
    </div>
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background:#0d0d0f;font-family:'Times New Roman',Times,serif;">
      <tr>
        <td align="center" style="padding:36px 14px;">
          <table class="email-shell" role="presentation" width="680" cellspacing="0" cellpadding="0" border="0" style="width:680px;max-width:680px;background:#18181a;border:1px solid #39383a;box-shadow:0 22px 60px rgba(0,0,0,.4);">
            <tr>
              <td style="height:6px;background:#f9b163;font-size:0;line-height:0;">&nbsp;</td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:30px 40px 32px;background:#121316;color:#ffffff;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                  <tr>
                    <td valign="middle">
                      <table role="presentation" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td style="width:42px;height:42px;text-align:center;background:#f9b163;color:#151515;font:bold 14px/42px 'Times New Roman',Times,serif;">DB</td>
                          <td style="padding-left:14px;">
                            <div style="font-size:15px;font-weight:700;letter-spacing:.03em;">DR BULJA</div>
                            <div style="padding-top:4px;color:#aeb3ba;font:10px/1.3 'Times New Roman',Times,serif;letter-spacing:.14em;">RESEARCH COMMUNICATION</div>
                          </td>
                        </tr>
                      </table>
                    </td>
                    <td align="right" valign="middle" style="color:#aeb3ba;font:10px/1.4 'Times New Roman',Times,serif;letter-spacing:.08em;">
                      <span style="display:inline-block;width:7px;height:7px;margin-right:7px;background:#79d69b;border-radius:50%;"></span>CHANNEL ACTIVE
                    </td>
                  </tr>
                </table>
                <div style="height:1px;margin:27px 0 24px;background:#2b2d31;"></div>
                <div style="color:#f9b163;font:10px/1.4 'Times New Roman',Times,serif;letter-spacing:.16em;">INCOMING / RESEARCH ENQUIRY</div>
                <h1 class="brand-title" style="margin:10px 0 8px;font-size:34px;line-height:1.14;letter-spacing:-.035em;font-weight:600;">New collaboration signal received.</h1>
                <p style="max-width:470px;margin:0;color:#b9bdc3;font-size:14px;line-height:1.7;">A visitor submitted a research question or project brief through the website contact channel.</p>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:30px 40px 0;background:#1d1d20;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-collapse:collapse;">
                  <tr>
                    <td style="padding-bottom:13px;color:#f9b163;font:10px/1.4 'Times New Roman',Times,serif;letter-spacing:.14em;">01 / SENDER PROFILE</td>
                    <td align="right" style="padding-bottom:13px;color:#8f8b86;font:10px/1.4 'Times New Roman',Times,serif;letter-spacing:.08em;">REF / ${reference}</td>
                  </tr>
                  <tr>
                    <td colspan="2" style="padding:22px 24px;background:#202022;border:1px solid #36363a;border-left:4px solid #f9b163;">
                      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                        <tr>
                          <td class="meta-column" width="54%" valign="top" style="width:54%;padding-right:20px;">
                            <div style="color:#9b9792;font:9px/1.4 'Times New Roman',Times,serif;letter-spacing:.12em;">NAME / CONTACT</div>
                            <div style="padding-top:7px;color:#f5f2ed;font-size:19px;line-height:1.35;font-weight:700;">${escapeHtml(payload.name)}</div>
                            <div style="padding-top:5px;font-size:13px;line-height:1.5;"><a href="mailto:${escapeHtml(payload.email)}" style="color:#f9b163;text-decoration:none;">${escapeHtml(payload.email)}</a></div>
                          </td>
                          <td class="meta-column" width="46%" valign="top" style="width:46%;padding-left:20px;border-left:1px solid #3d3d41;">
                            <div style="color:#9b9792;font:9px/1.4 'Times New Roman',Times,serif;letter-spacing:.12em;">CONTACT PARAMETERS</div>
                            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:7px;font-size:12px;line-height:1.7;">
                              <tr><td style="color:#9b9792;">Phone</td><td align="right" style="color:#f5f2ed;">${escapeHtml(payload.phone || "Not provided")}</td></tr>
                              <tr><td style="color:#9b9792;">Email follow-up</td><td align="right" style="color:#f5f2ed;">${followUp}</td></tr>
                              <tr><td style="color:#9b9792;">Received</td><td align="right" style="color:#f5f2ed;">${escapeHtml(receivedAt)}</td></tr>
                            </table>
                          </td>
                        </tr>
                      </table>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:30px 40px 0;background:#1d1d20;">
                <div style="padding-bottom:11px;color:#f9b163;font:10px/1.4 'Times New Roman',Times,serif;letter-spacing:.14em;">02 / RESEARCH QUESTION OR PROJECT BRIEF</div>
                <div style="padding:24px 25px;background:#111113;color:#f3f1ed;border:1px solid #343438;border-left:4px solid #f9b163;font-size:15px;line-height:1.75;">${messageHtml}</div>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:28px 40px 32px;background:#1d1d20;">
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-top:1px solid #36363a;">
                  <tr>
                    <td valign="middle" style="padding-top:24px;">
                      <div style="color:#9b9792;font:9px/1.5 'Times New Roman',Times,serif;letter-spacing:.1em;">03 / SOURCE CHANNEL</div>
                      <div style="padding-top:5px;color:#b8afa3;font-size:11px;line-height:1.5;word-break:break-all;">${sourceHtml}</div>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td class="email-pad" style="padding:18px 40px;background:#111113;border-top:1px solid #36363a;color:#8f8b86;font:9px/1.6 'Times New Roman',Times,serif;letter-spacing:.06em;">
                AUTOMATED DELIVERY &nbsp;•&nbsp; DR BULJA WEBSITE CONTACT CHANNEL &nbsp;•&nbsp; REF ${reference}
              </td>
            </tr>
          </table>
          <p style="margin:16px 0 0;color:#77777c;font:10px/1.5 'Times New Roman',Times,serif;">Use your email application's Reply command to respond directly to ${escapeHtml(payload.name)}.</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return { subject, text, html };
}

export const POST: APIRoute = async ({ request }) => {
  const requestUrl = new URL(request.url);
  const origin = request.headers.get("Origin");
  if (origin && origin !== requestUrl.origin) {
    return json({ message: "This form can only be submitted from this website." }, 403);
  }

  if (!request.headers.get("Content-Type")?.includes("application/json")) {
    return json({ message: "Unsupported form submission." }, 415);
  }

  const declaredLength = Number(request.headers.get("Content-Length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return json({ message: "The form submission is too large." }, 413);
  }

  const rawBody = await request.text();
  if (new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
    return json({ message: "The form submission is too large." }, 413);
  }

  let input: unknown;
  try {
    input = JSON.parse(rawBody);
  } catch {
    return json({ message: "Invalid form submission." }, 400);
  }

  const payload = parsePayload(input);
  if (!payload) return json({ message: "Invalid form submission." }, 400);

  // Bots commonly fill this visually hidden field. Return a neutral success
  // without sending an email so the field remains useful as a honeypot.
  if (payload.website) {
    return json({ message: "Thank you. Your message has been sent." });
  }

  const error = validationError(payload);
  if (error) return json({ message: error }, 400);

  const source = request.headers.get("Referer") ?? requestUrl.origin;
  const email = createContactEmail(payload, source);

  try {
    const result = await env.EMAIL.send({
      to: env.CONTACT_TO_EMAIL,
      from: {
        name: "Dr Bulja Website",
        email: env.CONTACT_FROM_EMAIL,
      },
      replyTo: payload.email,
      subject: email.subject,
      text: email.text,
      html: email.html,
    });

    console.info("[contact-form] Email queued", { messageId: result.messageId });
    return json({ message: "Thank you. Your message has been sent." });
  } catch (cause) {
    const emailError = cause as Error & { code?: string };
    console.error("[contact-form] Email delivery failed", {
      code: emailError.code,
      message: emailError.message,
    });
    return json(
      { message: "Your message could not be sent. Please try again shortly." },
      502,
    );
  }
};

export const ALL: APIRoute = () =>
  json({ message: "Method not allowed." }, 405);
