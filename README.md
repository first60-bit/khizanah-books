# خزانة كتبي (Khizanah Books)

تطبيق ويب تقدمي (**PWA**) عربي بواجهة من اليمين إلى اليسار (**RTL**) لتنظيم المكتبة الشخصية وتصنيف الكتب وتسكينها في رفوفها آلياً، مع قراءة أغلفة الكتب بالذكاء الاصطناعي ودعم كامل لحفظ البيانات في **سحابتك الخاصة**.

---

## أبرز المميزات

- **تصنيف وتسكين آلي للكتب:**
  - **ذكي تلقائي (Auto):** يصنّف الكتاب ويقترح الرف الأنسب داخل خزانتك وفق الموضوع والكلمات المفتاحية وسعة الرفوف.
  - **تصنيف ديوي العشري المعرّب (DDC):** يدعم النطاقات من `000` حتى `999`.
  - **تصنيف وتثبيت يدوي:** يمكنك اختيار أي رف أو قفل موضع الكتاب (`placementLocked`) لمنع إعادة الترتيب الآلي من نقله، كما يمكنك إنشاء قواعد تسكين مخصصة حسب المؤلف أو الكلمة المفتاحية أو التصنيف أو بادئة ديوي.
- **مرونة مكان الكتاب:** دعم الخزائن والرفوف الفعلية (غرفة / خزانة / رقم رف)، أو الرفوف الرقمية، أو كليهما معاً.
- **قراءة أغلفة الكتب على 3 طبقات (خصوصية أعلى):**
  1. **قصّ وتدوير + قراءة محلية على الجهاز أولاً:** تقصّ الغلاف وتدوّره داخل المتصفح فيقرأ التطبيق النص محلياً دون إرسال الصورة.
  2. **مقابلة ودمج الفهرسين:** يدمج التطبيق حقول **Google Books** و**Open Library** معاً (العنوان، المؤلف، الصفحات، الناشر، السنة، الموضوعات، الغلاف) مع عرض المصادر، ولا يُضاف شيء إلا بقرارك.
  3. **الذكاء الاصطناعي عند الطلب فقط:** إذا لم تحسم القراءة المحلية الكتاب، يظهر زر **«اسأل الذكاء أن يقرأ الغلاف»** ليرسل نفس الصورة المقصوصة إلى **Gemini Vision** (مع خيار الإرسال المباشر لمن يفضّله للكتب التراثية المزخرفة).
- **مسح باركود عالمي وتحقق ISBN:** يدعم الكاميرا على iPhone (Safari) وAndroid وسطح المكتب، مع فحص رياضي لخانة تحقق `ISBN-10` و`ISBN-13` قبل الجلب.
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
npm ci --ignore-scripts
npm run check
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

## أمان التثبيت والبناء القابل للتكرار (Reproducible & Safe Build)

- **إصدارات مثبّتة بدقة:** جميع الحزم في `package.json` مثبّتة بأرقام صريحة بدون `^` أو `~`، مع ملف قفل `package-lock.json` (`lockfileVersion: 3`) لضمان تكرار البناء نفسه على أي جهاز.
- **فصل واضح للاعتماديات:** حزم التشغيل الفعلية (`express`، `react`، `react-dom`، `firebase`، `lucide-react`، `tesseract.js`، `@zxing/browser`، `@zxing/library`) موضوعة في `dependencies`، بينما أدوات البناء والفحص (`vite`، `typescript`، `eslint`، `@types/*`) في `devDependencies`.
- **خلوّ `package.json` من سكربتات التثبيت:** لا يحتوي المشروع على `preinstall` أو `install` أو `postinstall`.
- **يعمل بأمان مع `--ignore-scripts`:** تم التحقق من نجاح دورة البناء الكاملة دون تشغيل أي سكربتات من حزم خارجية:
  - `npm ci --ignore-scripts` (تثبيت مطابق لملف القفل بدون تنفيذ سكربتات التثبيت)
  - `npm run typecheck` (فحص أنواع TypeScript عبر `tsc --noEmit`)
  - `npm test` (اختبارات آلية مدمجة عبر `node --test` لمحرّك التصنيف والتسكين وقواعد الأولوية وسعة الرفوف وإعادة التنظيم و`ISBN`)
  - `npm run check` (يشغّل `typecheck` و`test` وفحص صياغة `server.js`)
  - `npm run build` (`tsc --noEmit && vite build`)

### جرد الحزم الفرعية التي تحتوي على `hasInstallScript` في `package-lock.json`

لا تحتاج أي من هذه السكربتات للتشغيل أو البناء مع `npm ci --ignore-scripts`:

| الحزمة الفرعية | النوع | سبب وجود السكربت | أثر التخطّي بـ `--ignore-scripts` |
| --- | --- | --- | --- |
| `@firebase/util@1.12.1` | تشغيل (عبر `firebase`) | يقرأ متغير `FIREBASE_WEBAPP_CONFIG` إن وُجد للتهيئة التلقائية | لا يؤثر؛ «خزانة» يقرأ إعداداته من الملف أو `VITE_FIREBASE_*` أو الوضع المحلي |
| `esbuild@0.25.12` | تطوير (عبر `vite`) | فحص احتياطي للملف التنفيذي المناسب للمنصة | لا يؤثر؛ `npm` يثبّت حزمة `@esbuild/*` الاختيارية المطابقة للنظام مباشرة |
| `fsevents@2.3.3` | تطوير اختياري (macOS) | مراقب ملفات أصلي خاص بنظام macOS فقط | لا يؤثر على Linux/CI/البناء |
| `protobufjs@7.6.6` | تشغيل (عبر `firebase`) | يطبع تحذيراً نصياً عند اختلاف مخطط الإصدار فقط | لا يؤثر؛ لا ينفّذ توليد كود |
| `tesseract.js@5.1.1` | تشغيل | يشغّل `opencollective-postinstall \|\| true` (رسالة تمويل) | لا يؤثر إطلاقاً |

> **ملاحظة متوقعة عند التثبيت:** قد يظهر تحذير `EBADENGINE` غير ضار من حزمة `@zxing/library@0.23.0` على Node 22 لأن الحزمة تُجمَع للمتصفح عبر Vite ولا تُنفّذ داخل خادم Node.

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
npm ci --ignore-scripts
npm run check
npm run build
npm start
# Runs at http://localhost:8080 (works immediately in Local / Personal Cloud mode)
```

- **Safe & reproducible builds:** All versions in `package.json` are pinned (no `^`/`~`), runtime packages are placed under `dependencies`, `package-lock.json` is committed, and the project has zero lifecycle scripts. The 5 transitive packages declaring `hasInstallScript` (`@firebase/util`, `esbuild`, `fsevents`, `protobufjs`, `tesseract.js`) are safely skipped under `npm ci --ignore-scripts`.
- **Checks & tests:** `npm run check` runs `tsc --noEmit`, built-in Node unit tests (`node --test tests/*.test.js` covering the classifier, placement rules, shelf overflow, reorg safety, and ISBN-10/13 validation), and `node --check server.js`.
- **Optional cloud sync:** Copy `firebase-applet-config.example.json` to `firebase-applet-config.json` (or `.env.example` to `.env`), deploy `firestore.rules`, authorize your domain in Firebase Auth, then run `npm run build && npm start`.

## الرخصة / License

مرخّص بموجب رخصة [MIT](LICENSE).
