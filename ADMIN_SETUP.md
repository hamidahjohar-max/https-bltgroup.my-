# Menyediakan halaman admin

Kod ini belum mengaktifkan halaman admin secara automatik. Laman perlu diterbitkan
melalui HTTPS dan konfigurasi Supabase di bawah perlu disiapkan terlebih dahulu.
Halaman admin boleh dibuka di `/admin.html`.

## Database

1. Pastikan jadual `public.admin_users` sudah mengandungi master admin. Nilai
   `id` mesti sama dengan UID dalam Authentication, `name` mesti diisi, dan
   `role` ialah `master_admin`.
2. Pastikan RLS aktif dan polisi `Admins can read their own role` membenarkan
   hanya pengguna membaca peranannya sendiri. Tiada polisi lain patut memberi
   klien akses tulis atau akses membaca rekod admin lain. Polisi tersebut sudah
   dibuat secara manual dalam projek sedia ada: **jangan jalankan semula**
   `20261228000000_admin_access.sql` tanpa menyemak polisi dan kekangan sedia ada.
3. Ambil sandaran dan semak akaun sedia ada. Jalankan sekali
   `supabase/migrations/20261228010000_admin_roles.sql` dalam SQL Editor.
   Migrasi berhenti jika tidak ada tepat satu master admin atau terdapat peranan
   sedia ada yang tidak dijangka. Ia mengekalkan akaun `admin` lama supaya master
   boleh menetapkan peranan setiap akaun secara manual.
4. Selepas migrasi, deploy semula **kedua-dua** fail `index.ts` dan `handler.js`
   bagi Edge Function `manage-admins`. Pastikan function boleh membaca nilai
   persekitaran yang sedia ada. Hanya selepas itu terbitkan perubahan frontend.
   Jika frontend diterbitkan dahulu, pengurusan peranan dan jemputan dinyahaktifkan
   sehingga database dan function dikemas kini. Log masuk master kekal tersedia.

Polisi ini membolehkan pengguna yang telah log masuk membaca rekod sendiri sahaja.
Tiada pengguna boleh menukar peranan melalui klien. Pengurusan admin dilakukan
oleh Edge Function yang menyemak sesi dan peranan master admin di pelayan.

Had peranan dikuatkuasakan dalam database: satu `master_admin`, empat
`super_admin`, satu `campaign_admin`, lima `data_admin` dan dua
`finance_controller`. Hanya master boleh menetapkan peranan atau membuang akses
admin lain melalui function; akaun master tidak boleh diubah atau dibuang di situ.
Role `admin` ialah peranan lama, bukan pelantikan automatik kepada peranan baharu.

**Skop semasa:** ini hanya menyediakan peranan akaun dan hadnya. Jadual ahli,
pembelian, kempen, penyata bank dan penguatkuasaan akses pada data tersebut belum
dibina. Jangan masukkan data ahli sebenar sehingga RLS, kebenaran terperinci dan
audit bagi modul berkenaan telah dibina dan diuji di pelayan.

Apabila modul data dibina, keperluan yang telah dipersetujui ialah:

- Master mempunyai semua akses dan satu-satunya peranan yang boleh memadam
  ahli atau plan yang dibeli.
- Super admin boleh mengedit plan yang dibeli tetapi tidak boleh memadamnya atau
  memadam ahli.
- Admin khas mengurus kempen dan katalog plan; admin data memasukkan pembelian;
  finance controller menyemak jualan berbanding penyata bank.
- Admin khas, admin data dan finance controller boleh melihat butiran peribadi
  ahli, termasuk nombor pengenalan, telefon dan bank. Hadkan akses tersebut kepada
  pengguna yang ditetapkan, dan laksanakan audit serta perlindungan data.
- Hanya master dan super admin boleh mengedit plan yang telah dibeli. Ini tidak
  menghalang admin khas mengurus katalog plan yang belum dibeli.

## Jemputan

1. Dalam Authentication → URL Configuration, tambah URL penuh halaman admin,
   contohnya `https://domain-anda/admin.html`, ke Redirect URLs.
2. Pastikan tetapan emel Supabase sesuai untuk penerima yang akan dijemput.
   Perkhidmatan emel lalai Supabase mempunyai had; konfigurasi SMTP tersuai
   mungkin diperlukan untuk menghantar jemputan kepada pengguna lain.
3. Pautkan Supabase CLI ke projek dan tetapkan secret Edge Function
   `ADMIN_INVITE_REDIRECT_URL` kepada URL penuh yang sama:

   ```sh
   supabase secrets set ADMIN_INVITE_REDIRECT_URL=https://domain-anda/admin.html
   supabase functions deploy manage-admins
   ```

   Tetapan `verify_jwt = false` dalam `supabase/config.toml` membolehkan key
   publishable baharu digunakan. Function ini tetap mengesahkan token pengguna
   melalui Supabase Auth dan menyemak peranan master admin bagi setiap permintaan.
   Jangan dedahkan service role key atau access token.
4. Uji log masuk master admin, tetapkan peranan akaun lama, jemput admin baharu,
   buka pautan jemputan dan tetapkan kata laluan. Pastikan semua peranan bukan
   master tidak boleh mengurus admin dan had setiap peranan dikuatkuasakan.

Jemputan menyokong alamat emel yang belum mempunyai akaun. Jika emel sudah
berdaftar, akaun perlu diuruskan secara manual. Jika jemputan berjaya dihantar
tetapi penyimpanan akses gagal, semak Authentication dan tambah rekod
`admin_users` dengan UID yang sepadan secara manual melalui dashboard.
Jika dua jemputan serentak berebut tempat terakhir dalam sesuatu peranan,
jemputan emel mungkin telah dihantar tetapi akses ditolak oleh had database.
Semak akaun dalam Authentication dan uruskan pemulihan secara manual; jangan
anggap e-mel jemputan bermaksud akses berjaya diberikan.
Membuang akses admin tidak memadam akaun Auth dan tidak mengubah master admin.
Pengurusan ahli dan pendaftaran belum dibina.
