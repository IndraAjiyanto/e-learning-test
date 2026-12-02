# Blueprint Implementasi: Login dengan Akun Google (OAuth 2.0) & Pending Email Verification

Dokumen ini berisi rencana teknis lengkap dan siap-eksekusi untuk menambahkan fitur **Login / Register dengan Akun Google** serta **Flow Pending Email Verification** di repositori `e-learning_test`, tanpa merusak alur autentikasi eksisting maupun struktur/relasi data yang sudah berjalan.

> **Status:** Sudah diimplementasikan (**diselaraskan dengan kode aktual**).

---

## 1. Keputusan Final (Sudah Dikonfirmasi Pemilik Sistem)

1. **Library OAuth:** Gunakan `passport-google-oauth20` (+ `@types/passport-google-oauth20`) mengikuti pola `PassportStrategy` yang sudah dipakai oleh `LocalStrategy` (`src/auth/local.strategy.ts`).
2. **Variabel Environment:** Gunakan `GOOGLE_OAUTH_CLIENT_ID` dan `GOOGLE_OAUTH_CLIENT_SECRET` (sudah tersedia di blok Google OAuth pada `.env.example`), serta tambahkan `GOOGLE_LOGIN_CALLBACK_URL` di `.env` / `.env.example` (contoh lokal: `http://localhost:3069/auth/google/callback`, dengan fallback `${APP_URL_LMS || APP_URL || 'http://localhost:3000'}/auth/google/callback`).
3. **Skema Tabel `user`:**
   - Tambah `googleId` (`varchar`, nullable, unique).
   - Ubah `password` menjadi `nullable` (`varchar`, nullable).
   - Tambah `pendingEmail` (`varchar`, nullable), `pendingEmailToken` (`varchar`, nullable), dan `pendingEmailExpires` (`timestamp`, nullable).
   - Tidak ada perubahan pada tabel/relasi lain (`userCourses`, `biodata`, `payments`, `registrations`, `logbook`, `certificates`, dll.).
4. **Batasan Role:** Login Google **hanya untuk role `'user'` (student)**. Jika email terdaftar memiliki role `'admin'` atau `'super_admin'`, login Google **ditolak** dan diarahkan kembali ke `/login` dengan pesan error bahwa akun admin wajib login manual.
5. **Auto-Link Akun Lama:** Jika email Google (`email_verified === true`) sudah terdaftar secara manual dengan role `'user'`, akun otomatis dihubungkan (`googleId` diisi), status `isVerified` diset `true` (jika sebelumnya `false`), dan foto `profile` diisi dari Google hanya jika `user.profile` masih `null`.
6. **Auto-Register User Baru:** Jika email Google belum ada di database, sistem otomatis membuat akun baru dengan `role: 'user'`, `isVerified: true`, `password: null`, `googleId`, `profile` dari foto Google, serta `username` auto-generated unik (3–30 karakter sesuai `IDX_user_username_unique_lower`).
7. **Tampilan Tombol Google:** Ditampilkan pada halaman **Login** (`src/views/login.hbs`) dan **Register** (`src/views/regis.hbs`) melalui komponen `src/views/partials/components/ui/auth/index.hbs`.
8. **Set Password untuk User Google:** User yang mendaftar lewat Google (`password === null`) boleh mengatur password baru melalui tab **Ubah Password** (`src/views/partials/components/ui/profile/change_password/index.hbs`) **tanpa mengisi `currentPassword`** (mode _Set Password_).
9. **Edit Email di Profil (Flow Pending Email):** Email di profil boleh diubah, namun email lama tetap aktif sampai user mengklik link verifikasi yang dikirim ke email baru (`pendingEmail`). Setelah link verifikasi diklik, `email` berpindah ke email baru dan `googleId` di-unlink jika email baru berbeda.

---

## 2. Konteks Arsitektur Eksisting (Hasil Inspeksi Kode)

Catatan penting agar implementasi tidak bentrok dengan mekanisme yang sudah ada:

- **Session & Passport (`src/main.ts`, `src/auth/session.serializer.ts`):**
  - Aplikasi memakai `express-session` + `connect-pg-simple` (tabel `web_sessions`), `passport.initialize()`, `passport.session()`.
  - `SessionSerializer` menyimpan `user.id` (UUID) ke session dan memanggil `usersService.findOne(id)` saat `deserializeUser`.
  - `src/main.ts` membungkus `res.redirect` global agar memanggil `req.session.save(...)` sebelum mengirim header `Location` (krusial agar `flashToast` tidak hilang setelah redirect).
  - `src/main.ts` menerapkan CSRF check untuk method mutasi (`POST`, `PUT`, `DELETE`, `PATCH`) via `Origin`/`Referer`; endpoint OAuth (`GET /auth/google`, `GET /auth/google/callback`, `GET /users/verify-email-change`) memakai `GET` sehingga aman.
  - `src/main.ts` mendeteksi `res.locals.isAuthPage` via regex path, dan memasang global `RolesGuard`.
- **Middleware Autentikasi (`src/app.module.ts`, `src/auth/auth.middleware.ts`):**
  - `AuthMiddleware` berjalan pada `*` kecuali daftar di `.exclude(...)`. Jika rute baru tidak dimasukkan ke `.exclude(...)`, user yang belum login akan otomatis di-redirect ke `/session-expired` (lalu `/login`).
- **Toast & Flash (`src/common/utils/toast.util.ts`):**
  - Redirect setelah login/error di `AuthController` dan `UsersController` menggunakan `flashToast`, `flashToastError`, `flashToastWarning`, dan `flashToastInfo`.
- **Aturan Username (`src/common/utils/username.util.ts` & migrasi `1792600000000-AddUniqueIndexToUserUsername.ts`):**
  - `USERNAME_MIN_LENGTH = 3`, `USERNAME_MAX_LENGTH = 30`.
  - DB memiliki unique index `IDX_user_username_unique_lower` pada `LOWER(TRIM("username"))`.
- **Password & Hook Entity (`src/entities/user.entity.ts`, `src/common/utils/password.util.ts`):**
  - `assertStrongPassword` mewajibkan minimal 8 karakter, huruf besar, huruf kecil, angka, dan karakter spesial.
  - `@BeforeInsert() hashPassword()` di `user.entity.ts` saat ini memanggil `bcrypt.hash(this.password, 10)` tanpa memeriksa apakah `this.password` bernilai `null`. **Wajib diperbaiki** sebelum mengizinkan `password: null`.
- **Migrasi (`src/data-source.ts`, `package.json`):**
  - `SYNCHRONIZE` default `false`. Perubahan skema DB harus lewat file migrasi di `src/database/migrations/` dan dijalankan via `npm run migration:run` (yang otomatis menjalankan `npm run build` lebih dulu).

---

## 3. Detail Implementasi Langkah demi Langkah

### Fase 1: Dependensi & Konfigurasi Environment

1. **Install library Passport Google OAuth 2.0:**
   ```bash
   npm install passport-google-oauth20
   npm install -D @types/passport-google-oauth20
   ```
2. **Perbarui `.env.example`:**
   Pastikan `GOOGLE_OAUTH_CLIENT_ID` dan `GOOGLE_OAUTH_CLIENT_SECRET` tersedia (menggunakan key Google OAuth yang sudah ada di `.env.example`), lalu tambahkan:
   ```env
   GOOGLE_LOGIN_CALLBACK_URL=http://localhost:3069/auth/google/callback
   ```
   _(Ingatkan user untuk mengisi `GOOGLE_OAUTH_CLIENT_ID`, `GOOGLE_OAUTH_CLIENT_SECRET`, dan `GOOGLE_LOGIN_CALLBACK_URL` di `.env` lokal/server dari Google Cloud Console -> Authorized redirect URIs)._

---

### Fase 2: Entity & Migrasi Database

1. **Edit `src/entities/user.entity.ts`:**
   - Ubah kolom `password`:
     ```ts
     @Column({ type: 'varchar', nullable: true })
     @Exclude()
     password: string | null;
     ```
   - Tambah kolom baru:

     ```ts
     @Column({ type: 'varchar', nullable: true, unique: true })
     googleId: string | null;

     @Column({ type: 'varchar', nullable: true })
     pendingEmail: string | null;

     @Column({ type: 'varchar', nullable: true })
     pendingEmailToken: string | null;

     @Column({ type: 'timestamp', nullable: true })
     pendingEmailExpires: Date | null;
     ```

   - Perbarui hook `@BeforeInsert()` (`hashPassword`):
     ```ts
     @BeforeInsert()
     async hashPassword() {
       if (this.password && !this.password.startsWith('$2b$')) {
         this.password = await bcrypt.hash(this.password, 10);
       }
     }
     ```
     _(Hook `@BeforeUpdate()` sudah mengecek `if (this.password && !this.password.startsWith('$2b$'))`.)_

2. **Buat file migrasi baru `src/database/migrations/<timestamp>-AddGoogleAuthAndPendingEmailToUser.ts`:**
   Gunakan `Date.now()` (atau format timestamp 13 digit lebih besar dari `1792600000000`, misal `1792700000000`):
   - `up(queryRunner)`:
     - `ALTER TABLE "user" ALTER COLUMN "password" DROP NOT NULL`
     - `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "googleId" character varying`
     - `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_user_google_id_unique" ON "user" ("googleId") WHERE "googleId" IS NOT NULL`
     - `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmail" character varying`
     - `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmailToken" character varying`
     - `ALTER TABLE "user" ADD COLUMN IF NOT EXISTS "pendingEmailExpires" timestamp`
   - `down(queryRunner)`:
     - Drop kolom `pendingEmailExpires`, `pendingEmailToken`, `pendingEmail`, drop index `IDX_user_google_id_unique`, drop kolom `googleId`.
     - Untuk `password`: hati-hati saat revert jika sudah ada row `password IS NULL` (hanya `SET NOT NULL` jika tidak ada row null, atau lempar error informatif sesuai gaya migrasi `1792600000000`).
    - _(Catatan: migrasi `1792600000000-AddUniqueIndexToUserUsername.ts` juga otomatis melakukan deduplikasi `username` lama dengan suffix `_<id>` sebelum membuat `IDX_user_username_unique_lower`)._

---

### Fase 3: Backend Google OAuth (`src/auth/` & `src/app.module.ts`)

1. **Buat `src/auth/google.strategy.ts`:**
   - Extend `PassportStrategy(Strategy, 'google')` dari `passport-google-oauth20`.
   - Ambil `clientID`, `clientSecret` dari `process.env.GOOGLE_OAUTH_CLIENT_ID` dan `GOOGLE_OAUTH_CLIENT_SECRET`, serta `callbackURL` dari `process.env.GOOGLE_LOGIN_CALLBACK_URL` (fallback ke `${APP_URL_LMS || APP_URL || 'http://localhost:3000'}/auth/google/callback`).
   - **Penting (Anti-Crash Saat Startup):** Jika `clientID`/`clientSecret` belum diisi di `.env` (misal di environment test/CI atau dev sebelum setup GCP), `passport-oauth2` melempar error di `super(...)` bila `clientID` kosong! Untuk mencegah server gagal boot saat env belum diset:
     - Berikan fallback dummy placeholder `'GOOGLE_LOGIN_NOT_CONFIGURED'` di `super()`, dan sediakan helper `isGoogleLoginConfigured()` sehingga `AuthController` menolak akses `/auth/google` maupun `/auth/google/callback` dengan `flashToastError` jika env belum dikonfigurasi.
   - Opsi `super(...)`:
     - `scope: ['email', 'profile']`
     - `state: true` (otomatis menyimpan state acak di `req.session` oleh `passport-oauth2` sebagai proteksi CSRF OAuth; pastikan `express-session` aktif sebelum `passport.initialize()`, yang memang sudah benar di `src/main.ts`).
   - Method `validate(_accessToken, _refreshToken, profile, done)`:
     - Ambil `googleId = profile.id`.
     - Ambil primary email dari `profile.emails?.[0]`, cek `emailObj?.value` dan verifikasi status email dari `profile._json?.email_verified ?? emailObj?.verified`.
     - Jika email kosong atau tidak terverifikasi (`!email || !isEmailVerified`), panggil `done(new BadRequestException('Akun Google Anda tidak memiliki email yang terverifikasi.'), false)`.
     - Ambil `displayName = profile.displayName` dan `picture = profile.photos?.[0]?.value ?? null`.
     - Panggil `const user = await this.authService.validateOrCreateGoogleUser({ googleId, email, name: displayName, picture })`.
     - Kembalikan `done(null, user)`.

2. **Perbarui `src/auth/auth.service.ts`:**
   - **Perbaiki `validateUser(email, password)`:**
     ```ts
     const user = await this.userService.findByEmail(email);
     if (!user) {
       throw new BadRequestException('Invalid email or password');
     }
     if (!user.password) {
       throw new BadRequestException(
         'This account was registered with Google. Please sign in with Google or set a password via Forgot Password.',
       );
     }
     if (await bcrypt.compare(password, user.password)) {
       return user;
     }
     throw new BadRequestException('Invalid email or password');
     ```
     _(Tambahan opsional: normalisasi trim/lowercase pencarian email bila perlu, tanpa merusak pencarian eksisting)._
   - **Tambah `validateOrCreateGoogleUser(payload: { googleId: string; email: string; name?: string; picture?: string | null }): Promise<User>`:**
     1. Normalisasi `email = payload.email.trim().toLowerCase()`.
     2. Cari user berdasarkan `googleId`:
        ```ts
        let user = await this.userRepository.findOne({
          where: { googleId: payload.googleId },
        });
        ```
     3. Jika tidak ketemu, cari berdasarkan `email` (gunakan query case-insensitive `LOWER(TRIM(user.email)) = :email` agar aman terhadap huruf besar/kecil di data lama):
        ```ts
        if (!user) {
          user = await this.userRepository
            .createQueryBuilder('user')
            .where('LOWER(TRIM(user.email)) = :email', { email })
            .getOne();
        }
        ```
     4. **Jika `user` ditemukan:**
        - **Cek role:** Jika `user.role !== 'user'` (`'admin'` atau `'super_admin'`), lempar `BadRequestException('Google login is only available for student accounts. Please sign in with your email and password.')`.
        - **Account Linking:**
          - Jika `!user.googleId`: set `user.googleId = payload.googleId`.
          - Jika `!user.isVerified`: set `user.isVerified = true`, `user.verificationToken = null`, `user.verificationTokenExpires = null`.
          - Jika `!user.profile && payload.picture`: set `user.profile = payload.picture`.
          - Simpan jika ada perubahan (`await this.userRepository.save(user)`).
        - Kembalikan `user`.
     5. **Jika `user` belum ada (Auto-Register):**
        - Generate `username` unik 3–30 karakter lewat helper `generateUniqueUsername(payload.name, email)`:
          - Bersihkan karakter non-printable/spasi berlebih; jika < 3 karakter gunakan prefix dari local-part email atau `'user'`; potong maksimal 24 karakter agar ada ruang untuk suffix angka jika bentrok; uji ketersediaan dengan `userService.assertUsernameAvailable`, jika terpakai tambahkan `_${random4Digits}` hingga tersedia (maksimal beberapa percobaan, plus tangkap `isUsernameUniqueViolation(error)` untuk retry).
        - Buat & simpan entity `User`:
          ```ts
          const newUser = this.userRepository.create({
            username,
            email,
            googleId: payload.googleId,
            password: null,
            profile: payload.picture ?? null,
            role: 'user',
            isVerified: true,
          });
          return await this.userRepository.save(newUser);
          ```

3. **Perbarui `src/auth/auth.module.ts`:**
   - Daftarkan `GoogleStrategy` di `providers`.

4. **Perbarui `src/auth/auth.controller.ts`:**
   - Buat guard atau custom wrapper untuk Google OAuth agar error dari Google (misal user klik _Cancel_ di Google Consent Screen, atau admin ditolak oleh `validateOrCreateGoogleUser`, atau `state` invalid) **tidak melempar halaman 500/403**, melainkan selalu redirect ke `/login` dengan `flashToastError(...)`.
     - Cara paling bersih di NestJS: gunakan `passport.authenticate('google', ...)` custom callback di route handler atau `AuthGuard('google')` + exception handling di callback:
       - **`GET auth/google`**:
         - Dekorator `@DenyRoles('super_admin', 'admin')` + `@UseGuards(RateLimiterGuard)` (`limit: 10, ttlSeconds: 60`).
         - Jika `req.user && req.user.isVerified`, redirect langsung sesuai role seperti `getLogin()`.
         - Jika `!isGoogleLoginConfigured()`, `flashToastError` dan redirect `/login`.
         - Jalankan `passport.authenticate('google', { scope: ['email', 'profile'], prompt: 'select_account' })(req, res, next)`.
       - **`GET auth/google/callback`**:
         - Pasang `@UseGuards(RateLimiterGuard)` (`limit: 10, ttlSeconds: 60`) dan cek `!isGoogleLoginConfigured()`.
         - Panggil `passport.authenticate('google', (err, user, info) => { ... })`:
           - Jika `err` atau `!user`: ekstrak pesan error (atau fallback `'Google login was cancelled or failed.'`), panggil `flashToastError(req, 'Login Failed', message)`, return `res.redirect('/login')`.
           - Cek ulang `if (user.role !== 'user')`: `flashToastError` dan redirect `/login`.
           - Jika sukses:
             - Panggil `passportReq.login(user, (loginErr) => { ... })`.
             - Set `req.session.cookie.maxAge = 3600000` (1 jam untuk role `user`).
             - Panggil `this.userActivityService.markActive(user.id, req.sessionID).catch(() => undefined)`.
             - Redirect ke `/users/profile`.

5. **Perbarui `src/app.module.ts`:**
   - Tambahkan `'/auth/google'` dan `'/auth/google/callback'` ke `AuthMiddleware.exclude(...)`.
   - Tambahkan juga `'/users/verify-email-change'` ke `AuthMiddleware.exclude(...)`.

---

### Fase 4: Set Password & Flow Pending Email (`src/users/`, `src/common/email/`)

1. **Edit `src/users/dto/update-password.dto.ts`:**

   ```ts
   export class UpdatePasswordDto {
     @IsOptional()
     @IsString()
     currentPassword?: string;

     @IsString()
     newPassword: string;

     @IsString()
     confirmPassword: string;
   }
   ```

2. **Edit `src/users/users.service.ts` (`updatePassword`):**
   - Validasi `newPassword === confirmPassword` dan `assertStrongPassword(newPassword)`.
   - Ambil `user = await this.userRepository.findOne({ where: { id } })`.
   - Jika `user.password` tidak null (`Boolean(user.password)`):
     - Wajibkan `updatePasswordDto.currentPassword` terisi dan cocok dengan `bcrypt.compare(currentPassword, user.password)`. Jika tidak, lempar `BadRequestException('Old password is incorrect')`.
   - Jika `user.password` null (mode _Set Password_ untuk user Google):
     - Lewati pengecekan `currentPassword`.
   - Hash `newPassword`, simpan ke `user.password`, set `user.resetPasswordToken = null`.

3. **Tambah template email di `src/common/email/email.service.ts`:**
   - Tambah method `sendEmailChangeVerification(to: string, token: string, username: string)`:
     - Gunakan gaya HTML template yang sama dengan `sendVerificationEmail`.
     - Link verifikasi mengarah ke `${baseUrl}/users/verify-email-change?token=${token}`.
     - Jelaskan bahwa link berlaku 15 menit dan email lama tetap aktif hingga tautan diklik.

4. **Implementasi Pending Email di `src/users/users.service.ts` & `src/users/users.controller.ts`:**
   - **Saat `PATCH /users/:id` (`UsersController.update` -> `UsersService.updateSelfAccount`):**
     - Mendukung response JSON (`application/json`) maupun redirect.
     - Jika `updateUserDto.email` dikirim (untuk update profil sendiri oleh user):
       - Normalisasi `nextEmail = updateUserDto.email.trim().toLowerCase()`.
       - Bandingkan dengan `user.email.trim().toLowerCase()`.
       - Jika **sama**, jangan lakukan proses pending email (hanya update `username` bila berubah).
       - Jika **berbeda**:
         - Cek apakah `nextEmail` sudah digunakan oleh user lain (`email` atau `pendingEmail` yang belum stale dengan `id != userId`, case-insensitive). Jika sudah dipakai, lempar `BadRequestException('Email is already registered or pending verification by another account.')`.
         - `email` dipisahkan dari `rest` agar `user.email` **tidak langsung berubah**.
         - Buat `rawToken = crypto.randomBytes(32).toString('hex')` dan `hashedToken = sha256(rawToken)`.
         - Set `user.pendingEmail = nextEmail`, `user.pendingEmailToken = hashedToken`, `user.pendingEmailExpires = new Date(Date.now() + EMAIL_CHANGE_TOKEN_TTL_MS)` (15 menit).
         - Simpan `user` (dan `username` jika ikut diubah).
         - Kirim email ke `nextEmail` via `emailService.sendEmailChangeVerification(nextEmail, rawToken, user.username)`. Jika kirim email gagal, rollback `pendingEmail`, `pendingEmailToken`, `pendingEmailExpires` ke `null` dan lempar error yang jelas.
         - Kembalikan `{ user, emailVerificationSent: true, pendingEmail: nextEmail }` agar `UsersController.update` menampilkan `flashToastInfo` yang tepat (atau jika hanya `username` yang berubah, tampilkan `flashToast('Account Updated', ...)` seperti biasa).
     - `UsersService` juga menyediakan `cleanupExpiredPendingEmails()` dan pembersihan otomatis di `findOne()` untuk `pendingEmail` yang sudah melewati masa retensi (`PENDING_EMAIL_RETENTION_MS = 24 jam`).
   - **Endpoint baru `GET /users/verify-email-change` di `UsersController`:**
     - Validasi `@Query('token') token: string`.
     - Panggil `usersService.verifyEmailChange(token)`:
       - Hash token (`sha256`), cari user dengan `pendingEmailToken = hashedToken` dan `pendingEmailExpires > NOW()`.
       - Jika tidak ditemukan/expired, lempar `BadRequestException('Invalid or expired verification token')`.
       - Cek ulang keunikan `user.pendingEmail` terhadap user lain (race condition guard).
       - Jika `user.googleId` ada dan email baru berbeda dari `user.email`, set `user.googleId = null` (unlink Google lama agar tidak sinkron ke email yang salah; user dapat link ulang dengan akun Google email barunya).
       - Set `user.email = user.pendingEmail`, `user.isVerified = true`, dan null-kan `pendingEmail`, `pendingEmailToken`, `pendingEmailExpires`.
       - Simpan user.
     - Redirect ke `/users/profile?tab=profile` (untuk role `'user'`), `/users/profile` (untuk admin/super_admin), atau `/login` jika belum login, disertai `flashToast('Email Updated', 'Your new email address has been verified and updated.')`.
     - Jika gagal/expired, redirect ke target fallback yang sama dengan `flashToastError`.

5. **Pastikan view Profil mengetahui status `hasPassword` dan `pendingEmail` secara aman:**
   - Pada `UsersController`: `usersService.findOne(id)` mengembalikan entity `User`. **Jangan pernah** kirim string hash `user.password` ke client JS (`profile/index.hbs` atau template lainnya); cukup kirim boolean `hasPassword: Boolean(user.password)` di `profile()`, `passwordFragment()`, dan `editPassword()`.
   - Pastikan `@Exclude()` pada `password` tetap terjaga dan tidak ada serialisasi `user.password` ke JSON.

---

### Fase 5: Frontend Views & Terjemahan (`src/views/` & `src/i18n/`)

1. **`src/views/partials/components/ui/auth/index.hbs`:**
   - Tambah dukungan prop opsional `showGoogleAuth` (boolean).
   - Di dalam blok form `login` dan `register` (tepat di bawah tombol submit utama, sebelum `bottomTitle` / link Sign Up / Login):
     - Jika `showGoogleAuth` bernilai true, render divider `"atau"` / `{{t 'test.login.orContinueWith'}}` dan tombol link `<a href="/auth/google">` dengan SVG logo Google resmi + teks `{{default googleAuthText (t 'test.login.continueWithGoogle')}}`.
     - Styling mengikuti kartu auth (`bg-white border border-[#D9D9D9] rounded-[8px] h-12 hover:bg-gray-50`, konsisten dengan input & tombol submit yang ada).
2. **`src/views/login.hbs` & `src/views/regis.hbs`:**
   - Oper `showGoogleAuth=true` dan `googleAuthText` dari i18n (`test.login.continueWithGoogle` di `login.hbs`, `test.signUp.continueWithGoogle` di `regis.hbs`).
3. **`src/views/partials/components/ui/profile/change_password/index.hbs`:**
   - Terima flag `hasPassword` (default `true` agar kompatibel dengan pemanggil lain bila lupa oper prop).
   - Jika `!hasPassword`:
     - Sembunyikan field `currentPassword`.
     - Ubah judul/subjudul menjadi mode _Set Password_ (misal `"Buat Kata Sandi"` / `"Set Your Password"`).
     - Di Alpine `changePasswordForm({ hasPassword })`: `canSubmit()` hanya memeriksa `['newPassword', 'confirmPassword']` ketika `!hasPassword`.
4. **`src/views/partials/components/ui/profile/index.hbs`:**
   - Jika `user.pendingEmail` ada, tampilkan info banner/badge kecil di bawah input email: _"Menunggu verifikasi untuk {{user.pendingEmail}}. Silakan cek kotak masuk email baru Anda."_
   - Catatan pada `saveAccount()` (baris 620): `fetch('/users/' + this.userId, { method: 'PATCH', ... })` sudah memanggil `window.location.href = '/users/profile?tab=profile'` setelah sukses; karena `PATCH /users/:id` menaruh `flashToastInfo` di session, reload ke `/users/profile?tab=profile` akan otomatis menampilkan toast notifikasi!
5. **`src/i18n/id/test.json`, `src/i18n/en/test.json`, `src/i18n/ja/test.json`:**
   - Tambahkan key terjemahan yang diperlukan pada `login`, `signUp`, dan `profile` (`continueWithGoogle`, `or`, `setPasswordTitle`, `setPasswordSubtitle`, `pendingEmailNotice`, dll.).

---

## 4. Rencana Verifikasi Setelah Eksekusi

1. **Unit Tests:**
   - `src/auth/auth.service.spec.ts`:
     - Login Google user baru -> auto-register (`role: 'user'`, `isVerified: true`, `password: null`, `username` unik).
     - Login Google user lama (`role: 'user'`) -> auto-link `googleId`, `isVerified` jadi `true`, `profile` lama tidak tertimpa.
     - Login Google email `admin` / `super_admin` -> ditolak (`BadRequestException`).
     - Login manual ke akun Google-only (`password === null`) -> ditolak aman tanpa error `bcrypt`.
   - `src/users/users.service.spec.ts`:
     - `updatePassword` saat `password === null` berhasil tanpa `currentPassword`.
     - `updatePassword` saat `password !== null` tetap mewajibkan `currentPassword` valid.
     - `update` dengan email baru -> mengisi `pendingEmail`, tidak mengubah `user.email`, mengirim email verifikasi.
     - `verifyEmailChange` -> memindahkan `pendingEmail` ke `email`, menghapus token, dan memutus `googleId` jika email berubah.
2. **Build, Migrasi, Lint & Test:**
   - `npm run build`
   - `npm run migration:run`
   - `npm run lint`
   - `npm test`
3. **Checklist Uji Manual di Browser (memerlukan env `GOOGLE_LOGIN_*` & `MAIL_*` terisi):**
   - Klik **"Masuk dengan Google"** di `/login` dan `/register` -> masuk ke `/users/profile`.
   - Buka tab **Password** -> buat password baru tanpa `currentPassword` -> logout -> login manual dengan email + password baru.
   - Uji login Google menggunakan email akun `admin` -> harus ditolak dengan toast error di `/login`.
   - Ubah email di **Profil** -> cek `email` di profil belum berubah & muncul status pending -> klik link di inbox email baru -> cek `email` terupdate & `googleId` ter-unlink bila email berbeda.
