# ארכיטקטורה: EX:AI 2026 recap

> כמה כלים לאירוע אחד. כל דף קובץ HTML אחד. בלי שרת משלנו, בלי build. נתונים רק בלחיצה, ורק אנונימי.
> הפשטות היא לא מגבלה, היא הדרישה. הבסיס: [Reality Check](https://github.com/Strauss-X-Labs/EXAI-GTC-Reality-Check), אותם עקרונות, מורחבים לכמה דפים.

## 1. הקשר

באירוע המסכם משתתפים סורקים QR בטלפון ופותחים דף: משחק סיכום שנה, או הצבעה על התוכנית ל-2027. המנחה מציג תוצאות על מסך.

**מי משתמש:** משתתפים (בעיקר מובייל), מנחה שמציג על מסך.
**מי מתחזק:** יועץ שמעדכן תוכן, ומפתח (אדם או סוכן) שמוסיף דף או נוגע בקוד לעתים רחוקות.
**Backend:** Apps Script אחד שמחובר ל-Google Sheet אחד, לשונית לכל דף (ADR 0004).
**מה לא:** אין חשבונות, אין הרשאות, אין אנליטיקס. מסך התוצאות פתוח לכל מי שיודע את הכתובת, והוא מציג רק סיכומים (ADR 0005).

## 2. עקרונות

כל עיקרון נאכף אוטומטית, לכל דף. עיקרון בלי אכיפה הוא המלצה, וכאן אין המלצות.

| # | עיקרון | למה | איך נאכף |
|---|--------|-----|----------|
| P1 | **קובץ אחד לכל דף** | שולחים קישור או קובץ, ועובד. גם ממייל, גם בלי build | `architecture.test.mjs`: אין `<script src>`, אין הפניות מקומיות, ה-deploy מעתיק רק `index.html` של כל תיקייה; דף הכניסה מציג כרטיס לכל תיקייה, ורק להן |
| P2 | **תשובות יוצאות רק בלחיצה, ושום דבר מזהה אף פעם** | המשתתפים צריכים לסמוך על הדף | סטטי: `fetch`, `localStorage`, `crypto` רק ב-`#ex-net`; fetch רק ל-`endpoint`; מפתחות אחסון מרשימה סגורה; מטען ה-POST מוגדר במדויק; `Net.submit` נקרא רק מכפתור. Apps Script: דוחה כל שדה אחר, לא מחזיר שורות. e2e: אפס POST לפני לחיצה, GET בלי מזהה מכשיר, בלי endpoint אפס בקשות |
| P3 | **Spec over Body** | יועץ מעדכן תוכן בלי לגעת בקוד | כל התוכן בבלוק JSON אחד (`#content`). בדיקת סכמה. בדיקה שטקסט תוכן לא מופיע בקוד |
| P4 | **Ports & Adapters** | הלוגיקה נבדקת בלי דפדפן | ה-Domain רץ ב-Node בלי DOM. אסור `document`, `window`, `Date`, `Math.random`, טיימרים בתוך `#ex-domain`; `#ex-net` לא מצייר ולא מחשב |
| P5 | **אפס תלויות בזמן ריצה** | אין מה שיישבר בעוד שנה | אין `<script src>`. מקורות חיצוניים מרשימה סגורה: Google Fonts (עם fallback), Apps Script, ולינק `wa.me` במשחק (נפתח רק בלחיצה) |
| P6 | **נגיש ו-RTL** | קהל ישראלי, מובייל, מקלדת | e2e: `dir="rtl"`, axe בלי הפרות חמורות, `prefers-reduced-motion` עוצר את הדגים |
| P7 | **קטן** | נטען מהר ב-4G באמצע אולם | עד 60KB לדף |

עיקרון שנבדק ב-Code Review: **קודם אנשים.** כל טקסט מכבד, ישיר, לא שיפוטי. **ובלי מידע רגיש:** המאגר ציבורי. אין שמות לקוחות, נתונים מסחריים או פרטים מזהים.

## 3. מבנה: מונוליט מודולרי בכל קובץ

```
index.html                 דף כניסה: CONTENT (רשימת הדפים) + UI. בלי רשת
<page>/index.html
├── STYLE      <style>
├── MARKUP     המסכים, כ-HTML עם hidden
├── CONTENT    <script type="application/json" id="content">   ה-Spec
├── CONFIG     <script type="application/json" id="config">    endpoint ועוד
├── DOMAIN     <script id="ex-domain">   פונקציות טהורות → globalThis.EXDomain
├── NET        <script id="ex-net">      רשת ואחסון → globalThis.EXNet
└── UI         <script id="ex-ui">       קורא Spec, שואל Domain, מצייר

apps-script/Code.gs        Backend אחד לכל הדפים. מודבק בגיליון, לא נשלח לדפדפן
```

```
CONTENT, CONFIG ──► DOMAIN (pure) ──► UI (DOM, canvas, events)
                          NET (fetch, device id) ──►┘   ──► Apps Script ──► Sheet (tab per page)
```

## 4. הדפים

### `fishing/` · חכות, לא דגים
- **Content:** `meta` (גרסה, שניות לתחנה, בסיס ובונוס), `pilots`, `stations` (`a[0]` היא התשובה הנכונה, הסדר מעורבב בתצוגה), `ranks` (מהגבוה ל-0), `takeaways`, `share`.
- **Domain:** `maxScore`, `points`, `rankFor`, `lanes`, `encode`/`hits`, `leaderboard`, `fill`, `compare`.
- **Net:** `submit(version, score, bits)` → `{ n, avg, beat, rate }`. מטען: `{ p, v, d, s, a }`. במכשיר נשמרים: מזהה מכשיר, הדמות שנבחרה, וטקסט "למה לא?". הטקסט לא נשלח אף פעם.
- **Sheet:** לשונית `fishing`: `received_at, device, content_version, score, s1..s13`.

### `forum-2027/` · בונים יחד את 2027
- **Content:** `meta` (מגבלות), `categories`, `formats`, `topics` (fallback ריק; המקור הוא הגיליון).
- **Domain:** בחירה (`toggleFormat`, `toggleGold`, `toggleBin`, `toggleTopic`, `keepTopics`), מטען (`formatsPayload`), תצוגה (`ranked`, `daySlots`, `topList`, `topicBars`, `widths`).
- **Net:** `topics(v)` ו-`results(v)` ב-GET, בלי מזהה. `submit(v, k, part)` ב-POST, רק מכפתור "שליחה". במכשיר נשמר רק מזהה המכשיר.
- **Sheet:** `forum_votes`: `received_at, device, content_version, kind, data` (JSON בתא אחד, לא נקרא כנוסחה). `forum_topics`: נושא בכל שורה, נערך ביד.

## 5. בדיקות

| שכבה | כלי | קובץ |
|------|-----|------|
| Domain | `node:test` | `tests/domain.test.mjs` |
| Content | `node:test` | `tests/content.test.mjs` |
| Architecture | `node:test` | `tests/architecture.test.mjs` |
| Backend | `node:test` + vm | `tests/apps-script.test.mjs`: Code.gs האמיתי, כולל חוזה מול כל דף |
| E2E | Playwright + axe | `tests/e2e-*.spec.mjs`: טלפון ודסקטופ, בלי endpoint ומול Code.gs כ-backend מדומה |

הבדיקות קוראות את הקבצים עצמם. מה שנבדק הוא מה שנשלח. CI מריץ הכל על כל PR. Deploy ל-GitHub Pages רק מ-`main` ירוק.

## 6. מתי לשבור את הארכיטקטורה הזו
- מסך תוצאות שצריך להיות סודי, או הצבעות שצריכות להיות אמינות מול זיוף: צריך אימות, לא Apps Script פתוח.
- יותר מכמה מאות משתתפים בו-זמנית: Apps Script מוגבל (נעילה אחת, מכסות יומיות).
- דפים שחולקים הרבה קוד: לשקול build קטן שמייצר קובץ אחד לכל דף (P1 נשמר בתוצר).

החלטה כזו נכתבת קודם כ-ADR, ורק אז קוד.

## 7. החלטות (ADR)

- [0001 קובץ HTML אחד לכל דף](docs/adr/0001-one-file-per-page.md)
- [0002 התוכן כ-Spec בבלוק JSON](docs/adr/0002-content-as-json-spec.md)
- [0003 הפרדת Domain, Net ו-UI בתוך הקובץ](docs/adr/0003-domain-net-ui.md)
- [0004 Google Sheets כ-backend, דרך Apps Script אחד](docs/adr/0004-google-sheets-backend.md)
- [0005 מסך תוצאות בלי הרשאות](docs/adr/0005-open-results-screen.md)
- [0006 אסטרטגיית בדיקות](docs/adr/0006-testing-strategy.md)
