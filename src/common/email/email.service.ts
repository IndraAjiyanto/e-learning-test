import { Injectable } from '@nestjs/common';
import * as nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  private transporter: nodemailer.Transporter;

  constructor() {
    this.transporter = nodemailer.createTransport({
      host: process.env.MAIL_HOST || 'smtp.gmail.com',
      port: parseInt(process.env.MAIL_PORT || '587'),
      secure: process.env.MAIL_SECURE === 'true',
      auth: {
        user: process.env.MAIL_USER,
        pass: process.env.MAIL_PASSWORD,
      },
    });
  }

  async sendVerificationEmail(
    to: string,
    verificationToken: string,
    username: string,
  ) {
    const baseUrl = (process.env.APP_URL || 'http://localhost:3002').replace(
      /\/users\/?$/,
      '',
    );
    const verificationUrl = `${baseUrl}/users/verify-email?token=${verificationToken}&email=${to}`;
    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Kesatria Academy'}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
      to,
      subject: 'Email Verification - Kesatria Academy',
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Verify Your Email</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          
          <!-- Header -->
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #1e293b 0%, #334155 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">Kesatria Academy</h1>
              <p style="margin: 10px 0 0; color: #e2e8f0; font-size: 14px;">Email Verification</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px;">
              <h2 style="margin: 0 0 20px; color: #1e293b; font-size: 24px; font-weight: 600;">
                Verify Your Email Address
              </h2>
              
              <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                Hi <strong>${username}</strong>,
              </p>
              
              <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                Thank you for registering at Kesatria Academy 🎉  
                Please confirm your email address by clicking the button below:
              </p>

              <!-- Button -->
              <table role="presentation" style="margin: 30px 0;">
                <tr>
                  <td style="border-radius: 8px; background: linear-gradient(135deg, #334155 0%, #1e293b 100%);">
                    <a href="${verificationUrl}" target="_blank" 
                      style="display: inline-block; padding: 16px 40px; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 16px;">
                      Verify Email
                    </a>
                  </td>
                </tr>
              </table>

              <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.6;">
                Or copy and paste this link into your browser:
              </p>
              
              <p style="margin: 0 0 24px; padding: 12px; background-color: #f1f5f9; border-radius: 6px; word-break: break-all;">
                <a href="${verificationUrl}" style="color: #3b82f6; text-decoration: none; font-size: 14px;">
                  ${verificationUrl}
                </a>
              </p>

              <div style="padding: 20px; background-color: #f0f9ff; border-left: 4px solid #0ea5e9; border-radius: 6px; margin: 24px 0;">
                <p style="margin: 0; color: #075985; font-size: 14px; line-height: 1.6;">
                  <strong>ℹ️ Important:</strong> This verification link may expire soon. 
                  If you did not create an account, no further action is required.
                </p>
              </div>

              <p style="margin: 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                Best regards,<br>
                <strong>Kesatria Academy Team</strong>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 30px 40px; background-color: #f8fafc; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px;">
                © ${new Date().getFullYear()} Kesatria Academy. All rights reserved.
              </p>
              <p style="margin: 0; color: #cbd5e1; font-size: 12px;">
                Student Service Center - Your Learning Partner
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`,
    };
    await this.transporter.sendMail(mailOptions);
  }

  async sendAdminVerificationEmail(
    to: string,
    verificationToken: string,
    username: string,
    rawPassword?: string,
  ) {
    const baseUrl = (process.env.APP_URL || 'http://localhost:3002').replace(
      /\/users\/?$/,
      '',
    );
    const verificationUrl = `${baseUrl}/users/verify-email?token=${verificationToken}&email=${to}`;
    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Kesatria Academy'}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
      to,
      subject: 'Welcome to Kesatria Academy - Your Account Details',
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Your Account Details</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          
          <!-- Header -->
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #1e293b 0%, #334155 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">Kesatria Academy</h1>
              <p style="margin: 10px 0 0; color: #e2e8f0; font-size: 14px;">Welcome to Your New Account!</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px;">
              <h2 style="margin: 0 0 20px; color: #1e293b; font-size: 24px; font-weight: 600;">
                Hello ${username},
              </h2>
              
              <p style="margin: 0 0 20px; color: #475569; font-size: 16px; line-height: 1.6;">
                An administrator has created an account for you at Kesatria Academy. Below are your account credentials:
              </p>

              <div style="padding: 20px; background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 6px; margin: 24px 0;">
                <p style="margin: 0 0 10px; color: #1e293b; font-size: 16px;">
                  <strong>Email:</strong> ${to}
                </p>
                <p style="margin: 0 0 10px; color: #1e293b; font-size: 16px;">
                  <strong>Username:</strong> ${username}
                </p>
                <p style="margin: 0; color: #1e293b; font-size: 16px;">
                  <strong>Password:</strong> <span style="font-family: monospace; background: #e2e8f0; padding: 2px 6px; border-radius: 4px;">${rawPassword}</span>
                </p>
              </div>

              <p style="margin: 0 0 24px; color: #475569; font-size: 16px; line-height: 1.6;">
                Before you can log in, you must verify your email address by clicking the button below:
              </p>

              <table role="presentation" style="margin: 0 0 24px; border-collapse: collapse;">
                <tr>
                  <td align="center" style="border-radius: 6px; background-color: #2563eb;">
                    <a href="${verificationUrl}" style="display: inline-block; padding: 14px 28px; color: #ffffff; font-size: 16px; font-weight: 600; text-decoration: none; border-radius: 6px;">
                      Verify Email Address
                    </a>
                  </td>
                </tr>
              </table>

              <div style="padding: 20px; background-color: #fffbeb; border-left: 4px solid #f59e0b; border-radius: 6px; margin: 24px 0;">
                <p style="margin: 0; color: #b45309; font-size: 14px; line-height: 1.6;">
                  <strong>⚠️ Security Notice:</strong> For your security, you will be required to change your password immediately upon your first login.
                </p>
              </div>

              <p style="margin: 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                Best regards,<br>
                <strong>Kesatria Academy Team</strong>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 30px 40px; background-color: #f8fafc; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px;">
                © ${new Date().getFullYear()} Kesatria Academy. All rights reserved.
              </p>
              <p style="margin: 0; color: #cbd5e1; font-size: 12px;">
                Student Service Center - Your Learning Partner
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`,
    };
    await this.transporter.sendMail(mailOptions);
  }

  async sendPasswordResetEmail(
    to: string,
    resetToken: string,
    username: string,
  ) {
    const resetUrl = `${process.env.APP_URL || 'http://localhost:3000'}/reset-password?token=${resetToken}&email=${to}`;

    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Kesatria Academy'}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
      to,
      subject: 'Password Reset Request - Kesatria Academy',
      html: `
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <title>Reset Your Password</title>
        </head>
        <body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
          <table role="presentation" style="width: 100%; border-collapse: collapse;">
            <tr>
              <td align="center" style="padding: 40px 0;">
                <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
                  
                  <!-- Header -->
                  <tr>
                    <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #1e293b 0%, #334155 100%); border-radius: 8px 8px 0 0;">
                      <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">Kesatria Academy</h1>
                      <p style="margin: 10px 0 0; color: #e2e8f0; font-size: 14px;">Student Service Center</p>
                    </td>
                  </tr>

                  <!-- Content -->
                  <tr>
                    <td style="padding: 40px;">
                      <h2 style="margin: 0 0 20px; color: #1e293b; font-size: 24px; font-weight: 600;">Password Reset Request</h2>
                      
                      <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                        Hi <strong>${username}</strong>,
                      </p>
                      
                      <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                        We received a request to reset your password. Click the button below to create a new password:
                      </p>

                      <!-- Button -->
                      <table role="presentation" style="margin: 30px 0;">
                        <tr>
                          <td style="border-radius: 8px; background: linear-gradient(135deg, #334155 0%, #1e293b 100%);">
                            <a href="${resetUrl}" target="_blank" style="display: inline-block; padding: 16px 40px; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 16px;">
                              Reset Password
                            </a>
                          </td>
                        </tr>
                      </table>

                      <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.6;">
                        Or copy and paste this link into your browser:
                      </p>
                      
                      <p style="margin: 0 0 24px; padding: 12px; background-color: #f1f5f9; border-radius: 6px; word-break: break-all;">
                        <a href="${resetUrl}" style="color: #3b82f6; text-decoration: none; font-size: 14px;">${resetUrl}</a>
                      </p>

                      <div style="padding: 20px; background-color: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 6px; margin: 24px 0;">
                        <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.6;">
                          <strong>⚠️ Important:</strong> This link will expire in <strong>2 minutes</strong>. If you didn't request this password reset, please ignore this email or contact support if you have concerns.
                        </p>
                      </div>

                      <p style="margin: 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                        Best regards,<br>
                        <strong>Kesatria Academy Team</strong>
                      </p>
                    </td>
                  </tr>

                  <!-- Footer -->
                  <tr>
                    <td style="padding: 30px 40px; background-color: #f8fafc; border-radius: 0 0 8px 8px; text-align: center;">
                      <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px;">
                        © ${new Date().getFullYear()} Kesatria Academy. All rights reserved.
                      </p>
                      <p style="margin: 0; color: #cbd5e1; font-size: 12px;">
                        Student Service Center - Your Learning Partner
                      </p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
          </table>
        </body>
        </html>
      `,
    };

    const info = (await this.transporter.sendMail(mailOptions)) as {
      messageId?: string;
    };
    return { success: true, messageId: info.messageId };
  }

  async sendInstallmentReminderEmail(params: {
    to: string;
    username: string;
    courseName: string;
    month: number;
    dueAmount: number;
    dueDate: Date;
    remainingInstallments: number;
  }) {
    const { to, username, courseName, month, dueAmount, dueDate } = params;
    const formattedAmount = 'Rp ' + Number(dueAmount).toLocaleString('id-ID');
    const formattedDate = dueDate.toLocaleDateString('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const paymentUrl = `${process.env.APP_URL_LMS || 'http://localhost:3000'}/payment/history`;

    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Kesatria Academy'}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
      to,
      subject: `Pengingat Cicilan - ${courseName} (Bulan ${month})`,
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Reminder Pembayaran Cicilan</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">

          <!-- Header -->
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #1e293b 0%, #334155 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">Kesatria Academy</h1>
              <p style="margin: 10px 0 0; color: #e2e8f0; font-size: 14px;">Reminder Pembayaran Cicilan</p>
            </td>
          </tr>

          <!-- Content -->
          <tr>
            <td style="padding: 40px;">
              <h2 style="margin: 0 0 20px; color: #1e293b; font-size: 24px; font-weight: 600;">
                Halo, ${username} 👋
              </h2>

              <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                Ini adalah pengingat untuk pembayaran cicilan program <strong>${courseName}</strong> Anda.
                Berikut detail pembayaran bulan ini:
              </p>

              <table role="presentation" style="width: 100%; border-collapse: collapse; margin: 24px 0; background-color: #f8fafc; border-radius: 8px;">
                <tr>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 14px;">Program</td>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 14px; font-weight: 600; text-align: right;">${courseName}</td>
                </tr>
                <tr>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 14px;">Cicilan Bulan Ke</td>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 14px; font-weight: 600; text-align: right;">${month}</td>
                </tr>
                <tr>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #475569; font-size: 14px;">Nominal Pembayaran</td>
                  <td style="padding: 16px 24px; border-bottom: 1px solid #e2e8f0; color: #1e293b; font-size: 16px; font-weight: 700; text-align: right;">${formattedAmount}</td>
                </tr>
                <tr>
                  <td style="padding: 16px 24px; color: #475569; font-size: 14px;">Jatuh Tempo</td>
                  <td style="padding: 16px 24px; color: #dc2626; font-size: 14px; font-weight: 600; text-align: right;">${formattedDate}</td>
                </tr>
              </table>

              <table role="presentation" style="margin: 30px 0;">
                <tr>
                  <td style="border-radius: 8px; background: linear-gradient(135deg, #334155 0%, #1e293b 100%);">
                    <a href="${paymentUrl}" target="_blank"
                      style="display: inline-block; padding: 16px 40px; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 16px;">
                      Lakukan Pembayaran
                    </a>
                  </td>
                </tr>
              </table>

              <div style="padding: 20px; background-color: #fef3c7; border-left: 4px solid #f59e0b; border-radius: 6px; margin: 24px 0;">
                <p style="margin: 0; color: #92400e; font-size: 14px; line-height: 1.6;">
                  <strong>⚠️ Penting:</strong> Mohon selesaikan pembayaran cicilan Anda sebelum tanggal jatuh tempo
                  agar akses ke program tetap aktif. Jika sudah membayar, abaikan email ini.
                </p>
              </div>

              <p style="margin: 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                Jika Anda memiliki pertanyaan, silakan hubungi tim kami.
                <br><br>
                Best regards,<br>
                <strong>Kesatria Academy Team</strong>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding: 30px 40px; background-color: #f8fafc; border-radius: 0 0 8px 8px; text-align: center;">
              <p style="margin: 0 0 8px; color: #94a3b8; font-size: 12px;">
                © ${new Date().getFullYear()} Kesatria Academy. All rights reserved.
              </p>
              <p style="margin: 0; color: #cbd5e1; font-size: 12px;">
                Student Service Center - Your Learning Partner
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`,
    };

    await this.transporter.sendMail(mailOptions);
    return { success: true };
  }

  async sendEmailChangeVerification(
    to: string,
    verificationToken: string,
    username: string,
  ) {
    const baseUrl = (process.env.APP_URL || 'http://localhost:3069').replace(
      /\/users\/?$/,
      '',
    );
    const verificationUrl = `${baseUrl}/users/verify-email-change?token=${verificationToken}`;
    const mailOptions = {
      from: `"${process.env.MAIL_FROM_NAME || 'Kesatria Academy'}" <${process.env.MAIL_FROM || process.env.MAIL_USER}>`,
      to,
      subject: 'Confirm Your New Email Address - Kesatria Academy',
      html: `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Confirm New Email</title>
</head>
<body style="margin: 0; padding: 0; font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; background-color: #f5f5f5;">
  <table role="presentation" style="width: 100%; border-collapse: collapse;">
    <tr>
      <td align="center" style="padding: 40px 0;">
        <table role="presentation" style="width: 600px; border-collapse: collapse; background-color: #ffffff; border-radius: 8px; box-shadow: 0 2px 8px rgba(0,0,0,0.1);">
          <tr>
            <td style="padding: 40px 40px 20px; text-align: center; background: linear-gradient(135deg, #1e293b 0%, #334155 100%); border-radius: 8px 8px 0 0;">
              <h1 style="margin: 0; color: #ffffff; font-size: 28px; font-weight: 700;">Kesatria Academy</h1>
              <p style="margin: 10px 0 0; color: #e2e8f0; font-size: 14px;">Email Change Verification</p>
            </td>
          </tr>
          <tr>
            <td style="padding: 40px;">
              <h2 style="margin: 0 0 20px; color: #1e293b; font-size: 24px; font-weight: 600;">
                Confirm Your New Email Address
              </h2>
              <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                Hi <strong>${username}</strong>,
              </p>
              <p style="margin: 0 0 16px; color: #475569; font-size: 16px; line-height: 1.6;">
                You requested to change your Kesatria Academy email address to <strong>${to}</strong>.
                Your current email will remain active until you click the button below:
              </p>
              <table role="presentation" style="margin: 30px 0;">
                <tr>
                  <td style="border-radius: 8px; background: linear-gradient(135deg, #334155 0%, #1e293b 100%);">
                    <a href="${verificationUrl}" target="_blank"
                      style="display: inline-block; padding: 16px 40px; color: #ffffff; text-decoration: none; font-weight: 600; font-size: 16px;">
                      Confirm New Email
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin: 0 0 16px; color: #475569; font-size: 14px; line-height: 1.6;">
                Or copy and paste this link into your browser:
              </p>
              <p style="margin: 0 0 24px; padding: 12px; background-color: #f1f5f9; border-radius: 6px; word-break: break-all;">
                <a href="${verificationUrl}" style="color: #3b82f6; text-decoration: none; font-size: 14px;">
                  ${verificationUrl}
                </a>
              </p>
              <div style="padding: 20px; background-color: #f0f9ff; border-left: 4px solid #0ea5e9; border-radius: 6px; margin: 24px 0;">
                <p style="margin: 0; color: #075985; font-size: 14px; line-height: 1.6;">
                  <strong>Important:</strong> This verification link expires in 15 minutes. If you did not request this change, you can safely ignore this email.
                </p>
              </div>
              <p style="margin: 0; color: #64748b; font-size: 14px; line-height: 1.6;">
                Best regards,<br>
                <strong>Kesatria Academy Team</strong>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
`,
    };
    await this.transporter.sendMail(mailOptions);
  }
}
