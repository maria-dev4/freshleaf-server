import nodemailer from "nodemailer";

let transporter;

const getTransporter = () => {
  if (!process.env.MAIL_USER || !process.env.MAIL_PASS) return null;
  if (!transporter) {
    const port = Number(process.env.MAIL_PORT) || 465;
    transporter = nodemailer.createTransport({
      host: process.env.MAIL_HOST || "smtp.gmail.com",
      port,
      secure: port === 465,
      auth: { user: process.env.MAIL_USER, pass: process.env.MAIL_PASS },
    });
  }
  return transporter;
};

export const sendMail = async ({ to, subject, text, html }) => {
  const mailer = getTransporter();
  if (!mailer) {
    console.log(`[mail not configured] To: ${to}\n${text}`);
    return false;
  }
  await mailer.sendMail({
    from: process.env.MAIL_FROM || `FreshLeaf <${process.env.MAIL_USER}>`,
    to,
    subject,
    text,
    html,
  });
  return true;
};
