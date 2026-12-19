import nodemailer from 'nodemailer';
import { env } from '../config/env.js';

export function isConfigured() {
  return Boolean(env.smtp.host && env.smtp.user);
}

let transporterPromise = null;

function getTransporter() {
  if (!transporterPromise) {
    transporterPromise = Promise.resolve(
      nodemailer.createTransport({
        host: env.smtp.host,
        port: env.smtp.port,
        secure: env.smtp.secure || env.smtp.port === 465,
        auth: { user: env.smtp.user, pass: env.smtp.pass },
      }),
    );
  }
  return transporterPromise;
}

/**
 * Sends an email through SMTP. When SMTP is not configured (local dev) the
 * message is logged instead so the flow still works end to end.
 */
export async function sendMail({ to, subject, html, text }) {
  if (!isConfigured()) {
    console.log(`[mail] SMTP not configured — would send "${subject}" to ${to}\n${text || ''}`);
    return { delivered: false };
  }
  const info = await getTransporter().sendMail({ from: env.smtp.from, to, subject, html, text });
  return { delivered: true, messageId: info.messageId };
}
