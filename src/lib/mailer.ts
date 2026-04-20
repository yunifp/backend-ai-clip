import nodemailer from "nodemailer";

const transporter = nodemailer.createTransport({
  host: process.env.SMTP_HOST,
  port: Number(process.env.SMTP_PORT),
  secure: false,
  auth: {
    user: process.env.SMTP_USER,
    pass: process.env.SMTP_PASS,
  },
});

export const sendEmail = async (to: string, subject: string, text: string) => {
  await transporter.sendMail({
    from: `"Clipper SaaS" <${process.env.SMTP_USER}>`,
    to,
    subject,
    text,
  });
};

export const generateOTP = () =>
  Math.floor(100000 + Math.random() * 900000).toString();
