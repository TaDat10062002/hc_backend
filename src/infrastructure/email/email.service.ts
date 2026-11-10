import { Injectable } from '@nestjs/common';
import nodemailer from 'nodemailer';

@Injectable()
export class EmailService {
  async send(
    credentials: { user: string; password: string },
    message: { to: string; subject: string; text: string },
  ): Promise<void> {
    await nodemailer
      .createTransport({
        service: 'gmail',
        auth: { user: credentials.user, pass: credentials.password },
      })
      .sendMail({ from: credentials.user, ...message });
  }
}
