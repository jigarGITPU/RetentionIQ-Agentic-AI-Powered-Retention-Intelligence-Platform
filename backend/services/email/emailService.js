const nodemailer = require('nodemailer');

const DEFAULT_RECIPIENT = process.env.DEMO_EMAIL || 'pj414942@gmail.com';
const GMAIL_USER = process.env.SMTP_USER || 'pj414942@gmail.com';
const GMAIL_PASS = process.env.SMTP_PASS || 'feqjisguzxjobzsc';

/**
 * Creates the real Gmail SMTP transporter.
 */
function getTransporter() {
  const user = process.env.SMTP_USER || GMAIL_USER;
  const pass = (process.env.SMTP_PASS || GMAIL_PASS).replace(/\s+/g, '');

  if (process.env.SMTP_HOST) {
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT, 10) || 587,
      secure: process.env.SMTP_SECURE === 'true',
      auth: { user, pass }
    });
  }

  // Use direct Gmail SMTP transport
  return nodemailer.createTransport({
    service: 'gmail',
    auth: {
      user: user,
      pass: pass
    }
  });
}

/**
 * Dispatches a retention email directly to the target recipient (default: lks899439@gmail.com) via real Gmail.
 *
 * @param {Object} options
 * @param {string} options.to - Destination email address
 * @param {string} options.subject - Email subject line
 * @param {string} options.body - Plain text email content
 * @param {string} [options.html] - HTML formatted email content
 * @returns {Promise<{ success: boolean, messageId: string, recipient: string }>}
 */
async function sendRetentionEmail({ to = DEFAULT_RECIPIENT, subject, body, html }) {
  const recipient = (to && to.trim()) ? to.trim() : DEFAULT_RECIPIENT;
  const user = process.env.SMTP_USER || GMAIL_USER;
  const transporter = getTransporter();

  const mailOptions = {
    from: `"RetentionIQ AI Platform" <${user}>`,
    to: recipient,
    subject: subject || 'Special Retention Update — RetentionIQ',
    text: body,
    html: html || `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 600px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 10px; background-color: #ffffff;">
      <div style="background-color: #4f46e5; color: #ffffff; padding: 14px 20px; border-radius: 6px; font-weight: bold; font-size: 16px; margin-bottom: 20px; text-align: center;">
        RetentionIQ — Retention Intelligence Action
      </div>
      <div style="background-color: #f8fafc; padding: 16px; border-radius: 8px; border: 1px solid #e2e8f0; margin-bottom: 20px;">
        <pre style="white-space: pre-wrap; font-family: inherit; font-size: 14px; color: #334155; margin: 0;">${body}</pre>
      </div>
      <hr style="border: none; border-top: 1px solid #e2e8f0; margin-top: 24px; margin-bottom: 12px;" />
      <p style="font-size: 12px; color: #64748b; text-align: center; margin: 0;">
        Dispatched automatically by the <strong>RetentionIQ Customer & Employee Retention Platform</strong> to ${recipient}.
      </p>
    </div>`
  };

  const info = await transporter.sendMail(mailOptions);
  console.log(`[Retention Email] Real Gmail delivery sent to ${recipient}. MessageId: ${info.messageId}`);

  return {
    success: true,
    messageId: info.messageId,
    recipient
  };
}

/**
 * Dispatches account onboarding OTP to the configured demo recipient.
 *
 * @param {Object} options
 * @param {string} options.otp - 6-digit verification code
 * @param {string} [options.fullName] - Name of registering user
 * @param {string} [options.userEmail] - Email entered by registering user (for reference in email body)
 * @returns {Promise<{ success: boolean, messageId: string, recipient: string }>}
 */
async function sendOtpEmail({ otp, fullName, userEmail }) {
  const recipient = (process.env.DEMO_OTP_EMAIL || 'pj414942@gmail.com').trim();
  const expiryMinutes = parseInt(process.env.OTP_EXPIRY_MINUTES, 10) || 10;
  const user = process.env.SMTP_USER || GMAIL_USER;
  const transporter = getTransporter();

  const subject = 'RetentionIQ — Account Verification OTP';
  const body = `RetentionIQ account verification\n\nHello ${fullName || 'User'},\n\nYour verification code is:\n${otp}\n\nThis code expires in ${expiryMinutes} minutes.\n\nThis is a demonstration environment.\nRegistered Account: ${userEmail || 'New User'}`;

  const html = `<div style="font-family: Arial, sans-serif; line-height: 1.6; color: #1e293b; max-width: 580px; margin: 0 auto; padding: 28px; border: 1px solid #e2e8f0; border-radius: 12px; background-color: #ffffff;">
    <div style="background: linear-gradient(135deg, #4f46e5 0%, #3730a3 100%); color: #ffffff; padding: 18px 24px; border-radius: 8px; text-align: center; margin-bottom: 24px;">
      <h2 style="margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.5px;">RetentionIQ Account Verification</h2>
      <p style="margin: 4px 0 0; font-size: 13px; color: #c7d2fe;">Enterprise Retention Intelligence Platform</p>
    </div>
    
    <p style="font-size: 15px; color: #334155; margin-bottom: 12px;">Hello <strong>${fullName || 'User'}</strong>,</p>
    <p style="font-size: 14px; color: #475569; margin-bottom: 20px;">
      Your new user registration has been approved by the administrator. Use the 6-digit verification code below to activate your account.
    </p>

    <div style="background-color: #f1f5f9; border: 2px dashed #cbd5e1; border-radius: 10px; padding: 20px; text-align: center; margin-bottom: 24px;">
      <span style="font-size: 12px; text-transform: uppercase; tracking-wider; color: #64748b; font-weight: 600; display: block; margin-bottom: 8px;">Your Verification Code</span>
      <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; color: #4f46e5; font-family: 'Courier New', Courier, monospace;">
        ${otp}
      </div>
      <p style="margin: 8px 0 0; font-size: 12px; color: #64748b;">
        ⏱ This code expires in <strong>${expiryMinutes} minutes</strong> (max 5 attempts).
      </p>
    </div>

    <div style="background-color: #fefce8; border-left: 4px solid #eab308; padding: 12px 16px; border-radius: 4px; margin-bottom: 20px;">
      <p style="margin: 0; font-size: 12px; color: #854d0e;">
        <strong>Demo Notice:</strong> This OTP is dispatched to the designated demo verification mailbox (<code>${recipient}</code>) for demonstration purposes.
      </p>
    </div>

    <hr style="border: none; border-top: 1px solid #e2e8f0; margin: 24px 0 16px;" />
    <p style="font-size: 12px; color: #94a3b8; text-align: center; margin: 0;">
      RetentionIQ Inc. · Controlled Agentic AI Retention Governance
    </p>
  </div>`;

  const mailOptions = {
    from: `"RetentionIQ AI Platform" <${user}>`,
    to: recipient,
    subject,
    text: body,
    html
  };

  const info = await transporter.sendMail(mailOptions);
  console.log(`[OTP Email] Real verification OTP sent to demo address ${recipient}. MessageId: ${info.messageId}`);

  return {
    success: true,
    messageId: info.messageId,
    recipient
  };
}

module.exports = {
  DEFAULT_RECIPIENT,
  sendRetentionEmail,
  sendOtpEmail
};
