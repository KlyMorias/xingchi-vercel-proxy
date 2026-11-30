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
    ["FİKİRDEN ÜRETİME", "From idea to output"], ["KLYAPI / ROUTED FOR IDEAS", "KlyAPI / routed for ideas"],
    ["Fikir sende.", "Your idea."], ["Üretim burada.", "Made here."],
    ["Modellerini bağla, ilk isteğini gönder.", "Connect a model and send your first request."],
    ["Bir sonraki fikrine buradan başla.", "Start your next idea here."], ["Jonny James / Unsplash", "Jonny James / Unsplash"],
    ["ERİŞİM YÖNETİMİ", "Access"], ["Proje anahtarın", "Project key"], ["Yükleniyor", "Loading"],
    ["Anahtar bilgileri alınıyor…", "Loading key details…"], ["Anahtar bilgileri alınamadı", "Could not load key details"],
    ["Bağlantını kontrol edip yeniden deneyebilirsin.", "Check your connection and try again."],
    ["İlk API anahtarını oluştur", "Create your first API key"], ["Tek bir anahtarla modelleri dene ve uygulamanı bağla.", "Try models and connect your app with one key."],
    ["Anahtar oluştur", "Create key"], ["30 gün geçerli · En fazla 10 proje anahtarı", "Valid for 30 days · Up to 10 project keys"],
    ["Etkin proje anahtarı", "Active project key"], ["Kişisel erişim anahtarı", "Personal API key"], ["Aktif", "Active"], ["Kapalı", "Disabled"],
    ["Anahtarın tamamı yalnızca oluşturulduğunda gösterilir.", "The full key is shown only when it is created."],
    ["Codex kurulumuna geç", "Set up Codex"], ["Yeni sürüm oluştur", "Rotate key"], ["İptal et", "Revoke"],
    ["Tüm proje anahtarlarını yönet", "Manage all project keys"], ["Günlük kota bütün proje anahtarların arasında ortaktır.", "Your daily quota is shared across project keys."],
    ["Kullanım özeti", "Usage overview"], ["Uygulama limiti:", "App limit:"], ["token", "tokens"], ["Dahili kota", "App quota"],
    ["Kullanım kaynağı kontrol ediliyor", "Checking usage source"], ["Bekleniyor", "Pending"], ["Kalan uygulama kotası", "Remaining app quota"],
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
    ["Hesabında şu anda kullanılabilen model ve bağlantı bilgileri.", "Models and connection details currently available to your account."], ["Model kataloğu yükleniyor…", "Loading model catalog…"],
    ["YÖNETİM", "Administration"], ["Kullanıcı ekle, hesap erişimini ve anlık istek hızını yönet.", "Add users, manage account access and per-minute request limits."],
    ["Kullanıcı ekle", "Add user"], ["Toplam kullanıcı", "Total users"], ["Yalnızca senin eklediğin kullanıcılar giriş yapabilir.", "Only users you add can sign in."],
    ["Herkese açık kayıt bulunmuyor.", "Public registration is disabled."], ["Erişim yönetimi", "Access management"],
    ["Günlük uygulama kotası her hesabın bütün proje anahtarları arasında paylaşılır.", "Each account shares its daily app quota across all project keys."],
    ["Kullanıcı ara", "Search users"], ["Tüm kullanıcılar", "All users"], ["Aktif hesaplar", "Active accounts"], ["Kapalı hesaplar", "Disabled accounts"],
    ["Kullanıcılar yükleniyor…", "Loading users…"], ["Erişimi kapatılan kullanıcılar giriş yapamaz ve API anahtarlarını kullanamaz.", "Disabled users cannot sign in or use API keys."],
    ["KURULUM REHBERİ", "Setup guide"], ["Bağlantı kurulumu", "Connect your app"], ["Anahtarını Codex’te veya kendi uygulamanda kullan.", "Use your key with Codex or your own app."],
    ["API / v1", "API / v1"], ["Bağlamak istediğin model", "Model to connect"], ["Seçimin yapılandırma dosyasına ve istek örneklerine uygulanır.", "Your selection updates the config file and request examples."],
    ["Seçili:", "Selected:"], ["CODEX DESKTOP & CLI", "Codex desktop & CLI"],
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
    ["Sağlayıcı görünür bir metin döndürmedi.", "The provider returned no visible text."], ["Görsel oluştur", "Generate image"], ["GPT Image 2 ile tek bir görsel üret.", "Generate a single image with GPT Image 2."],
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
    if (language === "en") {
      if ((match = /^(\d+) aktif anahtar$/.exec(text))) return `${new Intl.NumberFormat("en-US").format(Number(match[1]))} active keys`;
      if ((match = /^(\d+) model sunuluyor$/.exec(text))) return `${new Intl.NumberFormat("en-US").format(Number(match[1]))} models available`;
      if ((match = /^(\d+) \/ (\d+) kullanıcı$/.exec(text))) return `${match[1]} / ${match[2]} users`;
      if ((match = /^(\d+) kullanıcı$/.exec(text))) return `${match[1]} users`;
      if ((match = /^(\d+) dk önce güncellendi$/.exec(text))) return `Updated ${match[1]} min ago`;
      if ((match = /^(\d+(?:[,.]\d+)?) sn$/.exec(text))) return `${match[1]} sec`;
      if ((match = /^(\d+) saniye sonra yeniden deneyebilirsin\.$/.exec(text))) return `Try again in ${match[1]} seconds.`;
      if ((match = /^HTTP (\d+) · (.+)$/.exec(text))) return `HTTP ${match[1]} · ${match[2]}`;
      if ((match = /^(.+): Şifre değiştir$/.exec(text))) return `${match[1]}: Change password`;
      if ((match = /^(.+) tarihinde oluşturuldu$/.exec(text))) return `${match[1]} created`;
      if ((match = /^Geçerlilik: (.+)$/.exec(text))) return `Expires: ${match[1]}`;
      if ((match = /^kly_/.test(text))) return text;
    } else {
      if ((match = /^([\d,.]+) active keys?$/.exec(text))) return `${match[1]} aktif anahtar`;
      if ((match = /^([\d,.]+) models? available$/.exec(text))) return `${match[1]} model sunuluyor`;
      if ((match = /^(\d+) \/ (\d+) users$/.exec(text))) return `${match[1]} / ${match[2]} kullanıcı`;
      if ((match = /^(\d+) users$/.exec(text))) return `${match[1]} kullanıcı`;
      if ((match = /^Updated (\d+) min ago$/.exec(text))) return `${match[1]} dk önce güncellendi`;
      if ((match = /^(\d+(?:[,.]\d+)?) sec$/.exec(text))) return `${match[1]} sn`;
      if ((match = /^Try again in (\d+) seconds\.$/.exec(text))) return `${match[1]} saniye sonra yeniden deneyebilirsin.`;
      if ((match = /^HTTP (\d+) · (.+)$/.exec(text))) return `HTTP ${match[1]} · ${match[2]}`;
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

  function apply(language) {
    document.documentElement.lang = language;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) translateTextNode(node, language);
    for (const element of document.querySelectorAll("*")) {
      for (const attr of textAttributes) {
        if (element.hasAttribute(attr)) element.setAttribute(attr, translate(element.getAttribute(attr), language));
      }
    }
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
            for (const attr of textAttributes) if (node.hasAttribute?.(attr)) node.setAttribute(attr, translate(node.getAttribute(attr), language));
          }
        }
      } else if (mutation.type === "attributes" && textAttributes.includes(mutation.attributeName)) {
        const node = mutation.target;
        const value = node.getAttribute(mutation.attributeName);
        const next = translate(value, language);
        if (next !== value) node.setAttribute(mutation.attributeName, next);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: textAttributes });

  window.KlyI18n = Object.freeze({ locale: getLocale, localeTag, translate, setLocale });
})();
