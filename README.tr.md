# Latency Aquarium

**Ağ bağlantılarınız canlı bir 3D akvaryumda, üstelik geri sarılabiliyor.**

[![CI](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml/badge.svg)](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fe3dc.svg)](LICENSE)

**[Çevrimiçi demoyu deneyin](https://cumalibilgic.github.io/latency-aquarium/)** · [Windows'a kurun](#windowsta-hızlı-başlangıç) · [Kendi ağınızı ölçün](#live-modu) · [English](README.md)

İzlediğiniz her hedef bir balıktır. Bağlantı yavaşladığında balık yorulur ve dibe iner. Bağlantı
kurulamadığında kumun yakınında grileşip soluklaşır. Hedef düzeldiğinde hızla yukarı çıkar. Her
oturum kaydedilir; zaman çizelgesini geri çekip dün geceki kesintiyi yeniden izleyebilirsiniz.

Çevrimiçi demo tarayıcınızda, benzetilmiş verilerle çalışır. Bir servisin sorun yaşadığı anı görmek
için **Next problem** düğmesine basın. Canlı ölçüm için uygulamayı bilgisayarınıza kurmanız gerekir.

[![Latency Spike demosu: veritabanı balığı yoruluyor, dibe iniyor ve toparlanıyor, ardından zaman çizelgesi geri çekiliyor](docs/media/promo.webp)](docs/media/promo.mp4)

*Görüntü uygulamanın kendisinden: yerleşik Latency Spike demosu. [Videoyu tam kalitede izleyin](docs/media/promo.mp4).*

Uygulamanın arayüzü şimdilik İngilizcedir.

## Neler yapar?

- **Sorunu bir bakışta gösterir.** Her durumun kendi hareketi, simgesi ve metni vardır. Bilgi yalnızca
  renge bağlı değildir.
- **Gerçek bir resif gibi görünür.** Altı balık türü kayaların, mercanların ve yosunların arasında
  gövde dalgasıyla yüzer. Su kırılmaları ve ışık huzmeleri hareketlidir. Her şey kodla üretilir,
  indirilmiş model veya doku yoktur.
- **Geçmişi yeniden oynatır.** Oynatın, duraklatın, ileri geri gidin, hızı 0.5x ile 4x arasında
  seçin, sorunlar arasında atlayın. Bunlar canlı ölçüm sürerken de çalışır.
- **Hataları ayırır.** DNS hatası, bağlantı reddi ve zaman aşımı ayrı kaydedilir. Eksik veri boşluk
  olarak gösterilir, doldurulmaz.
- **Her hedefi kendi normaline göre değerlendirir.** Her zaman 150 ms süren bir sunucu sağlıklıdır.
  9 ms'den 90 ms'ye çıkan bir veritabanı değildir.
- **Güvenli paylaşım sağlar.** PNG, kısa WebM kaydı veya JSON oturumu dışa aktarın. Siz aksini
  seçmedikçe adlar ve adresler gizlenir.
- **Bilgisayarınızda kalır.** Hesap, telemetri veya bulut servisi yoktur.

| Tek hedefi izlemek | Veride boşluk |
| --- | --- |
| ![Kamera Database balığını izliyor, yanında bağlantı süresi grafiği var](docs/media/details.jpg) | ![Verisi olmayan Offsite backup taralı bir siluet olarak görünüyor](docs/media/intermittent.jpg) |

| Tam kesinti | Sinema modu |
| --- | --- |
| ![Tüm bağlantılar zaman aşımına uğrarken altı gri balık kumun yakınında](docs/media/outage.jpg) | ![Panelsiz akvaryum ve tek satır durum bilgisi](docs/media/cinematic.jpg) |

## Windows'ta hızlı başlangıç

[Python 3.11+](https://www.python.org/downloads/) ve [Node.js 22.12+](https://nodejs.org/) gerekir.
Yönetici yetkisi gerekmez. PowerShell'de:

```powershell
git clone https://github.com/cumalibilgic/latency-aquarium.git
cd latency-aquarium
powershell -ExecutionPolicy Bypass -File .\scripts\setup.ps1
powershell -ExecutionPolicy Bypass -File .\scripts\start.ps1
```

Uygulama <http://127.0.0.1:8765> adresinde açılır. Durdurmak için terminalde Ctrl+C'ye basın.
`-ExecutionPolicy Bypass` yalnızca o komut için geçerlidir, sistem ayarınızı değiştirmez.

Bir şey ters giderse:

| İleti veya belirti | Çözüm |
| --- | --- |
| Python 3.11 or newer was not found | Python'ı kurun, sonra yeni bir PowerShell penceresi açın |
| Node.js 22.12 or newer was not found | Node.js'i kurun, sonra yeni bir PowerShell penceresi açın |
| Sistemde betik çalıştırma devre dışı | Yukarıdaki komutları `-ExecutionPolicy Bypass` ile birlikte kullanın |
| Port kullanımda | Başlatma komutuna `-Port 8900` ekleyin |
| Uygulamada "The local service is not running" | Başlatma komutunu çalıştırın ve penceresini açık tutun |
| Balıklar hareket etmiyor | **View** menüsünde **Reduce motion** ayarını kapatın |

Ayarlar, güncelleme ve diğer sorunlar için [Windows kılavuzuna](docs/windows.md)
(İngilizce) bakın.

## Demo modu

Uygulama demo modunda açılır. Demo tamamen tarayıcıda, benzetilmiş verilerle çalışır, ağ gerektirmez
ve bunu ekranda belirtir. Veriler sabit tohumlardan üretildiği için herkes aynı görüntüyü görür.

| Senaryo | Ne olur? |
| --- | --- |
| Stable Network | Tüm servisler her zamanki sürede yanıt verir |
| Latency Spike | Yavaşlayan veritabanı iki servisi daha yavaşlatır |
| Intermittent Connection | İki servis kesik kesik çalışır, biri bir süre veri göndermez |
| Network Recovery | Tam kesinti olur, servisler tek tek geri döner |

## 3D görünüm

| Kontrol | İşlevi |
| --- | --- |
| Balığa, etiketine veya hedefe tıklamak | Seçer. Akvaryumdaki tıklamalarda kamera da balığı izler |
| Sürüklemek | Belirli sınırlar içinde etrafa bakar |
| Fare tekerleği, + ve - | Yakınlaştırır, uzaklaştırır |
| **Cinematic mode** | Tüm panelleri gizler. Escape geri getirir |
| **View** | 3D veya 2D, kalite, kamera süzülmesi, su hareketi, azaltılmış hareket |

**Quality** Low, Medium, High veya Auto olabilir. Auto yüksekten başlar, ölçülen kare süresi 24 ms'nin
üzerinde kalırsa kademe düşürür. Arka plandaki sekmeler çizim yapmaz.

**2D görünüm duruyor.** Tarayıcıda WebGL 2 yoksa, yalnızca yazılımsal çizim varsa veya 3D görünüm
çalışırken hata verirse uygulama kendiliğinden 2D'ye geçer. Zaman ve seçim korunur.
Arayüz [telefonda da](docs/media/mobile.jpg) çalışır.

![Aynı an 2D ve 3D görünümde](docs/media/2d-and-3d.jpg)

NVIDIA RTX 4070 Laptop GPU'lu tek bir dizüstünde, Windows 11 ve Chrome'da, kare hızı sınırı kapalıyken
0.1.0 sürümüyle ölçülen kare süreleri aşağıdadır. Başka bilgisayarlarda farklı olur. Kendi ölçümünüz için
`frontend/scripts/measure-performance.mjs` betiğini kullanın.

| Pencere | Low | Medium | High |
| --- | --- | --- | --- |
| 1440 x 900 | 2,6 ms | 3,8 ms | 4,7 ms |
| 1920 x 1080 | 2,8 ms | 4,6 ms | 5,5 ms |
| 2560 x 1440 | 3,0 ms | 5,2 ms | 7,6 ms |

## Live modu

1. [Uygulamayı kurup başlatın](#windowsta-hızlı-başlangıç) ve **Live** sekmesini açın.
2. Hostname veya IP adresi, TCP portu ve ölçüm aralığı girin. Web sunucuları genellikle 443 portunu
   kullanır. Kendi sunucunuz olmadan denemek için **Fill in this app as an example** seçeneğine basın.
3. Ölçülecek hedefleri işaretleyin. Uygulama ne sıklıkta bağlanacağını yazar.
4. **Start measuring** düğmesine basın. Bundan önce hiçbir hedefe bağlanılmaz.
5. Bitince **Stop measuring** düğmesine basın. Oturum **History** sekmesine kaydedilir.

Her ölçüm bir TCP bağlantısı açar, el sıkışma süresini ölçer ve veri göndermeden bağlantıyı kapatır.

- **Bu bir ping değildir.** ICMP kullanılmaz ve süreler `ping` sonuçlarıyla karşılaştırılamaz.
- **Başarısız deneme paket kaybı değildir.** Uygulama başarısız bağlantı denemelerinin oranını
  gösterir ve öyle adlandırır.
- DNS çözümleme süresi ayrı saklanır, bağlantı süresine eklenmez.

Yalnızca bağlanma izniniz olan sistemleri ölçün. Sık bağlantılar sunucu kayıtlarında görünebilir.

## Replay

**History** sekmesinden bir oturum açın veya canlı ölçüm sırasında zaman çizelgesinde geri gidin.
Uzun kırmızı çubuklar hataları, daha kısa turuncu ve sarı çubuklar yavaşlamaları, taralı alanlar
eksik veriyi gösterir. **Next problem** düğmesi gideceği zamanı
gösterir ve son sorundan sonra başa döner. **Return to live** sizi şimdiki ana döndürür. Replay kayıtlı veriyi değiştirmez.

Dışa aktarılan JSON dosyaları başka bir bilgisayarda **History** sekmesinden açılabilir. Dosyalar
gösterilmeden önce doğrulanır ve kendi kayıtlarınıza eklenmez.
[Dosya biçimi](docs/session-format.md) belgelenmiştir.

### Klavye

| Tuş | İşlev |
| --- | --- |
| Boşluk | Duraklat veya sürdür |
| Zaman çizelgesinde Sol, Sağ | 1 saniye, Shift ile 10 saniye ilerle |
| Zaman çizelgesinde Home, End | Başa veya sona git |
| N, P | Sonraki veya önceki soruna git |
| F | Seçili balığı izle veya izlemeyi bırak |
| +, -, 0 | Yakınlaştır, uzaklaştır, kamerayı sıfırla |
| C | Sinema modu |
| Escape | Sinema modundan çık veya hedef ayrıntılarını kapat |

**View** menüsündeki **Reduce motion** siz değiştirene kadar sistem ayarını izler. Açıkken
balıklar yerinde durur; durumlarını konum, renk ve metinle gösterir. Neden sistem ayarıysa akvaryum
bunu yazar ve hareketi açmayı önerir.

## Mimari

Backend (FastAPI) ölçümleri yapar, SQLite'a yazar ve WebSocket ile tarayıcıya iletir. Demo, canlı,
kayıtlı ve içe aktarılan oturumlar tarayıcıda aynı veri modelini ve aynı saati kullanır. 3D ve 2D
motorlarının kendi animasyon döngüsü vardır, React kare başına çizim yapmaz. Şema İngilizce README'de,
ayrıntılar [docs/architecture.md](docs/architecture.md) dosyasındadır.

## Gizlilik ve güvenlik

- `LATENCY_AQUARIUM_HOST` değiştirilmedikçe sunucu yalnızca `127.0.0.1` üzerinde dinler.
- HTTP ve WebSocket isteklerinde `Host` ve `Origin` doğrulanır. Böylece başka siteler tarayıcınız
  üzerinden API'yi kullanamaz.
- Oturumlar proje klasöründeki `data/aquarium.sqlite3` dosyasında şifresiz saklanır. **History**
  sekmesinden silebilir veya dosyayı kaldırabilirsiniz.
- Yazı tipleri ve betikler pakete dahildir. Arayüz yerel sunucu dışında hiçbir yere bağlanmaz.
- **Oturum açma yoktur.** Portu güvenmediğiniz bir ağa açmayın.

## Geliştirme ve testler

```powershell
.\scripts\setup.ps1 -Dev    # test ve lint araçlarını da kurar
.\scripts\dev.ps1           # http://127.0.0.1:5180 adresinde anlık yenileme
.\scripts\check.ps1         # uçtan uca testler dışında CI'ın çalıştırdığı her şey
.\scripts\check.ps1 -E2E    # ek olarak kurulu Chrome'da Playwright testleri
```

Testler yerel sunucular ve sahte nesneler kullanır, internet gerektirmez.

## Yol haritası

- TCP'nin yanında HTTP ve TLS süreleri
- Zaman çizelgesine not ekleme
- İki oturumu karşılaştırma
- Eski kayıtları otomatik temizleme
- Türkçe arayüz

## Katkıda bulunma

Hata bildirimleri, fikirler ve pull request'ler için [CONTRIBUTING.md](CONTRIBUTING.md) dosyasına bakın.

## Lisans

[MIT](LICENSE)
