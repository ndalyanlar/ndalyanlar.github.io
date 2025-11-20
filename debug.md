# 🐛 Portfolio Sitesi Debug Rehberi

## Hızlı Başlangıç

### Yöntem 1: Live Server Extension (Önerilen) ⭐

1. **Live Server extension'ı yükleyin:**
   - VS Code'da Extensions (⌘+Shift+X) açın
   - "Live Server" arayın
   - Ritwick Dey'in "Live Server" extension'ını yükleyin

2. **Siteyi başlatın:**
   - `index.html` dosyasına sağ tıklayın
   - "Open with Live Server" seçin
   - Otomatik olarak tarayıcıda açılacak (genellikle `http://localhost:5500`)

3. **Debug yapın:**
   - VS Code'da F5'e basın
   - "Debug Portfolio Site (Chrome - Live Server)" seçin
   - Chrome DevTools açılacak ve breakpoint'ler çalışacak

### Yöntem 2: Python HTTP Server

Terminal'de şu komutu çalıştırın:

```bash
# Python 3
python3 -m http.server 8080

# veya Python 2
python -m SimpleHTTPServer 8080
```

Sonra tarayıcıda `http://localhost:8080` adresini açın.

**Debug için:**
- VS Code'da F5'e basın
- "Debug Portfolio Site (Chrome)" seçin

### Yöntem 3: Node.js http-server

```bash
# Global olarak yükleyin
npm install -g http-server

# Proje klasöründe çalıştırın
http-server -p 8080
```

## 🔍 Debug Özellikleri

### JavaScript Breakpoint'leri

1. `script.js` dosyasında satır numarasının soluna tıklayarak breakpoint ekleyin
2. F5 ile debug modunu başlatın
3. Breakpoint'e geldiğinde kod durur ve değişkenleri inceleyebilirsiniz

### Chrome DevTools

- **F12** veya **⌘+Option+I** ile DevTools'u açın
- **Console** sekmesinde JavaScript hatalarını görebilirsiniz
- **Network** sekmesinde dosya yüklemelerini izleyebilirsiniz
- **Elements** sekmesinde HTML/CSS'i canlı olarak düzenleyebilirsiniz

### CSS Debugging

1. Chrome DevTools'da Elements sekmesini açın
2. İnspect tool ile elementleri seçin
3. Sağ tarafta CSS'i canlı olarak düzenleyin
4. Değişiklikler anında görünür

## 📝 Yaygın Sorunlar

### Site açılmıyor
- Port'un kullanılmadığından emin olun
- Firewall ayarlarını kontrol edin
- Farklı bir port deneyin (örn: 8081, 3000)

### Animasyonlar çalışmıyor
- Browser console'da hata var mı kontrol edin (F12)
- JavaScript dosyasının doğru yüklendiğinden emin olun
- Cache'i temizleyin (⌘+Shift+R)

### Stil görünmüyor
- CSS dosyasının yolu doğru mu kontrol edin
- Browser DevTools'da Network sekmesinde CSS dosyasının yüklendiğini kontrol edin

## 🚀 Production'a Geçmeden Önce

1. ✅ Tüm linkler çalışıyor mu?
2. ✅ Mobil görünüm test edildi mi?
3. ✅ Tüm animasyonlar sorunsuz çalışıyor mu?
4. ✅ Console'da hata var mı?
5. ✅ Farklı tarayıcılarda test edildi mi?

## 📚 Faydalı Komutlar

```bash
# Port kullanımını kontrol et
lsof -i :8080

# Port'u kullanan process'i sonlandır
kill -9 $(lsof -t -i:8080)
```

