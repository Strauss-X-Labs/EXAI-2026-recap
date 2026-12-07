# EX:AI 2026 · האירוע המסכם

הדפים של האירוע המסכם של קהילת EX:AI, במקום אחד. כל דף הוא **קובץ HTML אחד** שעובד לבד: פותחים בדפדפן, וזהו.

| דף | מה זה | Google Sheets |
|----|-------|---------------|
| [`fishing/`](fishing/index.html) | **חכות, לא דגים.** משחק של 13 תחנות מהמסע של 2026. בסוף: דרגה, "למה לא?" ותמונה לשיתוף בוואטסאפ | אופציונלי: כפתור "איך אני למול כולם" שולח את הניקוד בעילום שם ומראה ממוצע קהילה ואחוז הצלחה לכל תחנה |
| [`forum-2027/`](forum-2027/index.html) | **בונים יחד את 2027.** הצבעה על נושאים לרבעון הראשון ועל פורמטים ליום המפגש, ומסך תוצאות חי למנחה | נדרש: התשובות נשמרות בגיליון, והנושאים נערכים בגיליון |

[`index.html`](index.html) בשורש הוא דף כניסה עם קישור לכל דף.

## חיבור ל-Google Sheets
Apps Script אחד, גיליון אחד, לשונית לכל דף. הוראות הפעלה (בערך 5 דקות): [`apps-script/README.md`](apps-script/README.md).
בלי הגדרה, שום דבר לא יוצא מהמכשיר: המשחק עובד במלואו, והשאלון מראה שהוא לא מחובר.

## שימוש באירוע
- **קישור:** כל push ל-`main` שעובר בדיקות עולה ל-GitHub Pages.
- **משתתפים:** `…/fishing/` ו-`…/forum-2027/` (כדאי QR לכל אחד).
- **מסך המנחה:** `…/forum-2027/#topics-results` ו-`…/forum-2027/#results`. מתעדכן כל 5 שניות.

## עריכת תוכן
כל התוכן של דף נמצא בבלוק אחד בתוך ה-`index.html` שלו:

```html
<script type="application/json" id="content"> ... </script>
```

משנים שם טקסט, מריצים `npm test`, ואם ירוק אפשר לפרסם. שינוי בשאלות או בפורמטים: להעלות `meta.version`, ולעדכן את `apps-script/Code.gs` אם השתנה מספר התחנות או מזהי הפורמטים (הבדיקות יגידו).

## הוספת דף
1. תיקייה חדשה עם `index.html` במבנה הבלוקים (ראו ARCHITECTURE.md §3).
2. כרטיס ב-`#content` של `index.html` הראשי. הבדיקות נכשלות אם תיקייה לא מופיעה שם.
3. צריך לשמור נתונים? handler חדש ולשונית חדשה ב-`Code.gs`, עם בדיקות ב-`tests/apps-script.test.mjs`.

## פיתוח
```bash
npm install
npm test            # Domain, תוכן, ארכיטקטורה ו-Apps Script. בלי דפדפן, פחות משנייה
npx playwright install chromium
npm run test:e2e    # זרימות מלאות, רשת, נגישות. טלפון ודסקטופ
```

## מבנה
```
index.html              דף הכניסה
fishing/index.html      חכות, לא דגים.   STYLE → MARKUP → CONTENT → CONFIG → DOMAIN → NET → UI
forum-2027/index.html   בונים יחד את 2027. אותו מבנה
apps-script/            Backend אחד לכל הדפים (Code.gs) והוראות הפעלה
ARCHITECTURE.md         עקרונות, מבנה, ומה אוכף כל עיקרון
docs/adr/               החלטות ארכיטקטורה
tests/
  _source.mjs           מוצא את הדפים ומחלץ מהם את הבלוקים. בודקים את מה שנשלח
  domain.test.mjs       לוגיקה טהורה של כל דף
  content.test.mjs      סכמה ואינווריאנטים של התוכן
  architecture.test.mjs fitness functions לכל עיקרון, לכל דף
  apps-script.test.mjs  Code.gs מול שירותי Google מדומים
  e2e-*.spec.mjs        Playwright + axe. Code.gs משמש backend מדומה
.github/workflows/ci.yml בדיקות על כל PR, deploy רק מ-main ירוק
```
