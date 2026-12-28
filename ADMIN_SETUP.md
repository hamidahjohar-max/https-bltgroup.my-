# Menyediakan halaman admin

Kod ini belum mengaktifkan halaman admin secara automatik. Laman perlu diterbitkan
melalui HTTPS dan konfigurasi Supabase di bawah perlu disiapkan terlebih dahulu.
Halaman admin boleh dibuka di `/admin.html`.

## Database

1. Pastikan jadual `public.admin_users` sudah mengandungi master admin. Nilai
   `id` mesti sama dengan UID dalam Authentication, `name` mesti diisi, dan
   `role` ialah `master_admin`.
2. Dalam Supabase SQL Editor, jalankan sekali kandungan
   `supabase/migrations/20261228000000_admin_access.sql`. Semak dahulu bahawa
   tiada polisi sedia ada yang memberikan akses membaca atau menulis jadual ini
   kepada pengguna lain. RLS mesti kekal aktif.

Polisi ini membolehkan pengguna yang telah log masuk membaca rekod sendiri sahaja.
Tiada pengguna boleh menukar peranan melalui klien. Pengurusan admin dilakukan
oleh Edge Function yang menyemak sesi dan peranan master admin di pelayan.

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
4. Uji log masuk master admin, jemput admin baharu, buka pautan jemputan dan
   tetapkan kata laluan. Pastikan admin biasa tidak boleh mengurus admin.

Jemputan menyokong alamat emel yang belum mempunyai akaun. Jika emel sudah
berdaftar, akaun perlu diuruskan secara manual. Jika jemputan berjaya dihantar
tetapi penyimpanan akses gagal, semak Authentication dan tambah rekod
`admin_users` dengan UID yang sepadan secara manual melalui dashboard.
Membuang akses admin tidak memadam akaun Auth dan tidak mengubah master admin.
Pengurusan ahli dan pendaftaran belum dibina.
