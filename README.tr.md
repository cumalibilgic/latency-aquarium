# Latency Aquarium

**Ağ bağlantılarınız canlı bir akvaryumda, üstelik geri sarılabiliyor.**

[![CI](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml/badge.svg)](https://github.com/cumalibilgic/latency-aquarium/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4fe3dc.svg)](LICENSE)

[English](README.md)

İzlediğiniz her hedef bir balıktır. Bağlantı yavaşladığında balık yorulur ve dibe iner. Bağlantı
kurulamadığında kumun yakınında grileşip soluklaşır. Hedef düzeldiğinde hızla yukarı çıkar. Her
oturum kaydedilir; zaman çizelgesini geri çekip dün geceki kesintiyi yeniden izleyebilirsiniz.

**[Çevrimiçi demoyu deneyin](https://cumalibilgic.github.io/latency-aquarium/)**. Tarayıcınızda, benzetilmiş verilerle çalışır. Canlı ölçüm
için uygulamayı bilgisayarınıza kurmanız gerekir.

![Network Recovery demosu: altı balık kesintide soluklaşıyor ve tek tek toparlanıyor](docs/media/demo.gif)

*Görüntü uygulamanın kendisinden: yerleşik Network Recovery demosu, 4x hızda.*

Uygulamanın arayüzü şimdilik İngilizcedir.

## Neler yapar?

- **Sorunu bir bakışta gösterir.** Her durumun kendi hareketi, simgesi ve metni vardır. Bilgi yalnızca
  renge bağlı değildir.
- **Geçmişi yeniden oynatır.** Oynatın, duraklatın, ileri geri gidin, hızı 0.5x ile 4x arasında
  seçin, sorunlar arasında atlayın. Bunlar canlı ölçüm sürerken de çalışır.
- **Hataları ayırır.** DNS hatası, bağlantı reddi ve zaman aşımı ayrı kaydedilir. Eksik veri boşluk
  olarak gösterilir, doldurulmaz.
- **Her hedefi kendi normaline göre değerlendirir.** Her zaman 150 ms süren bir sunucu sağlıklıdır.
  9 ms'den 90 ms'ye çıkan bir veritabanı değildir.
- **Güvenli paylaşım sağlar.** PNG, kısa WebM kaydı veya JSON oturumu dışa aktarın. Siz aksini
  seçmedikçe adlar ve adresler gizlenir.
- **Bilgisayarınızda kalır.** Hesap, telemetri veya bulut servisi yoktur.

| Tek hedefin ayrıntıları | Veride boşluk |
| --- | --- |
| ![Bağlantı süresi grafiğiyle Database ayrıntıları](docs/media/details.png) | ![Verisi olmayan Offsite backup kesik çizgili balık olarak görünüyor](docs/media/intermittent.png) |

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

Farklı port, güncelleme ve sık karşılaşılan sorunlar için [Windows kılavuzuna](docs/windows.md)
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

## Live modu

1. **Live** sekmesinde hostname veya IP adresi, TCP portu ve ölçüm aralığı girin.
2. **Start measuring** düğmesine basın. Bundan önce hiçbir ölçüm yapılmaz ve yalnızca işaretlediğiniz
   hedeflere bağlanılır.
3. Bitince **Stop measuring** düğmesine basın. Oturum **History** sekmesine kaydedilir.

Her ölçüm bir TCP bağlantısı açar, el sıkışma süresini ölçer ve veri göndermeden bağlantıyı kapatır.

- **Bu bir ping değildir.** ICMP kullanılmaz ve süreler `ping` sonuçlarıyla karşılaştırılamaz.
- **Başarısız deneme paket kaybı değildir.** Uygulama başarısız bağlantı denemelerinin oranını
  gösterir ve öyle adlandırır.
- DNS çözümleme süresi ayrı saklanır, bağlantı süresine eklenmez.

Yalnızca bağlanma izniniz olan sistemleri ölçün. Sık bağlantılar sunucu kayıtlarında görünebilir.

## Replay

**History** sekmesinden bir oturum açın veya canlı ölçüm sırasında zaman çizelgesinde geri gidin.
Uzun kırmızı çubuklar hataları, daha kısa turuncu ve sarı çubuklar yavaşlamaları, taralı alanlar
eksik veriyi gösterir. **Return to live** sizi şimdiki ana döndürür. Replay kayıtlı veriyi değiştirmez.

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
| Escape | Hedef ayrıntılarını kapat |

**Reduce motion** siz değiştirene kadar sistem ayarını izler. Açıkken balıklar yerinde durur;
durumlarını konum, renk ve metinle gösterir.

## Mimari

Backend (FastAPI) ölçümleri yapar, SQLite'a yazar ve WebSocket ile tarayıcıya iletir. Demo, canlı,
kayıtlı ve içe aktarılan oturumlar tarayıcıda aynı veri modelini ve aynı saati kullanır. Canvas
motorunun kendi animasyon döngüsü vardır, React kare başına çizim yapmaz. Şema İngilizce README'de,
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
