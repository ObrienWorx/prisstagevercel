import nodemailer from 'nodemailer';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { generateInvoicePdf, type InvoicePdfData } from './generateInvoicePdf';

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST || 'smtp.gmail.com',
  port: Number(process.env.SMTP_PORT) || 587,
  secure: process.env.SMTP_SECURE === 'true',
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
  connectionTimeout: 10000,
  greetingTimeout: 10000,
  socketTimeout: 20000,
});

export async function sendOTPEmail(to: string, otp: string, purpose: 'email-verify' | 'password-reset' | 'login') {
  const isReset = purpose === 'password-reset';
  const isLogin = purpose === 'login';
  const subject = isReset ? 'Reset Your Password – PristineGaze' : isLogin ? 'Your Login Code – PristineGaze' : 'Verify Your Email – PristineGaze';
  const title = isReset ? 'Password Reset Code' : isLogin ? 'Login Verification Code' : 'Email Verification Code';
  const body = isReset
    ? 'You requested a password reset. Use the code below to set a new password.'
    : isLogin
    ? 'You requested to log in with a one-time code. Use the code below to sign in.'
    : 'Welcome to PristineGaze! Use the code below to verify your email address.';

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 20px;">
    <tr><td align="center">
      <table width="520" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 100%);padding:32px 40px;text-align:center;">
            <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-0.5px;">
              PRISTINE GAZE
            </div>
          </td>
        </tr>
        <tr>
          <td style="padding:40px;">
            <h2 style="margin:0 0 8px;font-size:22px;font-weight:700;color:#0f172a;">${title}</h2>
            <p style="margin:0 0 28px;font-size:15px;color:#64748b;line-height:1.6;">${body}</p>
            <div style="background:#f8fafc;border:2px dashed #e2e8f0;border-radius:12px;padding:28px;text-align:center;margin-bottom:28px;">
              <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:2px;color:#94a3b8;margin-bottom:12px;">Your verification code</div>
              <div style="font-size:48px;font-weight:800;color:#0f172a;letter-spacing:12px;line-height:1;">${otp}</div>
            </div>
            <p style="margin:0 0 8px;font-size:13px;color:#94a3b8;text-align:center;">
              This code expires in <strong style="color:#64748b;">10 minutes</strong>. Do not share it with anyone.
            </p>
            <hr style="border:none;border-top:1px solid #f1f5f9;margin:28px 0;">
            <p style="margin:0;font-size:12px;color:#94a3b8;text-align:center;line-height:1.6;">
              If you didn't request this, you can safely ignore this email.<br>
              © 2026 Pristine Gaze Pty. Ltd. · <a href="https://pristinegaze.com.au" style="color:#3b82f6;text-decoration:none;">pristinegaze.com.au</a>
            </p>
          </td>
        </tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'PristineGaze <no-reply@pristinegaze.com.au>',
    to,
    bcc: 'Insights@pristinegaze.com',
    subject,
    html,
  });
}

// Internal recipients notified whenever a form is submitted on the site.
// Override with LEAD_NOTIFY_EMAILS (comma-separated) in .env.
const LEAD_NOTIFY_EMAILS = (process.env.LEAD_NOTIFY_EMAILS || 'Info@pristinegaze.com.au, Ujjwal.bhola@pristinegaze.com')
  .split(',').map(s => s.trim()).filter(Boolean);

export async function sendLeadNotification(lead: {
  name: string; email: string; phone: string; postalCode?: string; source: string; sourceUrl?: string;
}) {
  if (LEAD_NOTIFY_EMAILS.length === 0) return;

  const rows: [string, string][] = [
    ['Name', lead.name || '—'],
    ['Email', lead.email || '—'],
    ['Phone', lead.phone || '—'],
    ['Postal Code', lead.postalCode || '—'],
    ['Source', lead.source || '—'],
    ['Page', lead.sourceUrl || '—'],
  ];

  const rowsHtml = rows.map(([k, v]) => `
    <tr>
      <td style="padding:8px 12px;font-size:13px;color:#64748b;border-bottom:1px solid #f1f5f9;white-space:nowrap;">${escapeHtml(k)}</td>
      <td style="padding:8px 12px;font-size:14px;color:#0f172a;border-bottom:1px solid #f1f5f9;font-weight:600;">${escapeHtml(v)}</td>
    </tr>`).join('');

  const html = `
<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="560" cellpadding="0" cellspacing="0" align="center" style="background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
    <tr><td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 100%);padding:22px 28px;">
      <div style="font-size:16px;font-weight:800;color:#fff;">New Form Submission</div>
    </td></tr>
    <tr><td style="padding:24px 28px;">
      <table width="100%" cellpadding="0" cellspacing="0">${rowsHtml}</table>
    </td></tr>
  </table>
</body></html>`;

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'PristineGaze <no-reply@pristinegaze.com.au>',
    to: LEAD_NOTIFY_EMAILS,
    replyTo: lead.email || undefined,
    subject: `New form submission — ${lead.name || 'Unknown'} (${lead.source || 'general'})`,
    html,
  });
}

let cachedTemplate: string | null | undefined;
function loadLeadTemplate(): string | null {
  if (cachedTemplate !== undefined) return cachedTemplate;
  try {
    cachedTemplate = readFileSync(path.join(process.cwd(), 'template.html'), 'utf8')
      .replace(/>\s+</g, '><')
      .replace(/\s{2,}/g, ' ');
  } catch {
    cachedTemplate = null;
  }
  return cachedTemplate;
}

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export async function sendLeadMagnetEmail(to: string, name: string, pdfUrl: string) {
  const base = (process.env.SITE_URL || process.env.NEXT_PUBLIC_SITE_URL || 'https://pristinegaze.com.au').replace(/\/$/, '');
  const href = /^https?:\/\//i.test(pdfUrl)
    ? pdfUrl
    : `${base}/api/download?file=${encodeURIComponent(pdfUrl.startsWith('/') ? pdfUrl : `/${pdfUrl}`)}`;
  const safeName = escapeHtml((name || '').trim());
  const subject = 'Your Free Report – PristineGaze';

  const template = loadLeadTemplate();
  let html: string;
  if (template) {
    html = template
      .replace(/https:\/\/pristinegaze\.com\.au\/subscribe"/g, `${href}"`)
      .replace(/Dear\s+Ryan,/g, `Dear ${safeName || 'Investor'},`);
  } else {
    const greeting = safeName ? `Dear ${safeName},` : 'Dear Investor,';
    html = `<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;padding:24px;">
      <p>${greeting}</p><p>Thank you for your interest. Download your complimentary report below.</p>
      <p><a href="${href}" style="display:inline-block;background:#0049ac;color:#fff;text-decoration:none;padding:12px 28px;border-radius:6px;font-weight:bold;">Download PDF</a></p>
      <p>Or copy this link: <a href="${href}">${href}</a></p>
      <p style="color:#888;font-size:12px;">© Pristine Gaze Pty. Ltd.</p></body></html>`;
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'PristineGaze <no-reply@pristinegaze.com.au>',
    to,
    subject,
    html,
  });
}

export async function sendInvoiceEmail(to: string, invoice: InvoicePdfData) {
  const productLines = invoice.items
    .map(item => `• ${item.name} – ${item.durationValue} ${item.durationType}`)
    .join('\n');

  const productListHtml = invoice.items
    .map(item => `<tr>
      <td style="padding:8px 12px;font-size:14px;color:#0f172a;border-bottom:1px solid #f1f5f9;">${escapeHtml(item.name)}</td>
      <td style="padding:8px 12px;font-size:14px;color:#64748b;border-bottom:1px solid #f1f5f9;">${item.durationValue} ${item.durationType}</td>
    </tr>`)
    .join('');

  const name = escapeHtml(invoice.billTo.name || 'Subscriber');

  const html = `<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:40px 20px;">
    <tr><td align="center">
      <table width="600" cellpadding="0" cellspacing="0" style="background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.08);">
        <tr>
          <td style="background:linear-gradient(135deg,#0f172a 0%,#1e3a5f 100%);padding:32px 40px;text-align:center;">
            <div style="font-size:22px;font-weight:800;color:#fff;letter-spacing:-0.5px;">PRISTINE GAZE</div>
          </td>
        </tr>
        <tr><td style="padding:36px 40px;">
          <p style="margin:0 0 20px;font-size:16px;color:#0f172a;">Dear ${name},</p>
          <p style="margin:0 0 16px;font-size:15px;color:#334155;line-height:1.7;">
            Welcome to Pristine Gaze! We&apos;re delighted to have you onboard and thank you for choosing us.
          </p>

          <h3 style="margin:28px 0 12px;font-size:16px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:8px;">Your Subscription Overview</h3>
          <p style="margin:0 0 12px;font-size:14px;color:#334155;">You have successfully subscribed to the following research reports:</p>
          <table width="100%" cellpadding="0" cellspacing="0" style="border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;margin-bottom:24px;">
            <thead>
              <tr style="background:#f8fafc;">
                <th style="padding:8px 12px;font-size:12px;color:#64748b;text-align:left;font-weight:600;">Report / Plan</th>
                <th style="padding:8px 12px;font-size:12px;color:#64748b;text-align:left;font-weight:600;">Duration</th>
              </tr>
            </thead>
            <tbody>${productListHtml}</tbody>
          </table>
          <p style="margin:0 0 24px;font-size:14px;color:#334155;line-height:1.6;">
            You will receive your subscribed reports on their scheduled publication days, as per your subscription plan.
          </p>

          <h3 style="margin:0 0 12px;font-size:16px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:8px;">How to Access Your Reports</h3>
          <ol style="margin:0 0 24px;padding-left:20px;font-size:14px;color:#334155;line-height:2;">
            <li>Visit our Member Login Page: <a href="https://pristinegaze.com.au/member-account" style="color:#3b82f6;">https://pristinegaze.com.au/member-account</a></li>
            <li>Enter your registered email address in the username/email field.</li>
            <li>Request an OTP (One-Time Password) from the login page.</li>
            <li>Check your email for the OTP and enter it to log in.</li>
            <li>Once logged in, you can access your subscribed reports through your member account.</li>
          </ol>

          <h3 style="margin:0 0 12px;font-size:16px;color:#0f172a;border-bottom:2px solid #e2e8f0;padding-bottom:8px;">Invoice and Assistance</h3>
          <p style="margin:0 0 16px;font-size:14px;color:#334155;line-height:1.7;">
            Please find your invoice attached for your records.
          </p>
          <p style="margin:0 0 24px;font-size:14px;color:#334155;line-height:1.7;">
            If you have any questions or need assistance accessing your reports, our support team will be happy to help.<br>
            <strong>Email:</strong> <a href="mailto:support@pristinegaze.com.au" style="color:#3b82f6;">support@pristinegaze.com.au</a><br>
            <strong>Phone:</strong> +61 489 990 844
          </p>

          <p style="margin:0 0 8px;font-size:14px;color:#334155;line-height:1.7;">
            Thank you for making Pristine Gaze your research partner. We look forward to keeping you informed with timely market insights and in-depth investment research.
          </p>
          <p style="margin:0 0 32px;font-size:14px;color:#334155;">Best regards,<br><strong>Team Pristine Gaze</strong></p>

          <hr style="border:none;border-top:1px solid #f1f5f9;margin:0 0 20px;">
          <p style="margin:0 0 4px;font-size:12px;color:#94a3b8;line-height:1.6;">
            Contact: (+61) 489990844 | <a href="mailto:support@pristinegaze.com.au" style="color:#3b82f6;">support@pristinegaze.com.au</a><br>
            Pristine Gaze Pty Ltd | <a href="https://pristinegaze.com.au/" style="color:#3b82f6;">https://pristinegaze.com.au/</a><br>
            Email ID: <a href="mailto:info@pristinegaze.com.au" style="color:#3b82f6;">info@pristinegaze.com.au</a>
          </p>
          <p style="margin:16px 0 0;font-size:10px;color:#94a3b8;line-height:1.5;">
            <strong>Disclaimer:</strong> Pristine Gaze Pty Ltd trading as Pristine Gaze (ABN 66 680 815 678) and (ACN 680 815 678) is a Corporate Authorised Representative (CAR No. 001312049) of Alpha Securities Pty Ltd (AFSL 330757). The information provided is general information only. Any advice is general advice only. No consideration has been given or will be given to individual objectives, financial situation, or specific needs of any particular person or organisation. The decision to engage our services and the method selected is a personal decision and involves inherent risks, and you must undertake your own investigations and obtain independent advice regarding suitability for your circumstances. Past performance, examples, or projections are not indicative of future results. While we strive to provide accurate information, we make no guarantees regarding the accuracy or completeness of our materials. The website may also contain links to third-party websites or resources, for which Pristine Gaze is not responsible. All content and intellectual property on the Pristine Gaze website, including but not limited to text, graphics, logos, and images, are the property of Pristine Gaze and are protected by applicable copyright and trademark laws. By accessing or using the Pristine Gaze website, you acknowledge and agree to the terms of this disclaimer. Please read our Terms and Conditions, Privacy Policy, and Financial Service Guide for further information.
          </p>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  const text = `Dear ${invoice.billTo.name},\n\nWelcome to Pristine Gaze! We're delighted to have you onboard.\n\nYour Subscription Overview:\n${productLines}\n\nAccess your reports at: https://pristinegaze.com.au/member-account\n\nPlease find your invoice attached.\n\nBest regards,\nTeam Pristine Gaze\nsupport@pristinegaze.com.au | +61 489 990 844`;

  let pdfBuffer: Buffer | undefined;
  try {
    pdfBuffer = await generateInvoicePdf(invoice);
  } catch {
    // send email without attachment if PDF generation fails
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || 'PristineGaze <no-reply@pristinegaze.com.au>',
    to,
    bcc: 'Insights@pristinegaze.com',
    subject: `Welcome to Pristine Gaze – Invoice #${invoice.orderNumber}`,
    html,
    text,
    ...(pdfBuffer && {
      attachments: [{ filename: `Invoice-${invoice.orderNumber}.pdf`, content: pdfBuffer, contentType: 'application/pdf' }],
    }),
  });
}
