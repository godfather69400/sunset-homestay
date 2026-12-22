import { formatCancellationMessage, formatConfirmationMessage } from "./whatsapp";

type MailResult = { sent: boolean; skipped: boolean; error: string | null };

function textToHtml(text: string) {
  const escaped = text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<pre style="font-family:Georgia,serif;white-space:pre-wrap;font-size:16px;line-height:1.5;color:#1f1a16">${escaped}</pre>`;
}

export function isGuestEmail(value?: string | null) {
  const email = (value ?? "").trim().toLowerCase();
  if (!email || email.endsWith(".local")) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isEmailConfigured() {
  if (process.env.RESEND_API_KEY) return true;
  return Boolean(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
}

function fromAddress() {
  return process.env.EMAIL_FROM ?? "Sunset Point Homestay <onboarding@resend.dev>";
}

function ownerEmail() {
  const value = (process.env.EMAIL_OWNER ?? "").trim().toLowerCase();
  return isGuestEmail(value) ? value : null;
}

async function sendViaResend(input: { to: string; subject: string; text: string; bcc?: string }) {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) throw new Error("RESEND_API_KEY is not set.");

  const response = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromAddress(),
      to: [input.to],
      bcc: input.bcc && input.bcc !== input.to ? [input.bcc] : undefined,
      subject: input.subject,
      text: input.text,
      html: textToHtml(input.text),
    }),
  });

  if (!response.ok) {
    throw new Error(`Resend failed: ${await response.text()}`);
  }
}

async function sendViaSmtp(input: { to: string; subject: string; text: string; bcc?: string }) {
  const host = process.env.SMTP_HOST;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) {
    throw new Error("SMTP_HOST, SMTP_USER and SMTP_PASS are required.");
  }

  const nodemailer = await import("nodemailer");
  const port = Number(process.env.SMTP_PORT || 587);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });

  await transporter.sendMail({
    from: fromAddress(),
    to: input.to,
    bcc: input.bcc && input.bcc !== input.to ? input.bcc : undefined,
    subject: input.subject,
    text: input.text,
    html: textToHtml(input.text),
  });
}

export async function sendEmail(input: { to: string; subject: string; text: string; bcc?: string }) {
  if (process.env.RESEND_API_KEY) {
    await sendViaResend(input);
    return;
  }
  await sendViaSmtp(input);
}

export async function sendBookingConfirmationEmail(
  input: Parameters<typeof formatConfirmationMessage>[0] & { guestEmail?: string | null },
): Promise<MailResult> {
  if (!isGuestEmail(input.guestEmail)) {
    return { sent: false, skipped: true, error: null };
  }
  if (!isEmailConfigured()) {
    return {
      sent: false,
      skipped: false,
      error:
        "Email is not connected. Add RESEND_API_KEY and EMAIL_FROM, or SMTP_HOST / SMTP_USER / SMTP_PASS, in Vercel.",
    };
  }

  try {
    await sendEmail({
      to: input.guestEmail!.trim().toLowerCase(),
      bcc: ownerEmail() ?? undefined,
      subject: `Booking confirmed — ${input.bookingNumber} · Sunset Point Homestay`,
      text: formatConfirmationMessage(input),
    });
    return { sent: true, skipped: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed";
    console.error("Booking confirmation email failed", message);
    return { sent: false, skipped: false, error: message };
  }
}

export async function sendCancellationEmail(
  input: Parameters<typeof formatCancellationMessage>[0] & { guestEmail?: string | null },
): Promise<MailResult> {
  if (!isGuestEmail(input.guestEmail)) {
    return { sent: false, skipped: true, error: null };
  }
  if (!isEmailConfigured()) {
    return { sent: false, skipped: true, error: null };
  }

  try {
    await sendEmail({
      to: input.guestEmail!.trim().toLowerCase(),
      bcc: ownerEmail() ?? undefined,
      subject: `Booking cancelled — ${input.bookingNumber} · Sunset Point Homestay`,
      text: formatCancellationMessage(input),
    });
    return { sent: true, skipped: false, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "Email send failed";
    console.error("Cancellation email failed", message);
    return { sent: false, skipped: false, error: message };
  }
}
