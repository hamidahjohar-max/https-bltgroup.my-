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
   ini menyediakan senarai pembayar, Katalog Plan, Reward Plan, pautan plan dan
   rekod audit perubahan. Pembayar awal ialah `RBO / TA`, `VVIP`,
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
   status aktif manual, tindakan pembayar/plan, dan audit perubahan tersebut.
   Jalankan migrasi ini selepas migrasi jadual tier dan payout.
7. Jalankan `supabase/migrations/20261230231000_catalog_master_delete.sql` untuk
   menghadkan pemadaman plan dan pembayar kepada master admin. Migrasi ini mesti
   dijalankan selepas migrasi katalog dalam langkah 6.
8. Jalankan `supabase/migrations/20270101090000_catalog_import.sql` selepas
   migrasi di atas untuk membolehkan import Plan.
9. Jalankan `supabase/migrations/20270101100000_reward_delete.sql` untuk
   membolehkan Master dan Super Admin memadam Reward dan jadual tiernya, serta
   memberi Super Admin akses padam Plan dan pembayar.
10. Jalankan `supabase/migrations/20270101110000_catalog_auto_status.sql` untuk
    kawalan status manual Reward dan import Reward dengan status tersebut.
11. Jalankan `supabase/migrations/20270101120000_members.sql` untuk jadual ahli,
    had akses dan audit. Ambil sandaran dahulu dan jangan jalankan dua kali.
12. Jalankan `supabase/migrations/20270101130000_member_purchases.sql` untuk
    jadual pembelian, status, audit dan bucket `member-purchase-receipts`.
    Data pembelian, rujukan, status dan resit disimpan secara berasingan.
13. Jalankan `supabase/migrations/20270102101500_catalog_plan_codes.sql` selepas
    migrasi katalog. Ia menambah kod Plan dan memadankan kod RBO-01 hingga RBO-70
    kepada rekod Pembayar `RBO` yang namanya sepadan. Ia tidak mencipta Plan yang
    tiada; butiran tarikh buka dan tier perlu dilengkapkan sebelum Plan baharu
    dicipta. Kod unik merentas semua pembayar.
14. Jalankan `supabase/migrations/20270102131000_allow_plan_codes_all_payers.sql`
    untuk membenarkan kod Plan bagi semua pembayar. Pemetaan sedia ada RBO
    dikekalkan dan kod masih mesti unik.
15. Deploy semula **kedua-dua** fail `index.ts` dan `handler.js` bagi Edge Function
   `manage-admins`, dan deploy `manage-catalog`. Pastikan function boleh membaca
   nilai persekitaran Supabase yang sedia ada. Hanya selepas itu terbitkan
   perubahan frontend. Jika frontend diterbitkan dahulu, pengurusan katalog
   dinyahaktifkan oleh function sehingga migrasi dan deploy selesai.
   Pengurusan peranan dan jemputan juga kekal dinyahaktifkan sehingga database dan
   function `manage-admins` dikemas kini. Log masuk master kekal tersedia.
   Deploy juga **kedua-dua** fail `index.ts` dan `handler.js` untuk function
   `manage-members`, dengan `verify_jwt = false` seperti `supabase/config.toml`;
   function tetap mengesahkan token dan peranan pada setiap permintaan.
   Terbitkan frontend hanya selepas migrasi dan function ahli siap.

Polisi ini membolehkan pengguna yang telah log masuk membaca rekod sendiri sahaja.
Tiada pengguna boleh menukar peranan melalui klien. Pengurusan admin dilakukan
oleh Edge Function yang menyemak sesi dan peranan master admin di pelayan.

Had peranan dikuatkuasakan dalam database: satu `master_admin`, empat
`super_admin`, satu `campaign_admin`, lima `data_admin` dan dua
`finance_controller`. Hanya master boleh menetapkan peranan atau membuang akses
admin lain melalui function; akaun master tidak boleh diubah atau dibuang di situ.
Role `admin` ialah peranan lama, bukan pelantikan automatik kepada peranan baharu.

**Skop semasa:** pengurusan akaun admin serta Katalog Plan, Reward dan
pembayar tersedia. Data pembayar dan katalog sedia ada dikekalkan. Master admin,
super admin dan admin khas boleh menukar pembayar dan menutup Plan atau Reward
secara manual. Hanya
master dan super admin boleh memadam Reward, plan yang tidak dipautkan kepada Reward atau
pembayar yang tidak digunakan oleh plan atau Reward. Memadam Reward turut memadam
jadual tier dan pautan Reward, tetapi tidak memadam Plan yang ditag.
Tarikh buka wajib diisi untuk Katalog
Plan; tarikh tutup pilihan.
Status Plan dan Reward dipaparkan secara automatik menggunakan masa Malaysia:
sebelum tarikh buka ialah `BELUM BUKA`, dari tarikh buka hingga tarikh tutup
termasuk kedua-dua tarikh ialah `BUKA`, dan selepas tarikh tutup ialah `TUTUP`.
Tarikh Reward yang kosong tidak menghadkan status pada bahagian tarikh tersebut.
`Tutup manual` mengatasi tarikh; `Guna status automatik` membuang penutupan
manual tanpa mengatasi tarikh. Paparan menggunakan masa pelayan dan menyemak
pertukaran hari semasa halaman dibuka. Status ini belum mengawal pembelian;
apabila modul pembelian dibina, admin mesti boleh merekod pembelian walaupun
Plan atau Reward sudah tutup.
Import, eksport dan templat tersedia dalam CSV, Excel `.xlsx` dan `.xls` selepas
migrasi dan function terkini diterbitkan.
Kiraan rekod ahli dan plan yang dibeli belum dipaparkan. Hanya
master admin, super admin dan admin khas boleh mengurus katalog melalui Edge
Function; finance controller boleh melihat senarai katalog dan admin data hanya
menerima butiran Plan untuk key-in pembelian. Kedua-dua peranan tidak boleh
mengubah katalog. Akses terus daripada klien disekat oleh RLS.
Setiap perubahan katalog direkodkan dalam `admin_catalog_audit`. Katalog plan
dipautkan kepada tepat satu pembayar, manakala Reward (Reward Plan dalam
pangkalan data) mesti memautkan sekurang-kurangnya satu Katalog Plan daripada
pembayar yang sama. Jadual tier menyimpan lajur amaun, baris tier dan satu lajur modal yang
dipilih. Jumlah PO dikira dengan menjumlahkan semua lajur berangka selain modal.
Katalog Plan dan Katalog Reward menunjukkan jadual tier dan ganjaran tambahan
sedia ada; Katalog Reward turut memaparkan plan yang ditag. Ganjaran
tambahan masih tidak boleh diedit dalam borang. Paparan ini hanya untuk admin,
bukan portal ahli. Laporan ahli belum dibina.

### Import dan eksport katalog

1. Pilih format dan muat turun templat Plan atau Reward. Import menerima CSV,
   `.xlsx` dan `.xls` tanpa mengira format yang dipilih untuk eksport.
2. Satu baris mewakili satu tier; ulang nama pembayar dan rekod, tarikh,
   status atau plan ditag, dan nama lajur yang sama untuk setiap tier rekod.
   Gunakan tarikh `YYYY-MM-DD` atau `DD/MM/YYYY`; tarikh buka Plan wajib diisi.
   Status dalam fail ialah kawalan manual: `AKTIF` bermaksud ikut tarikh dan
   `TIDAK AKTIF` bermaksud tutup manual, untuk Plan dan Reward. Templat Reward
   lama tanpa lajur status dianggap `AKTIF`. Isi nama modal dan amaun modal
   positif, serta nama dan amaun bagi lajur tambahan yang digunakan.
3. Bagi Reward, isi `plan_ditag` dengan nama Plan sedia ada untuk pembayar yang
   sama; pisahkan nama dengan `|`. Nama Plan yang mengandungi `|` tidak boleh
   dieksport sebagai pautan Reward. Fail hanya boleh mengandungi satu helaian,
   maksimum 5 MB dan 5,000 baris data; formula tidak dibenarkan.
4. Pilih **Import Excel/CSV** dan semak pengesahan. Rekod sah disimpan satu
   demi satu; rekod gagal disenaraikan. Rekod yang sudah wujud dengan pembayar
   dan nama yang sama tidak diubah. Reward hanya boleh ditag kepada Plan yang
   sudah wujud, jadi import Plan dahulu.

Eksport Plan mengikut penapis pembayar dan carian yang dipilih. Rekod tanpa
jadual tier tetap dieksport tetapi tier perlu diisi sebelum import. CSV yang
dijana menambah apostrof pada permulaan nilai yang menyerupai formula; import
CSV membuang satu apostrof sedemikian, termasuk pada fail daripada sumber lain.
Fail Excel mengekalkan nilai teks tersebut tanpa perubahan.

### Ahli

Selepas migrasi dan function dideploy, Master dan Super Admin boleh menambah dan
menyunting ahli. Master, Super, Admin Khas, Admin Data dan Finance Controller
boleh mencari, melihat senarai dan membuka butiran ahli termasuk maklumat bank
dan waris. Peranan lama `admin` tiada akses. Pastikan pelantikan semua peranan
yang dibenarkan telah disemak sebelum memasukkan data sebenar.

Nama dan No. KP/Pasport wajib; No. KP/Pasport berganda ditolak tanpa mengira
huruf besar/kecil, ruang atau tanda baca. No. ID kosong dijana sebagai
`BLJ-0001` dan seterusnya, melangkau ID yang sudah wujud. ID lama boleh ditaip
secara manual dan mesti unik. Status ialah `AKTIF` atau `ARWAH`, dan jenis akaun
ialah Simpanan, Semasa atau Bersama. Semua nombor disimpan sebagai teks.
Senarai memaparkan sehingga 50 rekod setiap halaman; carian dijalankan pada
pelayan. Akses terus klien kepada jadual disekat; function mengesahkan peranan
dan audit menyimpan jenis tindakan, pelaku dan ID rekod tanpa butiran peribadi.
Semak RLS, peranan, sandaran, perlindungan peranti dan audit di persekitaran ujian
sebelum menggunakan data sebenar. Fungsi padam, import, eksport, dan kiraan ahli
belum dibina.

Fungsi **Semak Plan Ahli** belum dibina; apabila dibina, aksesnya hanya untuk
Master dan Super Admin.

### Pembelian

Selepas migration dan function deploy, Master, Super, Admin Khas dan Admin Data
boleh merekod pembelian. Finance Controller tidak boleh key-in. Setiap pembelian
memaut ahli dan plan, menyimpan amaun, tarikh, No. Rujukan, catatan dan status
`AKTIF`, `DIPERIKSA` atau `BATAL`. No. Rujukan mestilah unik. Hanya Master dan
Super boleh menetapkan status Batal atau Diperiksa; rekod lain kekal Aktif secara
lalai.

Resit JPG, PNG, WEBP atau PDF disimpan dalam bucket peribadi
`member-purchase-receipts`, maksimum 10 MB setiap fail. Laluan resit disimpan
bersama rekod pembelian dan tidak boleh dibaca secara terus oleh klien. Master
dan Super boleh membenarkan pembelian tanpa resit; peranan lain memerlukan resit.
Semak pembelian mengikut No. Rujukan hanya untuk Master dan Super. Kempen,
penyata bank, import berkala dan audit pengguna belum dibina sepenuhnya.

Apabila modul data dibina, keperluan yang telah dipersetujui ialah:

- Master dan super admin boleh memadam ahli atau plan yang dibeli apabila modul
  tersebut dibina. Akses membuang admin lain kekal untuk master sahaja.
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
Pembelian dan pendaftaran ahli sendiri belum dibina. Sebelum deploy katalog,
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
