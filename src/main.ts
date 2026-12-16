import 'dotenv/config';
import { NestFactory, Reflector } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { join } from 'path';
import { AppModule } from './app.module';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import methodOverride from 'method-override';
import session from 'express-session';
import passport from 'passport';
import { RolesGuard } from './common/guards/roles.guard';
import flash from 'connect-flash';
import { ForbiddenExceptionFilter } from './common/filters/forbidden-exception.filter';
import { NotFoundExceptionFilter } from './common/filters/not-found-exception.filter';
import { InternalServerErrorExceptionFilter } from './common/filters/internal-server-error.filter';
import cookieParser from 'cookie-parser';
import { json, urlencoded, NextFunction, Request, Response } from 'express';
import { engine } from 'express-handlebars';
import connectPgSimple from 'connect-pg-simple';
import { hbsHelpers } from './common/helpers';
import {
  readFlashToast,
  readFlashToastError,
  readFlashToastWarning,
  readFlashToastInfo,
} from './common/utils/toast.util';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const isProduction = process.env.NODE_ENV === 'production';

  // App selalu di belakang reverse proxy (nginx). Tanpa ini req.ip berisi IP
  // proxy dan req.secure selalu false (cookie `secure: 'auto'` di bawah tidak
  // akan pernah menyala). Nilai = jumlah proxy di depan app: 1 untuk PM2 di
  // belakang nginx host, 2 untuk Docker (nginx host -> nginx container).
  app.set('trust proxy', Number(process.env.TRUST_PROXY_HOPS ?? 1));

  // SIGTERM dari `docker stop` / rolling deploy: tutup koneksi DB & Chromium
  // dengan rapi, bukan dibunuh paksa di tengah request.
  app.enableShutdownHooks();

  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  // Global filters
  app.useGlobalFilters(new InternalServerErrorExceptionFilter());
  app.useGlobalFilters(new ForbiddenExceptionFilter());
  app.useGlobalFilters(new NotFoundExceptionFilter());

  // Static assets (Shared CORS header for canvas & PDF generation)
  const staticDirs = [
    {
      path: join(process.cwd(), 'src', 'common', 'public'),
      prefix: '/public/',
    },
    { path: join(process.cwd(), 'uploads'), prefix: '/uploads/' },
    { path: join(process.cwd(), 'public', 'asset'), prefix: '/asset/' },
    { path: join(process.cwd(), 'src', 'common', 'assets'), prefix: '/asset/' },
  ];

  staticDirs.forEach(({ path, prefix }) => {
    app.useStaticAssets(path, {
      prefix,
      setHeaders: (res: Response) =>
        res.set('Access-Control-Allow-Origin', '*'),
    });
  });

  // Cookie parser
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  app.use(cookieParser());

  const swaggerConfig = new DocumentBuilder()
    .setTitle('E-Learning API')
    .setDescription('API documentation for the e-learning application')
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const swaggerDocument = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api-docs', app, swaggerDocument);

  // Konfigurasi Handlebars — helpers via agregator 1 pintu (src/common/helpers/index.ts)
  app.engine(
    'hbs',
    engine({
      extname: '.hbs',
      defaultLayout: 'main',
      layoutsDir: join(process.cwd(), 'src', 'views', 'layouts'),
      partialsDir: join(process.cwd(), 'src', 'views', 'partials'),
      helpers: hbsHelpers,
    }),
  );

  app.setBaseViewsDir(join(process.cwd(), 'src', 'views'));
  app.setViewEngine('hbs');
  app.set('view cache', process.env.NODE_ENV === 'production');

  const PgSession = connectPgSimple(session);

  const sessionSecret = process.env.SESSION_SECRET;
  if (isProduction && !sessionSecret) {
    // Tidak di-throw supaya deploy lama (PM2) tidak langsung mati; compose
    // production sudah mewajibkan variabel ini lewat ${SESSION_SECRET:?}.
    console.warn(
      '[security] SESSION_SECRET belum di-set, memakai secret bawaan. Generate: openssl rand -hex 32',
    );
  }

  // eslint-disable-next-line @typescript-eslint/no-unsafe-call
  app.use(methodOverride('_method'));
  app.use(
    session({
      store: new PgSession({
        conObject: {
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT),
          user: process.env.DB_USERNAME,
          password: process.env.DB_PASSWORD,
          database: process.env.DB_NAME,
          // Pool terpisah dari TypeORM; ikut dihitung ke max_connections Postgres.
          max: Number(process.env.SESSION_DB_POOL_MAX ?? 10),
        },
        tableName: 'web_sessions',
        createTableIfMissing: true,
      }),
      secret: sessionSecret || 'rahasia-super',
      resave: false,
      saveUninitialized: false,
      rolling: true,
      cookie: {
        maxAge: 7200000, // 2 jam (2 * 60 * 60 * 1000 ms) idle timeout dengan rolling session
        httpOnly: true,
        sameSite: 'lax',
        // 'auto' = Secure hanya saat request datang lewat HTTPS (dibaca dari
        // X-Forwarded-Proto via trust proxy), jadi akses http lokal tetap jalan.
        secure: 'auto',
      },
    }),
  );

  // Proteksi CSRF (Cross-Site Request Forgery): Verifikasi Origin/Referer untuk request mutasi (POST, PUT, DELETE, PATCH)
  app.use((req: Request, res: Response, next: NextFunction) => {
    const safeMethods = ['GET', 'HEAD', 'OPTIONS'];
    if (safeMethods.includes(req.method)) {
      return next();
    }

    // Kecualikan webhook pembayaran pihak ketiga yang divalidasi token tersendiri
    if (
      req.path.startsWith('/invoice/webhook') ||
      req.path.startsWith('/webhook')
    ) {
      return next();
    }

    const host = req.headers.host;
    const origin = req.headers.origin;
    const referer = req.headers.referer;

    if (origin) {
      try {
        const originUrl = new URL(origin);
        if (originUrl.host !== host) {
          return res.status(403).json({
            statusCode: 403,
            message: 'Forbidden: Permintaan lintas domain (CSRF) ditolak.',
          });
        }
      } catch {
        return res.status(403).json({
          statusCode: 403,
          message: 'Forbidden: Format origin tidak valid.',
        });
      }
      return next();
    }

    if (referer) {
      try {
        const refererUrl = new URL(referer);
        if (refererUrl.host !== host) {
          return res.status(403).json({
            statusCode: 403,
            message: 'Forbidden: Permintaan lintas domain (CSRF) ditolak.',
          });
        }
      } catch {
        return res.status(403).json({
          statusCode: 403,
          message: 'Forbidden: Format referer tidak valid.',
        });
      }
      return next();
    }

    next();
  });

  app.use(flash());

  // Sesi disimpan di Postgres (connect-pg-simple), jadi penulisannya asinkron:
  // express-session baru menulis sesi saat res.end(), sesudah response terkirim.
  // Pada POST -> redirect, browser mengikuti Location seketika (terukur 0ms jeda),
  // sehingga GET berikutnya sempat membaca sesi LAMA dan flash yang baru ditulis
  // hilang — notifikasi tidak pernah muncul. Tunggu sesi tersimpan dulu baru
  // kirim redirect. Dipasang global supaya berlaku untuk semua controller dan
  // kedua kanal notifikasi (flash `success` lama maupun flash `toast` baru).
  app.use((req: Request, res: Response, next: NextFunction) => {
    const redirect = res.redirect.bind(res) as (url: string) => void;

    res.redirect = ((url: string) => {
      if (
        res.headersSent ||
        (res as unknown as { __redirected?: boolean }).__redirected
      )
        return;
      (res as unknown as { __redirected?: boolean }).__redirected = true;
      if (!req.session) return redirect(url);

      req.session.save((err) => {
        if (err) console.error('Gagal menyimpan sesi sebelum redirect:', err);
        if (!res.headersSent) {
          redirect(url);
        }
      });
    }) as Response['redirect'];

    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.locals.success = req.flash('success');
    res.locals.error = req.flash('error');
    res.locals.info = req.flash('info');
    res.locals.warning = req.flash('warning');
    // Key terpisah dari 'success': partial `sweetalert` merender 'success'
    // sebagai toast sendiri, jadi ini mencegah dua notifikasi untuk satu aksi.
    res.locals.toast = readFlashToast(req);
    res.locals.toastError = readFlashToastError(req);
    res.locals.toastWarning = readFlashToastWarning(req);
    res.locals.toastInfo = readFlashToastInfo(req);
    next();
  });

  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  app.use(passport.initialize());
  // eslint-disable-next-line @typescript-eslint/no-unsafe-call, @typescript-eslint/no-unsafe-member-access
  app.use(passport.session());

  // Dynamic session timeout:
  // - super_admin & admin: 2 jam (7.200.000 ms) idle timeout dengan rolling session
  // - user biasa: 1 jam (3.600.000 ms)
  app.use((req: Request, res: Response, next: NextFunction) => {
    if (req.user && req.session?.cookie) {
      const isAdmin =
        req.user.role === 'super_admin' || req.user.role === 'admin';
      const targetMaxAge = isAdmin ? 7200000 : 3600000;
      if (req.session.cookie.originalMaxAge !== targetMaxAge) {
        req.session.cookie.maxAge = targetMaxAge;
      }
    }
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.locals.isAuthenticated =
      typeof (req as Request & { isAuthenticated?: () => boolean })
        .isAuthenticated === 'function'
        ? Boolean(
            (
              req as Request & { isAuthenticated?: () => boolean }
            ).isAuthenticated?.(),
          )
        : Boolean(req.user);
    next();
  });

  app.use((req: Request, res: Response, next: NextFunction) => {
    // Default to 'en' so this matches nestjs-i18n's fallbackLanguage: a cookie-less
    // visitor gets one consistent language across both t() and getByLang().
    const cookies = req.cookies as { lang?: string } | undefined;
    const lang = cookies?.lang || 'en';
    res.locals.currentLang = lang;
    res.locals.lang = lang;
    // Auth screens (login/register/forgot/reset/verify) render over a photo bg -
    // navbar must be transparent there. Checked server-side so no Alpine flash.
    res.locals.isAuthPage =
      /^\/(login|register|session-expired)(\/|$)/.test(req.path) ||
      /^\/users\/(forgot-password|reset-password|send-verify-email|verify-email)(\/|$)/.test(
        req.path,
      );
    next();
  });

  app.useGlobalGuards(new RolesGuard(app.get(Reflector)));

  await app.listen(process.env.PORT ?? 3000);

  // Keep-alive Node harus lebih lama dari keepalive_timeout upstream nginx,
  // kalau tidak Node menutup socket duluan dan nginx sesekali membalas 502.
  const server = app.getHttpServer();
  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 66_000;
}

void bootstrap();
