# Sistem Tempahan Baju Divine Mercy

Projek sistem tempahan T-shirt Divine Mercy Vol. 2 untuk Paroki Divine Mercy Kota Belud. Pembeli memilih jenis baju, saiz dan kuantiti. Urus setia menyemak tempahan mengikut zon, mengemas kini status dan menyediakan ringkasan pesanan untuk kilang.

## Kod dan data

| Perkhidmatan | Kegunaan |
| --- | --- |
| GitHub | Menyimpan kod sumber, reka bentuk dan sejarah perubahan. Branch `main` menyimpan versi terkini yang sudah dikongsi. |
| Google Sheets | Pangkalan data tempahan, butiran item dan status. |
| Google Drive | Menyimpan fail projek yang berkaitan dengan tempahan, seperti lampiran dan laporan. |

## Reka bentuk Stitch terkini

[Rujukan desktop dan telefon](design/stitch-latest/README.md) merangkumi lapan skrin daripada eksport Stitch terbaru. UI aplikasi menggunakan jadual pada desktop serta kad tempahan, pecahan saiz dan panel tetapan lipat pada telefon.

## Fail aplikasi

- [Borang pembeli](apps-script/Borang.html)
- [Panel admin, pesanan pembekal dan tetapan](apps-script/Admin.html)

## Status pembangunan

Repositori ini bermula dengan prototaip HTML daripada Stitch. Untuk melihat reka bentuk, buka salah satu fail `code.html` dalam pelayar. Borang pembeli sudah ada kod sambungan Google Sheets melalui Apps Script. Borang pembeli diterbitkan melalui Google Sites. Panel Admin memerlukan akaun Google berdaftar dan PIN, manakala pengurusan akses pentadbir menggunakan PIN Induk. Ujian melalui borang untuk Zon Pekan dan luar paroki berjaya menyimpan tempahan dan item dalam Google Sheets. Rekod contoh ditandakan dengan awalan nama UJIAN. Panel admin membaca data daripada Google Sheets dan menyimpan status terus ke tab **Tempahan**. Borang merekod pilihan tunai atau pindahan. Pembeli yang memilih pindahan wajib melampirkan resit PDF, JPG atau PNG sehingga 5 MB. Nombor rujukan transaksi dalam borang adalah pilihan. Admin menyemak kaedah, rujukan dan resit dalam Panel Admin sebelum mengesahkan tempahan.

## Jalankan borang dengan Google Sheets

1. Buka **Extensions → Apps Script** daripada Google Sheet projek. Salin [Code.gs](apps-script/Code.gs) ke fail skrip. Cipta fail HTML bernama **Borang** dan salin kod daripada [borang pembeli](apps-script/Borang.html).
2. Di **Project Settings**, masukkan sifat skrip `SPREADSHEET_ID` dengan ID Google Sheet projek. Paparkan fail manifes dan salin [appsscript.json](apps-script/appsscript.json) untuk mengaktifkan perkhidmatan Google Sheets.
3. Gunakan **Deploy → Test deployments** untuk menguji sebagai editor. Buka URL ujian dan hantar dua tempahan contoh, satu untuk Zon Pekan dan satu untuk luar paroki. Pastikan akaun yang menjalankan skrip boleh mengedit Google Sheet.
4. Semak bahawa setiap penghantaran menambah satu baris dalam **Tempahan** dan satu baris setiap varian dalam **Item Tempahan** dengan ID yang sama. Harga disahkan di pelayan dalam sen. Pada kadar lalai, dua baju dewasa Round Neck Pendek berharga RM60.00. Satu baju Polo Panjang saiz 5XL berharga RM45.00.
5. Untuk memaparkan akaun rasmi dalam borang, isi ketiga-tiga sifat skrip `PAYMENT_BANK_NAME`, `PAYMENT_BANK_HOLDER` dan `PAYMENT_BANK_ACCOUNT`. Jika butiran belum lengkap, borang mengarahkan pembeli menghubungi urus setia. Untuk QR DuitNow, simpan JPEG dalam Base64 dalam sifat skrip berjujukan `PAYMENT_QR_1`, `PAYMENT_QR_2` dan seterusnya, maksimum 8,000 aksara setiap bahagian. Tetapkan `PAYMENT_QR_PARTS` kepada bilangan bahagian (maksimum 20). Borang memaparkan QR selepas butiran akaun dan semua bahagian imej tersedia.
6. Untuk keluaran kepada pembeli, sahkan harga dan butiran urus setia terlebih dahulu. Terbitkan sebagai aplikasi web dengan skop akses yang sesuai apabila ujian lulus. Kekalkan Google Sheet untuk urus setia.

Slip, panel dan CSV memaparkan rujukan tempahan pendek seperti `DM2-CD8099EF` dan rujukan audit seperti `A-86DC4623`. Carian panel masih menerima ID penuh. Google Sheets menggunakan ID penuh untuk memadankan dan mengemas kini rekod.

Susunan tab **Tempahan** ialah ID Tempahan, Tarikh, Nama Pembeli, Nombor Telefon, Zon, Nama Paroki Asal, Nama Gereja / Chapel, Jumlah Bayaran (RM), Status. Untuk pembeli tempatan, Nama Paroki Asal dibiarkan kosong. Tempahan baharu bermula dengan status **Baharu**.

## Panel admin

1. Dalam Apps Script, tambah fail HTML bernama **Admin** dan salin [Admin.html](apps-script/Admin.html).
2. Tetapkan akaun utama melalui sifat skrip `PRIMARY_ADMIN_EMAIL`. Senarai `ADMIN_EMAILS` masih menyokong konfigurasi admin lama.
3. Terbitkan versi baharu dengan akses pemilik sahaja untuk ujian. Tambah `?page=admin` pada URL aplikasi web dan buka dengan akaun admin yang dibenarkan.
4. Panel menyemak identiti Google dan status akaun berdaftar. Jika Apps Script tidak boleh membaca e-mel pengguna, gunakan **Teruskan dengan Google** untuk mengesahkan e-mel sebelum memasukkan nama pengguna dan PIN.

Untuk mengaktifkan laluan **Teruskan dengan Google**, cipta OAuth Client jenis **Web application** di Google Cloud. Daftarkan URL aplikasi web yang berakhir dengan `/exec` sebagai redirect URI. Simpan ID dan rahsia klien dalam Script Properties sebagai `ADMIN_GOOGLE_CLIENT_ID` dan `ADMIN_GOOGLE_CLIENT_SECRET`. Tetapkan `ADMIN_GOOGLE_REDIRECT_URI` kepada URL yang sama jika konfigurasi menggunakan URL tertentu. Skop log masuk ialah `openid email`. Akses hanya diberikan kepada akaun Gmail yang disahkan atau e-mel Google Workspace yang sepadan dengan domain terurus, dan mesti tersenarai sebagai pentadbir aktif.

Dalam **Tetapan Sistem → Konfigurasi Kempen & Maklumat Jualan**, bahagian **Penjenamaan Header & Teks Borang** mengawal tajuk jenama, lencana, subteks, tajuk utama, alu-aluan dan nota pada borang pembeli. Kosongkan tajuk utama untuk menggunakan tajuk kempen.

Dalam **Tetapan Sistem → Pengurusan Borang & Senarai Zon Paroki**, tekan **Tambah Chapel**, pilih zon tempatan, isi nama dan tekan **Simpan Semua Tetapan**. Gunakan **Edit** atau **Padam** pada nama gereja sedia ada. **Edit Zon** menamakan semula zon bersama senarai gerejanya. **Padam Zon** mengeluarkan zon dan semua pilihan gerejanya daripada borang. Perubahan nama dan pemadaman tidak menulis semula rekod tempahan lama. Tekan **Simpan Semua Tetapan** untuk menggunakan perubahan dalam pilihan pembeli. Zon tanpa gereja tidak boleh dipilih sehingga ada gereja ditambah. Nama gereja pada rekod tempahan lama kekal seperti ketika dihantar. Untuk luar paroki, pembeli masih mengisi nama paroki dan gereja dalam medan berasingan.

Dalam **Tetapan Sistem → Kaki Halaman (Footer) & Maklumat Hak Cipta**, ubah nama organisasi, lokasi, teks hak cipta atau keterangan pengurusan. Tekan **Simpan Semua Tetapan** untuk mengemas kini kaki halaman borang. Medan yang dikosongkan disembunyikan.

Akaun admin yang dibenarkan boleh membuka **Panel Admin** daripada header borang pembeli.

Dalam **Tetapan Sistem → Kawalan Keselamatan & Akses Pentadbir**, admin utama boleh tambah petugas, sunting nama, nama pengguna, e-mel dan peranan petugas, gantung, aktifkan semula, buang, tukar PIN sementara, sunting profil sendiri dan tukar PIN induk. PIN Panel Admin dan PIN Induk disahkan secara berasingan. Admin utama menetapkan PIN Induk kali pertama dengan mengesahkan PIN panel semasa, kemudian menggunakan **Buka PIN** untuk mengurus akses. Tambah petugas menggunakan sesi PIN Induk yang aktif. Jika sesi itu tamat, panel meminta PIN Induk semasa. Tindakan akses lain memerlukan PIN induk semasa. Petugas baharu menggunakan akaun Google yang didaftarkan. **Tetapkan PIN Semua Admin** menetapkan PIN lalai untuk pentadbir sedia ada dan baharu. Admin utama boleh menukar PIN induk atau menetapkan semula PIN seorang petugas secara berasingan. Peranan berfungsi sebagai label jawatan. Sahkan log masuk dengan akaun petugas kerana Google boleh menyembunyikan identiti akaun dalam deployment yang dijalankan sebagai pemilik.

Dalam **Tetapan Sistem → Kaedah Pembayaran & Butiran Bank Rasmi**, admin utama boleh ubah nama bank, pemegang dan nombor akaun. Pilih fail JPG atau PNG sehingga 120 KB untuk melihat pratonton QR, kemudian tekan **Simpan Semua Tetapan** untuk menyimpan butiran bank dan QR bersama suntingan kempen. Butang **Simpan Butiran Bayaran** juga tersedia untuk menyimpan bahagian bayaran sahaja. Simpan tanpa memilih fail untuk mengekalkan QR semasa.

Dalam **Tetapan Sistem → Mockup T-Shirt & Panduan Ukuran Saiz**, admin utama boleh muat naik JPG atau PNG sehingga 2 MB bagi pandangan depan, belakang dan kedua-dua lengan. **Simpan Semua Tetapan** menggunakan nama mengikut pandangan dan memindahkan gambar lama yang diurus oleh sistem ke Sampah selepas penggantian berjaya. Carta saiz, fabrik, pautan imej HTTPS dan PDF juga boleh dikemas kini.

Folder utama **Sistem Tempahan Baju Divine Mercy** mengandungi folder resit sedia ada dan **Gambar Mockup Baju**. Admin utama boleh menyediakan struktur ini melalui **Integrasi Google Sheets & Google Drive**. Folder kekal peribadi dan halaman pembeli hanya membaca gambar bagi pandangan aktif.

Dalam **Tetapan Sistem → Panduan Bayaran Tunai (PIC)**, sunting tajuk, arahan bayaran atau nota selepas bayaran. Tekan **Simpan Semua Tetapan** untuk memaparkan teks baharu kepada pembeli yang memilih tunai.

Untuk akaun admin utama, tetapkan sifat skrip PRIMARY_ADMIN_EMAIL kepada e-mel Google dalam huruf kecil. Tetapkan PRIMARY_ADMIN_PIN_SALT kepada nilai rawak dan PRIMARY_ADMIN_PIN_HASH kepada SHA-256 bagi gabungan salt dan PIN, dalam Base64. Dalam popup Log Masuk Admin, admin utama boleh menggunakan e-mel Google atau nama pengguna `Titus`. Nama pengguna boleh ditukar melalui sifat skrip `PRIMARY_ADMIN_USERNAME`. PIN empat digit diperlukan selepas pengesahan akaun Google. Selepas lima cubaan salah dalam tempoh 15 minit, percubaan seterusnya dihadkan sehingga tempoh tersebut tamat. Akses selepas PIN disahkan bertahan sehingga satu jam. Butang **Log Keluar** di header menamatkan sesi Panel Admin dan sesi PIN Induk dalam pelayar.

Panel memaparkan kad ringkasan, pecahan mengikut zon, perincian item dan carian nama, telefon atau ID tempahan. Penapis zon, gereja dan status boleh digunakan bersama. Gunakan **Cetak Ringkasan** untuk mencetak kad dan jadual zon. **Eksport CSV Penuh** dan **CSV Zon** memuat turun rekod tempahan, manakala **Eksport Semua Zon** memuat turun jumlah agregat. Tekan **Simpan** pada baris yang diubah untuk mengemas kini statusnya dalam Google Sheets.

## Lampiran resit Google Drive

Borang menerima satu fail PDF, JPG atau PNG sehingga 5 MB. Resit disimpan dalam folder **Resit Tempahan Baju Divine Mercy** di bawah folder utama **Sistem Tempahan Baju Divine Mercy** dalam Drive akaun yang menjalankan aplikasi. Google mungkin meminta kebenaran tambahan untuk fail Drive yang digunakan oleh aplikasi.

Nama fail resit baharu menggunakan rujukan tempahan pendek. Pautannya disimpan sebagai nota pada sel ID Tempahan dan dipaparkan dalam panel admin. Pentadbir aktif boleh memilih **Lihat resit** dalam panel untuk melihat atau memuat turun resit melalui aplikasi. Aplikasi menyemak sesi admin dan padanan fail dengan folder resit. Akses terus ke folder Drive dikawal oleh perkongsian Drive.

Ujian terus daripada borang pembeli lulus. Fail PNG dipilih dalam pelayar, tempahan dan item disimpan dalam Google Sheets, dan pautan pada panel admin membuka fail yang sepadan dalam Google Drive. Rekod contoh ditanda UJIAN.

## Pesanan kilang

Admin boleh menetapkan satu kadar kos kilang sehelai untuk semua varian dan peratus deposit. Ringkasan mengira anggaran kos, deposit dan baki daripada kuantiti yang layak. Kadar bermula kosong dan anggaran dipaparkan dalam cetakan serta teks WhatsApp apabila tersedia.

Dalam **Panel Admin**, pilih **Pesanan Pembekal** untuk melihat jumlah helai mengikut jenis baju dan saiz. Kiraan menggunakan item bagi tempahan berstatus **Disahkan** dan mengecualikan nama pembeli yang bermula dengan **UJIAN**. Pilih **Eksport CSV Kilang** untuk mendapatkan senarai kuantiti, harga seunit dan jumlah bagi setiap jenis serta saiz. Lajur harga dan jumlah kosong sehingga kos kilang sehelai ditetapkan.

Isi nombor PO, nama kilang, sasaran siap, urusetia logistik, spesifikasi fabrik dan cetakan serta arahan kilang. Pilih **Simpan Butiran Pesanan**. Butiran yang disimpan digunakan oleh **Salin Format WhatsApp Kilang** dan **Cetak / Simpan PDF**. Matriks sentiasa mengikut tempahan disahkan semasa.

## Buka dan tutup penerimaan tempahan

Dalam **Panel Admin → Tetapan Sistem**, ubah pilihan **Terima tempahan baharu** dan pilih **Simpan Semua Tetapan**. Apabila ditutup, borang memaparkan mesej penutupan dan pelayan menyekat tempahan baharu, termasuk daripada borang yang sudah terbuka. Tempahan terdahulu masih boleh disemak dalam panel admin. Tajuk, lokasi pengambilan, tarikh mula dan tutup serta mesej penutupan juga boleh disimpan. Tarikh menggunakan waktu Malaysia dan tarikh tutup dikira hingga akhir hari. Tarikh kosong membolehkan kawalan manual. Tetapan disimpan dalam sifat skrip `CAMPAIGN_SETTINGS`.

Dalam bahagian **Varian Baju, Kolar, Lengan & Saiz**, admin boleh menyimpan harga asas dewasa dan kanak-kanak serta surcaj Polo, lengan panjang dan saiz 5XL–8XL. Harga baharu terpakai pada tempahan baharu. Jika harga berubah ketika pelanggan mengisi borang, pelanggan diminta menyemak jumlah troli yang dikemas kini sebelum menghantar semula. Admin juga boleh mengaktifkan atau menyahaktifkan kategori, kolar, lengan dan setiap saiz. Sekurang-kurangnya satu kategori, satu kolar, satu lengan dan satu saiz bagi setiap kategori aktif diperlukan. Mockup, zon dan butiran bayaran mempunyai tetapan masing-masing.

## Sejarah status dan buat asal

**Panel Admin → Sejarah & Undo** dan **Tetapan Sistem → Jejak Audit & Log Aktiviti** memaparkan sehingga 100 rekod perubahan status dan catatan PIC terkini. Pilih 10, 20 atau 50 rekod setiap halaman. Dalam Tetapan Sistem, log dipaparkan terus sebagai kad aktiviti dengan ringkasan perubahan status, carian ID serta penapis tarikh, petugas dan tindakan. **Muat Turun Log CSV** mengeksport semua rekod yang sepadan dengan penapis, merentas halaman. Perubahan pertama selepas pelancaran ciri ini mencipta tab **Audit Trail**. Setiap rekod menyimpan masa, ID tempahan, status asal dan baharu serta akaun admin. **Buat asal** memulihkan perubahan terakhir bagi tempahan itu jika status semasa masih sepadan. Pemulihan turut direkodkan. Suntingan terus dalam Google Sheets berada di luar sejarah panel.

Bahagian kempen turut membenarkan admin menambah, menyunting atau membuang sehingga lapan PIC. Nombor WhatsApp dinormalisasi kepada format antarabangsa. PIC pertama digunakan untuk pautan Bantuan dalam header borang.

## Simpan perubahan

Ambil perubahan terbaru dengan `git pull` sebelum mula mengedit. Selepas menyemak perubahan, buat commit dan push ke GitHub supaya versi terkini tersedia dalam repositori. Simpan rekod pembeli dan sebarang kelayakan akses di luar repositori.

Urus setia boleh menambah atau mengemas kini **Nota PIC** daripada tindakan pada baris tempahan. Catatan semasa muncul pada tempahan, dan setiap simpanan baharu direkodkan dalam Jejak Audit.

## Kempen baju baharu

Dalam **Tetapan Sistem → Kempen Baju & Arkib**, admin utama boleh menamakan dan mencipta kempen baharu. Borang awam menggunakan pautan yang sama dan kempen baharu bermula dengan tempahan ditutup. Semak tetapan, harga, mockup, carta saiz dan butiran bayaran sebelum menghidupkan **Terima tempahan baharu** dan menyimpan tetapan.

Google Sheets mencipta tab Tempahan, Item Tempahan dan Audit bagi setiap kempen. Pada pertukaran pertama, tab asal dinamakan semula dengan nama Divine Mercy Vol. 2, termasuk pautan resit dalam catatan baris. Klik pautan arkib dalam Tetapan untuk melihat tab kempen terdahulu menggunakan akaun yang mempunyai akses kepada Google Sheets. Panel Admin dan pesanan pembekal menggunakan data kempen semasa. Zon, PIC, pilihan produk dan harga lama boleh digunakan sebagai titik mula. Butiran pembayaran dikongsi oleh sistem dan boleh disemak dalam Tetapan.

Tajuk jenama, label, subteks dan nama organisasi pada Panel Admin menggunakan tetapan yang sama dengan borang pembeli.

## Migrasi ke Firebase (Cloud Firestore, Storage, PWA & Modul Fasa 4)

Pakej lengkap migrasi dan naik taraf TytusPROsheet untuk Sistem Tempahan Baju tersedia tanpa memadamkan integrasi Google Sheets dan Google Drive sedia ada:

- **Panduan Pemasangan Interaktif (HTML satu fail):** [Panduan_Pasang.html](Panduan_Pasang.html) (dijana semula melalui `node firebase/build-panduan.mjs`) serta panduan teks [PANDUAN_PEMASANGAN.md](firebase/PANDUAN_PEMASANGAN.md)
- **Aturan keselamatan & indeks:** [firestore.rules](firebase/firestore.rules) (pengasingan `admin_security/master`, validasi ketat 26 medan tempahan & anti-XSS), [storage.rules](firebase/storage.rules), [firestore.indexes.json](firebase/firestore.indexes.json)
- **Frontend PWA & lapisan Firebase:** [firebase-config.js](frontend/js/firebase-config.js), [firebase-db.js](frontend/js/firebase-db.js), [gas-firebase-bridge.js](frontend/js/gas-firebase-bridge.js), [pwa-register.js](frontend/js/pwa-register.js), [manifest.json](frontend/manifest.json), [sw.js](frontend/sw.js), [index.html](frontend/index.html), [admin.html](frontend/admin.html)
- **Modul Fasa 4 (Resit Thermal 58/80mm, Kwitansi PDF Ber-QR & Notifikasi WhatsApp):** [phase4-modules.js](frontend/js/phase4-modules.js) dan antrean WhatsApp Fonnte GAS [NotifikasiWA.gs](apps-script/NotifikasiWA.gs)
- **Cerminan Firebase → Google Sheets & Migrasi:** webhook penyegerakan pukal [SheetsMirror.gs](apps-script/SheetsMirror.gs), eksport data lama [export-sheets.gs](firebase/migration/export-sheets.gs), dan import idempoten [import-to-firestore.mjs](firebase/migration/import-to-firestore.mjs)

