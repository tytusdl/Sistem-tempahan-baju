# Panduan ejen untuk Sistem Tempahan Baju

## Konteks projek

- Sistem tempahan T-shirt Divine Mercy Vol. 2 untuk Paroki Divine Mercy Kota Belud.
- Baca [README.md](README.md) untuk pautan ke prototaip borang pembeli, panel admin mengikut zon, pesanan kilang dan tetapan.
- Gunakan bahasa Melayu untuk teks antara muka dan dokumentasi projek. Rujukan UI tunggal ialah eksport ZIP (3) dalam [design/stitch-latest](design/stitch-latest/README.md). Ubah fail aplikasi di apps-script untuk menyambung fungsi sebenar.

## Keputusan teknikal

- GitHub ialah tempat simpan kod, reka bentuk dan sejarah perubahan. Gunakan `main` sebagai rujukan versi terkini yang sudah dipush.
- Google Sheets ialah pangkalan data untuk tempahan dan data berstruktur. Google Drive menyimpan fail seperti lampiran dan laporan.
- Semak status integrasi dalam README dan kod sebelum menganggap fungsi sudah tersedia. Projek bermula dengan prototaip HTML daripada Stitch.
- Gunakan data contoh ketika membangun dan menguji. Simpan token, kelayakan akses, rekod pembeli dan lampiran sebenar di luar Git. Minta akses jika tugasan memerlukan Sheet atau folder Drive tertentu.

## Cara sambung kerja

1. Semak `git status`, periksa perubahan sedia ada dan bandingkan dengan `origin/main` sebelum mengedit. Jaga perubahan pengguna yang belum dicommit.
2. Ubah fail yang berkaitan dengan tugasan dan uji aliran yang disentuh. Untuk perubahan pada borang, semak juga jumlah troli dan hasil penghantaran.
3. Kemas kini README apabila status fungsi, cara menjalankan projek atau integrasi berubah. Kemas kini fail ini apabila ada keputusan projek yang perlu diikuti oleh ejen seterusnya.
4. Beritahu pengguna fail yang diubah, cara perubahan disahkan dan kerja yang masih belum selesai. Commit dan push mengikut arahan pengguna.
