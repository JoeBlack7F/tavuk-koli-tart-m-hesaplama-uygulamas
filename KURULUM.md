# Tavuk Tartım Hesaplama

`app/` klasörü uygulamanın tamamıdır. Derleme, sunucu kodu ya da veritabanı gerekmez.

## Telefona kurmak

Android bir siteyi uygulama gibi yüklemek için dosyaların **https** adresinde durmasını ister. Bu yüzden bir kez internete konmaları gerekir.

1. `app/` klasörünün içindekileri statik dosya barındıran bir yere yükleyin (GitHub Pages, Netlify, Cloudflare Pages veya kendi siteniz).
2. Adresi telefonda Chrome ile açın.
3. Ayarlar bölümündeki **Uygulamayı yükle** butonuna ya da Chrome menüsündeki **Ana ekrana ekle** seçeneğine dokunun.
4. Ayarlar bölümünde "Hazır. Uygulama internet olmadan açılır." yazısını görünce kurulum tamamdır.

## Bilinmesi gerekenler

- Kayıtlar yalnızca o telefonda durur, hiçbir yere gönderilmez. Chrome'un site verileri silinirse kayıtlar da silinir.
- Dosyalarda değişiklik yaparsanız `app/sw.js` içindeki `SURUM` değerini artırın. Telefon internete bağlıyken uygulama açılınca yeni sürüm birkaç saniyede iner, bir sonraki açılışta görünür.
- Koli daraları `app/calc.js` dosyasının başındadır (gram).

## Testler

`node --test "test/*.test.js"` (Node 22 ve Playwright gerekir)
