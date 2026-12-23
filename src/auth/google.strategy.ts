import { BadRequestException, Injectable } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Profile, Strategy, VerifyCallback } from 'passport-google-oauth20';
import { AuthService } from './auth.service';
import { isGoogleLoginConfigured } from './mappers/auth.mapper';

export { isGoogleLoginConfigured };

@Injectable()
export class GoogleStrategy extends PassportStrategy(Strategy, 'google') {
  constructor(private readonly authService: AuthService) {
    const clientID =
      process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
      'GOOGLE_LOGIN_NOT_CONFIGURED';
    const clientSecret =
      process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
      'GOOGLE_LOGIN_NOT_CONFIGURED';
    const baseUrl = (
      process.env.APP_URL_LMS ||
      process.env.APP_URL ||
      'http://localhost:3000'
    )
      .replace(/\/users\/?$/, '')
      .replace(/\/$/, '');
    const callbackURL =
      process.env.GOOGLE_LOGIN_CALLBACK_URL?.trim() ||
      `${baseUrl}/auth/google/callback`;

    super({
      clientID,
      clientSecret,
      callbackURL,
      scope: ['email', 'profile'],
      state: true,
    });
  }

  async validate(
    _accessToken: string,
    _refreshToken: string,
    profile: Profile,
    done: VerifyCallback,
  ): Promise<void> {
    try {
      const primaryEmail = profile.emails?.[0];
      const email = primaryEmail?.value?.trim().toLowerCase();
      const isEmailVerified = Boolean(
        profile._json?.email_verified ?? primaryEmail?.verified,
      );

      if (!email || !isEmailVerified) {
        done(
          new BadRequestException(
            'Akun Google Anda tidak memiliki email yang terverifikasi.',
          ),
          false,
        );
        return;
      }

      const rawPicture =
        profile.photos?.[0]?.value ??
        (typeof profile._json?.picture === 'string'
          ? profile._json.picture
          : null);
      const picture = rawPicture?.trim() || null;
      const user = await this.authService.validateOrCreateGoogleUser({
        googleId: profile.id,
        email,
        name: profile.displayName,
        picture,
      });

      done(null, user);
    } catch (error) {
      done(error instanceof Error ? error : new Error('Google login failed'));
    }
  }
}
