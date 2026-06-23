# Markdowner Örnek Dosya

Markdowner'a hoş geldiniz! Bu örnek dosya uygulamanın özelliklerini göstermektedir.

## Özellikler

- **Dosya açma**: `Ctrl+O` veya sürükle-bırak ile `.md` dosyaları açın
- **Canlı önizleme**: Düzenleyicide yazdıkça anında önizleme
- **İçindekiler**: Başlıklardan otomatik içindekiler tablosu
- **Kod vurgulama**: Syntax highlighting desteği
- **Mermaid şemaları**: Diyagramları otomatik render eder
- **Tema**: Koyu ve açık tema desteği

## Metin Biçimlendirme

**Kalın metin**, *italik metin*, ~~üstü çizili~~ ve `inline kod` örnekleri.

> Bu bir alıntı bloğudur. Markdown'da `>` ile oluşturulur.

## Kod Blokları

```javascript
function merhaba(isim) {
  console.log(`Merhaba, ${isim}!`);
}

merhaba('Dünya');
```

```python
def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        print(a)
        a, b = b, a + b
```

## Listeler

### Sırasız liste
- Birinci öğe
- İkinci öğe
  - Alt öğe
  - Başka alt öğe
- Üçüncü öğe

### Sıralı liste
1. Adım bir
2. Adım iki
3. Adım üç

### Görev listesi
- [x] Electron kurulumu
- [x] Markdown parser
- [ ] Özel temalar
- [ ] PDF dışa aktarma

## Tablo

| Özellik | Durum | Açıklama |
|---------|-------|----------|
| Dosya açma | ✅ | Ctrl+O |
| Sürükle-bırak | ✅ | Destekleniyor |
| Tema | ✅ | Koyu/Açık |
| Dışa aktarma | ❌ | Yakında |

## Mermaid Diyagramları

### Akış Şeması

```mermaid
flowchart TD
    A[Dosya Aç] --> B{Markdown mı?}
    B -->|Evet| C[Önizleme]
    B -->|Hayır| D[Hata]
    C --> E[Mermaid Render]
    E --> F[Şema Görüntüle]
```

### Sıra Diyagramı

```mermaid
sequenceDiagram
    participant K as Kullanıcı
    participant U as Markdowner
    participant M as Mermaid

    K->>U: .md dosyası aç
    U->>U: Markdown parse et
    U->>M: Diyagram render et
    M-->>U: SVG şema
    U-->>K: Önizleme göster
```

## Bağlantılar

[Markdown Kılavuzu](https://www.markdownguide.org/basic-syntax/)

---

*Markdowner ile keyifli okumalar!*
