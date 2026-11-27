# İndirilebilir paketler

- `thebooknest-docker.zip`: `/site` altında Docker Compose yayını; Node.js 24, kalıcı SQLite ve mevcut Ubuntu Nginx yönlendirme örneği.

- `thebooknest-ubuntu.zip`: Node.js 24 + SQLite sürümü; Ubuntu, Nginx ve systemd kurulum dosyaları dahildir.

- `thebooknest-iis.zip`: Windows/IIS'e kurulacak site dosyaları. Kurulum adımları ZIP içindeki README.md dosyasında.
- `thebooknest-local-db-update.zip`: Yerel kitap veritabanı ve yalnızca admin panelinde kaynak günlükleri; `bin` klasörü dahildir, .NET Framework 4.8 gerektirir.
- `thebooknest-catalog-fix.zip`: Mevcut IIS sitesine kitap bilgisi/fiyat okuma düzeltmesi; veri veya parola içermez.
- `thebooknest-source.zip`: Node.js geliştirme sunucusu ve testler dahil kaynak kodlar.

GitHub'da istediğiniz ZIP dosyasını açıp **Download** düğmesiyle indirebilirsiniz. Depodaki dosyaların tamamını almak için **Code → Download ZIP** seçeneğini kullanın. Menü adı arayüz diline göre değişebilir.

IIS'e yüklemeden önce mevcut sitenin yedeğini alın, yönetici parolasını yapılandırın ve App_Data/img klasörlerinin yazma izinlerini ayarlayın. Paketlerde yönetici parolası bulunmaz.
