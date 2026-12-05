(() => {
  "use strict";

  const pairs = [
    ["API Anahtarın · KlyAPI", "API keys · KlyAPI"],
    ["KlyAPI anahtarını oluştur, kullanımını takip et ve uygulamanı bağla.", "Create a KlyAPI key, track usage and connect your app."],
    ["KlyAPI konsoluna giriş yap. API anahtarlarını ve günlük token kullanımını yönet.", "Sign in to the KlyAPI console. Manage API keys and daily token usage."],
    ["Oturum kontrol ediliyor…", "Checking your session…"], ["Yeniden dene", "Try again"],
    ["ÇALIŞMA ALANI", "Workspace"], ["Bir sonraki", "Your next"], ["fikrine bağlan.", "idea starts here."],
    ["Genel bakış", "Overview"], ["Deneme alanı", "Playground"], ["Modeller", "Models"], ["Kurulum", "Setup"],
    ["Geçmiş", "History"], ["Kullanıcılar", "Users"], ["TEK ANAHTAR. TEK AKIŞ.", "One key. One stream."],
    ["Hesabım", "My account"], ["Kullanıcı", "User"], ["Yönetici", "Admin"],
    ["Kişisel çalışma alanı", "Personal workspace"], ["Hızlı geçiş", "Quick switch"], ["Hızlı geçişi kapat", "Close quick switch"],
    ["Gitmek istediğin bölümü ara", "Search sections"], ["Bir bölüme git…", "Go to a section…"], ["↑ ↓ Seç", "↑ ↓ Select"], ["↵ Aç", "↵ Open"],
    ["ÇALIŞMA ALANIN", "Your workspace"], ["Bağlantın yükleniyor", "Loading your connection"], ["Proje anahtarların", "Your project keys"],
    ["Anahtarlarım", "My keys"], ["Base URL", "Base URL"], ["Modeli dene", "Try a model"],
    ["FİKİRDEN ÜRETİME", "From idea to output"], ["KLYAPI / FİKİRLER İÇİN", "KlyAPI / routed for ideas"],
    ["Fikir sende.", "Your idea."], ["Üretim burada.", "Made here."],
    ["Modellerini bağla, ilk isteğini gönder.", "Connect a model and send your first request."],
    ["Bir sonraki fikrine buradan başla.", "Start your next idea here."], ["Jonny James / Unsplash", "Jonny James / Unsplash"],
    ["ERİŞİM YÖNETİMİ", "Access"], ["Proje anahtarın", "Project key"], ["Yükleniyor", "Loading"],
    ["Anahtar bilgileri alınıyor…", "Loading key details…"], ["Anahtar bilgileri alınamadı", "Could not load key details"],
    ["Bağlantını kontrol edip yeniden deneyebilirsin.", "Check your connection and try again."],
    ["İlk API anahtarını oluştur", "Create your first API key"], ["Tek bir anahtarla modelleri dene ve uygulamanı bağla.", "Try models and connect your app with one key."],
    ["API anahtarı", "API key"],
    ["Anahtar oluştur", "Create key"], ["30 gün geçerli · En fazla 10 proje anahtarı", "Valid for 30 days · Up to 10 project keys"],
    ["Etkin proje anahtarı", "Active project key"], ["Kişisel erişim anahtarı", "Personal API key"], ["Aktif", "Active"], ["Kapalı", "Disabled"],
    ["Anahtarın tamamı yalnızca oluşturulduğunda gösterilir.", "The full key is shown only when it is created."],
    ["Codex kurulumuna geç", "Set up Codex"], ["Yeni sürüm oluştur", "Rotate key"], ["İptal et", "Revoke"],
    ["Tüm proje anahtarlarını yönet", "Manage all project keys"], ["Günlük kota bütün proje anahtarların arasında ortaktır.", "Your daily quota is shared across project keys."],
    ["Kullanım özeti", "Usage overview"], ["Uygulama limiti:", "App limit:"], ["token", "tokens"], ["Dahili kota", "App quota"],
    ["Kullanım kaynağı kontrol ediliyor", "Checking usage source"], ["Bekleniyor", "Pending"], ["Kalan uygulama kotası", "Remaining app quota"], ["Sınırsız", "Unlimited"], ["Sınırsız token kotası", "Unlimited token quota"],
    ["Sağlayıcı bakiyesi değildir", "Not provider balance"], ["Kaydedilen kullanım", "Recorded usage"],
    ["Doğrulanan giriş + çıkış", "Verified input + output"], ["Giriş tokenları", "Input tokens"], ["İsteklerin ve bağlamın", "Requests and context"],
    ["Çıkış tokenları", "Output tokens"], ["Modelin ürettiği yanıtlar", "Model responses"],
    ["Dağılım için doğrulanmış kullanım bekleniyor", "Verified usage is needed to show the breakdown"],
    ["Token bilgileri yükleniyor", "Loading token details"], ["Yükleniyor…", "Loading…"], ["Kullanım kaydı doğrulanıyor.", "Verifying usage record."],
    ["İstek geçmişini incele ↗", "View request history ↗"], ["Bu saat", "This hour"], ["Bugün", "Today"], ["Bu hafta", "This week"], ["istek", "requests"],
    ["Kota ve kayıt bilgisi", "Quota and usage details"],
    ["Günlük 1 milyar token uygulama kotası bütün proje anahtarların arasında paylaşılır; 00:00 UTC’de yenilenir. Sağlayıcının satın alınmış bakiyesi bu API tarafından bildirilmez. Geçici rezervasyonlar gerçek tüketim sayılmaz.", "The daily 1 billion token app quota is shared across all project keys and resets at 00:00 UTC. This API does not report your provider balance. Temporary reservations are not counted as actual usage."],
    ["RESPONSES API", "Responses API"], ["CHAT COMPLETIONS", "Chat completions"], ["MESSAGES API", "Messages API"], ["CODEX READY", "Codex ready"],
    ["Son doğrulanmış kullanımın ayrıntıları", "Latest verified usage"], ["SAĞLAYICI KAYDI", "Provider record"],
    ["Son doğrulanmış kullanım", "Latest verified usage"], ["Yanıtla birlikte bildirilen gerçek tokenlar", "Actual tokens reported with the response"],
    ["Zaman", "Time"], ["Model", "Model"], ["Yanıt kimliği", "Response ID"], ["Giriş", "Input"], ["Çıkış", "Output"], ["Toplam", "Total"],
    ["BİR SONRAKİ ADIM", "Next steps"], ["01 — BAĞLANTIYI KUR", "01 — Connect"], ["FİKİRDEN İLK YANITA", "From idea to first response"],
    ["Bağlantını tamamla", "Finish connecting"], ["Projeni ayır", "Separate your projects"], ["Her uygulama için adlandırılmış bir anahtar oluştur.", "Create a named key for each app."],
    ["Anahtarları yönet ↗", "Manage keys ↗"], ["İstemcini bağla", "Connect your client"],
    ["Codex veya uygulaman için hazır yapılandırmayı kullan.", "Use the ready-made configuration for Codex or your app."], ["Kuruluma git ↗", "Go to setup ↗"],
    ["Gerçek kullanımı izle", "Track actual usage"], ["Model, süre, hata ve token kayıtlarını tek yerde incele.", "Review model, duration, errors and token usage in one place."],
    ["İstek geçmişini aç ↗", "Open request history ↗"], ["İLK İSTEĞİN", "Your first request"], ["Birkaç satırla başla", "Start with a few lines"],
    ["Kopyala", "Copy"], ["OpenAI uyumlu API", "OpenAI-compatible API"], ["Kurulum rehberi", "Setup guide"], ["API bağlantısı", "API connection"],
    ["Bağlantı kontrol ediliyor", "Checking connection"], ["Model bilgileri yükleniyor.", "Loading model details."], ["Kontrol ediliyor", "Checking"],
    ["Model kataloğu", "Model catalog"], ["Sağlayıcının bildirdiği giriş ve çıkış tokenları uygulama kotasına işlenir.", "Provider-reported input and output tokens count toward the app quota."],
    ["00:00 UTC’de yenilenir", "Resets at 00:00 UTC"], ["Hız sınırı:", "Rate limit:"], ["istek/dk", "requests/min"],
    ["CANLI API DENEMESİ", "Live API playground"], ["Modelini seç, ilk isteğini gönder ve yanıtı anında izle.", "Choose a model, send a request and watch the response arrive."],
    ["GÖRSEL ÜRETİMİ", "Image generation"], ["Fikrini görüntüye dönüştür", "Turn an idea into an image"],
    ["Codex sohbetinde “uçakta uçan bir kedi oluştur” yaz; kurulumdaki", "In Codex, ask it to “create a cat flying in an airplane”; the setup"],
    ["aracı görseli doğrudan döndürür.", "tool returns the generated image directly."], ["Codex’i bağla", "Connect Codex"], ["İstek oluştur", "Create request"],
    ["Kullanım, giriş ve çıkış tokenlarıyla hesaplanır.", "Usage is calculated from input and output tokens."], ["Metin", "Text"], ["Görsel", "Image"],
    ["Kişisel API anahtarın", "Your personal API key"],
    ["Yeni oluşturduğun anahtar bu oturumda kullanılabilir. Anahtarın tarayıcıya kaydedilmez.", "A newly created key is available for this session. Your key is not saved in the browser."],
    ["Mesajın", "Your message"], ["Merhaba! Tek cümleyle kendini tanıt.", "Hello! Introduce yourself in one sentence."], ["Bir başlangıç seç", "Choose a starting point"],
    ["Bir fikri geliştir", "Develop an idea"], ["Kod yaz", "Write code"], ["Metni düzenle", "Edit text"], ["En fazla çıktı token’ı", "Maximum output tokens"],
    ["Yanıt uzunluğunu sınırlar.", "Sets the maximum response length."], ["Varsayılan: 512 token.", "Default: 512 tokens."], ["Tuval", "Canvas"],
    ["Kare · 1024 × 1024", "Square · 1024 × 1024"], ["Yatay · 1536 × 1024", "Landscape · 1536 × 1024"], ["Dikey · 1024 × 1536", "Portrait · 1024 × 1536"],
    ["Kalite", "Quality"], ["Dengeli", "Balanced"], ["Hızlı", "Fast"], ["Yüksek ayrıntı", "High detail"],
    ["Görsel sağlayıcı anahtarı sunucuda kalır; istek yalnızca kişisel KlyAPI anahtarınla yetkilendirilir.", "The image provider key stays on the server; requests are authorized with your personal KlyAPI key."],
    ["İstek gönder", "Send request"], ["Durdur", "Stop"], ["İstekler aynı KlyAPI bağlantısından geçer.", "Requests use the same KlyAPI connection."],
    ["Model yanıtı", "Model response"], ["İstek bekleniyor", "Waiting for a request"], ["Bir mesajla başla", "Start with a message"],
    ["Gerçek yanıt burada akış halinde görünecek.", "The response will stream here."], ["Hazır olduğunda ilk isteğini gönder.", "Send your first request when you are ready."], ["Görseli indir", "Download image"],
    ["Toplam süre", "Total time"], ["İlk metin", "First token"], ["Giriş token’ı", "Input tokens"], ["Çıktı token’ı", "Output tokens"], ["Toplam token", "Total tokens"],
    ["Kullanım, sağlayıcının yanıtıyla birlikte gösterilir.", "Usage is shown with the provider response."],
    ["Anahtar ve mesajlar bu sayfada kalıcı olarak saklanmaz. Model erişimi ve günlük token hakkın geçerlidir.", "Your key and messages are not stored permanently on this page. Model access and your daily token quota still apply."],
    ["GERÇEK İSTEK KAYITLARI", "Actual request records"], ["İstek geçmişi", "Request history"],
    ["Projelerine ait istekleri, süreleri ve doğrulanmış token kullanımını incele.", "Review requests, durations and verified token usage for your projects."], ["CSV indir", "Download CSV"],
    ["Mesaj ve yanıt içerikleri kaydedilmez. Bu sürümden itibaren, anahtar doğrulamasından sonra kota kontrolüne ulaşan üretim istekleri listelenir. Eski isteklerin ayrıntıları geriye dönük oluşturulmaz.", "Message and response content are not stored. From this release onward, production requests that reach quota checks after key validation appear here. Older request details are not reconstructed."],
    ["Başlangıç (UTC)", "From (UTC)"], ["Bitiş (UTC)", "To (UTC)"], ["Tüm modeller", "All models"], ["Proje", "Project"], ["Tüm projeler", "All projects"],
    ["Durum", "Status"], ["Tüm durumlar", "All statuses"], ["Başarılı", "Succeeded"], ["Hata", "Failed"], ["İptal", "Cancelled"], ["Belirsiz", "Unknown"], ["Sürüyor", "In progress"],
    ["Filtrele", "Apply filters"], ["Temizle", "Clear"], ["Kayıtlar yükleniyor…", "Loading records…"], ["Yenile", "Refresh"],
    ["Henüz bir kayıt yok", "No records yet"], ["Yeni isteklerin burada görünecek.", "Your new requests will appear here."], ["Modeli dene ↗", "Try a model ↗"],
    ["Projelerine ait istek geçmişi", "Request history for your projects"], ["Yerel zaman / Kimlik", "Local time / ID"], ["Model / API", "Model / API"], ["Süre", "Duration"],
    ["Saklama bilgisi yükleniyor…", "Loading retention details…"], ["Daha fazla göster", "Show more"], ["MODEL KATALOĞU", "Model catalog"],
    ["Hesabında şu anda kullanılabilen model ve bağlantı bilgileri.", "Models and connection details currently available to your account."], ["Hesabında şu anda kullanılabilen modeller, API yolları ve özellik kapsamı.", "Models, API routes and capability coverage currently available to your account."], ["Model kataloğu yükleniyor…", "Loading model catalog…"],
    ["API yolları", "API routes"], ["Metin", "Text"], ["Görsel üretimi", "Image generation"], ["Görsel düzenleme", "Image editing"],
    ["Responses · Chat Completions · Messages", "Responses · Chat Completions · Messages"], ["GPT Image 2.6 · ayrı araç", "GPT Image 2.6 · separate tool"], ["Şu an desteklenmiyor", "Not currently supported"],
    ["Oluşturduğun KlyAPI anahtarı ayar dosyasına otomatik eklenir. Dosya kişisel anahtarını içerir; paylaşma.", "Your new KlyAPI key is added to the settings automatically. The file contains your personal key; do not share it."],
    ["Ayar örneğinde YOUR_KLYAPI_API_KEY yer alır. Oluşturduğun yeni KlyAPI anahtarı otomatik eklenir.", "The example uses YOUR_KLYAPI_API_KEY. A newly created KlyAPI key is added automatically."],
    ["Ayar dosyası indirilemedi. JSON’u kopyalayıp settings.json dosyana elle birleştirebilirsin.", "Could not download the settings file. Copy the JSON and merge it into settings.json manually."],
    ["Metin API’leri hazır. Görsel üretimi ayrı araçla sunulur; görsel düzenleme şu an desteklenmiyor.", "Text APIs are ready. Image generation is available as a separate tool; image editing is not currently supported."],
    ["Son üretim testinde sağlayıcı bu model grubu için yetersiz bakiye bildirdi. Bakiye eklendikten sonra yeniden deneyebilirsin.", "The provider reported insufficient balance for this model group in the last generation test. Try again after adding balance."],
    ["YÖNETİM", "Administration"], ["Kullanıcı ekle, hesap erişimini ve anlık istek hızını yönet.", "Add users, manage account access and per-minute request limits."],
    ["Kullanıcı ekle", "Add user"], ["Toplam kullanıcı", "Total users"], ["Yalnızca senin eklediğin kullanıcılar giriş yapabilir.", "Only users you add can sign in."],
    ["Herkese açık kayıt bulunmuyor.", "Public registration is disabled."], ["Erişim yönetimi", "Access management"],
    ["Günlük uygulama kotası her hesabın bütün proje anahtarları arasında paylaşılır.", "Each account shares its daily app quota across all project keys."],
    ["Kullanıcı ara", "Search users"], ["Tüm kullanıcılar", "All users"], ["Aktif hesaplar", "Active accounts"], ["Kapalı hesaplar", "Disabled accounts"],
    ["Kullanıcılar yükleniyor…", "Loading users…"], ["Erişimi kapatılan kullanıcılar giriş yapamaz ve API anahtarlarını kullanamaz.", "Disabled users cannot sign in or use API keys."],
    ["KURULUM REHBERİ", "Setup guide"], ["Bağlantı kurulumu", "Connect your app"], ["Anahtarını Codex’te veya kendi uygulamanda kullan.", "Use your key with Codex or your own app."],
    ["API / v1", "API / v1"], ["Bağlamak istediğin model", "Model to connect"], ["Seçimin yapılandırma dosyasına ve istek örneklerine uygulanır.", "Your selection updates the config file and request examples."],
    ["Seçili:", "Selected:"], ["CODEX DESKTOP & CLI", "Codex desktop & CLI"],
    ["Codex’in model seçicisinde hesabına açık metin modelleri görünür. Önceki ayarlarında model_catalog_json satırı varsa kaldır. Codex bu ayarları tanımıyorsa canlı listeyi kullanmak için güncelle.", "The Codex model picker shows the text models available to your account. Remove any model_catalog_json line from your previous settings. If Codex does not recognize these settings, update it to use the live catalog."],
    ["KlyAPI metin modellerini ve", "Add KlyAPI text models and the"], ["görsel aracını Codex’in kullanıcı düzeyindeki", "image tool to your user-level"],
    ["dosyasına ekle. Yeni oluşturduğun anahtar aşağıdaki kod bloğuna otomatik eklenir.", "config. Your new key is added to the example below."],
    ["Yapılandırmayı aç", "Open the configuration"], ["Aşağıdaki konumdan kendi", "Open your"], ["dosyanı aç; proje ayarlarını kullanma.", "file from the location below. Do not use project settings."],
    ["Güncel KlyAPI ayarlarını ekle", "Add the KlyAPI settings"], ["Yapılandırmayı kopyala veya indir; var olan ayarlarını koru ve yinelenen bölümleri birleştir.", "Copy or download the configuration. Keep your existing settings and merge duplicate sections."],
    ["Codex’i yeniden aç", "Restart Codex"], ["Yeni bir sohbet başlatıp", "Start a new conversation with"], ["ile “bir görsel oluştur” diyebilirsin.", "and ask it to “create an image”."],
    ["Dosya nerede?", "Where is the file?"], ["Windows", "Windows"], ["macOS / Linux", "macOS / Linux"], ["Resmi yapılandırma rehberi", "Official configuration guide"],
    ["config.toml", "config.toml"], ["Codex yapılandırması", "Codex configuration"], ["TOML", "TOML"],
    ["Mevcut ayarlarını koru; aynı TOML bölümünü iki kez tanımlama. Dosya kişisel anahtarını içerir; herkese açık paylaşma.", "Keep your existing settings and do not define the same TOML section twice. This file contains your personal key; do not share it publicly."],
    ["Yapılandırmayı kopyala", "Copy configuration"], ["İndir", "Download"], ["50 MİB / CHUNKED", "50 MiB / chunked"], ["Büyük istek profili", "Large request profile"],
    ["Vercel’in aktarım sınırını atlamak için doğrudan büyük istek geçidini kullanır. Normal istekler hızlı Vercel adresinde kalır; Render Free uyuduktan sonra ilk büyük çağrı yaklaşık bir dakika bekleyebilir.", "This profile sends large requests directly to the large-request gateway, bypassing Vercel’s ingress limit. Regular requests stay on the faster Vercel endpoint. On Render Free, the first request may take about a minute after the service sleeps."],
    ["Büyük istek Base URL", "Large request Base URL"], [".codex klasörüne kaydet", "Save to .codex folder"], ["Profil indir", "Download profile"],
    ["Büyük geçidi uyandır", "Wake large-request gateway"], ["CLI’de aç:", "Run in the CLI:"], ["ÖZEL UYGULAMALAR", "Other clients"],
    ["Doğrudan API bağlantısı", "Direct API connection"], ["İstemcini ayarla", "Configure your client"],
    ["OpenAI uyumlu uygulamanda aşağıdaki bilgileri kullan.", "Use the following settings in your OpenAI-compatible app."],
    ["veya", "or"], ["kullanabilirsin.", "are supported."], ["API key alanına yukarıda oluşturduğun anahtarı gir.", "Enter the key you created above in the API key field."],
    ["Bir istek gönder", "Send a request"], ["ilk-istek.sh", "first-request.sh"], ["Örnek, kendi anahtarınla otomatik güncellenir.", "The example updates automatically with your key."],
    ["Geliştirici konsolu", "Developer console"], ["Anahtarıma dön", "Back to my key"], ["PROJELER / ERİŞİM", "Projects / access"],
    ["Proje anahtarların", "Your project keys"], ["Anahtar yönetimini kapat", "Close key management"],
    ["En fazla 10 aktif anahtar. Günlük token kotası ve hız sınırı hesabın bütün anahtarları arasında paylaşılır. Birini iptal etmek diğerlerini etkilemez.", "Up to 10 active keys. The daily token quota and rate limit are shared across all keys in your account. Revoking one key does not affect the others."],
    ["Yeni projenin adı", "New project name"], ["Örn. Web sitesi, Codex, Test", "e.g. Website, Codex, Test"], ["Anahtar oluştur", "Create key"], ["Vazgeç", "Cancel"],
    ["Tam anahtar yalnızca oluşturulduğunda gösterilir; güvenli bir yerde sakla.", "The full key is shown only once. Store it somewhere safe."],
    ["KULLANICI YÖNETİMİ", "User management"], ["Kapat", "Close"], ["Kullanıcı adı", "Username"], ["Şifre", "Password"],
    ["En az 8 karakter. Şifreyi kullanıcıya güvenli bir kanaldan ilet.", "At least 8 characters. Send the password to the user through a secure channel."],
    ["Günlük token hakkı", "Daily token allowance"], ["token / gün", "tokens / day"],
    ["Uygulamanın günlük limiti. Sağlayıcı bakiyesi değildir; 00:00 UTC’de yenilenir.", "Daily app limit. This is not provider balance; it resets at 00:00 UTC."],
    ["Dakikada istek", "Requests per minute"], ["Kullanıcı oluştur", "Create user"], ["HESABIN", "Your account"], ["Şifreni değiştir", "Change password"],
    ["Hesabın için güçlü ve yalnızca burada kullandığın bir şifre seç.", "Choose a strong password that you use only for this account."],
    ["Mevcut şifre", "Current password"], ["Yeni şifre", "New password"], ["Yeni şifre (tekrar)", "Confirm new password"],
    ["En az 8 karakter kullan.", "Use at least 8 characters."], ["Şifreyi güncelle", "Update password"], ["Esc", "Esc"],
    ["Giriş yap · KlyAPI", "Sign in · KlyAPI"], ["KlyAPI konsolu", "KlyAPI console"], ["GELİŞTİRİCİ PLATFORMU", "Developer platform"],
    ["Bir fikirden", "From one idea"], ["daha fazlasına.", "to what comes next."],
    ["Modellerini tek bir bağlantıda buluştur.", "Bring your models together through one connection."],
    ["MODELLER · ANAHTARLAR · KULLANIM", "Models · Keys · Usage"], ["KONSOLA GİRİŞ", "Sign in to your console"],
    ["Kaldığın yerden", "Pick up where"], ["devam edelim.", "you left off."], ["Anahtarların, modellerin ve fikirlerin burada.", "Your keys, models and ideas are here."],
    ["Kullanıcı adını gir", "Enter your username"], ["Şifreni gir", "Enter your password"], ["Giriş yap", "Sign in"],
    ["Hesaplar yönetici tarafından oluşturulur.", "Accounts are created by an administrator."], ["Erişim için yöneticinle iletişime geç.", "Contact your administrator for access."],
    ["Günlük uygulama limiti", "Daily app limit"], ["1 milyar token.", "1 billion tokens."],
    ["Sağlayıcı bakiyesi değildir. 00:00 UTC’de yenilenir.", "This is not provider balance. It resets at 00:00 UTC."], ["© KlyAPI", "© KlyAPI"],
    ["Bir sonraki fikrine bağlan.", "Your next idea starts here."], ["Giriş yapmak için JavaScript’i etkinleştir.", "Enable JavaScript to sign in."],
    ["Anahtar oluşturmak ve kullanımını görmek için JavaScript’i etkinleştir.", "Enable JavaScript to create a key and view usage."],
    ["Şifreyi göster", "Show password"], ["Şifreyi gizle", "Hide password"], ["Anahtarı göster", "Show key"], ["Anahtarı gizle", "Hide key"],
    ["API Anahtarını göster", "Show API key"], ["API Anahtarını gizle", "Hide API key"], ["Şifre değiştir", "Change password"], ["Çıkış yap", "Sign out"],
    ["Anahtarın oluşturuldu. Tam anahtarını aşağıdaki kopyalama düğmesiyle kaydet.", "Your key is ready. Save it with the copy button below."],
    ["Yalnızca seçtiğin proje anahtarı iptal edildi.", "Only the selected project key was revoked."],
    ["Yeni projenin adı", "New project name"], ["Projenin yeni adı", "New project name"], ["Adı kaydet", "Save name"],
    ["Tam anahtar yalnızca oluşturulduğunda gösterilir; güvenli bir yerde sakla.", "The full key is shown only once. Store it somewhere safe."],
    ["Yeni anahtar önce oluşturulur. Uygulamanı taşıdıktan sonra eski anahtarı ayrıca iptal edebilirsin; şimdi iptal edilmeyecek.", "A new key is created first. Revoke the old key after moving your app; it will not be revoked now."],
    ["Yalnızca adı değişir; API anahtarı ve bağlı uygulamalar etkilenmez.", "Only the name changes. The API key and connected apps are unaffected."],
    ["Otomatik kopyalama kullanılamadı. Anahtarı veya alanı gösterip elle seçerek kopyalayabilirsin.", "Automatic copy failed. Reveal the key or field, select it and copy manually."],
    ["Ayar dosyası indirilemedi. Kopyala düğmesini kullanıp config.toml dosyana ekleyebilirsin.", "Could not download the configuration. Copy it and add it to your config.toml file."],
    ["Büyük istek profili indirildi", "Large request profile downloaded"], ["Örnek profil indirildi; kendi anahtarını ekle", "Example profile downloaded; add your own key"],
    ["Profil indirilemedi. Kopyalama veya normal yapılandırma indirme düğmesini kullan.", "Could not download the profile. Use copy or download the regular configuration."],
    ["Profili kaydetmek için önce yeni bir kişisel API anahtarı oluştur; tam anahtar yalnızca oluşturulduğu oturumda kullanılabilir.", "Create a personal API key first. The full key is available only in the session where it was created."],
    ["Tarayıcın güvenli klasör kaydını desteklemiyor. Profil dosyasını indirip .codex klasörüne taşı.", "Your browser does not support secure folder access. Download the profile and move it to your .codex folder."],
    ["Codex’in kullanıcı .codex klasörünü seç. Özel CODEX_HOME kullanıyorsan profil dosyasını indirip o klasöre taşı.", "Choose Codex’s user .codex folder. If you use a custom CODEX_HOME, download the profile and move it there."],
    ["zaten var ve bu panelin profili değil; mevcut dosyayı korudum. Başka adla indir.", "already exists and is not managed by this console. The existing file was kept; download the profile under another name."],
    ["Profil kaydedildi; büyük geçidi şimdi uyandırıyorum. Hazır olduğunda CLI’de `codex --profile klyapi-large` ile aç.", "Profile saved. Waking the large-request gateway; when it is ready, run `codex --profile klyapi-large` in the CLI."],
    ["Profil dosyası kaydedilemedi. İndirme düğmesini kullanıp dosyayı elle taşı.", "Could not save the profile. Download it and move the file manually."],
    ["Büyük geçit hazır. CLI’de `codex --profile klyapi-large` ile kullan; 15 dakika boşta kalırsa uyuyabilir.", "The large-request gateway is ready. Run `codex --profile klyapi-large` in the CLI. It may sleep after 15 minutes of inactivity."],
    ["Profil kaydedildi; büyük geçit henüz hazır değil. Biraz sonra `codex --profile klyapi-large` ile yeniden dene.", "Profile saved, but the gateway is not ready yet. Try `codex --profile klyapi-large` again shortly."],
    ["Giriş servisine ulaşılamadı. Biraz sonra yeniden dene.", "Could not reach the sign-in service. Try again shortly."],
    ["Giriş yapılamadı. Bilgilerini kontrol et.", "Could not sign in. Check your details."], ["Giriş isteği zaman aşımına uğradı. Yeniden deneyebilirsin.", "The sign-in request timed out. Try again."],
    ["Bağlantı kurulamadı. Yeniden dene.", "Could not connect. Try again."], ["Giriş yapılıyor…", "Signing in…"],
    ["API bağlantısı yapılandırıldı", "API connection configured"], ["Sunucu ayarı bekleniyor", "Server configuration pending"],
    ["Model yanıtını deneme alanından kontrol edebilirsin.", "You can check a model response in the playground."], ["Tanımlı", "Configured"],
    ["Bu model için sağlayıcı hesabında özel bakiye gerekiyor.", "Your provider account needs a separate balance for this model."],
    ["Son kullanım bilgisi alınamadı. Geçmişten yeniden deneyebilirsin.", "Could not load recent usage. Try again from history."],
    ["Hesabında son başarılı yanıt:", "Last successful response on your account:"], ["Son hata:", "Last error:"],
    ["Saklanan geçmişte bu modelle doğrulanmış bir yanıtın henüz yok.", "There is no verified response for this model in the stored history yet."],
    ["Bugün · sağlayıcının bildirdiği tokenlar", "Today · provider-reported tokens"], ["Kullanım kaynağı doğrulanamadı", "Could not verify usage source"],
    ["Kısmi kayıt · en az", "Partial record · at least"], ["Sağlayıcı kaydı doğrulandı", "Provider record verified"], ["Kullanım doğrulanamadı", "Could not verify usage"],
    ["Token kayıtları eksik veya geçersiz; kullanım sıfır kabul edilmedi.", "Token records are missing or invalid; usage was not assumed to be zero."],
    ["isteğin token kullanımı doğrulanamadı.", "request(s) have unverified token usage."], ["Önceki isteklerin token ayrıntıları bilinmiyor.", "Token details for earlier requests are unknown."],
    ["Sayılar kaydedilen en az kullanımdır; kalan kota doğrulanamıyor.", "These figures show the minimum recorded usage; remaining quota cannot be verified."],
    ["Kaydedilen kullanım doğrulandı; kullanılabilir günlük kota doğrulanamadı.", "Recorded usage is verified; the available daily quota could not be verified."],
    [" token tahmini geçici rezervasyon. Gerçek kullanım değildir; tamamlanan isteklerin sağlayıcı sayılarıyla değiştirilir.", " tokens are an estimated temporary reservation, not actual usage. They are replaced by provider counts when the request completes."],
    ["Dağılım için doğrulanmış token kaydı yok.", "No verified token record is available for a breakdown."],
    ["Kaydedilen kullanım:", "Recorded usage:"], [" giriş + ", " input + "], [" çıkış = ", " output = "], [" token.", " tokens."],
    ["Bildirilmedi", "Not reported"], ["1 milyar", "1 billion"], ["Henüz anahtar yok", "No key yet"], ["Kişisel proje", "Personal project"],
    ["İlk projenle başla", "Start with your first project"], ["Adlandırılmış anahtarını oluştur, uygulamanı bağla", "Create a named key and connect your app"],
    ["Tek hesap kotası", "Shared account quota"], ["aktif anahtar", "active keys"], ["tarihinde oluşturuldu", "created"], ["Geçerlilik:", "Expires:"], ["30 gün geçerli", "Valid for 30 days"],
    ["Servis hazırlanıyor", "Service starting"], ["Bağlantı kurulamadı", "Could not connect"], ["Anahtar servisi henüz hazır değil", "Key service is not ready yet"],
    ["Kullanım bilgisi şu anda alınamıyor", "Usage information is temporarily unavailable"], ["Kullanım bilgisi alınamadı", "Could not load usage information"],
    ["Oturumun sona erdi. Yeniden giriş yap.", "Your session has expired. Sign in again."], ["Sayfa artık etkin değil.", "This page is no longer active."],
    ["Kullanım yenilenemedi. Son veriler gösteriliyor.", "Could not refresh usage. Showing the latest available data."],
    ["Anahtarın kopyalandı", "API key copied"], ["İstek örneği kopyalandı", "Request example copied"], ["Kopyalandı", "Copied"],
    ["Yapılandırma kopyalandı", "Configuration copied"], ["Yapılandırma indirildi", "Configuration downloaded"],
    ["Projenin adı güncellendi", "Project name updated"], ["Kullanıcı oluşturuldu", "User created"], ["Değişiklikler kaydedildi", "Changes saved"],
    ["Kullanıcı erişimi kapatıldı", "User access disabled"], ["Kullanıcı erişimi açıldı", "User access enabled"], ["Şifren güncellendi", "Your password was updated"],
    ["Anahtarın şimdi kopyalayıp kaydet. Sayfadan ayrılınca tamamı tekrar gösterilmez.", "Copy and save your key now. The full key will not be shown again after you leave this page."],
    ["Anahtarın tamamı tekrar gösterilemez. Kaybettiysen yeni bir anahtar oluşturabilirsin.", "The full key cannot be shown again. If you lost it, create a new key."],
    ["Bir yanıtla başla", "Start with a response"], ["İstek kaydı okunamadı.", "Could not read request records."],
    ["Önceki anahtar", "Previous key"], ["Doğrulanmış token sayısı yok; sıfır olarak kabul edilmez.", "No verified token count; usage is not treated as zero."],
    ["Tokenlar doğrulanamadı", "Could not verify tokens"], ["Üretim başlamadı", "Generation did not start"],
    ["Son 30 gün, hesap başına en fazla 200 kayıt saklanır.", "The latest 30 days are stored, up to 200 records per account."],
    ["Bu filtrelerle eşleşen kayıt yok. Tarih aralığını genişlet veya filtreleri temizle.", "No records match these filters. Expand the date range or clear the filters."],
    ["Bu sürümden sonraki üretim isteklerin burada görünecek. Eski isteklerin ayrıntıları içe aktarılmaz.", "Production requests from this release onward will appear here. Older request details are not imported."],
    ["Filtreler değişti. Sonuçları ve dışa aktarılacak kayıtları güncellemek için Filtrele’ye bas.", "Filters have changed. Apply filters to update results and exported records."],
    ["Başlangıç tarihi bitiş tarihinden sonra olamaz.", "The start date must be before the end date."],
    ["Tüm modeller", "All models"], ["Tüm projeler", "All projects"], ["Saatler cihazının yerel saatinde", "Times are shown in your device’s local timezone"],
    ["Model yanıtı bekleniyor…", "Waiting for model response…"], ["Görsel hazırlanıyor…", "Preparing image…"], ["Görsel üretimi durduruldu.", "Image generation stopped."],
    ["Görsel üretimi zaman aşımına uğradı.", "Image generation timed out."], ["Görsel alınamadı. Hata ayrıntısını kontrol et.", "Could not get the image. Check the error details."],
    ["Sağlayıcı görünür bir metin döndürmedi.", "The provider returned no visible text."], ["Görsel oluştur", "Generate image"], ["GPT Image 2.6 ile tek bir görsel üret.", "Generate a single image with GPT Image 2.6."],
    ["Görsel sağlayıcısı sunucuda güvenli biçimde çağrılır.", "The image provider is called securely from the server."], ["Üretilen görsel", "Generated image"],
    ["İlk görsel", "First image"], ["Bir fikirle başla", "Start with an idea"], ["Bir mesajla başla", "Start with a message"],
    ["Bir fikir, bir soru, bir başlangıç…", "An idea, a question, a starting point…"],
    ["Örn. Siyah beyaz, sinematik ışıkta uçakta uçan bir kedi…", "e.g. A cat flying in an airplane, black and white, cinematic light…"],
    ["Bu anahtar yalnızca bu sayfa açıkken bellekte tutulur.", "This key stays in memory only while this page is open."],
    ["Anahtarı göster", "Show key"], ["Anahtarı gizle", "Hide key"], ["Son testte sağlayıcı bu model grubu için yetersiz bakiye bildirdi.", "The provider reported insufficient balance for this model family in the last test."],
    ["Model yanıtı bekleniyor…", "Waiting for model response…"], ["Deneme alanı yükleniyor…", "Loading playground…"], ["Yüklenemedi", "Could not load"],
    ["Deneme alanı yüklenemedi. Sekmeyi yeniden açarak deneyebilirsin.", "Could not load the playground. Reopen the tab and try again."],
    ["API anahtarı geçersiz veya iptal edilmiş.", "The API key is invalid or has been revoked."], ["Sağlayıcı bu isteğe izin vermedi.", "The provider did not allow this request."],
    ["İstek gövdesi çok büyük. Daha kısa bir istemle tekrar dene.", "The request body is too large. Try a shorter prompt."],
    ["Kullanım sınırına ulaşıldı. Kotanın yenilenmesini bekle.", "The usage limit has been reached. Wait for your quota to reset."],
    ["API şu anda yanıt veremiyor. Biraz sonra yeniden dene.", "The API is temporarily unavailable. Try again shortly."], ["API isteği tamamlanamadı.", "The API request could not be completed."],
    ["En fazla 10 aktif anahtar.", "Up to 10 active keys."], ["Yeni kullanıcıya bir kullanıcı adı ve şifre belirle.", "Set a username and password for the new user."],
    ["Kullanıcı adı ve şifre belirle. Her hesaba günlük 1 milyar token uygulama kotası uygulanır; bu sağlayıcı bakiyesi değildir.", "Set a username and password. Each account gets a daily 1 billion token app quota; this is not provider balance."],
    ["Dakikalık istek hızını güncelle. Günlük 1 milyar token uygulama kotası tüm hesaplar için aynıdır.", "Update the per-minute request limit. The daily 1 billion token app quota is the same for every account."],
    ["Kullanıcının eski şifresi geçersiz olacak. Yeni şifreyi güvenli bir kanaldan ilet.", "The user's old password will stop working. Send the new password through a secure channel."],
    ["Şifreyi sıfırla", "Reset password"], ["Anlık hız sınırı", "Rate limit"], ["Değişiklikleri kaydet", "Save changes"],
    ["Anahtar yönetimini kapat", "Close key management"], ["Kullanıcı adı", "Username"], ["Hesap oluşturuldu", "Account created"],
    ["Model yanıtını deneme alanından kontrol edebilirsin.", "Check a model response in the playground."], ["Yenilenemedi · Son alınan veriler gösteriliyor", "Refresh failed · Showing the latest data"],
    ["Az önce güncellendi", "Updated just now"], ["Yenilenme zamanı geldi", "Quota reset time has arrived"], ["Yenilenme zamanı bildirilmedi", "Quota reset time not reported"],
    ["Kayıt kısmi · Kullanılabilir günlük kota doğrulanamıyor", "Partial record · Remaining daily quota cannot be verified"],
    ["Kullanılabilir günlük kota doğrulanamadı", "Remaining daily quota could not be verified"], ["token uygulama kotası kaldı ·", "tokens of app quota remaining ·"],
    ["Oturum bilgisi alınamadı. Yeniden deneyebilirsin.", "Could not load your session. Try again."], ["Oturum yeniden kontrol ediliyor…", "Checking your session again…"],
    ["FİKİRDEN ÜRETİME / KLYAPI", "FROM IDEA TO OUTPUT / KLYAPI"], ["KlyAPI anahtar paneli", "KlyAPI key dashboard"],
    ["Konsol menüsü", "Console navigation"], ["Hızlı bağlantı", "Quick links"], ["Hizmet durumu", "Service status"],
    ["Anahtarı kopyala", "Copy API key"], ["Token kullanımını yenile", "Refresh token usage"],
    ["Token dağılımı henüz yüklenmedi", "Token breakdown has not loaded yet"], ["Günlük kullanılan uygulama kotası", "Daily app quota used"],
    ["İstek sayıları", "Request counts"], ["İstek örneği dili", "Request example language"], ["Örnek isteği kopyala", "Copy request example"],
    ["Base URL’yi kopyala", "Copy base URL"], ["Görsel üretimi", "Image generation"], ["İstek türü", "Request type"],
    ["Örnek mesajlar", "Prompt examples"], ["Yanıtı kopyala", "Copy response"], ["Yanıtı temizle", "Clear response"],
    ["İstek ölçümleri", "Request metrics"], ["İstek kayıtları", "Request records"], ["Başlangıç tarihi, UTC", "Start date, UTC"],
    ["Bitiş tarihi, UTC", "End date, UTC"], ["Kullanıcı adına göre ara…", "Search by username…"],
    ["Büyük istek Base URL’sini kopyala", "Copy large-request base URL"], ["Modeli kopyala", "Copy model"],
    ["Yanıt süreleri ve araç desteği sağlayıcıya bağlıdır.", "Response times and tool support depend on the provider."],
    ["Şu anda yapılandırılmış model bulunmuyor.", "No models are configured right now."], ["API kataloğu", "API catalog"],
    ["Model erişimi", "Model access"],
    ["Model yönetimi", "Model management"], ["Model ekle", "Add model"], ["Modeli düzenle", "Edit model"],
    ["Yalnızca yöneticiler sağlayıcı ayarlarını ve modelleri yönetebilir.", "Only administrators can manage provider settings and models."],
    ["Model yapılandırması alınıyor…", "Loading model configuration…"], ["Model kaydediliyor…", "Saving model…"], ["Model siliniyor…", "Deleting model…"],
    ["Model yapılandırması alınamadı. Tekrar dene.", "Could not load model configuration. Try again."],
    ["Model kaydedilemedi. Alanları kontrol edip tekrar dene.", "Could not save the model. Check the fields and try again."],
    ["Model silinemedi. Yenileyip tekrar dene.", "Could not delete the model. Refresh and try again."],
    ["Model eklendi.", "Model added."], ["Model güncellendi.", "Model updated."], ["Model silindi.", "Model deleted."], ["Henüz model yok.", "No models yet."],
    ["Düzenle", "Edit"], ["Sil", "Delete"], ["{{model}} modelini düzenle", "Edit {{model}}"], ["{{model}} modelini sil", "Delete {{model}}"],
    ["{{model}} modelini kalıcı olarak silmek istiyor musun?", "Permanently delete {{model}}?"], ["Yerleşik", "Built-in"], ["Özel", "Custom"],
    ["Owner anahtarı tanımlı", "Owner key configured"], ["Owner anahtarı eksik", "Owner key missing"],
    ["User anahtarı tanımlı", "User key configured"], ["User anahtarı eksik", "User key missing"],
    ["Tanımlı; boş bırakırsan korunur.", "Configured; leave blank to keep it."], ["Henüz tanımlı değil.", "Not configured yet."],
    ["Model alanlarını kontrol et.", "Check the model fields."], ["Anahtarı aynı anda değiştirip silemezsin.", "You can't replace and remove the same key."],
    ["Sağlayıcı anahtarı geçersiz.", "Invalid provider key."],
    ["Model kimliği", "Model ID"], ["İsteklerde kullanılacak benzersiz model kimliği.", "Unique model ID to use in requests."], ["Görünen ad", "Display name"],
    ["Sağlayıcı Base URL", "Provider base URL"], ["Sağlayıcı model kimliği", "Provider model ID"],
    ["HTTPS ve Responses uyumlu bir sağlayıcı kullan. Base URL değişirse iki rolün eski anahtarları temizlenir; kullanacağın yeni anahtarları aynı kayıtta gir.", "Use an HTTPS provider compatible with Responses. Changing the base URL removes both roles' old keys; enter the replacement keys in the same save."],
    ["Owner sağlayıcı API anahtarı", "Owner provider API key"], ["Owner anahtarını kaldır", "Remove Owner key"],
    ["User sağlayıcı API anahtarı", "User provider API key"], ["User anahtarını kaldır", "Remove User key"],
    ["Anahtarlar ayrı saklanır ve tekrar gösterilmez. Base URL aynı kaldığında boş alan mevcut anahtarı korur.", "Keys are stored separately and never displayed again. Leave a key blank to keep it when the base URL is unchanged."],
    ["Kimlik doğrulama", "Authentication"], ["Bağlam penceresi (token)", "Context window (tokens)"],
    ["Desteklenen reasoning seviyeleri", "Supported reasoning levels"],
    ["Virgülle ayır. Yalnızca sağlayıcının desteklediği seviyeleri gir; destek yoksa boş bırak.", "Separate with commas. Enter only levels supported by the provider; leave blank if unsupported."],
    ["Görsel girdisi destekleniyor", "Image input supported"], ["Modeli kaydet", "Save model"],
    ["Buradaki değişiklikler tüm kullanıcıların ve API anahtarlarının yeni isteklerine uygulanır.", "These changes apply to new requests from all users and API keys."],
    ["Model erişimi alınıyor…", "Loading model access…"], ["Model erişimi kaydediliyor…", "Saving model access…"],
    ["Model erişimi güncellendi.", "Model access updated."],
    ["Model erişimi alınamadı. Tekrar dene.", "Could not load model access. Try again."],
    ["Model erişimi kaydedilemedi. Yenileyip tekrar dene.", "Could not save model access. Refresh and try again."],
    ["Erişim açık", "Access on"], ["Erişim kapalı", "Access off"],
    ["Sağlayıcı tanımlı", "Provider configured"], ["Sağlayıcı ayarı eksik", "Provider setup missing"],
    ["{{model}} erişimini aç", "Enable access to {{model}}"], ["{{model}} erişimini kapat", "Disable access to {{model}}"],
    ["Şu anda kullanılabilir metin modeli yok.", "No text models are available right now."],
    ["Yeni bir sohbet başlat ve “bir görsel oluştur” yaz.", "Start a new conversation and ask it to “create an image”."],
    ["API yolu", "API route"], ["Uyumluluk", "Compatibility"], ["Bakiye gerekli", "Balance required"],
    ["Sunuluyor", "Available"], ["Bu modelle kur", "Set up this model"],
    ["Hesabındaki son kullanım kontrol ediliyor…", "Checking your recent account usage…"],
    ["Son kullanım bilgisi alınamadı. Geçmişten yeniden deneyebilirsin.", "Could not load recent usage. Try again from history."],
    ["Saklanan geçmişte bu modelle doğrulanmış bir yanıtın henüz yok.", "There is no verified response for this model in the saved history yet."],
    ["Bugün kaydedilen", "Recorded today"], ["Doğrulanmış kayıt yok", "No verified records"], ["En az", "At least"],
    ["İzleme öncesindeki kullanım bu anahtara atanamaz.", "Usage from before tracking began cannot be attributed to this key."],
    ["Henüz bir proje anahtarın yok. İlk projenin adını yazıp oluşturabilirsin.", "You don't have a project key yet. Name your first project to create one."],
    ["Aramana uygun kullanıcı bulunamadı.", "No users match your search."], ["Henüz kullanıcı bulunmuyor.", "There are no users yet."],
    ["YÖNETİCİ", "ADMIN"], ["Erişimi aç", "Enable access"], ["Erişimi kapat", "Disable access"],
    ["Eşleşen bölüm yok.", "No matching sections."], ["Şifre sıfırla", "Reset password"], ["API anahtarı ve kullanım", "API keys and usage"],
    ["API bağlantısını ve model yanıtını dene", "Test your API connection and model response"],
    ["Kullanılabilir model bilgileri", "Available model information"], ["Codex yapılandırması ve API bağlantısı", "Codex setup and API connection"],
    ["Proje, model, süre, hata ve token kayıtları", "Project, model, duration, error, and token records"],
    ["Hesap ve kota yönetimi", "Account and quota management"], ["Kopyalanamadı. Yanıt metnini elle seçebilirsin.", "Could not copy. You can select the response text manually."],
    ["Yanıt kopyalandı", "Response copied"], ["Görsel hazır", "Image ready"], ["Görsel oluşturulamadı", "Could not generate the image"],
    ["Görsel API bağlantısı kesildi veya kurulamadı.", "The image API connection was interrupted or could not be established."],
    ["Sunucudan uzun süre veri gelmedi. Yeniden deneyebilirsin.", "The connection timed out while waiting for data. Try again."],
    ["Sunucudan uzun süre veri gelmedi. Görünen metin kısmi olabilir.", "The connection timed out while waiting for data. The visible text may be incomplete."],
    ["API akışı geçerli UTF-8 içermiyor.", "The API stream contains invalid UTF-8."], ["API akışı yarım bir UTF-8 karakteriyle kesildi.", "The API stream ended in the middle of a UTF-8 character."],
    ["API akışında geçersiz bir olay alındı.", "The API stream returned an invalid event."], ["API metin olayı geçersiz.", "The API text event is invalid."],
    ["API olayı görüntülenemeyecek kadar büyük.", "The API event is too large to display."], ["API yanıtı geçerli bir tamamlanma olayı içermiyor.", "The API response does not contain a valid completion event."],
    ["API yanıtı çok büyük.", "The API response is too large."], ["API geçerli bir JSON yanıtı döndürmedi.", "The API did not return a valid JSON response."],
    ["API geçerli bir JSON görsel yanıtı döndürmedi.", "The API did not return a valid JSON image response."],
    ["API geçerli bir görsel döndürmedi.", "The API did not return a valid image."], ["API bağlantısı kesildi veya kurulamadı.", "The API connection was interrupted or could not be established."],
    ["Tarayıcı yanıt akışını okuyamıyor.", "Your browser cannot read the response stream."], ["Akış ayrıştırıcısı zaten kapalı.", "The stream parser is already closed."],
    ["Katalogdan kullanılabilir bir model seç.", "Choose an available model from the catalog."], ["Çıktı sınırı 64–4096 arasında bir tam sayı olmalı.", "The output limit must be a whole number between 64 and 4096."],
    ["Görsel istemi 1–32000 karakter olmalı.", "The image prompt must contain 1–32,000 characters."], ["İstem 1–8000 karakter olmalı.", "The prompt must contain 1–8,000 characters."],
    ["Geçerli bir görsel kalitesi seç.", "Choose a valid image quality."], ["Geçerli bir görsel tuvali seç.", "Choose a valid image size."],
    ["Bilgilerini kontrol et", "Check your details"], ["Bağlanıyor…", "Connecting…"], ["Hazır", "Ready"], ["Görsel hazırlanıyor…", "Preparing image…"],
    ["Görsel üretimi durduruldu.", "Image generation was stopped."], ["Görsel üretimi zaman aşımına uğradı.", "Image generation timed out."],
    ["Görsel alınamadı. Hata ayrıntısını kontrol et.", "Could not get the image. Check the error details."],
    ["Model yanıtı bekleniyor…", "Waiting for model response…"], ["Sağlayıcı görünür bir metin döndürmedi.", "The provider returned no visible text."],
    ["Yanıt geliyor…", "Receiving response…"], ["Kısmi yanıt", "Partial response"], ["Tamamlandı", "Completed"],
    ["Zaman aşımı", "Timed out"], ["Durduruldu", "Stopped"], ["İstek tamamlanamadı", "The request could not be completed."],
    ["Çıktı sınırına ulaşıldı. Daha kısa bir yanıt isteyebilir veya çıktı sınırını artırabilirsin.", "The output limit was reached. Ask for a shorter response or increase the output limit."],
    ["Sağlayıcı yanıtı eksik tamamladı. Görünen metin kısmi olabilir.", "The provider returned an incomplete response. The visible text may be partial."],
    ["Yanıt tamamlanmadan bağlantı kesildi. Görünen metin kısmi olabilir.", "The connection ended before the response was complete. The visible text may be partial."],
    ["Görünür metin oluşmadan yanıt sınırına ulaşıldı.", "The response limit was reached before any visible text was produced."],
    ["Test zaman aşımına uğradı.", "The test timed out."], ["Test durduruldu.", "The test was stopped."],
    ["Yanıt alınamadı. Hata ayrıntısını kontrol et.", "Could not get a response. Check the error details."],
    ["Gönderdiğin her test, hesabının kullanım kotasından düşer.", "Each test you send counts toward your account's usage quota."],
    ["Sağlayıcının kullanım verisi bekleniyor; akış parçaları token sayısı değildir.", "Waiting for provider usage data; stream chunks are not token counts."],
    ["Sağlayıcının token verisi geçersiz; sayılar gösterilmedi.", "The provider's token data is invalid; counts are hidden."],
    ["Sağlayıcının token verisi alınamadı; kullanım sıfır kabul edilmedi.", "Could not retrieve provider token data; usage was not assumed to be zero."],
    ["Token sayıları yalnızca sağlayıcının doğrulanmış kullanım verisinden gösterilir.", "Token counts are shown only from verified provider usage data."],
    ["Kaynak: sağlayıcı yanıtı · Giriş + çıkış toplamı doğrulandı.", "Source: provider response · Input and output totals verified."],
    ["İstek kayıtları okunamadı.", "Could not read request records."], ["Kayıtlar alınamadı. Yeniden deneyebilirsin.", "Could not load records. Try again."],
    ["İstek kimliği", "Request ID"], ["Sağlayıcı yanıtı", "Provider response"], ["Yerel zaman / Kimlik", "Local time / ID"],
    ["Proje", "Project"], ["Tokenlar doğrulanamadı", "Could not verify tokens"], ["Üretim başlamadı", "Generation did not start"],
    ["Bu hesaba ait kaydedilmiş üretim denemeleri. Son 30 gün, hesap başına en fazla 200 ve hizmet genelinde 2000 kayıt tutulur. Önceki istekler geriye dönük oluşturulmaz; mesaj ve yanıt içeriği kaydedilmez.", "Saved generation attempts for this account. Records are kept for the last 30 days, up to 200 per account and 2,000 across the service. Older requests are not reconstructed; message and response content are not stored."],
    ["Başlangıç tarihi bitiş tarihinden sonra olamaz.", "The start date cannot be later than the end date."],
    ["Bu filtrelerle eşleşen kayıt yok. Tarih aralığını genişlet veya filtreleri temizle.", "No records match these filters. Expand the date range or clear the filters."],
    ["Sonuçları filtrelemek ve dışa aktarılan kayıtları güncellemek için Filtrele’ye bas.", "Apply filters to update the results and exported records."],
    ["Filtreler değişti. Sonuçları ve dışa aktarılacak kayıtları güncellemek için Filtrele’ye bas.", "Filters have changed. Apply them to update results and exported records."],
    ["Saklama bilgisi yükleniyor…", "Loading retention details…"], ["Süre", "Duration"], ["Hata", "Error"],
    ["İstek alınamadı. Yeniden deneyebilirsin.", "Could not load requests. Try again."], ["Seç", "Select"], ["Seçili", "Selected"],
    ["Anahtar oluşturma şu anda kullanılamıyor. Biraz sonra yeniden deneyebilirsin.", "Key creation is temporarily unavailable. Try again shortly."],
    ["Seçtiğin anahtar iptal edildi; diğer projelerin erişimi korunuyor.", "The selected key was revoked; access to your other projects is unchanged."],
    ["Proje adı 1–48 harf, rakam, boşluk veya . _ ( ) - içermeli; anahtarın kendisini yazma.", "Project names must be 1–48 letters, numbers, spaces, or . _ ( ) -. Do not use the key itself as a name."],
    ["Yeni şifreler eşleşmiyor.", "The new passwords do not match."], ["Sayfa artık etkin değil.", "This page is no longer active."],
    ["İşlem sayfadan ayrıldığın için durduruldu.", "The action stopped because you left the page."],
    ["İşlem tamamlanamadı. Biraz sonra yeniden dene.", "The action could not be completed. Try again shortly."],
    ["Sunucu yanıtı gecikti. Yeniden deneyebilirsin.", "The server response was delayed. You can try again."],
    ["Sunucudan geçerli bir yanıt alınamadı. Biraz sonra yeniden dene.", "The server did not return a valid response. Try again shortly."],
    ["Panelden oluşturduğun kişisel kly_ anahtarını kullan. Kaynak sağlayıcı anahtarını buraya girme.", "Use the personal kly_ key you created in the dashboard. Do not enter your provider key here."],
    ["Yanıt görüntülenemeyecek kadar büyük.", "The response is too large to display."],
    ["Yeni oluşturduğun kişisel anahtar bu oturumda otomatik kullanılabilir.", "Your newly created personal key is available automatically in this session."],
    ["Tam anahtarın tekrar gösterilmez; kaydettiğin kişisel kly_ anahtarını gir.", "The full key cannot be shown again; enter the personal kly_ key you saved."],
    ["API bağlantısı kesildi veya kurulamadı. Görünen metin kısmi olabilir.", "The API connection was interrupted or could not be established. The visible text may be partial."],
    ["Gerçek yanıt burada akış halinde görünecek.<br>Hazır olduğunda ilk isteğini gönder.", "The real response will stream here.<br>Send your first request when you’re ready."],
    ["İstemi yaz, ölçü ve kaliteyi seç.<br>Görsel burada görünecek.", "Write a prompt, then choose the size and quality.<br>Your image will appear here."],
    ["Merhaba! Tek cümleyle kendini tanıt.", "Hello! Introduce yourself in one sentence."], ["[anahtar gizlendi]", "[key redacted]"],
    ["Kayıtlar yükleniyor…", "Loading records…"], ["Yeni isteklerin burada görünecek.", "Your new requests will appear here."],
    ["Her proje için ayrı bir anahtar oluştur.", "Create a separate key for each project."],
    ["Örnek ayarlar {action}. KLYAPI_API_ANAHTARIN yerine kendi anahtarını ekle.", "Example settings {action}. Replace YOUR_KLYAPI_API_KEY with your own key."],
    ["Codex ayarları {action}", "Codex settings {action}"], [" indirildi", " downloaded"], [" kopyalandı", " copied"],
    ["İstek alanı eksik veya geçersiz.", "A required request field is missing or invalid."],
    ["{{name}} anahtarı iptal edilecek. Bu anahtarı kullanan uygulamalar erişimini kaybeder; diğer proje anahtarları çalışmaya devam eder. Devam edilsin mi?", "The {{name}} key will be revoked. Apps using it will lose access; other project keys will keep working. Continue?"],
    ["{{username}} hesabının erişimi kapatılacak. Kullanıcı giriş yapamayacak ve API anahtarını kullanamayacak. Devam edilsin mi?", "Access for {{username}} will be disabled. They will not be able to sign in or use their API key. Continue?"],
    ["Parola 8–128 karakter olmalı.", "Password must be 8–128 characters."], ["Kullanıcı adı 3–32 harf, rakam veya alt çizgi içermeli.", "Username must contain 3–32 letters, numbers, or underscores."],
    ["Oturum açmanız gerekiyor.", "You need to sign in."], ["Hesap servisine ulaşılamıyor.", "The account service is unavailable."],
    ["Çok fazla giriş denemesi. Biraz sonra tekrar deneyin.", "Too many sign-in attempts. Try again shortly."],
    ["Kullanıcı adı veya parola hatalı.", "Incorrect username or password."], ["Mevcut parola hatalı.", "The current password is incorrect."],
    ["Bu işlem için yönetici yetkisi gerekiyor.", "Administrator access is required for this action."],
    ["Günlük kota", "Daily quota"], ["Haftalık kota", "Weekly quota"], ["Dakikalık kota", "Per-minute quota"],
    ["Bu kullanıcı adı zaten kullanılıyor.", "This username is already taken."], ["Kullanıcı sınırına ulaşıldı.", "The user limit has been reached."],
    ["enabled değeri boolean olmalı.", "The enabled value must be a boolean."], ["Güncellenecek alan gerekli.", "At least one field to update is required."],
    ["Kullanıcı bulunamadı.", "User not found."], ["Yönetici hesabı buradan kapatılamaz veya parolası sıfırlanamaz.", "The administrator account cannot be disabled or have its password reset here."],
    ["Yönetici hesabı bu işlemden korunuyor.", "The administrator account is protected from this action."], ["Kişisel anahtar", "Personal key"],
    ["Hesabınız kullanıma kapalı veya oturum geçersiz.", "Your account is disabled or your session is invalid."],
    ["Hesap sınırları okunamıyor.", "Could not read account limits."], ["Kullanım bilgileri okunamıyor.", "Could not read usage information."],
    ["Anahtar adı 1–48 harf, rakam, boşluk veya . _ ( ) - içermeli.", "Key names must contain 1–48 letters, numbers, spaces, or . _ ( ) -."],
    ["Anahtar kullanım bilgileri okunamıyor.", "Could not read key usage information."], ["En fazla 10 etkin proje anahtarı oluşturabilirsiniz.", "You can create up to 10 active project keys."],
    ["Birden fazla anahtar var; iptal edilecek anahtarı seçin.", "Multiple keys exist; select which key to revoke."],
    ["Geçerli bir anahtar kimliği gerekli.", "A valid key ID is required."], ["Anahtar bulunamadı.", "Key not found."],
    ["Etkin anahtar bulunamadı.", "No active key was found."], ["Bu API anahtarının bağlı olduğu hesap kullanıma kapalı.", "The account associated with this API key is disabled."],
    ["Token rezervasyonu pozitif tam sayı olmalı.", "The token reservation must be a positive whole number."],
    ["Günlük ücretsiz 1 milyar token kotasında bu istek için yeterli token kalmadı.", "Not enough tokens remain in the free daily 1 billion token quota for this request."],
    ["Anahtar kullanım bilgileri kaydedilemedi.", "Could not save key usage information."], ["Kullanım kaydedilemedi.", "Could not save usage."],
    ["Sağlayıcı token kullanımı önceki kayıtla tutarsız.", "Provider token usage conflicts with a previous record."],
    ["Anahtar kullanımı kaydedilemedi.", "Could not save key usage."], ["Kullanım iadesi yapılamadı.", "Could not refund usage."],
    ["Tarih YYYY-AA-GG biçiminde olmalı.", "Date must use the YYYY-MM-DD format."], ["Geçerli bir tarih seç.", "Choose a valid date."],
    ["Sayfa boyutu 1–100 olmalı.", "Page size must be between 1 and 100."], ["Geçersiz model veya anahtar filtresi.", "Invalid model or key filter."],
    ["Geçersiz durum filtresi.", "Invalid status filter."], ["Başlangıç tarihi bitişten sonra olamaz.", "The start date cannot be later than the end date."],
    ["Geçersiz dışa aktarma biçimi.", "Invalid export format."], ["Geçersiz sayfa bilgisi.", "Invalid pagination cursor."], ["Oturum geçersiz.", "The session is invalid."],
    ["Content-Type application/json olmalı.", "Content-Type must be application/json."], ["Sıkıştırılmış istek desteklenmiyor.", "Compressed requests are not supported."],
    ["İstek gövdesi çok büyük.", "The request body is too large."], ["Geçerli bir JSON nesnesi gerekli.", "A valid JSON object is required."],
    ["Bu kaynaktan işlem yapılamaz.", "Requests from this origin are not allowed."], ["Desteklenmeyen anahtar alanı.", "Unsupported key field."], ["Anahtar adı gerekli.", "A key name is required."],
    ["Anahtar servisi şu anda kullanılamıyor.", "The key service is temporarily unavailable."], ["Hesap servisine şu anda ulaşılamıyor. Lütfen tekrar deneyin.", "The account service is temporarily unavailable. Please try again."],
    ["Son üretim testinde sağlayıcı bu model grubu için yetersiz bakiye bildirdi. Bakiye eklendikten sonra yeniden deneyebilirsin.", "In the latest generation test, the provider reported insufficient balance for this model family. Try again after adding balance."],
    ["Şu anda kullanılabilir model yapılandırılmamış.", "No models are configured as available right now."],
    ["Anahtarını şimdi kopyalayıp kaydet. Sayfadan ayrılınca tamamı tekrar gösterilmez.", "Copy and save your key now. You can only view the full key on this page."],
    ["API anahtarın kopyalandı", "Your API key was copied"], ["Adını düzenle", "Edit name"], ["yeni", "new"],
    ["Model erişimi verisi geçersiz.", "Invalid model access data."], ["Oturum değişti.", "The session changed."],
    ["Hız sınırı", "Rate limit"], ["Saatlik kota", "Hourly quota"], ["Yöntem desteklenmiyor.", "This method is not supported."],
    ["Geçersiz işlem.", "Invalid action."], ["Geçerli bir model kimliği gerekli.", "A valid model ID is required."],
    ["tokens_unlimited değeri boolean olmalı.", "The tokens_unlimited value must be a boolean."],
    ["Hesap token sınırları okunamıyor.", "Could not read the account token limits."], ["İstek geçmişi okunamıyor.", "Could not read request history."],
    ["Şu anda erişime açık metin modeli yok.", "No text models are currently available."],
  ];

  const trToEn = new Map(pairs);
  const enToTr = new Map(pairs.map(([tr, en]) => [en, tr]));
  const localeTag = () => getLocale() === "tr" ? "tr-TR" : "en-US";
  function getLocale() {
    try { return localStorage.getItem("klyapi-language") === "tr" ? "tr" : "en"; }
    catch { return "en"; }
  }

  function dynamic(text, language) {
    let match;
    if ((match = /^HTTP ([\d,.]+) · (.+)$/.exec(text))) return `HTTP ${match[1]} · ${translate(match[2], language)}`;
    if (language === "en") {
      if ((match = /^Proje anahtarların \((\d+)\/(\d+)\)$/.exec(text))) return `Your project keys (${match[1]}/${match[2]})`;
      if ((match = /^(.+) 1–(\d+) arasında bir tam sayı olmalı\.$/.exec(text))) return `${translate(match[1], language)} must be a whole number between 1 and ${match[2]}.`;
      if ((match = /^(.+) modeli şu anda erişime kapalı\.$/.exec(text))) return `The ${match[1]} model is currently unavailable.`;
      if ((match = /^Dakikalık (\d+) istek sınırına ulaştınız\.$/.exec(text))) return `You have reached the limit of ${match[1]} requests per minute.`;
      if ((match = /^(\d+) modele erişim açık\.$/.exec(text))) return `You have access to ${match[1]} ${match[1] === "1" ? "model" : "models"}.`;
      if ((match = /^(.+) (\d+ saniye sonra yeniden deneyebilirsin\.)$/.exec(text))) return `${translate(match[1], language)} ${translate(match[2], language)}`;
      if ((match = /^([\d,.]+ (?:sa [\d,.]+ dk|gün [\d,.]+ sa)) sonra yenilenir$/.exec(text))) return `${translate(match[1], language)} until reset`;
      if ((match = /^([\d,.]+) aktif anahtar$/.exec(text))) return `${match[1]} active keys`;
      if ((match = /^([\d,.]+) model sunuluyor$/.exec(text))) return `${match[1]} models available`;
      if ((match = /^([\d,.]+) \/ ([\d,.]+) kullanıcı$/.exec(text))) return `${match[1]} / ${match[2]} users`;
      if ((match = /^([\d,.]+) kullanıcı$/.exec(text))) return `${match[1]} users`;
      if ((match = /^([\d,.]+) dk önce güncellendi$/.exec(text))) return `Updated ${match[1]} min ago`;
      if ((match = /^([\d,.]+(?:[,.][\d,.]+)?) sn$/.exec(text))) return `${match[1]} sec`;
      if ((match = /^([\d,.]+) saniye sonra yeniden deneyebilirsin\.$/.exec(text))) return `Try again in ${match[1]} seconds.`;
      if ((match = /^([\d,.]+) aktif anahtar · Tek hesap kotası$/.exec(text))) return `${match[1]} active keys · Shared account quota`;
      if ((match = /^([\d,.]+) istek \/ dakika$/.exec(text))) return `${match[1]} requests per minute`;
      if ((match = /^([\d,.]+) token \/ gün · uygulama kotası$/.exec(text))) return `${match[1]} tokens / day · app quota`;
      if ((match = /^([\d,.]+) token tahmini geçici rezervasyon\. Gerçek kullanım değildir; tamamlanan isteklerin sağlayıcı sayılarıyla değiştirilir\.$/.exec(text))) return `${match[1]} tokens are an estimated temporary reservation, not actual usage; completed requests replace them with provider-reported counts.`;
      if ((match = /^([\d,.]+) token uygulama kotası kaldı · (.+)$/.exec(text))) return `${match[1]} app quota tokens remaining · ${translate(match[2], language)}`;
      if ((match = /^([\d,.]+) giriş · ([\d,.]+) çıkış$/.exec(text))) return `${match[1]} input · ${match[2]} output`;
      if ((match = /^([\d,.]+) isteğin token kullanımı doğrulanamadı\.$/.exec(text))) return `${match[1]} request(s) have unverified token usage.`;
      if ((match = /^([\d,.]+) \/ ([\d,.]+) kayıt · Saatler cihazının yerel saatinde$/.exec(text))) return `${match[1]} / ${match[2]} records · Times are shown in your device’s local timezone`;
      if ((match = /^([\d,.]+) sa sonra yenilenir$/.exec(text))) return `${match[1]} hr until reset`;
      if ((match = /^([\d,.]+) dk sonra yenilenir$/.exec(text))) return `${match[1]} min until reset`;
      if ((match = /^([\d,.]+) gün sonra yenilenir$/.exec(text))) return `${match[1]} days until reset`;
      if ((match = /^En az ([\d,.]+) token$/.exec(text))) return `At least ${match[1]} tokens`;
      if ((match = /^En az ([\d,.]+)$/.exec(text))) return `At least ${match[1]}`;
      if ((match = /^Kaydedilen kullanım: ([\d,.]+) giriş \+ ([\d,.]+) çıkış = ([\d,.]+) token\.$/.exec(text))) return `Recorded usage: ${match[1]} input + ${match[2]} output = ${match[3]} tokens.`;
      if ((match = /^([\d,.]+(?:[,.][\d,.]+)?) dk$/.exec(text))) return `${match[1]} min`;
      if ((match = /^([\d,.]+) sa(?: ([\d,.]+) dk)?$/.exec(text))) return `${match[1]} hr${match[2] ? ` ${match[2]} min` : ""}`;
      if ((match = /^([\d,.]+) gün(?: ([\d,.]+) sa)?$/.exec(text))) return `${match[1]} day${match[2] ? ` ${match[2]} hr` : ""}`;
      if ((match = /^Hesabında son başarılı yanıt: (.+)$/.exec(text))) return `Last successful response on your account: ${match[1]}`;
      if ((match = /^Son hata: (.+)$/.exec(text))) return `Latest error: ${match[1]}`;
      if ((match = /^“(.+)” anahtarı iptal edilecek\. Bu anahtarı kullanan uygulamalar erişimini kaybeder; diğer proje anahtarları çalışmaya devam eder\. Devam edilsin mi\?$/.exec(text))) return `The “${match[1]}” key will be revoked. Apps using it will lose access; other project keys will keep working. Continue?`;
      if ((match = /^(.+) hesabının erişimi kapatılacak\. Kullanıcı giriş yapamayacak ve API anahtarını kullanamayacak\. Devam edilsin mi\?$/.exec(text))) return `Access for ${match[1]} will be disabled. They will not be able to sign in or use their API key. Continue?`;
      if ((match = /^(.+) zaten var ve bu panelin profili değil; mevcut dosyayı korudum\. Başka adla indir\.$/.exec(text))) return `${match[1]} already exists and is not managed by this console; the existing file was kept. Download the profile under another name.`;
      if ((match = /^Codex ayarları (indirildi|kopyalandı)$/.exec(text))) return `Codex settings ${match[1] === "indirildi" ? "downloaded" : "copied"}`;
      if ((match = /^Örnek ayarlar (indirildi|kopyalandı)\. YOUR_KLYAPI_API_KEY yerine kendi anahtarını ekle\.$/.exec(text))) return `Example settings ${match[1] === "indirildi" ? "downloaded" : "copied"}. Replace YOUR_KLYAPI_API_KEY with your own key.`;
      if ((match = /^(.+): Şifre değiştir$/.exec(text))) return `${match[1]}: Change password`;
      if ((match = /^(.+) tarihinde oluşturuldu$/.exec(text))) return `${match[1]} created`;
      if ((match = /^Geçerlilik: (.+)$/.exec(text))) return `Expires: ${match[1]}`;
      if ((match = /^kly_/.test(text))) return text;
    } else {
      if ((match = /^Your project keys \((\d+)\/(\d+)\)$/.exec(text))) return `Proje anahtarların (${match[1]}/${match[2]})`;
      if ((match = /^(.+) must be a whole number between 1 and (\d+)\.$/.exec(text))) return `${translate(match[1], language)} 1–${match[2]} arasında bir tam sayı olmalı.`;
      if ((match = /^The (.+) model is currently unavailable\.$/.exec(text))) return `${match[1]} modeli şu anda erişime kapalı.`;
      if ((match = /^You have reached the limit of (\d+) requests per minute\.$/.exec(text))) return `Dakikalık ${match[1]} istek sınırına ulaştınız.`;
      if ((match = /^You have access to (\d+) models?\.$/.exec(text))) return `${match[1]} modele erişim açık.`;
      if ((match = /^(.+) (Try again in \d+ seconds\.)$/.exec(text))) return `${translate(match[1], language)} ${translate(match[2], language)}`;
      if ((match = /^([\d,.]+ (?:hr [\d,.]+ min|days? [\d,.]+ hr)) until reset$/.exec(text))) return `${translate(match[1], language)} sonra yenilenir`;
      if ((match = /^([\d,.]+) active keys?$/.exec(text))) return `${match[1]} aktif anahtar`;
      if ((match = /^([\d,.]+) models? available$/.exec(text))) return `${match[1]} model sunuluyor`;
      if ((match = /^([\d,.]+) \/ ([\d,.]+) users$/.exec(text))) return `${match[1]} / ${match[2]} kullanıcı`;
      if ((match = /^([\d,.]+) users$/.exec(text))) return `${match[1]} kullanıcı`;
      if ((match = /^Updated ([\d,.]+) min ago$/.exec(text))) return `${match[1]} dk önce güncellendi`;
      if ((match = /^([\d,.]+(?:[,.][\d,.]+)?) sec$/.exec(text))) return `${match[1]} sn`;
      if ((match = /^Try again in ([\d,.]+) seconds\.$/.exec(text))) return `${match[1]} saniye sonra yeniden deneyebilirsin.`;
      if ((match = /^([\d,.]+) active keys · Shared account quota$/.exec(text))) return `${match[1]} aktif anahtar · Tek hesap kotası`;
      if ((match = /^([\d,.]+) requests per minute$/.exec(text))) return `${match[1]} istek / dakika`;
      if ((match = /^([\d,.]+) tokens \/ day · app quota$/.exec(text))) return `${match[1]} token / gün · uygulama kotası`;
      if ((match = /^([\d,.]+) tokens are an estimated temporary reservation, not actual usage; completed requests replace them with provider-reported counts\.$/.exec(text))) return `${match[1]} token tahmini geçici rezervasyon. Gerçek kullanım değildir; tamamlanan isteklerin sağlayıcı sayılarıyla değiştirilir.`;
      if ((match = /^([\d,.]+) app quota tokens remaining · (.+)$/.exec(text))) return `${match[1]} token uygulama kotası kaldı · ${translate(match[2], language)}`;
      if ((match = /^([\d,.]+) input · ([\d,.]+) output$/.exec(text))) return `${match[1]} giriş · ${match[2]} çıkış`;
      if ((match = /^([\d,.]+) request\(s\) have unverified token usage\.$/.exec(text))) return `${match[1]} isteğin token kullanımı doğrulanamadı.`;
      if ((match = /^([\d,.]+) \/ ([\d,.]+) records · Times are shown in your device’s local timezone$/.exec(text))) return `${match[1]} / ${match[2]} kayıt · Saatler cihazının yerel saatinde`;
      if ((match = /^([\d,.]+) hr until reset$/.exec(text))) return `${match[1]} sa sonra yenilenir`;
      if ((match = /^([\d,.]+) min until reset$/.exec(text))) return `${match[1]} dk sonra yenilenir`;
      if ((match = /^([\d,.]+) days? until reset$/.exec(text))) return `${match[1]} gün sonra yenilenir`;
      if ((match = /^At least ([\d,.]+) tokens?$/.exec(text))) return `En az ${match[1]} token`;
      if ((match = /^At least ([\d,.]+)$/.exec(text))) return `En az ${match[1]}`;
      if ((match = /^Recorded usage: ([\d,.]+) input \+ ([\d,.]+) output = ([\d,.]+) tokens\.$/.exec(text))) return `Kaydedilen kullanım: ${match[1]} giriş + ${match[2]} çıkış = ${match[3]} token.`;
      if ((match = /^([\d,.]+(?:[,.][\d,.]+)?) min$/.exec(text))) return `${match[1]} dk`;
      if ((match = /^([\d,.]+) hr(?: ([\d,.]+) min)?$/.exec(text))) return `${match[1]} sa${match[2] ? ` ${match[2]} dk` : ""}`;
      if ((match = /^([\d,.]+) days?(?: ([\d,.]+) hr)?$/.exec(text))) return `${match[1]} gün${match[2] ? ` ${match[2]} sa` : ""}`;
      if ((match = /^Last successful response on your account: (.+)$/.exec(text))) return `Hesabında son başarılı yanıt: ${match[1]}`;
      if ((match = /^Latest error: (.+)$/.exec(text))) return `Son hata: ${match[1]}`;
      if ((match = /^The “(.+)” key will be revoked\. Apps using it will lose access; other project keys will keep working\. Continue\?$/.exec(text))) return `“${match[1]}” anahtarı iptal edilecek. Bu anahtarı kullanan uygulamalar erişimini kaybeder; diğer proje anahtarları çalışmaya devam eder. Devam edilsin mi?`;
      if ((match = /^Access for (.+) will be disabled\. They will not be able to sign in or use their API key\. Continue\?$/.exec(text))) return `${match[1]} hesabının erişimi kapatılacak. Kullanıcı giriş yapamayacak ve API anahtarını kullanamayacak. Devam edilsin mi?`;
      if ((match = /^(.+) already exists and is not managed by this console; the existing file was kept\. Download the profile under another name\.$/.exec(text))) return `${match[1]} zaten var ve bu panelin profili değil; mevcut dosyayı korudum. Başka adla indir.`;
      if ((match = /^Codex settings (downloaded|copied)$/.exec(text))) return `Codex ayarları ${match[1] === "downloaded" ? "indirildi" : "kopyalandı"}`;
      if ((match = /^Example settings (downloaded|copied)\. Replace YOUR_KLYAPI_API_KEY with your own key\.$/.exec(text))) return `Örnek ayarlar ${match[1] === "downloaded" ? "indirildi" : "kopyalandı"}. YOUR_KLYAPI_API_KEY yerine kendi anahtarını ekle.`;
      if ((match = /^(.+): Change password$/.exec(text))) return `${match[1]}: Şifre değiştir`;
      if ((match = /^(.+) created$/.exec(text))) return `${match[1]} tarihinde oluşturuldu`;
      if ((match = /^Expires: (.+)$/.exec(text))) return `Geçerlilik: ${match[1]}`;
    }
    return null;
  }

  function translate(value, language = getLocale()) {
    const text = String(value ?? "");
    const translated = language === "tr" ? enToTr.get(text) : trToEn.get(text);
    if (translated !== undefined) return translated;
    return dynamic(text, language) ?? text;
  }

  const textAttributes = ["placeholder", "title", "aria-label", "aria-description", "aria-valuetext", "alt", "content"];
  function translateTextNode(node, language) {
    const parent = node.parentElement;
    if (!parent || parent.closest("script,style,code,pre,textarea,[data-no-translate],.playground-output")) return;
    const current = node.nodeValue;
    const leading = /^\s*/.exec(current)[0];
    const trailing = /\s*$/.exec(current)[0];
    const phrase = current.slice(leading.length, current.length - trailing.length);
    const next = translate(phrase, language);
    if (next !== phrase) node.nodeValue = `${leading}${next}${trailing}`;
  }

  function translateElementAttributes(element, language) {
    if (!(element instanceof Element) || element.closest("[data-no-translate]")) return;
    for (const attr of textAttributes) {
      if (element.hasAttribute(attr)) element.setAttribute(attr, translate(element.getAttribute(attr), language));
    }
  }

  function apply(language) {
    document.documentElement.lang = language;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node, language);
    for (const element of document.querySelectorAll("*")) translateElementAttributes(element, language);
    document.title = translate(document.title, language);
    document.querySelectorAll('meta[name="description"]').forEach((meta) => meta.setAttribute("content", translate(meta.getAttribute("content"), language)));
    for (const button of document.querySelectorAll("[data-locale]")) {
      const selected = button.dataset.locale === language;
      button.setAttribute("aria-pressed", String(selected));
    }
    const group = document.querySelector(".locale-switch");
    if (group) group.setAttribute("aria-label", language === "tr" ? "Dil" : "Language");
  }

  function setLocale(language) {
    const next = language === "tr" ? "tr" : "en";
    try { localStorage.setItem("klyapi-language", next); } catch {}
    apply(next);
    window.dispatchEvent(new CustomEvent("klyapi:languagechange", { detail: { language: next, locale: localeTag() } }));
  }

  document.querySelectorAll("[data-locale]").forEach((button) => button.addEventListener("click", () => setLocale(button.dataset.locale)));
  apply(getLocale());

  const observer = new MutationObserver((records) => {
    const language = getLocale();
    for (const mutation of records) {
      if (mutation.type === "characterData") translateTextNode(mutation.target, language);
      else if (mutation.type === "childList") {
        for (const node of mutation.addedNodes) {
          if (node.nodeType === Node.TEXT_NODE) translateTextNode(node, language);
          else if (node.nodeType === Node.ELEMENT_NODE) {
            const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
            let child;
            while ((child = walker.nextNode())) translateTextNode(child, language);
            translateElementAttributes(node, language);
            for (const element of node.querySelectorAll("*")) translateElementAttributes(element, language);
          }
        }
      } else if (mutation.type === "attributes" && textAttributes.includes(mutation.attributeName)) {
        const node = mutation.target;
        if (node.closest?.("[data-no-translate]")) continue;
        const value = node.getAttribute(mutation.attributeName);
        const next = translate(value, language);
        if (next !== value) node.setAttribute(mutation.attributeName, next);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: textAttributes });

  window.KlyI18n = Object.freeze({ locale: getLocale, localeTag, translate, setLocale });
})();
