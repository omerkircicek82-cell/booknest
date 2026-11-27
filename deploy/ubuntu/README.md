# Ubuntu üzerinde The Book Nest

Bu kurulum Node.js 24 ve uygulamanın yerel SQLite veritabanını kullanır. Komutlar Ubuntu'da `sudo` yetkili kullanıcı içindir; zaten root iseniz `sudo` sözcüğünü kaldırabilirsiniz. Dosyalar `thebooknest.online` için hazırlanmıştır; alan adınız değişirse Nginx ve sertifika komutunu güncelleyin.

## 1. Node.js sürümünü düzeltme

`npm WARN EBADENGINE`, kurulu Node.js sürümünün projedeki `>=24` koşulunu karşılamadığını gösterir. `npm ci` tamamlanmış olsa da Node.js'i güncelleyin:

```bash
sudo apt-get update
sudo apt-get install -y ca-certificates curl git
curl -fsSL https://deb.nodesource.com/setup_24.x -o /tmp/nodesource-setup.sh
sudo -E bash /tmp/nodesource-setup.sh
sudo apt-get install -y nodejs
hash -r
node --version
npm --version
```

`node --version` çıktısı `v24...` veya daha yeni olmalı. Node.js'i NVM gibi bir kullanıcı aracıyla kurduysanız terminalin gördüğü sürüm ile `/usr/bin/node --version` çıktısını da karşılaştırın: bu örnek systemd servisi `/usr/bin/node` kullanır.

## 2. Uygulama ve servis hesabı

Aşağıdaki klonlama yeni kurulum içindir. `/opt/booknest` zaten varsa üzerine klonlamayın; mevcut `.env`, `.data` ve kullanıcı kayıtlarını koruyun.

```bash
sudo git clone --branch delivery/booknest-iis https://github.com/omerkircicek82-cell/booknest.git /opt/booknest
cd /opt/booknest
node deploy/ubuntu/check-node.cjs
sudo npm ci --omit=dev
id booknest >/dev/null 2>&1 || sudo useradd --system --home-dir /opt/booknest --shell /usr/sbin/nologin booknest
sudo install -d -m 0750 -o booknest -g booknest /var/lib/booknest
sudo install -d -m 0700 /etc/booknest
```

Kaynak kodu servis hesabının yazmasına gerek yoktur; servis yalnızca `/var/lib/booknest` içine yazar. İlk kurulumda, gizli ayar dosyası henüz yoksa örneği kopyalayın:

```bash
sudo test -e /etc/booknest/booknest.env || sudo install -m 0600 deploy/ubuntu/booknest.env.example /etc/booknest/booknest.env
sudo nano /etc/booknest/booknest.env
```

`ADMIN_PASSWORD=""` alanına en az 12 karakterlik kendi parolanızı yazın. Parolayı Git'e veya sohbet mesajına koymayın. Bu dosya systemd tarafından okunur; `/opt/booknest/.env` serviste kullanılmaz. Örnekteki `SECURE_COOKIE=true` HTTPS içindir. Sertifika kurulmadan yönetici girişini denemeyin; aşağıdaki ilk kontroller herkese açık içerik isteğiyle yapılır.

## 3. Mevcut kayıtları taşıma

Yeni kurulumda bu adımı atlayın. Verileri taşıyacaksanız önce eski uygulamayı durdurun. Çalışan bir SQLite veritabanının yalnızca `.sqlite` dosyasını kopyalamayın; kapandıktan sonra bütün veri klasörünü alın.

Daha önce `~/booknest` altında Node.js ile çalıştırdıysanız varsayılan veriler `~/booknest/.data` içindedir. Hedef `/var/lib/booknest` henüz boşken:

```bash
sudo cp -a "$HOME/booknest/.data/." /var/lib/booknest/
sudo chown -R booknest:booknest /var/lib/booknest
```

Veriler başka kullanıcıya veya `DATA_DIR` yoluna aitse kaynak yolu ona göre değiştirin. Dolu hedefin üzerine eski bir veritabanı yazmayın.

IIS'ten geçiyorsanız, durdurulmuş eski sitenin `App_Data/content.json` dosyasını `/var/lib/booknest/content.json`, görsellerin bulunduğu `img` klasörünü `/var/lib/booknest/img` olarak taşıyın. `App_Data/catalog.db` LiteDB biçimindedir ve SQLite'a doğrudan kopyalanmaz. Yeni SQLite arşivi ilk açılışta içerik dosyasındaki yararlı kitap bilgilerini alır; yalnızca LiteDB'de kalmış, içerik dosyasına seçilmemiş kayıtlar bu yöntemle taşınmaz. Eski `App_Data` yedeğini saklayın.

## 4. systemd ile çalıştırma

```bash
sudo install -m 0644 /opt/booknest/deploy/ubuntu/booknest.service /etc/systemd/system/booknest.service
sudo systemctl daemon-reload
sudo systemctl enable --now booknest
sudo systemctl status booknest --no-pager
curl -fsS http://127.0.0.1:3000/save.ashx?action=content >/dev/null
```

Son istek uygulamanın içerik okuyabildiğini denetler. `save.ashx` burada Node.js'in karşıladığı mevcut API adresidir. Servis çıktısını görmek için:

```bash
sudo journalctl -u booknest -n 80 --no-pager
```

Uygulama yalnızca `127.0.0.1:3000` üzerinde dinler; genel erişim Nginx üzerinden verilir. Kalıcı kitap/günlük veritabanı `/var/lib/booknest/catalog.sqlite`, site içeriği `/var/lib/booknest/content.json`, yüklenen görseller `/var/lib/booknest/img` içindedir.

## 5. Nginx ve HTTPS

DNS'teki `thebooknest.online` ve kullanacaksanız `www.thebooknest.online` kayıtları sunucuya yönelmiş olmalı; sunucunun ağ/güvenlik duvarı 80 ve 443 portlarına izin vermeli.

```bash
sudo apt-get install -y nginx certbot python3-certbot-nginx
sudo install -m 0644 /opt/booknest/deploy/ubuntu/nginx.conf /etc/nginx/sites-available/booknest
sudo ln -s /etc/nginx/sites-available/booknest /etc/nginx/sites-enabled/booknest
sudo nginx -t
sudo systemctl reload nginx
sudo certbot --nginx -d thebooknest.online -d www.thebooknest.online --redirect
```

Site bağlantısı zaten varsa `ln -s` adımını tekrar çalıştırmayın. `www` DNS kaydı kullanmıyorsanız Nginx dosyasından bu adı kaldırıp Certbot komutunda yalnızca `-d thebooknest.online` kullanın. Certbot etkileşimli olarak e-posta ve hizmet koşulları bilgilerini ister. HTTPS tamamlandıktan sonra `https://thebooknest.online/admin.html` üzerinden giriş yapın.

Kontrol: bir kitap bilgisini değiştirip kaydedin; sayfayı yenileyin. Ardından `sudo systemctl restart booknest` çalıştırıp yerel kitap kayıtlarının kaldığını kontrol edin. Kaynak hataları yalnızca admin panelinde gösterilir. Mağazaların sunucu isteklerini engellemesi HTTPS kurulumuyla değişmez.

## Güncelleme ve yedek

Güncellemeden önce servisi durdurup `/var/lib/booknest` klasörünün tamamını yedekleyin. Aşağıdaki örnek yeni bir zaman damgalı yedek oluşturur:

```bash
sudo systemctl stop booknest
sudo install -d -m 0700 /var/backups/booknest
sudo tar -C /var/lib -czf "/var/backups/booknest/data-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" booknest
cd /opt/booknest
sudo git pull --ff-only origin delivery/booknest-iis
sudo npm ci --omit=dev
node deploy/ubuntu/check-node.cjs
sudo systemctl start booknest
```

Özel ayarlar `/etc/booknest/booknest.env`, kalıcı veriler `/var/lib/booknest` içindedir; kaynak güncellemesi bunları değiştirmez. Servis/Nginx örnek dosyalarını değiştiren bir güncellemede bunları inceleyip ilgili ayar dosyasına ayrıca aktarın. Veritabanı yedeğini geri yüklerken servis durmuş olmalı, dosyaların sahibi `booknest:booknest` olmalıdır.

## Doğrulama sınırı

Bu güncellemede Node.js 24 üzerinde 29 uygulama testi, kod sözdizimi ve Node/SQLite ön kontrolü geçti. systemd örneğinin sözdizimi, kontrol ortamının kullanıcı ve dosya yollarına uyarlanmış geçici kopyayla doğrulandı. Kontrol ortamında Nginx bulunmadığı için `nginx -t` burada çalıştırılmadı; yukarıdaki kurulum sırasında Ubuntu sunucunuzda çalıştırın. Sunucunuza bağlantı veya yayın yapılmadı.
