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
4. Selepas migrasi peranan, jalankan
   `supabase/migrations/20261228020000_admin_catalog.sql` dalam SQL Editor. Migrasi
   ini menyediakan senarai kategori, Katalog Plan, Reward Plan, pautan plan dan
   rekod audit perubahan. Kategori awal ialah `RBO / TA`, `VVIP`,
   `RBO` dan `BILLION`; bilangan plan dipaparkan berdasarkan rekod yang telah
   diimport atau dicipta.
   Selepas migrasi katalog, migrasi
   `supabase/migrations/20261228030000_vvip_catalog_plans.sql` menambah plan `TA`,
   `TS`, `TJ`, `LBO` dan `TZ` di bawah pembayar `VVIP`.
5. Untuk menyimpan jadual tier, jalankan
   `supabase/migrations/20261228040000_catalog_tier_builder.sql`. Ia menyediakan
   jadual tier untuk Katalog Plan dan Reward Plan.
   Kemudian jalankan `supabase/migrations/20261229010000_catalog_payout_column.sql`
   untuk menyimpan lajur payout.
6. Jalankan `supabase/migrations/20261230010000_plan_catalog_workflow.sql` untuk
   status aktif manual, tindakan kategori/plan, dan audit perubahan tersebut.
   Jalankan migrasi ini selepas migrasi jadual tier dan payout.
7. Jalankan `supabase/migrations/20261230231000_catalog_master_delete.sql` untuk
   menghadkan pemadaman plan dan kategori kepada master admin. Migrasi ini mesti
   dijalankan selepas migrasi katalog dalam langkah 6.
8. Deploy semula **kedua-dua** fail `index.ts` dan `handler.js` bagi Edge Function
   `manage-admins`, dan deploy `manage-catalog`. Pastikan function boleh membaca
   nilai persekitaran Supabase yang sedia ada. Hanya selepas itu terbitkan
   perubahan frontend. Jika frontend diterbitkan dahulu, pengurusan katalog
   dinyahaktifkan oleh function sehingga migrasi dan deploy selesai.
   Pengurusan peranan dan jemputan juga kekal dinyahaktifkan sehingga database dan
   function `manage-admins` dikemas kini. Log masuk master kekal tersedia.

Polisi ini membolehkan pengguna yang telah log masuk membaca rekod sendiri sahaja.
Tiada pengguna boleh menukar peranan melalui klien. Pengurusan admin dilakukan
oleh Edge Function yang menyemak sesi dan peranan master admin di pelayan.

Had peranan dikuatkuasakan dalam database: satu `master_admin`, empat
`super_admin`, satu `campaign_admin`, lima `data_admin` dan dua
`finance_controller`. Hanya master boleh menetapkan peranan atau membuang akses
admin lain melalui function; akaun master tidak boleh diubah atau dibuang di situ.
Role `admin` ialah peranan lama, bukan pelantikan automatik kepada peranan baharu.

**Skop semasa:** pengurusan akaun admin serta Katalog Plan, Reward dan
kategori tersedia. Kategori menggunakan rekod pembayar sedia ada dan dikekalkan tanpa
mengubah data katalog terdahulu. Master admin, super admin dan admin khas boleh
menukar kategori dan status aktif plan secara manual serta menyalin plan. Hanya
master admin boleh memadam plan yang tidak dipautkan kepada Reward atau kategori
yang tidak digunakan oleh plan atau Reward. Tarikh buka wajib diisi untuk Katalog
Plan; tarikh tutup pilihan.
Eksport dan templat CSV tersedia, tetapi import belum tersedia.
Kiraan rekod ahli belum dipaparkan kerana modul ahli belum disambungkan. Hanya
master admin, super admin dan admin khas boleh mengurus katalog melalui Edge
Function; finance controller boleh melihat senarai tetapi
tidak boleh mengubahnya. Akses terus daripada klien disekat oleh RLS.
Setiap perubahan katalog direkodkan dalam `admin_catalog_audit`. Katalog plan
dipautkan kepada tepat satu kategori, manakala Reward (Reward Plan dalam
pangkalan data) mesti memautkan sekurang-kurangnya satu Katalog Plan daripada
kategori yang sama. Jadual tier menyimpan lajur amaun, baris tier dan satu lajur modal yang
dipilih. Jumlah PO dikira dengan menjumlahkan semua lajur berangka selain modal.
Katalog Plan dan Katalog Reward menunjukkan jadual tier dan ganjaran tambahan
sedia ada; Katalog Reward turut memaparkan plan yang ditag. Ganjaran
tambahan masih tidak boleh diedit dalam borang. Paparan ini hanya untuk admin,
bukan portal ahli. Fungsi import dan laporan ahli belum dibina.

Jadual ahli, pembelian, kempen, penyata bank dan penguatkuasaan akses pada data
tersebut belum dibina. Jangan masukkan data ahli sebenar sehingga RLS, kebenaran
terperinci dan audit bagi modul berkenaan telah dibina dan diuji di pelayan.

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
   buka pautan jemputan dan tetapkan paskod. Pastikan semua peranan bukan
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
Pengurusan ahli, pembelian dan pendaftaran belum dibina. Sebelum deploy katalog,
pastikan kedua-dua migrasi peranan dan migrasi katalog digunakan mengikut turutan,
dan function `manage-catalog` telah dideploy.

## Paskod 6 digit admin

Admin log masuk dengan emel dan paskod 6 digit (disimpan sebagai kata laluan
Supabase Auth). E-mel hanya digunakan apabila paskod dilupakan:

- Semua admin boleh menekan "Lupa paskod" pada halaman log masuk untuk paskod sendiri.
- Super Admin dan Master Admin boleh menekan "Reset paskod" bagi admin lain dalam
  Akaun Admin. Super Admin tidak boleh reset paskod Master Admin.

Tetapan yang diperlukan:

1. Semak dasar kata laluan Supabase sebelum menerima paskod enam digit. Jangan
   matikan perlindungan kata laluan terdedah tanpa menilai risikonya.
2. Tambah URL `admin.html` dalam Redirect URLs dan pastikan secret
   `ADMIN_INVITE_REDIRECT_URL` ditetapkan (turut digunakan untuk pautan reset).
3. Konfigurasikan Cloudflare Turnstile dalam Supabase Auth menggunakan secret key
   secara peribadi; jangan masukkan secret key ke kod sumber. CAPTCHA mesti
   diaktifkan di Supabase, kerana semakan pada browser sahaja tidak mencukupi.
   Ia boleh menjejaskan borang Auth lain dalam projek yang sama. Uji log masuk,
   reset sendiri, reset oleh admin lain dan jemputan pada persekitaran ujian
   sebelum penerbitan. Selaraskan frontend, function dan tetapan CAPTCHA supaya
   pengguna sedia ada tidak terkunci keluar semasa pertukaran.
4. Deploy `supabase functions deploy manage-admins` dan terbitkan frontend hanya
   selepas semua tetapan dan ujian disahkan.

Akaun dengan kata laluan lama masih boleh log masuk sehingga direset.

**Had keselamatan:** paskod 6 digit jauh lebih lemah daripada kata laluan panjang.
CAPTCHA dan had mengikut IP tidak menjamin had percubaan mengikut akaun.
Reset sendiri menggunakan endpoint Supabase Auth, yang juga boleh menghantar
pautan kepada akaun Auth bukan admin; penerima tetap perlu mengakses e-mel sendiri
dan reset tidak memberikan akses admin.
