# Docker Compose ile https://thebooknest.online/site

Book Nest, mevcut `kelimeoyunu` projesinden ayrı **booknest** Compose projesidir. Node.js 24 imajın içinde çalışır. Site `BASE_PATH=/site` ile sunulur; `/site` isteği `/site/` adresine yönlenir. Yönetim paneli `https://thebooknest.online/site/admin.html` adresindedir.

| Kullanım | Sunucu bağlantısı |
| --- | --- |
| Mevcut kelimeoyunu Nginx | `127.0.0.1:8080` (mevcut ayar korunur) |
| Yeni Book Nest | `127.0.0.1:8090` → konteyner `3000` |
| HTTPS ve alan adı | Mevcut dış proxy; yalnızca `/site` rotası eklenir |

Bu proje PostgreSQL kullanmaz ve mevcut oyun veritabanına bağlanmaz. Kitaplar, içerik, görseller ve admin günlükleri `booknest_data` adlı kalıcı Docker volume'ünde tutulur. `-p booknest` parametresi proje adını açıkça seçer; böylece başka bir Compose projesinin ortam ayarı kullanılmaz.

## 1. Yeni dizine kur

Ubuntu sunucuda Docker Engine ve `docker compose` eklentisi kurulu olmalıdır. Komutlar root veya Docker yetkili kullanıcı içindir.

```bash
cd ~
git clone --branch thebooknest-docker --single-branch https://github.com/omerkircicek82-cell/booknest.git booknest-docker
cd ~/booknest-docker
test -e .env.docker || cp .env.docker.example .env.docker
chmod 600 .env.docker
nano .env.docker
```

`ADMIN_PASSWORD` alanına en az 12 karakterlik kendi parolanızı yazın. Özel karakterler kullanıyorsanız tek tırnak içine alın; parolayı sohbete veya Git'e yazmayın. `BOOKNEST_PORT=8090` bu sunucuda boş olmalı; farklı port seçerseniz proxy örneğindeki portu da değiştirin. `SECURE_COOKIE=true`, istenen HTTPS yayını içindir. Doğrudan HTTP adresinden admin girişi yerine HTTPS adresini kullanın.

Eski bir `.data` klasörünüz varsa **ilk `up` komutundan önce** aşağıdaki “Eski Node verilerini ilk kurulumda taşıma” bölümünü uygulayın.

```bash
docker compose -p booknest --env-file .env.docker config --quiet
docker compose -p booknest --env-file .env.docker up -d --build
docker compose -p booknest --env-file .env.docker ps
curl -fsS http://127.0.0.1:8090/site/healthz
```

Son istek `{ "ok": true }` yanıtı vermeli. Bu aşama uygulamayı yalnızca sunucunun loopback bağlantısında başlatır; alan adı yönlendirmesini aşağıdaki mevcut Nginx adımına göre ekleyin. Mevcut oyun konteynerlerini durdurmanız gerekmez.

## 2. Ubuntu üzerindeki mevcut HTTPS Nginx yapılandırması

`nginx-site-location.conf` dosyasındaki **iki location bloğunu**, alan adının mevcut HTTPS `server { ... }` bloğunun içine ekleyin. Bu dosya tam bir Nginx site yapılandırması değildir. Mevcut oyun location'larını/upstream'lerini ve sertifika ayarlarını koruyun. Eski `/site` kuralları varsa bunları yeni iki blokla değiştirin; aynı location'ı iki kez eklemeyin. `proxy_pass` satırının sonunda `/` bulunmaz: uygulama `/site/` önekini almalıdır.

Örneği sunucuya kopyalayın:

```bash
install -d /etc/nginx/snippets
install -m 0644 deploy/docker/nginx-site-location.conf /etc/nginx/snippets/booknest-site.conf
```

`thebooknest.online` alan adının mevcut **443 / SSL server bloğuna** şu satırı ekleyin:

```nginx
include /etc/nginx/snippets/booknest-site.conf;
```

Ardından doğrulayıp yeniden yükleyin:

```bash
nginx -t && systemctl reload nginx
```

Bu işlem yeni bir 80/443 dinleyicisi veya başka bir sertifika konteyneri açmaz. Sonuç: `https://thebooknest.online/site/`; mevcut oyun rotaları aynı kalır.

## 3. Kontrol ve günlükler

Ana sayfayı, bir kitap detayını ve `/site/admin.html` adresini açın. Giriş yapın, kitap bilgisini kaydedip yenileyin; bir görsel yükleyin. Site linkleri, API istekleri ve oturum çerezi `/site/` altında kalır. Kaynak hataları yalnızca admin panelindeki Kaynak durumu bölümünde gösterilir.

```bash
docker compose -p booknest --env-file .env.docker logs --tail=80 booknest-site
docker compose -p booknest --env-file .env.docker restart booknest-site
```

Yeniden başlatmadan sonra admin'e yeniden giriş gerekebilir; veritabanı ve görseller volume içinde korunur. Sağlık kontrolü uygulama ve SQLite erişimini denetler; içerik dosyası başlangıçta okunup doğrulanır; mağazaların erişime izin verdiğini veya DNS/TLS yönlendirmesini doğrulamaz.

## Güncelleme ve yedek

```bash
cd ~/booknest-docker
docker compose -p booknest --env-file .env.docker stop booknest-site
install -d -m 0700 backups
backup_name="booknest-data-$(date -u +%Y%m%dT%H%M%SZ).tar.gz"
docker run --rm --network none --user 0:0 --read-only --env "BACKUP_FILE=$backup_name" --mount type=volume,src=booknest_data,dst=/data,readonly --mount "type=bind,src=$PWD/backups,dst=/backup" --entrypoint sh thebooknest:local -c 'umask 077; set -C; tar -czf - -C /data . > "/backup/$BACKUP_FILE"'
git pull --ff-only origin thebooknest-docker
docker compose -p booknest --env-file .env.docker up -d --build
```

Yedek adı UTC zaman damgası içerir; aynı adlı dosya varsa örnek üzerine yazmayı reddeder. Yedek tüm SQLite, içerik ve görsel dosyalarını içerir. Yalnızca bu projenin `booknest-site` servisini durdurun. `docker compose down -v` veri volume'ünü siler; rutin güncellemede kullanmayın.

## Eski Node verilerini ilk kurulumda taşıma

Eski Node kurulumunuzun `.data` klasörünü taşıyacaksanız önce eski uygulamayı durdurup klasörün tamamını yedekleyin. **İlk `up` komutundan önce** yeni imajı derleyip boş volume'e aktarın:

```bash
docker compose -p booknest --env-file .env.docker build
bash deploy/docker/import-node-data.sh /root/booknest/.data
docker compose -p booknest --env-file .env.docker up -d
```

Kaynak yolunu eski kurulumunuza göre değiştirin. Yardımcı yalnızca boş hedef volume'e yazar, dolu hedefi veya çalışan hedef konteyneri reddeder. Kaynak dizin read-only bağlanır. Dolu `booknest_data` volume'ünün üzerine eski veritabanı yazmayın. IIS'teki LiteDB `catalog.db` dosyası SQLite'a doğrudan kopyalanamaz; mevcut içerik JSON'u ve görseller taşınabilir, özgün `App_Data` yedeğini saklayın.

## Doğrulama

`npm test` alt yol/API/veritabanı testlerini; `npm run test:browser:site` gerçek Chromium ile `/site` akışını çalıştırır. `npm run test:docker` önceden derlenmiş `thebooknest:local` ve `nginx:1.28-alpine` imajlarıyla rastgele adlandırılan bir test Compose projesi açar; testin kendi volume'ü ve konteynerleri sonunda kaldırılır. Üretim volume'ünü kullanmaz. Testte yeni konteyner oluşturulduktan sonra içerik, SQLite kayıtları ve görsellerin kaldığı; Nginx `/site` yönlendirmesi eklenince mevcut kök rotasının korunduğu doğrulanır. Harici kitap/fiyat sağlayıcılarının erişimi ayrı bir konudur.

Bu dosyalar sunucunuza kendiliğinden bağlanıp yayın yapmaz. Mevcut HTTPS yapılandırmasına yukarıdaki iki location bloğunu uygulayın; ardından ana sayfa ve admin girişini gerçek alan adında doğrulayın.
