# خزانة كتبي (Khizanah Books)

تطبيق ويب تقدمي (**PWA**) عربي بواجهة من اليمين إلى اليسار (**RTL**) لتنظيم المكتبة الشخصية وتصنيف الكتب وتسكينها في رفوفها آلياً، مع قراءة أغلفة الكتب بالذكاء الاصطناعي ودعم كامل لحفظ البيانات في **سحابتك الخاصة**.

---

## أبرز المميزات

- **تصنيف وتسكين آلي للكتب:**
  - **ذكي تلقائي (Auto):** يصنّف الكتاب ويقترح الرف الأنسب داخل خزانتك وفق الموضوع والكلمات المفتاحية وسعة الرفوف.
  - **تصنيف ديوي العشري المعرّب (DDC):** يدعم النطاقات من `000` حتى `999`.
  - **تصنيف وتثبيت يدوي:** يمكنك اختيار أي رف أو قفل موضع الكتاب (`placementLocked`) لمنع إعادة الترتيب الآلي من نقله، كما يمكنك إنشاء قواعد تسكين مخصصة حسب المؤلف أو الكلمة المفتاحية أو التصنيف أو بادئة ديوي.
- **مرونة مكان الكتاب:** دعم الخزائن والرفوف الفعلية (غرفة / خزانة / رقم رف)، أو الرفوف الرقمية، أو كليهما معاً.
- **قراءة أغلفة الكتب هجينياً:**
  - مسح آلي مدمج داخل المتصفح (مجاني بدون أي مفتاح).
  - تكامل اختياري مع **Gemini Vision** لقراءة الأغلفة العربية المزخرفة والحديثة بدقة عالية (يُحفظ المفتاح محلياً في متصفح المستخدم فقط).
  - إثراء تلقائي للبيانات عبر Google Books و Open Library (العنوان، المؤلف، الناشر، الصفحات، ISBN، الغلاف).
- **إدارة القراءة:** متابعة التقدم، التقييمات، الاقتباسات، قائمة الأمنيات/الشراء، وتتبع الكتب المعارة.
- **يعمل دون إنترنت (PWA):** قابل للتثبيت على iPhone وAndroid وسطح المكتب.
- **«سحابتي الخاصة» والخصوصية الكاملة:**
  - **الوضع المحلي الكامل (IndexedDB):** يعمل التطبيق مباشرة بدون أي سحابة خارجية.
  - **GitHub Gist خاص:** مزامنة تلقائية ويدوية مع ملف Gist سري في حسابك الشخصي.
  - **WebDAV (Nextcloud / OwnCloud / Koofr / NAS):** مزامنة آمنة عبر HTTPS مع خادمك الخاص (محمية ضد هجمات SSRF وإعادة التوجيه غير الآمنة).
  - **سحابة مخصصة (JSON):** يمكن للمستخدم إدخال إعدادات مشروعه الخاص مباشرة من صفحة الإعدادات دون إعادة بناء التطبيق.
  - **نسخ احتياطي محلي:** اختيار ملف حفظ مباشر على الكمبيوتر (File System Access API) وتصدير/استيراد `JSON` و`CSV`.

---

## التشغيل والاستضافة الذاتية

### 1) تشغيل سريع بالوضع المحلي أو «سحابتي الخاصة» (بدون إعداد Firebase)

يعمل المشروع فوراً بعد بنائه دون الحاجة لأي ملف إعدادات سحابية خارجية:

```bash
git clone https://github.com/first60-bit/khizanah-books.git
cd khizanah-books
npm install
npm run build
npm start
```

افتح المتصفح على `http://localhost:8080`. ستعمل المكتبة مباشرة على جهازك ويمكنك من صفحة **الحفظ والمزامنة** ربط **GitHub Gist خاص** أو **WebDAV / Nextcloud**.

> **ملاحظة التطوير المحلي:** يمكنك تشغيل خادم التطوير عبر `npm run dev` مع تشغيل `npm start` في نافذة أخرى لتمرير طلبات `/api`.

---

### 2) تفعيل المزامنة السحابية متعددة الأجهزة عبر مشروع Firebase خاص بك

1. أنشئ مشروعاً في [Firebase Console](https://console.firebase.google.com/).
2. فعّل **Authentication → Sign-in method → Google**.
3. أنشئ قاعدة بيانات **Firestore Database**.
4. أضف النطاق الذي ستستضيف عليه التطبيق ضمن **Authentication → Settings → Authorized domains**.
5. اضبط الإعدادات بأحد أسلوبين:
   - **الأسلوب الأول (ملف الإعدادات):**
     ```bash
     cp firebase-applet-config.example.json firebase-applet-config.json
     ```
     ثم املأ قيم مشروعك (اترك `firestoreDatabaseId` على `"(default)"` إذا كنت تستخدم قاعدة البيانات الافتراضية).
   - **الأسلوب الثاني (متغيرات البيئة قبل `npm run build`):**
     ```bash
     cp .env.example .env
     ```
     واملأ متغيرات `VITE_FIREBASE_*`.
6. انشر قواعد الحماية الموجودة في `firestore.rules` على قاعدة بياناتك:
   ```bash
   cp .firebaserc.example .firebaserc
   # عدّل YOUR_PROJECT_ID ثم:
   npx firebase-tools deploy --only firestore:rules
   ```
7. ابنِ وشغّل التطبيق:
   ```bash
   npm run build
   npm start
   ```

---

### 3) النشر على خادم Node.js أو Cloud Run

- يقرأ الخادم (`server.js`) منفذ التشغيل من متغير البيئة `PORT` (الافتراضي `8080`).
- بعد تشغيل `npm run build` يمكنك رفع التطبيق إلى أي استضافة Node.js 22+ أو Cloud Run وتشغيله عبر `npm start`.
- لا تنسَ إضافة النطاق النهائي إلى **Authorized domains** إذا كنت تستخدم تسجيل الدخول بحساب Google.

### 4) تفعيل الذكاء الاصطناعي لقراءة الأغلفة (اختياري)

من داخل التطبيق افتح **الحفظ والمزامنة ← الذكاء الاصطناعي لقراءة أغلفة الكتب** وأدخل مفتاح Gemini API مجاني من [Google AI Studio](https://aistudio.google.com/apikey). يُحفظ المفتاح في متصفح المستخدم فقط ولا يُرسل إلى أي مستخدم آخر.

---

## حماية الخصوصية والأمان

- ملفات الإعدادات الشخصية (`.firebaserc`، `firebase-applet-config.json`، `.env*`) مستبعدة تماماً عبر `.gitignore`.
- نقطة ترحيل WebDAV (`/api/personal-cloud/webdav`) تفرض `https://` فقط، وترفض العناوين الخاصة/الداخلية ونطاقات `localhost` وmetadata بعد تحليل DNS، وتعطّل إعادة التوجيه التلقائية، ولا تسجّل كلمات المرور.
- قواعد `firestore.rules` تعزل بيانات كل مستخدم تماماً وتتحقق من الحقول والأنواع وحدود الأحجام.

---

## English Quick Start

**Khizanah Books** is an Arabic-first (RTL) smart personal library PWA with automated book classification (Auto / Arabized Dewey Decimal DDC / Manual), placement locking, hybrid AI cover scanning (Gemini Vision + in-browser OCR), reading tracker, quotes, wishlist, lending, offline support, and **Personal Cloud Sync** (Local IndexedDB, secret GitHub Gist, SSRF-hardened WebDAV relay for Nextcloud/NAS, or Custom Cloud JSON config).

```bash
git clone https://github.com/first60-bit/khizanah-books.git
cd khizanah-books
npm install
npm run build
npm start
# Runs at http://localhost:8080 (works immediately in Local / Personal Cloud mode)
```

To enable Google Sign-In + Firestore cloud sync, copy `firebase-applet-config.example.json` to `firebase-applet-config.json` (or `.env.example` to `.env`), deploy `firestore.rules`, authorize your domain in Firebase Auth, then run `npm run build && npm start`.

## الرخصة / License

مرخّص بموجب رخصة [MIT](LICENSE).
