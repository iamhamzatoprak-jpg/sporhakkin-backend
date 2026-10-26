SPORHAKKI — ÇALIŞAN PİLOT SİSTEMİ

Bu klasörde ana site, kurum başvuru formu, yönetici paneli ve Node.js sunucusu bulunur.

BAŞLATMA
1. Bu klasördeki start.bat dosyasına çift tıkla. Başlatıcı önce bilgisayardaki Node.js sürümünü, sonra Codex içindeki Node.js sürümünü arar.
2. İlk açılışta yönetici e-posta adresini ve en az 12 karakterli parolayı belirle.
3. Terminal penceresi açıkken tarayıcıdan http://localhost:3000 adresini aç.
4. Yönetim paneli: http://localhost:3000/admin.html

SİSTEM NE YAPIYOR?
- Kurum başvuru formu bilgileri bu bilgisayardaki data/sporhakki.sqlite veritabanına kaydeder.
- Kurum, resmi kayıt/yetki ve ihtiyaç belgelerini PDF/PNG/JPG olarak en fazla 2 MB dosya sınırıyla gönderebilir.
- Başvurular yönetim panelinde listelenir; panel açıkken sayfa yeni başvuruları 12 saniyede bir kontrol eder.
- İzin verirsen tarayıcı, yeni başvuru geldiğinde masaüstü bildirimi gösterebilir.
- Yönetici kulüp kaydını, başvuru yetkisini, ihtiyaç kanıtını ve bağış/ödeme yolunu ayrı ayrı kontrol eder.
- Belge indirme bağlantısı yönetici girişi olmadan çalışmaz.
- Kulüpler için giriş hesabı yoktur. İlk aşamada kulüp form gönderir, SPORHAKKIN yöneticisi elle inceler.

GERÇEK BAŞVURU AÇMADAN ÖNCE
- Yönetim paneli > Başvuru sistemi ayarları bölümünde gerçek işletmeci/veri sorumlusu adı ve iletişim e-postası girilmeli.
- public/kvkk-aydinlatma.html içindeki yer tutucular gerçek veri akışına göre doldurulup hukuki incelemeden geçirilmeli.
- Sonra yönetim panelindeki KVKK inceleme kutusu işaretlenip kurum başvuruları açılmalı.
- Yasal işletmeci ve KVKK metni tamamlanmadan başvuru formu kapalıdır.

ÖNEMLİ SINIRLAR
- Bağış/ödeme tahsilatı bu sürümde kapalıdır. Yönetim panelindeki “doğrulandı” durumu bağış kampanyası izni değildir.
- Kampanya açılmadan önce yardım toplama izni/istisnası ve ödeme akışı yetkili makam ve hukukçu ile kesinleştirilmelidir. Ödeme kuruluşu hesabı bağlanmamıştır.
- Bildirim, panel içi ve tarayıcı bildirimi olarak çalışır. E-posta gönderimi için ayrıca e-posta sağlayıcısı hesabı/anahtarı bağlanmalıdır.
- Başvurulardaki bilgiler yalnızca başvuruyu incelemek için alınmalı. Sporcu çocukların isim, kimlik, sağlık bilgisi veya katılımcı listesi yüklenmemelidir.
- Veritabanı yalnızca bu bilgisayardadır. Sunucu varsayılan olarak yalnızca bu bilgisayardan erişilir (127.0.0.1). Bilgisayar kapanırsa siteye başkaları erişemez. İnternete yayınlamak için Node.js çalıştıran barındırma, HOST=0.0.0.0 ayarı ve kalıcı veri diski gerekir; statik Netlify Drop klasörü bu sunucu için yeterli değildir.
- Veritabanı dosyası data/sporhakki.sqlite içinde tutulur. Bu klasörü silmek başvuru ve belge kayıtlarını siler.



